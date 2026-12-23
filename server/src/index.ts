import './env';
import { App } from './app';
import { Config } from './config';

const config = Config.fromEnv();
const app = App.create(config);
const server = app.listen(config.port);

// Graceful shutdown: on a deploy or restart (SIGTERM from Docker), stop taking new connections, let
// requests in flight finish, then close the database pool. A hung request cannot hold the exit forever.
let stopping = false;
async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  app.logger.info({ signal }, 'shutting down');
  const force = setTimeout(() => {
    app.logger.error('shutdown timed out; exiting');
    process.exit(1);
  }, 10_000);
  force.unref();

  server.closeIdleConnections();
  server.close(async (err) => {
    if (err) app.logger.error({ err }, 'error while closing the HTTP server');
    await app.db.close().catch((e) => app.logger.error({ err: e }, 'error while closing the database pool'));
    app.logger.flush();
    process.exit(err ? 1 : 0);
  });
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
