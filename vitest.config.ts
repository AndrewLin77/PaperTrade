import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts', 'tests/scripts/**/*.spec.ts'],
    // The integration and seed tests reset the same TEST database, so files run one at a time.
    fileParallelism: false,
  },
});
