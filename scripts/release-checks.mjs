import { appendFileSync } from "node:fs";
import {
  checkVercelReleaseStep,
  createGithubActionsOidcFetch,
} from "@gadicc/loom/release";
import { checkOidcReadiness, target } from "./production-release.mjs";

const mode = process.argv[2];
try {
  if (
    process.env.VERCEL_ORG_ID !== target.orgId ||
    process.env.VERCEL_PROJECT_ID !== target.projectId
  )
    throw new Error("MyReiki project mismatch");
  const { id, origin } = await checkVercelReleaseStep({
    mode,
    env: process.env,
    projectName: "myreiki",
    aliases: ["www.myreiki.app"],
    protection: {
      audience: "https://github.com/gadicc",
      deniedAudience:
        "https://vercel.com/gadicc/myreiki/production-release/denied",
      path: "/api/ready",
      writeWorkflowCommand: console.log,
    },
    sourceKey: "myreikiSourceSha",
    smoke: (get) => checkOidcReadiness(target.publicOrigin, get),
  });
  // Confirm access before mutating the database. Full readiness follows migration.
  if (mode === "staged") {
    const response = await createGithubActionsOidcFetch({
      origin,
      audience: "https://github.com/gadicc",
      env: process.env,
      writeWorkflowCommand: console.log,
    })("/");
    await response.body?.cancel();
    if (
      response.status !== 200 ||
      !response.headers.get("content-type")?.includes("text/html")
    )
      throw new Error("Staged access denied");
  }
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    "id=" + id + "\norigin=" + origin + "\n",
  );
} catch (error) {
  // Raw transport errors may contain credentials. Only forward known diagnostics.
  if (
    error instanceof Error &&
    /^(Staged access denied|Vercel (aliases|deployments|projects) lookup failed \(\d{3}\)|Unexpected (public alias|production deployment)|Vercel (project|deployment) mismatch|Expected Vercel SSO denial|Trusted Sources identity denied|Staged deployment ID changed)$/.test(
      error.message,
    )
  )
    console.error(error.message);
  console.error(
    "Release verification failed. Inspect provider access, artifact identity and readiness.",
  );
  process.exitCode = 1;
}
