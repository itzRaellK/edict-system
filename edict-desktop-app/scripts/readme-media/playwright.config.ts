import {defineConfig} from '@playwright/test';

/** README media only: not part of npm test. */
export default defineConfig({
  testDir: '.',
  testMatch: 'capture.spec.ts',
  timeout: 180_000,
  expect: {timeout: 15_000},
  workers: 1,
  reporter: 'list',
  outputDir: '../../.cache/readme-results',
});
