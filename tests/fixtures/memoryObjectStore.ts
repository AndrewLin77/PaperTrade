// An in-memory ObjectStore for unit tests: no S3, no network. "Pre-signed" URLs are fake
// memory:// URLs that record what was signed, and upload() plays the browser's PUT.
import type { ObjectStore, PutOptions, StoredObject } from '../../server/src/adapters/ObjectStore';

interface Entry {
  body: Buffer;
  contentType: string | null;
  cacheControl?: string;
}

export class MemoryObjectStore implements ObjectStore {
  readonly objects = new Map<string, Entry>();
  readonly signedUploads = new Map<string, { contentType: string; contentLength: number; expiresIn: number }>();
  /** Set to make the next copy fail, as if S3 were down. */
  failNextCopy = false;

  async presignUpload(key: string, o: { contentType: string; contentLength: number; expiresIn: number }): Promise<string> {
    this.signedUploads.set(key, o);
    return `memory://upload/${key}`;
  }

  async presignDownload(key: string, o: { filename: string; expiresIn: number }): Promise<string> {
    return `memory://download/${key}?filename=${encodeURIComponent(o.filename)}&expires=${o.expiresIn}`;
  }

  /** What the browser does with the signed URL. Unlike S3, it does not enforce the signed size. */
  upload(url: string, body: Buffer, contentType: string): void {
    const key = url.replace('memory://upload/', '');
    if (!this.signedUploads.has(key)) throw new Error(`No signed upload for ${key}`);
    this.objects.set(key, { body, contentType });
  }

  async put(key: string, body: Buffer | string, o: PutOptions): Promise<void> {
    this.objects.set(key, { body: Buffer.from(body), contentType: o.contentType, cacheControl: o.cacheControl });
  }

  async head(key: string): Promise<StoredObject | null> {
    const e = this.objects.get(key);
    return e ? { size: e.body.length, contentType: e.contentType } : null;
  }

  async readStart(key: string, bytes: number): Promise<Buffer> {
    const e = this.objects.get(key);
    if (!e) throw new Error(`NoSuchKey: ${key}`);
    return e.body.subarray(0, bytes);
  }

  async read(key: string): Promise<Buffer | null> {
    return this.objects.get(key)?.body ?? null;
  }

  async copy(from: string, to: string, o: PutOptions): Promise<void> {
    if (this.failNextCopy) {
      this.failNextCopy = false;
      throw new Error('S3 is unavailable');
    }
    const e = this.objects.get(from);
    if (!e) throw new Error(`NoSuchKey: ${from}`);
    this.objects.set(to, { body: e.body, contentType: o.contentType, cacheControl: o.cacheControl });
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }

  text(key: string): string {
    return this.objects.get(key)!.body.toString('utf8');
  }
}

/** The smallest real images of each type: enough magic bytes for the sniffer. */
export const IMAGES = {
  png: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]),
  jpeg: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]),
  webp: Buffer.concat([Buffer.from('RIFF'), Buffer.from([36, 0, 0, 0]), Buffer.from('WEBPVP8 ')]),
  gif: Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00'),
};
