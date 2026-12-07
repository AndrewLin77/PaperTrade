// BaseController — Template Method. Subclasses declare their routes in routes(); every action is an
// async function whose result becomes the JSON response (undefined → 204), and whose errors go to
// errorHandler. Express 4 does not catch rejected promises itself, so that is done here, once.
import { Router, type Request, type RequestHandler, type Response } from 'express';

export type Action = (req: Request, res: Response) => Promise<unknown>;
type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

export abstract class BaseController {
  protected readonly router = Router();

  /** Declare this controller's routes with get/post/patch/put/delete. */
  protected abstract routes(): void;

  /** The template method: build the routes once and hand back the router to mount under /api. */
  build(): Router {
    this.routes();
    return this.router;
  }

  protected get(path: string, ...chain: [...RequestHandler[], Action]) { this.route('get', path, chain); }
  protected post(path: string, ...chain: [...RequestHandler[], Action]) { this.route('post', path, chain); }
  protected patch(path: string, ...chain: [...RequestHandler[], Action]) { this.route('patch', path, chain); }
  protected put(path: string, ...chain: [...RequestHandler[], Action]) { this.route('put', path, chain); }
  protected delete(path: string, ...chain: [...RequestHandler[], Action]) { this.route('delete', path, chain); }

  private route(method: Method, path: string, chain: [...RequestHandler[], Action]): void {
    const action = chain[chain.length - 1] as Action;
    const middleware = chain.slice(0, -1) as RequestHandler[];
    this.router[method](path, ...middleware, (req, res, next) => {
      action(req, res).then((result) => {
        if (res.headersSent) return;
        if (result === undefined) res.status(204).end();
        else res.json(result);
      }, next);
    });
  }

  /** A route parameter that must be a positive integer id; anything else is a 404. */
  protected static id(value: string | undefined): number | null {
    return value && /^\d{1,9}$/.test(value) ? Number(value) : null;
  }
}
