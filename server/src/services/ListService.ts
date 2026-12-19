// ListService — find, get, drafts, create, save, publish, addItem, copy, remove, like (spec 2.14–2.21).
// The server is the final authority: every write runs in one transaction with the list's row locked,
// access is decided by the shared ListPolicy, and content by ListPolicy.validateDraft/validatePublish.
import {
  LIST_PAGE_SIZE,
  ListPolicy,
  MAX_LIST_ITEMS,
  RATING_SCORE,
  cleanSymbol,
  hasListCriteria,
  isRating,
  type DraftSummary,
  type LikeState,
  type ListAccess,
  type ListCardView,
  type ListContent,
  type ListDetail,
  type ListQuery,
  type Page,
} from '@papertrade/shared';
import type { Database, Tx } from '../db/Database';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../errors/AppError';
import type { LikeRepository } from '../repositories/LikeRepository';
import type { ListRef, ListRepository } from '../repositories/ListRepository';

const notFound = () => new NotFoundError('LIST_NOT_FOUND', 'There is no such list.');

/** Turns a ListPolicy decision into the matching error; 'ok' passes. */
function enforce(access: ListAccess, action: 'edit' | 'delete'): void {
  switch (access) {
    case 'ok':
      return;
    case 'not_found':
      throw notFound();
    case 'published':
      throw new ConflictError('LIST_PUBLISHED', 'A published list cannot be changed.');
    case 'forbidden':
      throw new ForbiddenError('NOT_LIST_OWNER', action === 'edit' ? 'Only its owner can edit this list.' : 'Only its owner can delete this list.');
  }
}

const invalid = (fields: Record<string, string>) =>
  new ValidationError('INVALID_LIST', fields.items && Object.keys(fields).length === 1 ? fields.items : 'Please fix the highlighted fields.', fields);

/** Raw Save Draft / Publish body: nothing about it is trusted yet. */
export interface RawContent {
  name?: unknown;
  description?: unknown;
  items?: unknown;
}

export class ListService {
  constructor(
    private readonly db: Pick<Database, 'transaction'>,
    private readonly lists: ListRepository,
    private readonly likes: LikeRepository,
  ) {}

  /** Checks the shape of a body and normalises it; ListPolicy then checks the rules. */
  static parseContent(raw: RawContent): ListContent {
    const fields: Record<string, string> = {};
    const name = typeof raw.name === 'string' ? raw.name.trim() : raw.name == null ? '' : null;
    if (name === null) fields.name = 'List name must be text.';
    const description = typeof raw.description === 'string' ? raw.description.trim() : raw.description == null ? '' : null;
    if (description === null) fields.description = 'Description must be text.';
    const rawItems = Array.isArray(raw.items) ? raw.items : raw.items == null ? [] : null;
    if (rawItems === null) throw new ValidationError('INVALID_LIST', 'Items must be a list.', { items: 'Items must be a list.' });
    if (rawItems.length > MAX_LIST_ITEMS) {
      throw invalid({ items: `A list may hold at most ${MAX_LIST_ITEMS} stocks.` });
    }

    const items: ListContent['items'] = rawItems.map((it: any, i: number) => {
      const securityId = Number.isInteger(it?.securityId) && it.securityId > 0 ? (it.securityId as number) : NaN;
      if (Number.isNaN(securityId)) fields.items = 'Every item must name a stock.';
      if (!isRating(it?.rating)) fields[`items.${i}.rating`] = 'Choose a rating.';
      const tp = it?.targetPrice;
      const targetPrice = tp == null || tp === '' ? null : typeof tp === 'number' ? tp : typeof tp === 'string' && /^\s*\d+(\.\d+)?\s*$/.test(tp) ? Number(tp) : NaN;
      if (Number.isNaN(targetPrice)) fields[`items.${i}.targetPrice`] = 'Target price must be greater than 0.';
      const note = typeof it?.note === 'string' ? it.note.trim() || null : it?.note == null ? null : '';
      if (note === '') fields[`items.${i}.note`] = 'Note must be text.';
      return { securityId, rating: it?.rating, targetPrice, note };
    });
    if (Object.keys(fields).length > 0) throw invalid(fields);
    return { name: name!, description: description!, items };
  }

  async find(query: ListQuery, viewerId: number | null): Promise<Page<ListCardView>> {
    // No criteria: a logged-in user's own lists, drafts included; a guest's, every published list.
    const ownedBy = viewerId !== null && !hasListCriteria(query) ? viewerId : null;
    const { rows, total } = await this.lists.find(
      { name: query.name.trim(), owner: query.owner.trim(), symbol: query.symbol, ownedBy, viewerId },
      query.sort,
      query.page,
    );
    return { rows, total, page: query.page, pageSize: LIST_PAGE_SIZE };
  }

  async get(id: number | null, viewerId: number | null): Promise<ListDetail> {
    const ref = id === null ? null : await this.lists.ref(id);
    if (!ref || !ListPolicy.canView(ref, viewerId)) throw notFound();
    const [card, items, liked, source] = await Promise.all([
      this.lists.card(ref.id),
      this.lists.items(ref.id),
      viewerId === null ? false : this.lists.liked(ref.id, viewerId),
      this.lists.copiedFrom(ref.id),
    ]);
    if (!card) throw notFound();
    // Say where it came from only while the viewer could open that list.
    const copiedFrom = source && ListPolicy.canView(source, viewerId) ? { id: source.id, owner: source.owner } : null;
    return { ...card, items, liked, copiedFrom };
  }

  drafts(userId: number): Promise<DraftSummary[]> {
    return this.lists.drafts(userId);
  }

  /** Create List: an empty draft, saved at once (spec 2.14). */
  async create(userId: number): Promise<{ id: number }> {
    return { id: await this.lists.create(userId) };
  }

  /** Save Draft: replaces the whole content of the user's draft (spec 2.15). */
  async save(userId: number, id: number | null, raw: RawContent): Promise<{ id: number }> {
    const content = ListService.parseContent(raw);
    return this.write(userId, id, async (repo, list) => {
      const errors = ListPolicy.validateDraft(content);
      if (Object.keys(errors).length > 0) throw invalid(errors);
      await this.checkSecurities(repo, content);
      await repo.replaceContent(list.id, content);
      return { id: list.id };
    });
  }

  /** Publish: saves the content and publishes it, or neither (spec 2.15). */
  async publish(userId: number, id: number | null, raw: RawContent): Promise<{ id: number }> {
    const content = ListService.parseContent(raw);
    return this.write(userId, id, async (repo, list) => {
      const errors = ListPolicy.validatePublish(content);
      if (Object.keys(errors).length > 0) throw invalid(errors);
      await this.checkSecurities(repo, content);
      await repo.replaceContent(list.id, content);
      await repo.publish(list.id);
      return { id: list.id };
    });
  }

  /** Add to List: puts a stock at the end of one of the user's drafts, or of a new one (spec 2.16). */
  async addItem(userId: number, raw: { listId?: unknown; symbol?: unknown; rating?: unknown }): Promise<{ listId: number }> {
    const fields: Record<string, string> = {};
    const symbol = typeof raw.symbol === 'string' ? cleanSymbol(raw.symbol) : '';
    if (!symbol) fields.symbol = 'Choose a stock.';
    if (!isRating(raw.rating)) fields.rating = 'Choose a rating.';
    const listId = raw.listId == null ? null : Number.isInteger(raw.listId) && (raw.listId as number) > 0 ? (raw.listId as number) : NaN;
    if (Number.isNaN(listId)) fields.listId = 'Choose a draft.';
    if (Object.keys(fields).length > 0) throw new ValidationError('INVALID_ITEM', 'Please fix the highlighted fields.', fields);
    const rating = raw.rating as keyof typeof RATING_SCORE;

    return this.db.transaction(async (tx) => {
      const repo = this.lists.withTx(tx);
      const sec = await repo.securityBySymbol(symbol);
      if (!sec) throw new NotFoundError('STOCK_NOT_FOUND', `There is no stock with the symbol ${symbol}.`);

      let id: number;
      if (listId === null) {
        id = await repo.create(userId);
      } else {
        const list = await repo.lock(listId);
        if (!list) throw notFound();
        enforce(ListPolicy.editAccess(list, userId), 'edit');
        if (await repo.contains(list.id, sec.id)) {
          throw new ConflictError('ALREADY_IN_LIST', `${sec.symbol} is already in that draft.`);
        }
        const card = await repo.card(list.id);
        if ((card?.itemCount ?? 0) >= MAX_LIST_ITEMS) {
          throw invalid({ items: `A list may hold at most ${MAX_LIST_ITEMS} stocks.` });
        }
        id = list.id;
      }
      await repo.appendItem(id, sec.id, RATING_SCORE[rating]);
      return { listId: id };
    });
  }

  /** Copy: a new draft of the user's own with the same content (spec 2.17). */
  async copy(userId: number, id: number | null): Promise<{ id: number }> {
    return this.db.transaction(async (tx) => {
      const repo = this.lists.withTx(tx);
      const src = id === null ? null : await repo.ref(id);
      if (!src || !ListPolicy.canView(src, userId)) throw notFound();
      const [card, items] = await Promise.all([repo.card(src.id), repo.items(src.id)]);
      const copyId = await repo.create(userId, src.id);
      await repo.replaceContent(copyId, {
        name: card?.name ?? '',
        description: card?.description ?? '',
        items: items.map((i) => ({ securityId: i.securityId, rating: i.rating, targetPrice: i.targetPrice, note: i.note })),
      });
      return { id: copyId };
    });
  }

  /** Delete: the owner's draft or published list, with its comments and likes (spec 2.18). */
  async remove(userId: number, id: number | null): Promise<void> {
    await this.db.transaction(async (tx) => {
      const repo = this.lists.withTx(tx);
      const list = id === null ? null : await repo.lock(id);
      if (!list) throw notFound();
      enforce(ListPolicy.deleteAccess(list, userId), 'delete');
      await repo.delete(list.id);
    });
  }

  /** Like or unlike a published list; liking twice is the same as liking once. */
  async like(userId: number, id: number | null, liked: boolean): Promise<LikeState> {
    return this.db.transaction(async (tx) => {
      const list = id === null ? null : await this.lists.withTx(tx).ref(id);
      if (!list || !ListPolicy.canView(list, userId)) throw notFound();
      if (ListPolicy.isDraft(list)) throw new ConflictError('LIST_NOT_PUBLISHED', 'Only a published list can be liked.');
      const likes = this.likes.withTx(tx);
      const likeCount = liked ? await likes.addListLike(list.id, userId) : await likes.removeListLike(list.id, userId);
      return { liked, likeCount };
    });
  }

  // ---------------------------------------------------------------------------------------------

  /** Template for Save Draft and Publish: lock the list, check the user may edit it, then apply. */
  private write<T>(userId: number, id: number | null, apply: (repo: ListRepository, list: ListRef) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx: Tx) => {
      const repo = this.lists.withTx(tx);
      const list = id === null ? null : await repo.lock(id);
      if (!list) throw notFound();
      enforce(ListPolicy.editAccess(list, userId), 'edit');
      return apply(repo, list);
    });
  }

  private async checkSecurities(repo: ListRepository, content: ListContent): Promise<void> {
    const known = await repo.existingSecurities(content.items.map((i) => i.securityId));
    const fields: Record<string, string> = {};
    content.items.forEach((item, i) => {
      if (!known.has(item.securityId)) fields[`items.${i}.securityId`] = 'There is no such stock.';
    });
    if (Object.keys(fields).length > 0) throw invalid({ items: 'One of the stocks no longer exists.', ...fields });
  }
}
