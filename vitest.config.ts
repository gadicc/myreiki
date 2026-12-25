import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { transformLingui } from "./tests/linguiTransform";

export default defineConfig({
  plugins: [
    {
      name: "lingui-test-macros",
      enforce: "pre",
      async transform(code, id) {
        if (/\.[jt]sx?$/.test(id) && !id.includes("node_modules")) {
          return transformLingui(code, id);
        }
      },
    },
  ],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    maxWorkers: 4,
    // Keep the comparison runner within the checked installer’s cache directory.
    fsModuleCachePath: fileURLToPath(
      new URL("./node_modules/.cache/vitest", import.meta.url),
    ),
    environment: "node",
  },
});
