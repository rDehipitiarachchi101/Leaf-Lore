import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Send /api calls to Spring Boot so the browser sees one origin (no CORS setup needed in dev)
    proxy: { '/api': 'http://localhost:8080' },
  },
  test: {
    // browser-tests/ belongs to Playwright (npm run test:browser)
    include: ['src/**/*.test.{ts,tsx}'],
    // Plain Node by default; files that need a DOM opt in with a @vitest-environment jsdom comment.
    environment: 'node',
    // Give tests the real stylesheet (tapStyles.test.ts reads it); Vitest hands out empty CSS otherwise
    css: true,
    // Undo spies and stubbed globals after every test so one test can't leak into the next.
    restoreMocks: true,
    unstubGlobals: true,
  },
})
