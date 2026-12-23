// S3ObjectStore against a real S3-compatible server (S3Mock), exactly as the browser and the API use it.
// Runs only when S3_TEST_ENDPOINT is set, e.g. S3_TEST_ENDPOINT=http://localhost:9090 after
// `docker compose up -d s3`. CI starts S3Mock as a service and sets it.
import { CreateBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { beforeAll, describe, expect, it } from 'vitest';
import { S3ObjectStore } from '../../server/src/adapters/ObjectStore';
import { IMAGES } from '../fixtures/memoryObjectStore';

const endpoint = process.env.S3_TEST_ENDPOINT;
const bucket = 'papertrade-test';

describe.skipIf(!endpoint)('S3ObjectStore against S3Mock', () => {
  const store = S3ObjectStore.create({ bucket, region: 'us-east-1', endpoint });

  beforeAll(async () => {
    const admin = new S3Client({ region: 'us-east-1', endpoint, forcePathStyle: true, credentials: { accessKeyId: 'local', secretAccessKey: 'local' } });
    await admin.send(new CreateBucketCommand({ Bucket: bucket })).catch((err) => {
      if (!/BucketAlready(OwnedByYou|Exists)/.test(err?.name ?? '')) throw err;
    });
  });

  it('takes a browser upload through a signed URL, reads it, copies it, and deletes it', async () => {
    const key = `uploads/avatars/${crypto.randomUUID()}`;
    const url = await store.presignUpload(key, { contentType: 'image/png', contentLength: IMAGES.png.length, expiresIn: 60 });
    expect(new URL(url).searchParams.get('X-Amz-SignedHeaders')).toMatch(/content-length.*content-type|content-type.*content-length/);

    const put = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: IMAGES.png });
    expect(put.status).toBe(200);
    expect(await store.head(key)).toEqual({ size: IMAGES.png.length, contentType: 'image/png' });
    expect(await store.readStart(key, 8)).toEqual(IMAGES.png.subarray(0, 8));

    const to = `avatars/1/${Date.now()}`;
    await store.copy(key, to, { contentType: 'image/png', cacheControl: 'public, max-age=31536000, immutable' });
    await store.delete(key);
    expect(await store.head(key)).toBeNull();
    expect((await store.head(to))?.size).toBe(IMAGES.png.length);
    await store.delete(to);
  });

  it('hands out a download link that names the file', async () => {
    const key = `exports/${crypto.randomUUID()}/papertrade-list-1.csv`;
    await store.put(key, 'Symbol\r\nAAPL\r\n', { contentType: 'text/csv; charset=utf-8' });
    const res = await fetch(await store.presignDownload(key, { filename: 'papertrade-list-1.csv', expiresIn: 60 }));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toContain('filename="papertrade-list-1.csv"');
    expect(await res.text()).toBe('Symbol\r\nAAPL\r\n');
    expect((await store.read(key))?.toString()).toBe('Symbol\r\nAAPL\r\n');
    await store.delete(key);
  });

  it('reports a missing object as null', async () => {
    expect(await store.head(`nothing/${crypto.randomUUID()}`)).toBeNull();
    expect(await store.read(`nothing/${crypto.randomUUID()}`)).toBeNull();
  });
});
