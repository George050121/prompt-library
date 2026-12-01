// Checks that no secret reached the browser: run it after `npm run build`,
// with the same environment the build had (CI runs it after every build).
//
//   npm run check:bundle
//
// It reads every file the app sends to browsers, the scripts and styles in
// .next/static and the prerendered pages in .next/server/app, and looks for
// the values of secret environment variables and for anything shaped like a
// Claude API key or a GitHub token. It names what it finds, never the value.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { config as loadEnv } from "dotenv";

import {
  findSecrets,
  publicSecretNames,
  secretsIn,
} from "../src/lib/secret-scan";

// The same env files Next.js reads. Real env vars (as in CI) win.
loadEnv({ path: [".env.local", ".env"], quiet: true });

const BUILD = ".next";

/** Prerendered pages and their data, which the server sends as they are. */
const PRERENDERED = /\.(html|rsc|body|meta)$/;

async function filesIn(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));
}

async function main() {
  const problems: string[] = [];

  for (const name of publicSecretNames(process.env)) {
    problems.push(
      `${name} is a NEXT_PUBLIC_ variable, so its value is built into the ` +
        `browser's code. Rename it without NEXT_PUBLIC_ and read it on the server.`,
    );
  }

  let files: string[];
  try {
    files = [
      ...(await filesIn(path.join(BUILD, "static"))),
      ...(await filesIn(path.join(BUILD, "server", "app"))).filter((file) =>
        PRERENDERED.test(file),
      ),
    ];
  } catch {
    console.error(`No build found in ${BUILD}/. Run \`npm run build\` first.`);
    process.exit(1);
  }

  const secrets = secretsIn(process.env);
  for (const file of files) {
    const found = findSecrets(await readFile(file, "utf8"), secrets);
    for (const what of found) problems.push(`${file} contains ${what}.`);
  }

  if (problems.length > 0) {
    console.error("Secrets could reach the browser:");
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(
    `No secrets in the ${files.length} files sent to browsers ` +
      `(checked for ${secrets.length} secret values and known key shapes).`,
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
