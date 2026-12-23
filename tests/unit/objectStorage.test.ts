// Avatars and downloads through object storage, against the in-memory store (no S3, no network).
import { describe, expect, it } from 'vitest';
import type { ListDetail, TradeRow } from '../../shared/src';
import type { Hasher } from '../../server/src/adapters/PasswordHasher';
import { attachment } from '../../server/src/adapters/ObjectStore';
import { AuthService } from '../../server/src/services/AuthService';
import { AvatarStorage } from '../../server/src/services/AvatarStorage';
import { ExportService, parseFormat, slug } from '../../server/src/services/ExportService';
import type { UserRecord, UserRepository } from '../../server/src/repositories/UserRepository';
import { csvCell, toCsv } from '../../server/src/lib/csv';
import { sniffImageType } from '../../server/src/lib/imageType';
import { IMAGES, MemoryObjectStore } from '../fixtures/memoryObjectStore';

describe('sniffImageType', () => {
  it('knows PNG, JPEG and WebP by their bytes, and nothing else', () => {
    expect(sniffImageType(IMAGES.png)).toBe('image/png');
    expect(sniffImageType(IMAGES.jpeg)).toBe('image/jpeg');
    expect(sniffImageType(IMAGES.webp)).toBe('image/webp');
    expect(sniffImageType(IMAGES.gif)).toBeNull();
    expect(sniffImageType(Buffer.from('<svg onload="alert(1)">'))).toBeNull();
    expect(sniffImageType(Buffer.alloc(0))).toBeNull();
  });
});

describe('AvatarStorage', () => {
  const setup = () => {
    const store = new MemoryObjectStore();
    return { store, avatars: new AvatarStorage(store, 'https://cdn.example') };
  };

  it('signs an upload for exactly the type and size the browser announced', async () => {
    const { store, avatars } = setup();
    const t = await avatars.ticket({ contentType: 'image/png', size: 2048 });
    expect(AvatarStorage.isUploadId(t.uploadId)).toBe(true);
    expect(t.headers).toEqual({ 'Content-Type': 'image/png' });
    expect(store.signedUploads.get(`uploads/avatars/${t.uploadId}`)).toEqual({ contentType: 'image/png', contentLength: 2048, expiresIn: 300 });
  });

  it('refuses to sign the wrong type, an empty or oversized file, or junk', async () => {
    const { avatars } = setup();
    await expect(avatars.ticket({ contentType: 'image/gif', size: 10 })).rejects.toMatchObject({ fields: { avatar: expect.stringMatching(/PNG, JPEG or WebP/) } });
    await expect(avatars.ticket({ contentType: 'image/png', size: 1024 * 1024 })).rejects.toMatchObject({ fields: { avatar: expect.stringMatching(/under 1 MB/) } });
    await expect(avatars.ticket({ contentType: 'image/png', size: 0 })).rejects.toMatchObject({ status: 400 });
    await expect(avatars.ticket({ contentType: 'image/png', size: '10' })).rejects.toMatchObject({ status: 400 });
    await expect(avatars.ticket({})).rejects.toMatchObject({ status: 400 });
  });

  it('checks the uploaded bytes, whatever type was claimed', async () => {
    const { store, avatars } = setup();
    const t = await avatars.ticket({ contentType: 'image/png', size: IMAGES.gif.length });
    store.upload(t.url, IMAGES.gif, 'image/png'); // a GIF sent as a PNG
    await expect(avatars.check(t.uploadId)).rejects.toMatchObject({ fields: { avatar: 'Avatar must be a PNG, JPEG or WebP image.' } });

    const big = await avatars.ticket({ contentType: 'image/png', size: 100 });
    store.upload(big.url, Buffer.concat([IMAGES.png, Buffer.alloc(1024 * 1024)]), 'image/png'); // bigger than signed
    await expect(avatars.check(big.uploadId)).rejects.toMatchObject({ fields: { avatar: 'Avatar must be under 1 MB.' } });

    const never = await avatars.ticket({ contentType: 'image/png', size: 100 });
    await expect(avatars.check(never.uploadId)).rejects.toMatchObject({ fields: { avatar: expect.stringMatching(/did not finish/) } });

    const ok = await avatars.ticket({ contentType: 'image/webp', size: IMAGES.jpeg.length });
    store.upload(ok.url, IMAGES.jpeg, 'image/webp');
    expect(await avatars.check(ok.uploadId)).toBe('image/jpeg'); // the real type wins
  });

  it('publishes to avatars/<user>/<version> with the real type, cached for good, and removes the upload', async () => {
    const { store, avatars } = setup();
    const t = await avatars.ticket({ contentType: 'image/png', size: IMAGES.png.length });
    store.upload(t.url, IMAGES.png, 'text/html');
    await avatars.publish(t.uploadId, 7, 1700000000, await avatars.check(t.uploadId));
    expect(store.objects.get('avatars/7/1700000000')).toMatchObject({ contentType: 'image/png', cacheControl: expect.stringMatching(/immutable/) });
    expect(store.objects.has(`uploads/avatars/${t.uploadId}`)).toBe(false);
    expect(avatars.publicUrl(7, 1700000000)).toBe('https://cdn.example/avatars/7/1700000000');
  });

  it('accepts only real upload IDs', () => {
    expect(AvatarStorage.isUploadId('../avatars/1/2')).toBe(false);
    expect(AvatarStorage.isUploadId(42)).toBe(false);
    expect(AvatarStorage.isUploadId('0f8fad5b-d9cb-469f-a165-70867728950e')).toBe(true);
  });
});

describe('AuthService with avatars', () => {
  const hasher: Hasher = { hash: async (pw) => `hashed:${pw}`, verify: async (pw, h) => h === `hashed:${pw}` };
  const joe = { email: 'joe@shmo.com', username: 'Joe Shmo', password: 'JoeShmo123', confirmPassword: 'JoeShmo123' };
  const keep = { username: 'Joe Shmo', currentPassword: '', newPassword: '', confirmPassword: '' };

  function setup() {
    const rows: (UserRecord & { passwordHash: string })[] = [];
    let clock = 1700000000;
    const repo = {
      withTx: () => repo,
      create: async (u: { email: string; username: string; passwordHash: string }) => {
        rows.push({ id: rows.length + 1, ...u, sharePortfolio: true, avatarVersion: 0, demo: false });
        return rows.length;
      },
      findById: async (id: number) => {
        const r = rows.find((x) => x.id === id);
        if (!r) return null;
        const { passwordHash: _ph, ...me } = r;
        return { ...me };
      },
      update: async () => {},
      nextAvatarVersion: async (id: number) => (rows.find((x) => x.id === id)!.avatarVersion = ++clock),
      clearAvatar: async (id: number) => { rows.find((x) => x.id === id)!.avatarVersion = 0; },
    } as unknown as UserRepository;
    const store = new MemoryObjectStore();
    const avatars = new AvatarStorage(store, '');
    const cleanups: string[] = [];
    const db = { transaction: <T>(fn: (tx: any) => Promise<T>) => fn({}) };
    const auth = new AuthService(db as any, repo, hasher, avatars, (_e, what) => cleanups.push(what));
    const uploaded = async (image: Buffer) => {
      const t = await avatars.ticket({ contentType: 'image/png', size: image.length });
      store.upload(t.url, image, 'image/png');
      return t.uploadId;
    };
    return { rows, store, auth, uploaded, cleanups };
  }

  it('registers with an avatar, then replaces it and deletes the old file', async () => {
    const { rows, store, auth, uploaded } = setup();
    await auth.register(joe, await uploaded(IMAGES.png));
    const first = rows[0].avatarVersion;
    expect(store.objects.has(`avatars/1/${first}`)).toBe(true);

    const me = await auth.updateAccount(1, keep, await uploaded(IMAGES.jpeg));
    expect(me.avatarVersion).toBeGreaterThan(first);
    expect(store.objects.get(`avatars/1/${me.avatarVersion}`)?.contentType).toBe('image/jpeg');
    expect(store.objects.has(`avatars/1/${first}`)).toBe(false);
  });

  it('creates no account when the avatar is not a real image', async () => {
    const { rows, auth, uploaded } = setup();
    await expect(auth.register(joe, await uploaded(IMAGES.gif))).rejects.toMatchObject({ fields: { avatar: expect.any(String) } });
    expect(rows).toHaveLength(0);
  });

  it('keeps the old avatar when storage fails during a change', async () => {
    const { rows, store, auth, uploaded } = setup();
    await auth.register(joe, await uploaded(IMAGES.png));
    const first = rows[0].avatarVersion;
    const id = await uploaded(IMAGES.png);
    store.failNextCopy = true;
    await expect(auth.updateAccount(1, keep, id)).rejects.toThrow(/unavailable/);
    expect(store.objects.has(`avatars/1/${first}`)).toBe(true);
  });

  it('removes an avatar and its file', async () => {
    const { rows, store, auth, uploaded } = setup();
    await auth.register(joe, await uploaded(IMAGES.png));
    const first = rows[0].avatarVersion;
    expect((await auth.updateAccount(1, { ...keep, removeAvatar: true })).avatarVersion).toBe(0);
    expect(store.objects.has(`avatars/1/${first}`)).toBe(false);
  });

  it('answers 503 for an avatar when storage is not configured', async () => {
    const db = { transaction: <T>(fn: (tx: any) => Promise<T>) => fn({}) };
    const auth = new AuthService(db as any, {} as UserRepository, hasher, null);
    await expect(auth.register(joe, '0f8fad5b-d9cb-469f-a165-70867728950e')).rejects.toMatchObject({ status: 503, code: 'STORAGE_UNAVAILABLE' });
  });
});

describe('CSV', () => {
  it('quotes what needs quoting and keeps numbers as numbers', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a, b')).toBe('"a, b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line\nbreak')).toBe('"line\nbreak"');
    expect(csvCell(-3.5)).toBe('-3.5');
    expect(csvCell(null)).toBe('');
    expect(csvCell(Number.NaN)).toBe('');
  });

  it('defuses spreadsheet formulas in text', () => {
    expect(csvCell('=HYPERLINK("https://evil.example","Click")')).toBe(`"'=HYPERLINK(""https://evil.example"",""Click"")"`);
    for (const start of ['+', '-', '@', '\t', '\r']) expect(csvCell(`${start}1+1`).replace(/^"/, '')).toMatch(/^'/);
    expect(csvCell('Buy at -5%? no')).toBe('Buy at -5%? no'); // only the first character matters
  });

  it('writes a BOM, a header and CRLF rows', () => {
    expect(toCsv(['A', 'B'], [[1, 'x'], [null, 'y']])).toBe('\uFEFFA,B\r\n1,x\r\n,y\r\n');
  });
});

describe('ExportService', () => {
  const list = {
    id: 12, name: 'Tech, =evil', publishedAt: '2026-12-01T15:00:00Z', updatedAt: '2026-12-01T15:00:00Z',
    description: 'Picks', itemCount: 2, likeCount: 0, commentCount: 0, symbols: ['AAPL', 'MSFT'], liked: false, copiedFrom: null,
    owner: { id: 3, username: 'Jane Doe', avatarVersion: 0 },
    items: [
      { securityId: 1, symbol: 'AAPL', name: 'Apple Inc.', rating: 'STRONG_BUY', targetPrice: 250, note: '=1+1', close: 230.5, changePct: -1.25 },
      { securityId: 2, symbol: 'MSFT', name: 'Microsoft', rating: 'HOLD', targetPrice: null, note: null, close: null, changePct: null },
    ],
  } as ListDetail;

  it('stores a list as CSV under a random path and returns a 5-minute download link', async () => {
    const store = new MemoryObjectStore();
    const link = await new ExportService(store).list(list, 'csv');
    expect(link).toMatchObject({ filename: 'papertrade-list-12-tech-evil.csv', expiresIn: 300 });
    const [key] = [...store.objects.keys()];
    expect(key).toMatch(/^exports\/[0-9a-f-]{36}\/papertrade-list-12-tech-evil\.csv$/);
    expect(store.objects.get(key)!.contentType).toBe('text/csv; charset=utf-8');
    expect(link.url).toContain(encodeURIComponent('papertrade-list-12-tech-evil.csv'));
    expect(store.text(key).split('\r\n')).toEqual([
      '\uFEFFSymbol,Name,Rating,Target Price,Note,Last Close,Change %',
      "AAPL,Apple Inc.,Strong Buy,250,'=1+1,230.5,-1.25",
      'MSFT,Microsoft,Hold,,,,',
      '',
    ]);
  });

  it('stores a list as JSON, without email addresses or internal ids', async () => {
    const store = new MemoryObjectStore();
    await new ExportService(store).list(list, 'json');
    const body = JSON.parse(store.text([...store.objects.keys()][0]));
    expect(body).toMatchObject({ id: 12, title: 'Tech, =evil', owner: 'Jane Doe', items: [{ symbol: 'AAPL', rating: 'Strong Buy' }, { symbol: 'MSFT' }] });
    expect(JSON.stringify(body)).not.toMatch(/securityId|email/);
  });

  it('stores trades with the date in the file name', async () => {
    const store = new MemoryObjectStore();
    const trades: TradeRow[] = [{ id: 1, executedAt: '2026-12-21T15:30:00.000Z', side: 'buy', symbol: 'AAPL', shares: 3, price: 230.5, total: 691.5 }];
    const link = await new ExportService(store, () => new Date('2026-12-22T01:00:00Z')).trades(trades, 'csv');
    expect(link.filename).toBe('papertrade-trades-2026-12-22.csv');
    expect(store.text([...store.objects.keys()][0])).toContain('2026-12-21T15:30:00.000Z,Buy,AAPL,3,230.5,691.5');
  });

  it('parses the format and makes safe file names', () => {
    expect(parseFormat(undefined)).toBe('csv');
    expect(parseFormat('json')).toBe('json');
    expect(() => parseFormat('xlsx')).toThrow(/csv or json/);
    expect(slug('  Héllo / World!! ')).toBe('hello-world');
    expect(slug('***')).toBe('list');
  });

  it('builds a Content-Disposition that survives any file name', () => {
    expect(attachment('plain.csv')).toBe(`attachment; filename="plain.csv"; filename*=UTF-8''plain.csv`);
    expect(attachment('a"b\\é.csv')).toBe(`attachment; filename="a_b__.csv"; filename*=UTF-8''a%22b%5C%C3%A9.csv`);
  });
});
