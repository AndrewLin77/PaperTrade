// The scheduled price import (lambdas/): fetch-prices archives Massive's daily bars in S3, and each new
// file starts load-prices, which imports it with the CLI's PriceImporter. No network and no AWS: Massive is
// a fake, S3 is the in-memory ObjectStore, and the load runs in a rolled-back TEST-database transaction.
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MassiveRefusedError, type Bar } from '../../scripts/src/clients/MassiveClient';
import { FetchPrices } from '../../lambdas/src/FetchPrices';
import { LoadPrices } from '../../lambdas/src/LoadPrices';
import { ArchivedBars, dateFromKey, rawKey, type RawPricesFile } from '../../lambdas/src/rawPrices';
import { installInventedMarket } from '../fixtures/inventedMarket';
import { MemoryObjectStore } from '../fixtures/memoryObjectStore';
import { RolledBack } from '../fixtures/rolledBack';
import { TestDatabase, testDatabaseUrl } from '../fixtures/testDatabase';

const TODAY = '2026-12-08'; // a Tuesday: a 7-day look-back covers Wed 2, Thu 3, Fri 4, Mon 7 and Tue 8 December
const quiet = { log: () => {}, warn: () => {} };

const bars = (date: string): Bar[] => {
  const day = Number(date.slice(8));
  return [
    { symbol: 'AAPL', open: 100 + day, high: 102 + day, low: 99 + day, close: 101 + day, volume: 1_000_000 + day },
    { symbol: 'KO', open: 60, high: 61, low: 59, close: 60 + day / 10, volume: 500_000 },
    { symbol: 'ZZZZ', open: 1, high: 1, low: 1, close: 1, volume: 1 }, // not in the universe
  ];
};

function fakeMassive(o: { holidays?: string[]; refuse?: string[]; empty?: string[] } = {}) {
  const asked: string[] = [];
  return {
    asked,
    async grouped(date: string): Promise<Bar[]> {
      asked.push(date);
      if (o.refuse?.includes(date)) throw new MassiveRefusedError(date, 403, '{"message":"Attempted to request today\'s data before end of day."}');
      if (o.holidays?.includes(date) || o.empty?.includes(date)) return [];
      return bars(date);
    },
  };
}

const archived = (store: MemoryObjectStore, date: string): RawPricesFile =>
  JSON.parse(store.objects.get(rawKey(date))!.body.toString('utf8'));

describe('raw price files', () => {
  it('have one key per date, and only those keys are read as dates', () => {
    expect(rawKey('2026-12-08')).toBe('raw/massive/grouped/2026-12-08.json');
    expect(dateFromKey('raw/massive/grouped/2026-12-08.json')).toBe('2026-12-08');
    for (const key of ['raw/massive/grouped/2026-12-08.json.tmp', 'raw/massive/grouped/latest.json', 'other/2026-12-08.json', 'raw/massive/grouped/x/2026-12-08.json']) {
      expect(dateFromKey(key), key).toBeNull();
    }
  });

  it('are read back as bars, and a missing or mismatched file is an error', async () => {
    const store = new MemoryObjectStore();
    await store.put(rawKey('2026-12-07'), JSON.stringify({ date: '2026-12-07', source: 'massive', fetchedAt: 'x', bars: bars('2026-12-07') }), { contentType: 'application/json' });
    await store.put(rawKey('2026-12-04'), JSON.stringify({ date: '2026-12-03', bars: [] }), { contentType: 'application/json' });
    const archive = new ArchivedBars(store);
    expect(await archive.grouped('2026-12-07')).toEqual(bars('2026-12-07'));
    await expect(archive.grouped('2026-12-04')).rejects.toThrow(/not a raw price file for 2026-12-04/);
    await expect(archive.grouped('2026-12-02')).rejects.toThrow(/No raw price file for 2026-12-02/);
  });
});

describe('FetchPrices (the fetch-prices Lambda)', () => {
  const fetcher = (massive: ReturnType<typeof fakeMassive>, store: MemoryObjectStore) =>
    new FetchPrices(massive, store, { today: () => TODAY, now: () => new Date('2026-12-08T23:30:00Z'), log: quiet });

  it('archives each weekday of the past week it does not have yet, oldest first, and skips the rest', async () => {
    const store = new MemoryObjectStore();
    await store.put(rawKey('2026-12-03'), '{}', { contentType: 'application/json' }); // fetched by an earlier run
    const massive = fakeMassive({ holidays: ['2026-12-04'] });

    expect(await fetcher(massive, store).run()).toEqual({
      saved: ['2026-12-02', '2026-12-04', '2026-12-07', '2026-12-08'],
      archived: ['2026-12-03'],
      notYetPublished: [],
    });
    expect(massive.asked).toEqual(['2026-12-02', '2026-12-04', '2026-12-07', '2026-12-08']); // never a weekend, never twice
    expect(archived(store, '2026-12-08')).toEqual({ date: '2026-12-08', source: 'massive', fetchedAt: '2026-12-08T23:30:00.000Z', bars: bars('2026-12-08') });
    expect(archived(store, '2026-12-04').bars).toEqual([]); // a holiday is archived, so it is loaded as "no trading"
    expect(store.objects.get(rawKey('2026-12-08'))!.contentType).toBe('application/json');

    const again = fakeMassive();
    expect((await fetcher(again, store).run()).saved).toEqual([]);
    expect(again.asked).toEqual([]); // the next evening's run would ask only for its own new day
  });

  it('leaves today for the next run when Massive has not published it, whether it refuses or returns nothing', async () => {
    for (const massive of [fakeMassive({ refuse: [TODAY] }), fakeMassive({ empty: [TODAY] })]) {
      const store = new MemoryObjectStore();
      const result = await fetcher(massive, store).run();
      expect(result.notYetPublished).toEqual([TODAY]);
      expect(result.saved).toEqual(['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07']);
      expect(store.objects.has(rawKey(TODAY))).toBe(false);
    }
  });

  it('fails on a refused past date, keeping the days it already saved', async () => {
    const store = new MemoryObjectStore();
    await expect(fetcher(fakeMassive({ refuse: ['2026-12-04'] }), store).run()).rejects.toThrow(/Massive refused 2026-12-04/);
    expect([...store.objects.keys()]).toEqual([rawKey('2026-12-02'), rawKey('2026-12-03')]);
  });
});

const url = testDatabaseUrl();

describe.skipIf(!url)('LoadPrices (the load-prices Lambda) on the TEST database, rolled back', () => {
  let pool: pg.Pool;
  let db: RolledBack;
  const store = new MemoryObjectStore();

  beforeAll(async () => {
    pool = new TestDatabase(url).pool;
    db = await RolledBack.open(pool);
    await installInventedMarket(pool); // AAPL and KO exist (no-op when already there)
    await db.query('TRUNCATE daily_prices, import_dates, security_snapshots'); // undone by the rollback
    const massive = fakeMassive({ holidays: ['2026-12-04'] });
    await new FetchPrices(massive, store, { today: () => TODAY, log: quiet }).run();
  });
  afterAll(async () => {
    await db?.close();
    await pool?.end();
  });

  const finished = async () =>
    (await db.query<{ trade_date: string; row_count: number }>('SELECT trade_date, row_count FROM import_dates ORDER BY trade_date')).rows;

  it('imports the dates named by the S3 event, ignoring other keys, and rebuilds the snapshots', async () => {
    const keys = [rawKey('2026-12-08'), rawKey('2026-12-04'), 'raw/massive/grouped/notes.txt', rawKey('2026-12-08')];
    expect(await new LoadPrices(db, store, quiet).load(keys)).toEqual(['2026-12-04', '2026-12-08']);
    expect(await finished()).toEqual([
      { trade_date: '2026-12-04', row_count: 0 }, // holiday: finished, with no prices
      { trade_date: '2026-12-08', row_count: 2 }, // ZZZZ is not in the universe
    ]);
    const { rows } = await db.query(`SELECT s.symbol, ss.as_of, ss.close FROM security_snapshots ss JOIN securities s ON s.id = ss.security_id ORDER BY s.symbol`);
    expect(rows).toEqual([{ symbol: 'AAPL', as_of: '2026-12-08', close: 109 }, { symbol: 'KO', as_of: '2026-12-08', close: 60.8 }]);
  });

  it('loading a file again (S3 can repeat an event) changes nothing; an earlier day fills in the previous close', async () => {
    await new LoadPrices(db, store, quiet).load([rawKey('2026-12-08')]);
    await new LoadPrices(db, store, quiet).load([rawKey('2026-12-07')]);
    expect((await db.query("SELECT count(*)::int AS n FROM daily_prices WHERE trade_date = '2026-12-08'")).rows[0].n).toBe(2);
    const { rows } = await db.query(`SELECT ss.close, ss.prev_close FROM security_snapshots ss JOIN securities s ON s.id = ss.security_id WHERE s.symbol = 'AAPL'`);
    expect(rows).toEqual([{ close: 109, prev_close: 108 }]);
  });

  it('a missing file fails the load and leaves the database as it was', async () => {
    const before = await finished();
    await expect(new LoadPrices(db, store, quiet).load([rawKey('2026-11-30')])).rejects.toThrow(/No raw price file for 2026-11-30/);
    expect(await finished()).toEqual(before);
  });
});
