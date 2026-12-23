// Before 1.5, "bun lint --no-script" can recursively run the lint script.
import pkg from "../package.json" with { type: "json" };
if (`bun@${process.versions.bun}` !== pkg.packageManager) {
  throw new Error(`Use ${pkg.packageManager} for this checkout.`);
}
