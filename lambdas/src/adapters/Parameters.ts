// Parameters — Adapter over SSM Parameter Store, the one place these Lambdas touch the SSM SDK (S3 goes
// through the server's ObjectStore). Only fetch-prices uses it: it runs outside the VPC, so it can reach
// SSM; load-prices runs inside the VPC, which has no route to SSM without a paid interface endpoint.
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';

/** What Terraform stores until someone puts the real value in (see infra/README.md). */
export const PLACEHOLDER = 'change-me';

export class Parameters {
  constructor(private readonly ssm = new SSMClient({})) {}

  /** The decrypted value. Refuses the placeholder, with the command that sets the real one. */
  async secret(name: string): Promise<string> {
    const out = await this.ssm.send(new GetParameterCommand({ Name: name, WithDecryption: true }));
    const value = out.Parameter?.Value ?? '';
    if (!value || value === PLACEHOLDER) {
      throw new Error(`${name} is not set. Run: aws ssm put-parameter --name ${name} --type SecureString --overwrite --value <value>`);
    }
    return value;
  }
}
