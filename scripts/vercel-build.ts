// The build command on Vercel (vercel.json → `npm run vercel-build`). See
// docs/deploy.md.
//
//   1. Apply database migrations: production's, or a preview's own database.
//   2. Build the app.
//   3. Check that no secret reached the browser, this time with the
//      deployment's real secrets (CI only has made-up ones).
//
// If any step fails, the build fails and the current deployment stays live.
import { spawnSync } from "node:child_process";

import { migrationPlan } from "../src/lib/deploy";

/** Runs a command from node_modules/.bin, and stops the build if it fails. */
function run(command: string, args: string[], env = process.env) {
  const result = spawnSync(command, args, { stdio: "inherit", env });
  if (result.error) {
    console.error(`Couldn't run ${command}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const plan = migrationPlan(process.env);
if (!plan.ok) {
  console.error(plan.message);
  process.exit(1);
}

console.log(
  `Applying migrations to the ${plan.environment} database at ${plan.target}` +
    (plan.checksCertificate ? ", checking its TLS certificate" : ""),
);
run("prisma", ["migrate", "deploy"], {
  ...process.env,
  DATABASE_URL: plan.databaseUrl,
});
run("next", ["build"]);
run("tsx", ["scripts/check-client-bundle.ts"]);
