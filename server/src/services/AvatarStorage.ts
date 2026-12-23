// AvatarStorage — avatar images in object storage, uploaded by the browser straight to S3.
//
//   1. ticket():  the browser says the type and size; the server checks them and signs a PUT URL for
//                 exactly that type and size, under uploads/avatars/<uploadId>, for 5 minutes.
//   2. The browser PUTs the file to S3. The API never handles the bytes.
//   3. check():   when the account form is saved, the server reads the first bytes back from S3 and
//                 accepts only a real PNG, JPEG or WebP under the size limit, whatever was claimed.
//   4. publish(): copies it to avatars/<userId>/<version> (public, cached for good) and deletes the upload.
//
// Uploads that are never saved are deleted by an S3 lifecycle rule after a day.
import { randomUUID } from 'node:crypto';
import { LIMITS, validateAvatar } from '@papertrade/shared';
import type { ObjectStore } from '../adapters/ObjectStore';
import { SNIFF_BYTES, sniffImageType } from '../lib/imageType';
import { ValidationError } from '../errors/AppError';

const UPLOAD_SECONDS = 5 * 60;
const UPLOAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const IMMUTABLE = 'public, max-age=31536000, immutable';

export interface UploadTicket {
  uploadId: string;
  url: string;
  /** Headers the PUT must send exactly as given, since they are part of the signature. */
  headers: Record<string, string>;
  expiresIn: number;
}

const invalid = (message: string) => new ValidationError('INVALID', message, { avatar: message });

export class AvatarStorage {
  /** @param mediaUrl Where avatars/… keys are publicly readable: '' for the site itself (CloudFront). */
  constructor(private readonly store: ObjectStore, private readonly mediaUrl: string) {}

  static isUploadId(id: unknown): id is string {
    return typeof id === 'string' && UPLOAD_ID.test(id);
  }

  async ticket(raw: { contentType?: unknown; size?: unknown }): Promise<UploadTicket> {
    const contentType = typeof raw.contentType === 'string' ? raw.contentType : '';
    const size = typeof raw.size === 'number' && Number.isInteger(raw.size) ? raw.size : -1;
    const problem = size <= 0 ? 'Choose an image to upload.' : validateAvatar({ type: contentType, size });
    if (problem) throw invalid(problem);

    const uploadId = randomUUID();
    const url = await this.store.presignUpload(uploadKey(uploadId), { contentType, contentLength: size, expiresIn: UPLOAD_SECONDS });
    return { uploadId, url, headers: { 'Content-Type': contentType }, expiresIn: UPLOAD_SECONDS };
  }

  /** The image's real type, read from its bytes; a ValidationError on the avatar field otherwise. */
  async check(uploadId: string): Promise<string> {
    const key = uploadKey(uploadId);
    const head = await this.store.head(key);
    if (!head) throw invalid('The image upload did not finish. Please choose the image again.');
    if (head.size >= LIMITS.avatarMaxBytes) throw invalid('Avatar must be under 1 MB.');
    const type = sniffImageType(await this.store.readStart(key, SNIFF_BYTES));
    if (!type) throw invalid('Avatar must be a PNG, JPEG or WebP image.');
    return type;
  }

  /** Makes a checked upload the user's avatar at this version. */
  async publish(uploadId: string, userId: number, version: number, contentType: string): Promise<void> {
    await this.store.copy(uploadKey(uploadId), avatarKey(userId, version), { contentType, cacheControl: IMMUTABLE });
    await this.store.delete(uploadKey(uploadId));
  }

  /** Deletes an old avatar. Failures are only logged by the caller: a leftover file harms nothing. */
  remove(userId: number, version: number): Promise<void> {
    return this.store.delete(avatarKey(userId, version));
  }

  publicUrl(userId: number, version: number): string {
    return `${this.mediaUrl}/${avatarKey(userId, version)}`;
  }
}

const uploadKey = (uploadId: string) => `uploads/avatars/${uploadId}`;
export const avatarKey = (userId: number, version: number) => `avatars/${userId}/${version}`;
