/** Keep the Vitest comparison and Bun preload on the same macro transform. */
export async function transformLingui(code: string, filename: string) {
  if (!code.includes("/macro")) return;
  const { transformAsync } = await import("@babel/core");
  const result = await transformAsync(code, {
    filename,
    configFile: false,
    babelrc: false,
    parserOpts: { plugins: ["typescript", "jsx"] },
    plugins: ["@lingui/babel-plugin-lingui-macro"],
    sourceMaps: "inline",
  });
  if (!result?.code) throw new Error(`Lingui transform failed for ${filename}`);
  return result.code;
}
