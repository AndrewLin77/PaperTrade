// The raw price archive: one JSON file per trading date, s3://<raw bucket>/raw/massive/grouped/<date>.json.
// fetch-prices writes these files (it can reach Massive, but not the database); load-prices reads them
// (it can reach the database, but not the internet). The files are kept, so any date can be loaded again.
import type { Bar, MassiveClient } from '@papertrade/scripts/clients/MassiveClient';
import type { ObjectStore } from '@papertrade/server/adapters/ObjectStore';

export const RAW_PREFIX = 'raw/massive/grouped/';
const KEY = /^raw\/massive\/grouped\/(\d{4}-\d{2}-\d{2})\.json$/;

export interface RawPricesFile {
  date: string;
  source: 'massive';
  fetchedAt: string;
  /** Every US stock's bar that day, already in our format; empty on a market holiday. */
  bars: Bar[];
}

export const rawKey = (date: string): string => `${RAW_PREFIX}${date}.json`;

/** The date a raw file is for, or null when the key is not a raw price file. */
export function dateFromKey(key: string): string | null {
  return KEY.exec(key)?.[1] ?? null;
}

/**
 * Reads bars from the archive instead of from Massive. PriceImporter only needs grouped(date), so the
 * same importer that the CLI points at Massive runs unchanged against S3 in the loader Lambda.
 */
export class ArchivedBars implements Pick<MassiveClient, 'grouped'> {
  constructor(private readonly store: Pick<ObjectStore, 'read'>) {}

  async grouped(date: string): Promise<Bar[]> {
    const body = await this.store.read(rawKey(date));
    if (!body) throw new Error(`No raw price file for ${date} (${rawKey(date)}).`);
    const file = JSON.parse(body.toString('utf8')) as Partial<RawPricesFile>;
    if (file.date !== date || !Array.isArray(file.bars)) throw new Error(`${rawKey(date)} is not a raw price file for ${date}.`);
    return file.bars;
  }
}
