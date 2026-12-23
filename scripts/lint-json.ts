// Bun 1.5 lint skips JSON. Preserve Biome's duplicate-key check, including
// commented tsconfig files and release configuration under .github.
import ts from "typescript";
import { ignorePatterns } from "../.oxlintrc.json";

const files = ts.sys.readDirectory(
  ".",
  [".json", ".jsonc"],
  [
    ...ignorePatterns,
    "output/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
  ],
  ["**/*", ".github/**/*", ".vscode/**/*", ".*.json", ".*.jsonc"],
);
for (const file of files) {
  const source = ts.parseJsonText(file, ts.sys.readFile(file)!);
  function visit(node: ts.Node) {
    if (ts.isObjectLiteralExpression(node)) {
      const keys = new Set<string>();
      for (const property of node.properties) {
        if (
          !ts.isPropertyAssignment(property) ||
          !ts.isStringLiteral(property.name)
        )
          continue;
        const key = property.name.text;
        if (keys.has(key)) {
          const { line, character } = source.getLineAndCharacterOfPosition(
            property.name.getStart(source),
          );
          console.error(
            `${file}:${line + 1}:${character + 1}: Duplicate JSON key ${JSON.stringify(key)}`,
          );
          process.exitCode = 1;
        }
        keys.add(key);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
