// fetch-prices Lambda: run by EventBridge Scheduler every weekday evening (New York time). Outside the VPC,
// so it can reach Massive and SSM; it saves each new day's bars to the raw bucket, and that file starts
// load-prices. Environment: RAW_BUCKET, MASSIVE_API_KEY_PARAMETER (and AWS_REGION, set by Lambda).
import { MassiveClient } from '@papertrade/scripts/clients/MassiveClient';
import { S3ObjectStore } from '@papertrade/server/adapters/ObjectStore';
import { Parameters } from '../adapters/Parameters';
import { FetchPrices, type FetchPricesResult } from '../FetchPrices';
import { required } from './env';

const parameters = new Parameters();

export async function handler(): Promise<FetchPricesResult> {
  const apiKey = await parameters.secret(required('MASSIVE_API_KEY_PARAMETER'));
  const store = S3ObjectStore.create({ bucket: required('RAW_BUCKET'), region: required('AWS_REGION') });
  const result = await new FetchPrices(new MassiveClient(apiKey), store).run();
  console.log(JSON.stringify(result));
  return result;
}
