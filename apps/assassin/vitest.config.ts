import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const src = (path: string) => fileURLToPath(new URL(`./src/${path}`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@features": src("features"),
      "@libs": src("libs"),
      "@generated": src("generated"),
      "@": src(""),
    },
  },
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    globalSetup: ["./tests/setup/database.ts"],
    setupFiles: ["./tests/setup/env.ts"],
    // 모든 파일이 DB 하나를 공유하고 테스트마다 비우므로 파일을 순서대로 실행한다.
    fileParallelism: false,
  },
});
