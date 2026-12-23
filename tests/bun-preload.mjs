import { relative, sep } from "node:path";
import { plugin } from "bun";
import { transformLingui } from "./linguiTransform.ts";

// Bun does not run Vite plugins. Scope reads to app and test modules.
plugin({
  name: "lingui-test-macros",
  setup(build) {
    build.onLoad({ filter: /\.[jt]sx?$/ }, async ({ path }) => {
      const parts = relative(process.cwd(), path).split(sep);
      if (
        !["src", "tests"].includes(parts[0]) ||
        parts.includes("node_modules")
      )
        return;
      const contents = await transformLingui(await Bun.file(path).text(), path);
      if (contents) return { contents, loader: path.split(".").at(-1) };
    });
  },
});
