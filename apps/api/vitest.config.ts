import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    fileParallelism: false,
    env: {
      APP_ENV: "test",
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://quizzie:quizzie@127.0.0.1:5432/quizzie_test",
    },
  },
});
