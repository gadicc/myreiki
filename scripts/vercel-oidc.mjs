import { appendFileSync } from "node:fs";
import { writeVercelCliToken } from "@gadicc/loom/release";

const audience = "https://vercel.com/gadicc/myreiki/production-release";
try {
  await writeVercelCliToken({
    env: process.env,
    // Report only known protocol categories. Never log provider text or tokens.
    async fetch(input, init) {
      const response = await fetch(input, init);
      if (String(input) === "https://api.vercel.com/login/oauth/token") {
        const data = await response
          .clone()
          .json()
          .catch(() => null);
        const code = data?.error?.code ?? data?.error;
        const reason =
          data?.error_description ?? data?.error?.message ?? data?.message;
        const known = [
          "invalid_request",
          "invalid_grant",
          "unauthorized_client",
          "access_denied",
          "invalid_target",
          "forbidden",
          "invalid_token",
          "unauthorized",
          "not_authorized",
          "invalid_client",
        ];
        console.log(
          "CLI exchange",
          response.status,
          known.includes(code) ? code : "other",
          "policy denial",
          reason === "Not authorized.",
          "credential present",
          !!data?.access_token,
          "lifetime type",
          typeof data?.expires_in,
        );
      }
      return response;
    },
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
