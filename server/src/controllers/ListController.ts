// ListController — GET/POST /lists, GET /lists/drafts, POST /lists/drafts/items, GET/PUT/DELETE /lists/:id,
// publish, copy, like. Reading is open to guests (published lists only); everything else needs a login.
import { readListQuery } from '@wolfiehood/shared';
import { optionalAuth } from '../middleware/optionalAuth';
import { requireAuth } from '../middleware/requireAuth';
import type { ListService } from '../services/ListService';
import { BaseController } from './BaseController';

export class ListController extends BaseController {
  constructor(private readonly lists: ListService) {
    super();
  }

  protected routes(): void {
    this.get('/lists', optionalAuth, (req) =>
      this.lists.find(
        readListQuery((name) => {
          const v = req.query[name];
          return typeof v === 'string' ? v : null;
        }),
        req.viewerId ?? null,
      ),
    );

    // Registered before /lists/:id so "drafts" is never read as an id.
    this.get('/lists/drafts', requireAuth, (req) => this.lists.drafts(req.viewerId!));
    this.post('/lists/drafts/items', requireAuth, (req) => this.lists.addItem(req.viewerId!, req.body ?? {}));

    this.post('/lists', requireAuth, async (req, res) => {
      res.status(201);
      return this.lists.create(req.viewerId!);
    });

    this.get('/lists/:id', optionalAuth, (req) => this.lists.get(ListController.id(req.params.id), req.viewerId ?? null));
    this.put('/lists/:id', requireAuth, (req) => this.lists.save(req.viewerId!, ListController.id(req.params.id), req.body ?? {}));
    this.post('/lists/:id/publish', requireAuth, (req) =>
      this.lists.publish(req.viewerId!, ListController.id(req.params.id), req.body ?? {}),
    );
    this.post('/lists/:id/copy', requireAuth, async (req, res) => {
      const result = await this.lists.copy(req.viewerId!, ListController.id(req.params.id));
      res.status(201);
      return result;
    });
    this.delete('/lists/:id', requireAuth, (req) => this.lists.remove(req.viewerId!, ListController.id(req.params.id)));

    this.put('/lists/:id/like', requireAuth, (req) => this.lists.like(req.viewerId!, ListController.id(req.params.id), true));
    this.delete('/lists/:id/like', requireAuth, (req) => this.lists.like(req.viewerId!, ListController.id(req.params.id), false));
  }
}
