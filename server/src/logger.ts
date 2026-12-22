// Logger — structured JSON logs (pino). In prod each line goes to stdout, and from there to CloudWatch.
// Secrets never reach a log line: cookies, auth headers and password fields are redacted.
import { pino, type Logger } from 'pino';
import type { Config } from './config';

export const REDACT_PATHS = [
  'req.headers.cookie',
  'req.headers.authorization',
  'res.headers["set-cookie"]',
  '*.password',
  '*.newPassword',
  '*.currentPassword',
  '*.confirmPassword',
];

export function createLogger(config: Pick<Config, 'env' | 'logLevel'>): Logger {
  return pino({
    level: config.logLevel,
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
    // Readable lines while developing; plain JSON everywhere else.
    transport: config.env === 'dev' ? { target: 'pino-pretty', options: { singleLine: true, translateTime: 'HH:MM:ss' } } : undefined,
  });
}
