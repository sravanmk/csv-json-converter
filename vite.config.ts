import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/csv-json-converter/',
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
