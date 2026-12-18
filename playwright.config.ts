import { defineConfig, devices } from '@playwright/test';

const WEB = 'http://127.0.0.1:4311';

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  fullyParallel: false,
  reporter: 'list',
  use: { baseURL: WEB, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node e2e/mock-api.mjs', url: 'http://127.0.0.1:4317/healthz', reuseExistingServer: false },
    {
      // Exige `yarn build` antes (o verificar --full faz). Usa a build de produção por causa da CSP.
      command: 'yarn start',
      url: `${WEB}/login`,
      reuseExistingServer: false,
      env: { API_BASE_URL: 'http://127.0.0.1:4317' }, // produção: cookie __Host-evo_session com Secure (o Chromium aceita em 127.0.0.1)
    },
  ],
});
