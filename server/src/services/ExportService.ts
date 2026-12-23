// ExportService — a list or a trade history as a CSV or JSON file, handed out as a short-lived download
// link. The file is written to exports/<random>/<name> in the private bucket, and the link is a
// pre-signed GET that works for 5 minutes. A lifecycle rule deletes exports after a day.
import { randomUUID } from 'node:crypto';
import {
  EXPORT_FORMATS, ListPolicy, RATING_LABEL, type ExportFormat, type ExportLink, type ListDetail, type TradeRow,
} from '@papertrade/shared';
import type { ObjectStore } from '../adapters/ObjectStore';
import { ValidationError } from '../errors/AppError';
import { toCsv } from '../lib/csv';

const LINK_SECONDS = 5 * 60;

export function parseFormat(raw: unknown): ExportFormat {
  if (raw === undefined || raw === '') return 'csv';
  if (typeof raw === 'string' && (EXPORT_FORMATS as readonly string[]).includes(raw)) return raw as ExportFormat;
  throw new ValidationError('INVALID', 'Export format must be csv or json.', { format: 'Export format must be csv or json.' });
}

/** Lower-case words and digits joined by hyphens: safe in any file system and any header. */
export function slug(text: string): string {
  return text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'list';
}

export class ExportService {
  constructor(private readonly store: ObjectStore, private readonly now: () => Date = () => new Date()) {}

  /** The caller has already checked that the viewer may see the list (ListService.get). */
  list(list: ListDetail, format: ExportFormat): Promise<ExportLink> {
    const title = ListPolicy.title(list, 'UTC');
    const filename = `papertrade-list-${list.id}-${slug(title)}.${format}`;
    const body = format === 'json'
      ? json({
        id: list.id,
        title,
        owner: list.owner.username,
        publishedAt: list.publishedAt,
        description: list.description,
        items: list.items.map((i) => ({
          symbol: i.symbol, name: i.name, rating: RATING_LABEL[i.rating], targetPrice: i.targetPrice,
          note: i.note, close: i.close, changePct: i.changePct,
        })),
      })
      : toCsv(
        ['Symbol', 'Name', 'Rating', 'Target Price', 'Note', 'Last Close', 'Change %'],
        list.items.map((i) => [i.symbol, i.name, RATING_LABEL[i.rating], i.targetPrice, i.note, i.close, i.changePct]),
      );
    return this.publish(filename, body, format);
  }

  trades(trades: TradeRow[], format: ExportFormat): Promise<ExportLink> {
    const filename = `papertrade-trades-${this.now().toISOString().slice(0, 10)}.${format}`;
    const body = format === 'json'
      ? json(trades.map(({ executedAt, side, symbol, shares, price, total }) => ({ executedAt, side, symbol, shares, price, total })))
      : toCsv(
        ['Executed At (UTC)', 'Side', 'Symbol', 'Shares', 'Price', 'Total'],
        trades.map((t) => [t.executedAt, t.side === 'buy' ? 'Buy' : 'Sell', t.symbol, t.shares, t.price, t.total]),
      );
    return this.publish(filename, body, format);
  }

  private async publish(filename: string, body: string, format: ExportFormat): Promise<ExportLink> {
    const key = `exports/${randomUUID()}/${filename}`;
    const contentType = format === 'json' ? 'application/json; charset=utf-8' : 'text/csv; charset=utf-8';
    await this.store.put(key, body, { contentType, cacheControl: 'private, no-store' });
    const url = await this.store.presignDownload(key, { filename, expiresIn: LINK_SECONDS });
    return { url, filename, expiresIn: LINK_SECONDS };
  }
}

const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n';
