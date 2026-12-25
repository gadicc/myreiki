import { appendFileSync } from "node:fs";
import { writeVercelCliToken } from "@gadicc/loom/release";

const audience = "https://vercel.com/gadicc/myreiki/production-release";
try {
  await writeVercelCliToken({
    env: process.env,
    policyId: process.env.VERCEL_CLI_POLICY_ID,
    audience,
    minimumLifetimeSeconds: 540,
    deniedAudience:
      process.argv[2] === "acceptance" ? audience + "/denied" : undefined,
    writeWorkflowCommand: console.log,
    appendOutput: (line) => appendFileSync(process.env.GITHUB_OUTPUT, line),
  });
} catch (error) {
  if (
    error instanceof Error &&
    /^(Vercel CLI exchange refused \(\d{3}\)|Invalid Vercel CLI (credential response|identity configuration)|Expected Vercel CLI wrong-audience denial)$/.test(
      error.message,
    )
  )
    console.error(error.message);
  console.error(
    "Vercel release identity exchange failed. Check the reviewed policy and job claims.",
  );
  process.exitCode = 1;
}
