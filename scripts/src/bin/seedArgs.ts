// Command-line options shared by npm run seed and npm run reset: --seed <whole number> and --size full|test.
import { DEFAULT_SEED, SAMPLE_ACCOUNTS, SAMPLE_PASSWORD, SampleDataGenerator } from '../seed/SampleDataGenerator';
import { SizeProfile, type SampleCounts } from '../seed/SizeProfile';

export function generatorFromArgs(argv = process.argv.slice(2)): SampleDataGenerator {
  const value = (flag: string): string | undefined => {
    const i = argv.indexOf(flag);
    if (i < 0) return undefined;
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) throw new Error(`${flag} needs a value.`);
    return v;
  };
  const seedText = value('--seed') ?? String(DEFAULT_SEED);
  if (!/^\d{1,9}$/.test(seedText)) throw new Error(`--seed must be a whole number, not "${seedText}".`);
  const profile = SizeProfile.named(value('--size') ?? 'full');
  return new SampleDataGenerator(profile, Number(seedText));
}

export function report(generator: SampleDataGenerator, counts: SampleCounts): void {
  console.log(`  size ${generator.profile.name}, seed ${generator.seed}`);
  for (const [name, n] of Object.entries(counts)) console.log(`  ${n.toLocaleString('en-US').padStart(7)} ${name}`);
  console.log('  Log in as:');
  for (const a of SAMPLE_ACCOUNTS) console.log(`    ${a.email} / ${a.password}`);
  console.log(`    any other sample user (…@example.com) / ${SAMPLE_PASSWORD}`);
}
