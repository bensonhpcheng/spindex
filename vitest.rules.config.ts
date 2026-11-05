import { defineConfig } from 'vitest/config'

// Firestore rules tests. These talk to the local emulator over the network, so
// they run in node (not jsdom), sequentially (shared emulator state), and with
// a longer timeout than a unit test needs.
export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/rules/**/*.test.ts'],
    testTimeout: 20_000,
    hookTimeout: 20_000,
    fileParallelism: false,
  },
})
