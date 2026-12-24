// 브라우저 테스트 — 화면에서만 확인되는 동작을, 배포되는 것과 같은 빌드 결과를 브라우저로 열어 확인한다.
// npm run test:browser (Chromium. 처음 한 번은 npx playwright install chromium)
// 다른 브라우저는 npm run test:browser -- --browser firefox, webkit(Safari의 엔진), all
import { defineConfig } from 'playwright/test';

const PORT = 4199;
// 배포된 사이트를 확인할 때: APP_URL=https://… npm run test:browser
const appUrl = process.env.APP_URL;

export default defineConfig({
  testDir: 'tests/browser',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: appUrl ?? `http://localhost:${PORT}`,
  },
  // 늘 새로 빌드한다 — 예전 빌드를 시험하는 일이 없게
  webServer: appUrl
    ? undefined
    : {
        command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
        url: `http://localhost:${PORT}`,
        reuseExistingServer: false,
      },
});
