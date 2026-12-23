// load-prices Lambda: started by S3 when fetch-prices saves a raw price file. Inside the VPC, so it can
// reach RDS; it reads the file through the free S3 gateway endpoint. Environment: RAW_BUCKET and
// DATABASE_URL (verify-full against the RDS certificate bundle packaged next to this file).
import { S3ObjectStore } from '@papertrade/server/adapters/ObjectStore';
import { Database } from '@papertrade/server/db/Database';
import { LoadPrices } from '../LoadPrices';
import { required } from './env';

/** The parts of an S3 event notification this function reads. */
export interface S3Event {
  Records: { s3: { bucket: { name: string }; object: { key: string } } }[];
}

/** S3 sends object keys URL-encoded, with spaces as '+'. */
const decodeKey = (key: string) => decodeURIComponent(key.replace(/\+/g, ' '));

export async function handler(event: S3Event): Promise<{ loaded: string[] }> {
  const bucket = required('RAW_BUCKET');
  const keys = event.Records.filter((r) => r.s3.bucket.name === bucket).map((r) => decodeKey(r.s3.object.key));
  // The pool outlives one invocation, so a warm Lambda reuses its database connection.
  const db = Database.get(required('DATABASE_URL'));
  const store = S3ObjectStore.create({ bucket, region: required('AWS_REGION') });
  const loaded = await new LoadPrices(db, store).load(keys);
  console.log(JSON.stringify({ loaded }));
  return { loaded };
}
