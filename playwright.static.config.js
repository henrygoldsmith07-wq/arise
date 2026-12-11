import { defineConfig, devices } from '@playwright/test';

// Local helper (not CI): run UI-only specs against the PRODUCTION build via
// vite preview, the same shape as playwright.pwa.config.js but without the
// pwa.spec.js testMatch pin. The default config uses the dev server, which
// is slow to boot on this machine; specs that import /src modules in the
// page (dev-server only) cannot run here. Build dist/ first.
export default defineConfig({
  testDir: './e2e',
  testMatch: ['strong-import.spec.js', 'design-ascent.spec.js'],
  fullyParallel: false,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4188',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'npx vite preview --port 4188 --strictPort --host 127.0.0.1',
    url: 'http://127.0.0.1:4188',
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
