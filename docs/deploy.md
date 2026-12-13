# Deploying Prompt Library

The app runs on [Vercel](https://vercel.com), with its database on [Neon](https://neon.com). Once it's set up:

- Merging to `main` deploys to production.
- Every pull request gets a preview deployment at its own address, with its own copy of the database.

This guide is for whoever sets it up. It takes about half an hour, and every step is done in Vercel's, Neon's or GitHub's own pages. For what to check before the team relies on the app (backups, error monitoring, a custom domain, AI spend limits), see [production.md](production.md).

## What the code already does

- **Builds.** [`vercel.json`](../vercel.json) makes Vercel run `npm run vercel-build` ([`scripts/vercel-build.ts`](../scripts/vercel-build.ts)). It applies database migrations, builds the app, then checks that no secret is in the files sent to browsers, this time with the deployment's real secrets. If any step fails, the deployment fails and the site keeps serving the last one that worked.
- **Keeps previews away from production data.** A preview build changes a database only once you've said previews have their own (step 4). Until then, preview builds stop with a message that says what to do.
- **Lets you sign in on previews.** Each preview signs in at its own address. Production uses `BETTER_AUTH_URL`.
- **Uses Node.js 22**, the same as CI, through `engines` in [`package.json`](../package.json).

## Before you start

You'll need:

- A [Vercel](https://vercel.com/signup) account, signed up with GitHub. The free Hobby plan works, but it has no team features and limits each request to 5 minutes. See [Vercel's plans](https://vercel.com/pricing).
- A [Neon](https://console.neon.tech/signup) account. The Free plan gives each project 1 GB of storage, 10 branches (production counts as one), and 6 hours of restore history.
- Access to this repository's settings on GitHub.

Secrets go only into Vercel's settings. Don't paste them into chat, issues, pull requests or files in the repository.

## 1. Create the Vercel project

1. In Vercel, choose **Add New → Project**, and import this repository.
2. Leave the framework as **Next.js**. Leave the build command as it is: `vercel.json` sets it.
3. Choose **Deploy**. This first build stops with "DATABASE_URL isn't set for production". That's expected, since the database comes next.
4. Note the production address Vercel gives the project, on the **Domains** page in the project's sidebar, such as `prompt-library.vercel.app`. The steps below call it _the production address_.
5. On the project's **Environment Variables** page, also in its sidebar, check that **Enable access to System Environment Variables**, at the bottom, is ticked. Previews need it to know their own address.
6. Under **Settings → Deployment Protection**, check that **Vercel Authentication** is on with **Standard Protection**. Then only members of your Vercel team can open previews. Production stays open to everyone, and the app's own sign-in protects it.

## 2. Connect the database

Use **Neon's own Vercel integration**, which links your Neon account to Vercel. It gives each preview deployment a database branch of its own, and deletes that branch once its git branch is merged or deleted.

Vercel's Marketplace also offers a **Vercel-managed** Neon integration, which creates a separate Neon organization billed through Vercel. Don't use it here, for two reasons:

- It gives previews the production database unless you tick the right box.
- It keeps each preview's branch until Vercel deletes the deployment, 6 months later by default. The Free plan allows only 10 branches.

The steps follow [Neon's guide](https://neon.com/docs/guides/neon-managed-vercel-integration).

1. In the [Neon console](https://console.neon.tech), create a project named `prompt-library`, unless you already have one:
   - **Postgres 17**, the version CI and local development use.
   - Region **AWS US East (N. Virginia)**, next to Vercel's default region for functions (Washington, D.C.). A database far from the functions makes every page slower.
2. In the Neon project, open **Integrations**. Choose **Add** under Vercel, then **Install from Vercel Marketplace**.
3. On Vercel's page, choose **Install**. In the "Install Neon" window, choose **Link Existing Neon Account**, then **Continue**. Don't choose **Create New Neon Account**: that's the Vercel-managed integration.
4. When Vercel asks which projects can use the integration, choose **Specific Projects** and pick this one.
5. Back in Neon, the **Integrate Neon** dialog asks:
   - **Vercel project**: this one.
   - **Neon project** and **Production branch**: `prompt-library` and its default branch, `production`. Leave the database and role as they are.
   - **Create a branch for your development environment**: off.
   - **Automatically delete obsolete Neon branches**: on.

   Choose **Connect**, then **Done**.

6. In Vercel, open the project's **Environment Variables** page. Check that `DATABASE_URL` and `DATABASE_URL_UNPOOLED` are listed for **Production** and **Development**, and not for Preview. Neon gives each preview deployment its own copies when it deploys. Leave all four as they are.

If a window asks for **Environments**, **Create database branch for deployment** and a **Custom Prefix**, you're in the Vercel-managed integration. Close it without choosing **Connect**, and start again from step 2. The two integrations can't both be connected to one Vercel project.

The Development copies point at the production database. Only `vercel env pull` and `vercel dev` use them, so don't run those for this project: `vercel env pull` would write the production address into your `.env.local`. Develop against the local database instead, as the [README](../README.md) describes.

To change these settings later, open **Integrations** in the Neon project and choose **Manage** under Vercel.

The app connects with `DATABASE_URL`, Neon's pooled address. Migrations use `DATABASE_URL_UNPOOLED`, the direct one, since they need a connection that stays open. With another database host, set `DATABASE_URL_UNPOOLED` to its direct address if `DATABASE_URL` is a pooled one.

Migrations run in Prisma's migration engine, not in the `pg` driver the app uses. That engine reads `sslmode=require` as "encrypt, but accept any certificate". So when the migration address says `sslmode=require` and doesn't set `sslaccept`, the build adds `sslaccept=strict`, and the engine checks the database's certificate and host name. The build log then says "checking its TLS certificate". Don't use `sslmode=verify-full` in these addresses: the migration engine doesn't know it, and falls back to `prefer`, which allows a connection without TLS.

Each preview's branch starts as a copy of the production data at that moment, so everyone who can open previews can read the prompts in it. Standard Protection limits that to your Vercel team.

## 3. Make the GitHub OAuth apps

On GitHub, go to **Settings → Developer settings → OAuth Apps** ([github.com/settings/developers](https://github.com/settings/developers)), and choose **New OAuth App**.

**For production** (needed):

- **Application name**: `Prompt Library`
- **Homepage URL**: the production address, such as `https://prompt-library.vercel.app`
- **Authorization callback URL**: the production address followed by `/api/auth/callback/github`
- **Enable Device Flow**: off

Choose **Register application**, then **Generate a new client secret**. GitHub shows the secret only once, so keep the page open for step 4.

**For previews** (optional, so you can sign in to previews):

- **Application name**: `Prompt Library (previews)`
- **Homepage URL**: the production address
- **Authorization callback URL**: `https://vercel.app/api/auth/callback/github`, with wildcard matching turned on for it, so it covers every `*.vercel.app` preview address

GitHub notes that wildcard matching is less safe. Here, GitHub would send a sign-in code to any `vercel.app` site that asks for one, but a code is useless without the app's client secret, which only your previews have. If GitHub won't accept this callback URL, or you'd rather not use it, skip the preview app: previews still deploy, but you can't sign in to them.

## 4. Set the environment variables

On the project's **Environment Variables** page, choose **Add Environment Variable**. For each variable:

- **Type**: **Secret** where the table says so, so no one can read the value back from the dashboard. **Config** for the rest.
- **Key**: type the name rather than pasting it. A pasted name can carry a hidden space, which Vercel rejects as an invalid character.
- **Environments**: only the ones the table gives a value for.

**Add new variable** puts several variables in one dialog, but they all get the same type and environments. So it takes four rounds: Production secrets, Production config, Preview secrets and Preview config.

For each new random value, run this on your computer. It copies a new value to the clipboard without showing it, so you can paste it straight into Vercel. Run it again for each variable, so no two share a value.

```bash
openssl rand -base64 32 | pbcopy
```

`pbcopy` is macOS only. Elsewhere, run `openssl rand -base64 32` and copy what it prints.

| Variable                 | Type   | Production                                                                                              | Preview                                                                       |
| ------------------------ | ------ | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `DATABASE_URL`           |        | Set by Neon (step 2)                                                                                    | Set by Neon for each preview. Don't add it                                    |
| `DATABASE_URL_UNPOOLED`  |        | Set by Neon (step 2)                                                                                    | Set by Neon for each preview. Don't add it                                    |
| `PREVIEW_DATABASE`       | Config | Leave it out                                                                                            | `separate`, which says previews have their own database                       |
| `BETTER_AUTH_SECRET`     | Secret | A new random value                                                                                      | Another new random value                                                      |
| `BETTER_AUTH_URL`        | Config | The production address, such as `https://prompt-library.vercel.app`, with no `/` at the end             | Leave it out: previews use their own address                                  |
| `GITHUB_CLIENT_ID`       | Config | From the production OAuth app                                                                           | From the preview OAuth app, or leave it out                                   |
| `GITHUB_CLIENT_SECRET`   | Secret | From the production OAuth app                                                                           | From the preview OAuth app, or leave it out                                   |
| `ANTHROPIC_API_KEY`      | Secret | A key from the Claude Console workspace for this app ([AI usage limits](production.md#ai-usage-limits)) | Leave it out to keep the AI features off in previews, or add a key of its own |
| `CRON_SECRET`            | Secret | A new random value. Vercel Cron uses it to empty the trash and sync Discover                            | Leave it out: cron jobs only run in production                                |
| `GITHUB_TOKEN`           | Secret | A [GitHub token](#a-token-for-discover) for Discover's daily sync. Without one it can fail              | Leave it out                                                                  |
| `ANTHROPIC_MODEL`        | Config | Optional. Defaults to `claude-opus-5-5`                                                                 | Optional                                                                      |
| `AI_DAILY_LIMIT`         | Config | Optional. AI requests per person per day. Defaults to 50                                                | Optional                                                                      |
| `NEXT_PUBLIC_SENTRY_DSN` | Config | Optional. Turns on [error monitoring](production.md#error-monitoring)                                   | Optional                                                                      |

Use new values here, not the ones in your `.env.local`. If the local GitHub client secret was ever shared, regenerate it too.

### A token for Discover

Discover's catalog is synced from GitHub once a day. Without a token, GitHub allows 60 requests an hour per IP address, and on Vercel that address is shared with other sites, so the limit is often used up already. A token gives the sync its own limit of 5,000. It only needs to read public repositories:

1. On GitHub, open **Settings → Developer settings → Personal access tokens → Fine-grained tokens**, and choose **Generate new token**.
2. Under **Repository access**, choose **Public repositories**. Leave every permission off.
3. Pick an expiry, generate it, and paste it into Vercel as `GITHUB_TOKEN`.

When the token expires or is revoked, the sync carries on without it and reports a warning: to Sentry if [monitoring](production.md#error-monitoring) is on, and in Vercel's logs. The same goes for a license file in a source that hasn't been reviewed yet, such as a new one or one that changed: its skills stay links until it's approved in `src/lib/catalog/sources.ts`, which says how. A source that fails to sync keeps what it had, and records why in the `CatalogSource` table's `lastError`. To run the sync now, open **Settings → Cron Jobs** in Vercel and choose **Run** next to `/api/cron/sync-catalog`.

Vercel applies variables only to new deployments, so redeploy after changing any.

## 5. Deploy production and sign in

1. In Vercel, open **Deployments**, choose the latest one's **⋯** menu, and choose **Redeploy**.
2. Open the build's log. It should show, in order:
   - "Applying migrations to the production database at ep-…", then each migration
   - the build
   - "No secrets in the … files sent to browsers"
3. Open the production address, and sign in with GitHub. Your library starts with the default categories.
4. Check the security headers, as in [production.md](production.md#security-headers-and-keys).

From now on, every merge to `main` deploys production.

## 6. Check a preview

1. Open a pull request. Vercel adds a comment with a link to its preview.
2. In the preview's build log, "Applying migrations to the preview database at ep-…" should name a different address from production's. In Neon, the project's **Branches** page shows a `preview/…` branch for the pull request.
3. If you made the preview OAuth app, open the preview and sign in.

## How deploys work

**Migrations run before the build.** If a migration fails, nothing is deployed. If the build fails after the migrations ran, the database is already changed while the previous deployment keeps serving. So write each migration so the version that's live still works with it. For example, add a column in one deploy, and remove the old one in a later deploy.

**Rolling back.** Vercel's **Instant Rollback**, on a deployment's **⋯** menu, puts a previous deployment back. It doesn't undo migrations.

**Time limit.** Vercel stops each request after 5 minutes, on Hobby and by default on Pro. A test run whose answer takes longer stops with "The answer stopped unexpectedly". On Pro you can raise the limit to 800 seconds, under **Settings → Functions**.

**Node.js.** Vercel uses Node.js 22, as `engines` in `package.json` says. Node.js 22 reaches end of life in April 2027. When you move to a newer version, change `engines`, [`.nvmrc`](../.nvmrc) and CI together.

## If something goes wrong

| What you see                                                                                | What to do                                                                                                                        |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| A preview build says "Stopped before changing any database"                                 | Check that Neon's own integration is connected (step 2), then set `PREVIEW_DATABASE` to `separate` for Preview (step 4)           |
| "DATABASE_URL isn't set for production"                                                     | Check that `DATABASE_URL` is listed for Production (step 2, item 6), then redeploy                                                |
| "DATABASE_URL isn't set for this preview"                                                   | Neon didn't make a branch for this preview. Check that Neon's own integration is connected, not the Vercel-managed one (step 2)   |
| A window asks for Environments, "Create database branch for deployment" and a Custom Prefix | That's the Vercel-managed integration. Close it without connecting, and connect from Neon instead (step 2)                        |
| Vercel says a variable's name has invalid characters, though it looks right                 | The name has a hidden space or other character from pasting. Clear the **Key** field and type the name                            |
| GitHub says "The redirect_uri is not associated with this application"                      | The OAuth app's callback URL doesn't match the address you signed in on. Check it against step 3                                  |
| Sign-in fails on `….vercel.app`, while the custom domain works                              | `BETTER_AUTH_URL` is the custom domain. On the project's **Domains** page, redirect the `vercel.app` address to the custom domain |
| The build ends with "Secrets could reach the browser", naming a variable                    | That secret's value is in a file browsers download. Find where the code uses it, and keep it on the server                        |
| The browser console on a preview shows Content Security Policy errors from `vercel.live`    | That's the Vercel Toolbar. Turn it off for the project, under **Settings → General → Vercel Toolbar**                             |
