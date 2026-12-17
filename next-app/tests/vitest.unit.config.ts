/**
 * VITEST CONFIG: UNIT TESTS  (run with `npm run test:unit`)
 * ---------------------------------------------------------
 * Runs everything in tests/unit (black-box, white-box and gray-box).
 * Unit tests never touch a database or the network: Prisma, cookies and
 * Google are replaced with fakes inside each test file.
 *
 * As an extra safety net, DATABASE_URL is set to an address where nothing
 * listens, so an accidental real database call fails at once instead of
 * reaching any real database.
 */
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const nextAppRoot = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig({
  root: nextAppRoot,
  resolve: {
    // Same "@/..." import alias the app uses (see tsconfig.json).
    alias: [{ find: /^@\//, replacement: `${nextAppRoot}/` }],
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
    env: {
      SESSION_SECRET: "unit-test-session-secret-at-least-24-chars",
      DATABASE_URL: "postgresql://unit-tests-never-connect@127.0.0.1:1/none",
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
    },
  },
});
