import { defineConfig } from '@playwright/test'

// 4173 is Vite's default preview port, so use another one that `npm run preview` won't be holding
const url = 'http://127.0.0.1:4183'

export default defineConfig({
  testDir: './browser-tests',
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    baseURL: url,
    // The Chrome already on the Mac and on GitHub's runner, so no browser is downloaded
    channel: 'chrome',
  },
  webServer: {
    // Always build first, so an old dist/ is never tested
    command: 'npx vite build && npx vite preview --host 127.0.0.1 --port 4183 --strictPort',
    url,
    // A server already on this port may belong to another checkout
    reuseExistingServer: false,
  },
})
