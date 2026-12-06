// App — Facade / composition root: wires Database, repositories, services, controllers and middleware.
import express, { type Express } from 'express';
import type { Config } from './config';
import { errorHandler } from './middleware/errorHandler';

export class App {
  private constructor(private readonly express: Express, private readonly config: Config) {}

  static create(config: Config): App {
    const app = express();
    app.use(express.json());
    app.get('/api/health', (_req, res) => res.json({ ok: true }));
    // TODO: session middleware, controllers under /api
    app.use(errorHandler);
    return new App(app, config);
  }

  listen(port: number): void {
    this.express.listen(port, () => console.log(`API listening on http://localhost:${port}`));
  }
}
