import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { lstat, readdir, readFile, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const lifecycleNames = ["preinstall", "install", "postinstall"];
const cacheDirectories = new Set([".vite", ".vite-temp", ".cache"]);

function inside(root, path) {
  const rel = relative(root, path);
  return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

async function manifest(path) {
  const data = JSON.parse(await readFile(path, "utf8"));
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new Error("Invalid installed package manifest");
  return data;
}

async function exists(path) {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

async function packageEntries(modules, root = false) {
  if (
    !(await lstat(modules)).isDirectory() ||
    (await realpath(modules)) !== modules
  )
    throw new Error("Expected a real node_modules directory");
  const result = [];
  for (const entry of await readdir(modules, { withFileTypes: true })) {
    if (
      entry.name === ".bin" ||
      (root && (entry.name === ".bun" || cacheDirectories.has(entry.name)))
    )
      continue;
    const path = join(modules, entry.name);
    if (entry.name.startsWith("@") && entry.isDirectory()) {
      for (const child of await readdir(path, { withFileTypes: true })) {
        if (!child.isDirectory() && !child.isSymbolicLink())
          throw new Error("Invalid scoped dependency entry");
        result.push({
          name: `${entry.name}/${child.name}`,
          path: join(path, child.name),
          link: child.isSymbolicLink(),
        });
      }
    } else {
      if (!entry.isDirectory() && !entry.isSymbolicLink())
        throw new Error("Invalid dependency entry");
      result.push({ name: entry.name, path, link: entry.isSymbolicLink() });
    }
  }
  return result;
}

/** Inspect every physical package in Bun 1.5.0's project-local isolated store. */
export async function inspectInstallPolicy(project) {
  const root = await realpath(project);
  const app = await manifest(join(root, "package.json"));
  if (app.packageManager !== "bun@1.5.0")
    throw new Error("Install policy requires the reviewed Bun 1.5.0 profile");
  if (
    !Array.isArray(app.trustedDependencies) ||
    app.trustedDependencies.some((name) => typeof name !== "string" || !name) ||
    new Set(app.trustedDependencies).size !== app.trustedDependencies.length
  )
    throw new Error("Declare an explicit, unique trustedDependencies list");
  const trusted = new Set(app.trustedDependencies);
  const store = join(root, "node_modules", ".bun");
  if (!(await lstat(store)).isDirectory() || (await realpath(store)) !== store)
    throw new Error("Expected a real project-local Bun isolated store");
  const packages = [];
  const ownedPaths = new Map();
  const moduleDirectories = [];
  const moduleOwners = new Map();
  const ownedScripts = new Map();
  for (const container of await readdir(store, { withFileTypes: true })) {
    if (container.name === "node_modules") continue;
    if (!container.isDirectory())
      throw new Error(
        `Unexpected isolated-store entry; use a fresh install: ${JSON.stringify(container.name)}`,
      );
    const modules = join(store, container.name, "node_modules");
    moduleDirectories.push(modules);
    const entries = await packageEntries(modules);
    const owned = entries.filter((entry) => !entry.link);
    if (owned.length !== 1)
      throw new Error(
        `Expected one physical package per isolated container: ${JSON.stringify(container.name)}`,
      );
    const { path, name } = owned[0];
    if (!inside(store, await realpath(path)))
      throw new Error("Installed package escapes the isolated store");
    const packageManifest = join(path, "package.json");
    if (!(await lstat(packageManifest)).isFile())
      throw new Error("Expected a regular installed package manifest");
    const data = await manifest(packageManifest);
    if (
      typeof data.name !== "string" ||
      typeof data.version !== "string" ||
      !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(
        data.version,
      )
    )
      throw new Error(
        `Installed package is missing its identity: ${JSON.stringify(container.name)}`,
      );
    if (
      data.name !== name ||
      !container.name.startsWith(`${name.replace("/", "+")}@`)
    )
      throw new Error(
        `Installed identity does not match its package path: ${JSON.stringify(container.name)}`,
      );
    const selector = container.name.slice(`${name.replace("/", "+")}@`.length);
    const localLoom =
      name === "@gadicc/loom" &&
      selector.startsWith("file+") &&
      !trusted.has(name);
    const peerVariant =
      selector.startsWith(`${data.version}+`) &&
      /^[a-f0-9]{16}$/.test(selector.slice(data.version.length + 1));
    if (!localLoom && selector !== data.version && !peerVariant)
      throw new Error(
        `Installed version does not match its package container: ${JSON.stringify(container.name)}`,
      );
    if (await exists(join(path, "node_modules")))
      throw new Error(
        `Nested bundled node_modules require separate policy review: ${JSON.stringify(container.name)}`,
      );
    ownedPaths.set(path, data.name);
    if (
      data.scripts !== undefined &&
      (!data.scripts ||
        typeof data.scripts !== "object" ||
        Array.isArray(data.scripts))
    )
      throw new Error(
        `Invalid installed lifecycle script map: ${JSON.stringify(container.name)}`,
      );
    const names = localLoom
      ? [...lifecycleNames, "preprepare", "prepare", "postprepare"]
      : lifecycleNames;
    const scripts = names.filter((key) => {
      const command = data.scripts?.[key];
      if (command !== undefined && typeof command !== "string")
        throw new Error(
          `Invalid installed lifecycle script: ${JSON.stringify(container.name)}`,
        );
      return Boolean(command?.trim());
    });
    try {
      await lstat(join(path, "binding.gyp"));
      // Native packages can receive an implicit node-gyp install command.
      scripts.push("binding.gyp");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    if (localLoom && scripts.length)
      throw new Error(
        "Local Loom must remain free of dependency lifecycle scripts",
      );
    moduleOwners.set(modules, data);
    ownedScripts.set(path, scripts);
    packages.push({ name: data.name, version: data.version, scripts });
  }
  if (!packages.length)
    throw new Error("Empty isolated store is not an install proof");
  // Bun 1.5.0 omits this shared-link directory when no shared links are needed.
  // Existing directories still receive the same physical/link validation below.
  if (await exists(join(store, "node_modules")))
    moduleDirectories.push(join(store, "node_modules"));
  moduleDirectories.push(join(root, "node_modules"));
  const validatedAliases = new Set();
  const sharedAliases = [];
  for (const modules of moduleDirectories) {
    const isRoot = modules === join(root, "node_modules");
    for (const entry of await packageEntries(modules, isRoot)) {
      if (!entry.link) {
        if (ownedPaths.get(entry.path) !== entry.name)
          throw new Error(
            `Unexpected physical package outside an audited container: ${JSON.stringify(relative(root, entry.path))}`,
          );
        continue;
      }
      const target = await realpath(entry.path);
      const targetName = ownedPaths.get(target);
      if (!targetName)
        throw new Error(
          `Dependency link escapes or aliases an unaudited package: ${JSON.stringify(relative(root, entry.path))}`,
        );
      if (targetName !== entry.name) {
        const owner = moduleOwners.get(modules) ?? (isRoot ? app : undefined);
        if (!owner) {
          // 1.5.0 can hoist an alias into the shared-link directory. It must
          // duplicate an independently validated owner link to this exact target.
          if (ownedScripts.get(target).length)
            throw new Error(
              `Shared alias target needs lifecycle review: ${JSON.stringify(relative(root, entry.path))}`,
            );
          sharedAliases.push(`${entry.name}\0${target}`);
          continue;
        }
        const spec =
          owner.dependencies?.[entry.name] ??
          (isRoot ? owner.devDependencies?.[entry.name] : undefined) ??
          owner.optionalDependencies?.[entry.name] ??
          owner.peerDependencies?.[entry.name];
        const alias =
          typeof spec === "string"
            ? /^npm:((?:@[^/]+\/)?[^@]+)@/.exec(spec)?.[1]
            : null;
        if (alias !== targetName || ownedScripts.get(target).length)
          throw new Error(
            "Dependency alias is undeclared or needs lifecycle review",
          );
        validatedAliases.add(`${entry.name}\0${target}`);
      }
    }
    const bins = join(modules, ".bin");
    if (await exists(bins)) {
      for (const bin of await readdir(bins)) {
        if (!inside(store, await realpath(join(bins, bin))))
          throw new Error("Executable link escapes the isolated store");
      }
    }
  }
  if (sharedAliases.some((alias) => !validatedAliases.has(alias)))
    throw new Error("Shared alias has no validated declaring owner/target");
  for (const name of Object.keys({
    ...app.dependencies,
    ...app.devDependencies,
  })) {
    const target = await realpath(join(root, "node_modules", name));
    // The root-entry pass already validated declared aliases and identities.
    if (!ownedPaths.has(target))
      throw new Error("Required direct dependency is missing or unaudited");
  }
  const lifecyclePackages = packages.filter((entry) => entry.scripts.length);
  return {
    checkedPackages: packages.length,
    lifecyclePackages,
    unreviewed: lifecyclePackages.filter((entry) => !trusted.has(entry.name)),
  };
}

if (
  process.argv[1] &&
  existsSync(process.argv[1]) &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
  try {
    const preflight =
      process.argv.length === 3 && process.argv[2] === "--preflight";
    if (process.argv.length !== 2 && !preflight)
      throw new Error("Install policy accepts only --preflight");
    const bunVersion = execFileSync("bun", ["--no-env-file", "--version"], {
      encoding: "utf8",
      timeout: 5000,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
    if (bunVersion !== "1.5.0")
      throw new Error("Use the pinned Bun 1.5.0 installer");
    if (preflight) {
      const app = await manifest(join(process.cwd(), "package.json"));
      if (app.packageManager !== "bun@1.5.0")
        throw new Error(
          "Install policy requires the reviewed Bun 1.5.0 profile",
        );
      console.log("Pinned Bun 1.5.0 preflight passed");
    } else {
      const result = await inspectInstallPolicy(process.cwd());
      console.log(JSON.stringify(result, null, 2));
      if (result.unreviewed.length)
        throw new Error(
          "Unreviewed dependency build scripts; review trustedDependencies before continuing",
        );
    }
  } catch (error) {
    console.error(`Install policy failed: ${error.message}`);
    process.exitCode = 1;
  }
}
