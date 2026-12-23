/** An environment variable the function cannot run without (Terraform sets them all). */
export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set.`);
  return value;
}
