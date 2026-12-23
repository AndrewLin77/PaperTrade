// ObjectStore — Adapter over file storage (S3 in AWS, S3Mock locally, an in-memory fake in tests).
// Services depend on this interface only, so they never see the AWS SDK.
import {
  CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export interface StoredObject {
  size: number;
  contentType: string | null;
}

export interface PutOptions {
  contentType: string;
  cacheControl?: string;
}

export interface ObjectStore {
  /** A URL the browser can PUT exactly this many bytes of this type to, until it expires. */
  presignUpload(key: string, o: { contentType: string; contentLength: number; expiresIn: number }): Promise<string>;
  /** A URL that downloads the object as an attachment with this file name, until it expires. */
  presignDownload(key: string, o: { filename: string; expiresIn: number }): Promise<string>;
  put(key: string, body: Buffer | string, o: PutOptions): Promise<void>;
  /** Size and type, or null when there is no such object. */
  head(key: string): Promise<StoredObject | null>;
  /** The first `bytes` bytes (fewer if the object is shorter). */
  readStart(key: string, bytes: number): Promise<Buffer>;
  /** The whole object, or null when there is no such object. */
  read(key: string): Promise<Buffer | null>;
  copy(from: string, to: string, o: PutOptions): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface S3Settings {
  bucket: string;
  region: string;
  /** An S3-compatible server instead of AWS (S3Mock locally). */
  endpoint?: string | null;
  /** Where browsers reach that server, if not at `endpoint` (e.g. localhost vs. a compose service name). */
  publicEndpoint?: string | null;
}

export class S3ObjectStore implements ObjectStore {
  private constructor(
    private readonly s3: S3Client,
    /** Signs URLs for browsers, which may reach the server by a different host than the API does. */
    private readonly signer: S3Client,
    private readonly bucket: string,
  ) {}

  static create(s: S3Settings): S3ObjectStore {
    const client = (endpoint: string | null | undefined) => new S3Client({
      region: s.region,
      ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
      // An emulator needs some credentials; in AWS they come from the instance or Lambda role.
      ...(endpoint && !process.env.AWS_ACCESS_KEY_ID ? { credentials: { accessKeyId: 'local', secretAccessKey: 'local' } } : {}),
    });
    const s3 = client(s.endpoint);
    return new S3ObjectStore(s3, s.publicEndpoint ? client(s.publicEndpoint) : s3, s.bucket);
  }

  presignUpload(key: string, o: { contentType: string; contentLength: number; expiresIn: number }): Promise<string> {
    const cmd = new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: o.contentType, ContentLength: o.contentLength });
    // Signing both headers makes S3 refuse any other type or size than the one the server approved.
    return getSignedUrl(this.signer, cmd, { expiresIn: o.expiresIn, signableHeaders: new Set(['content-type', 'content-length']) });
  }

  presignDownload(key: string, o: { filename: string; expiresIn: number }): Promise<string> {
    const cmd = new GetObjectCommand({ Bucket: this.bucket, Key: key, ResponseContentDisposition: attachment(o.filename) });
    return getSignedUrl(this.signer, cmd, { expiresIn: o.expiresIn });
  }

  async put(key: string, body: Buffer | string, o: PutOptions): Promise<void> {
    await this.s3.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: o.contentType, CacheControl: o.cacheControl }));
  }

  async head(key: string): Promise<StoredObject | null> {
    try {
      const h = await this.s3.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return { size: h.ContentLength ?? 0, contentType: h.ContentType ?? null };
    } catch (err) {
      if (isNotFound(err)) return null;
      throw err;
    }
  }

  async readStart(key: string, bytes: number): Promise<Buffer> {
    const out = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: `bytes=0-${bytes - 1}` }));
    return Buffer.from(await out.Body!.transformToByteArray());
  }

  async read(key: string): Promise<Buffer | null> {
    try {
      const out = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      return Buffer.from(await out.Body!.transformToByteArray());
    } catch (err) {
      if (isNotFound(err)) return null;
      throw err;
    }
  }

  async copy(from: string, to: string, o: PutOptions): Promise<void> {
    await this.s3.send(new CopyObjectCommand({
      Bucket: this.bucket,
      Key: to,
      CopySource: `${this.bucket}/${from.split('/').map(encodeURIComponent).join('/')}`,
      MetadataDirective: 'REPLACE', // the stored type is the one the server read from the bytes
      ContentType: o.contentType,
      CacheControl: o.cacheControl,
    }));
  }

  async delete(key: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

/** A Content-Disposition header with a plain-ASCII fallback name and the exact UTF-8 name. */
export function attachment(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

function isNotFound(err: unknown): boolean {
  const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
  return e?.name === 'NotFound' || e?.name === 'NoSuchKey' || e?.$metadata?.httpStatusCode === 404;
}
