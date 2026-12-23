// Before the end-to-end tests: file storage (S3Mock) must be running, with the test bucket in it.
// Avatars and downloads go there, as they go to S3 in production.
// The bucket and endpoint come from playwright.config.ts.
import { CreateBucketCommand, S3Client } from '@aws-sdk/client-s3';

export default async function globalSetup(): Promise<void> {
  const endpoint = process.env.E2E_S3_ENDPOINT!;
  const bucket = process.env.E2E_S3_BUCKET!;
  const s3 = new S3Client({ region: 'us-east-1', endpoint, forcePathStyle: true, credentials: { accessKeyId: 'local', secretAccessKey: 'local' } });
  try {
    await s3.send(new CreateBucketCommand({ Bucket: bucket }));
  } catch (err: any) {
    if (/BucketAlready(OwnedByYou|Exists)/.test(err?.name ?? '')) return;
    throw new Error(
      `The end-to-end tests need file storage at ${endpoint}, and it did not answer (${err?.name ?? err}).\n` +
      'Start it with: docker compose up -d s3',
    );
  }
}
