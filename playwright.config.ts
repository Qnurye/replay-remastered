import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.MOTION_BASE_URL ?? 'http://127.0.0.1:4391';

export default defineConfig({
  testDir: './tests/motion',
  workers: 1,
  timeout: 90_000,
  forbidOnly: true,
  reporter: 'list',
  use: {
    ...devices['iPhone 14'],
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    baseURL,
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
    actionTimeout: 8_000,
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', launchOptions: { args: ['--enable-unsafe-swiftshader'] } } },
    { name: 'webkit', use: { browserName: 'webkit', deviceScaleFactor: process.platform === 'linux' ? 1 : 2 } },
  ],
  webServer: process.env.MOTION_BASE_URL ? undefined : {
    command: 'pnpm exec vite preview --host 127.0.0.1 --port 4391 --strictPort',
    url: baseURL,
  },
});
