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
4. Note the production address Vercel gives the project, under **Settings → Domains**, such as `prompt-library.vercel.app`. The steps below call it _the production address_.
5. Under **Settings → Environment Variables**, check that **Automatically expose System Environment Variables** is on. Previews need it to know their own address.
6. Under **Settings → Deployment Protection**, check that **Vercel Authentication** is on with **Standard Protection**. Then only members of your Vercel team can open previews. Production stays open to everyone, and the app's own sign-in protects it.

## 2. Create the database

Use **Neon's own Vercel integration**, the one installed from Neon, rather than creating a database from Vercel's Storage tab. Neon's integration gives previews no database until you turn on a branch for each preview. It also deletes a preview's branch once its git branch is merged or deleted, which keeps you under the Free plan's 10 branches.

1. In the [Neon console](https://console.neon.tech), create a project named `prompt-library`:
   - **Postgres 17**, the version CI and local development use.
   - Region **AWS US East (N. Virginia)**, next to Vercel's default region for functions (Washington, D.C.). A database far from the functions makes every page slower.
2. Connect it to the Vercel project with Neon's integration, following [Neon's guide](https://neon.com/docs/guides/neon-managed-vercel-integration). When it asks:
   - **Environments**: leave **Production** on, and turn **Development** off. With Development on, `vercel env pull` would copy the production database's address to your computer.
   - **Create a database branch for deployment**: turn on **Preview**, not Production. Each preview then gets a branch of its own.
   - **Automatically delete obsolete Neon branches**: on.
3. Back in Vercel, under **Settings → Environment Variables**, check that `DATABASE_URL` and `DATABASE_URL_UNPOOLED` are there for **Production** only. If they're listed for Preview too, delete the Preview copies: those point at production, and Neon gives each preview its own when it deploys.

The app connects with `DATABASE_URL`, Neon's pooled address. Migrations use `DATABASE_URL_UNPOOLED`, the direct one, since they need a connection that stays open. With another database host, set `DATABASE_URL_UNPOOLED` to its direct address if `DATABASE_URL` is a pooled one.

Each preview's branch starts as a copy of the production data at that moment, so everyone who can open previews can read the prompts in it. Standard Protection limits that to your Vercel team.

## 3. Make the GitHub OAuth apps

On GitHub, go to **Settings → Developer settings → OAuth Apps → New OAuth App**.

**For production** (needed):

- **Application name**: `Prompt Library`
- **Homepage URL**: the production address, such as `https://prompt-library.vercel.app`
- **Authorization callback URL**: the production address followed by `/api/auth/callback/github`

Create it, then generate a client secret. Keep the page open for step 4.

**For previews** (optional, so you can sign in to previews):

- **Application name**: `Prompt Library (previews)`
- **Homepage URL**: the production address
- **Authorization callback URL**: `https://vercel.app/api/auth/callback/github`, with wildcard matching turned on for it, so it covers every `*.vercel.app` preview address

GitHub notes that wildcard matching is less safe. Here, GitHub would send a sign-in code to any `vercel.app` site that asks for one, but a code is useless without the app's client secret, which only your previews have. If GitHub won't accept this callback URL, or you'd rather not use it, skip the preview app: previews still deploy, but you can't sign in to them.

## 4. Set the environment variables

In Vercel, under **Settings → Environment Variables**, add these. Choose the environment for each one. Mark every secret as **Sensitive**, so no one can read it back from the dashboard.

| Variable                 | Secret | Production                                                                                              | Preview                                                                       |
| ------------------------ | ------ | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `DATABASE_URL`           | Yes    | Set by Neon (step 2)                                                                                    | Set by Neon for each preview. Don't add it                                    |
| `DATABASE_URL_UNPOOLED`  | Yes    | Set by Neon (step 2)                                                                                    | Set by Neon for each preview. Don't add it                                    |
| `PREVIEW_DATABASE`       | No     | Leave it out                                                                                            | `separate`, which says previews have their own database                       |
| `BETTER_AUTH_SECRET`     | Yes    | A new random value: `openssl rand -base64 32`                                                           | Another new random value                                                      |
| `BETTER_AUTH_URL`        | No     | The production address, such as `https://prompt-library.vercel.app`                                     | Leave it out: previews use their own address                                  |
| `GITHUB_CLIENT_ID`       | No     | From the production OAuth app                                                                           | From the preview OAuth app, or leave it out                                   |
| `GITHUB_CLIENT_SECRET`   | Yes    | From the production OAuth app                                                                           | From the preview OAuth app, or leave it out                                   |
| `ANTHROPIC_API_KEY`      | Yes    | A key from the Claude Console workspace for this app ([AI usage limits](production.md#ai-usage-limits)) | Leave it out to keep the AI features off in previews, or add a key of its own |
| `CRON_SECRET`            | Yes    | A new random value: `openssl rand -base64 32`. Vercel Cron uses it to empty the trash                   | Leave it out: cron jobs only run in production                                |
| `ANTHROPIC_MODEL`        | No     | Optional. Defaults to `claude-opus-5-5`                                                                 | Optional                                                                      |
| `AI_DAILY_LIMIT`         | No     | Optional. AI requests per person per day. Defaults to 50                                                | Optional                                                                      |
| `NEXT_PUBLIC_SENTRY_DSN` | No     | Optional. Turns on [error monitoring](production.md#error-monitoring)                                   | Optional                                                                      |

Use new values here, not the ones in your `.env.local`. If the local GitHub client secret was ever shared, regenerate it too.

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

| What you see                                                                             | What to do                                                                                                                |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| A preview build says "Stopped before changing any database"                              | Turn on Neon's database branch for each preview (step 2), then set `PREVIEW_DATABASE` to `separate` for Preview (step 4)  |
| "DATABASE_URL isn't set for production"                                                  | Connect the database (step 2), then redeploy                                                                              |
| "DATABASE_URL isn't set for this preview"                                                | Neon's branch for each preview isn't on (step 2)                                                                          |
| GitHub says "The redirect_uri is not associated with this application"                   | The OAuth app's callback URL doesn't match the address you signed in on. Check it against step 3                          |
| Sign-in fails on `….vercel.app`, while the custom domain works                           | `BETTER_AUTH_URL` is the custom domain. In **Settings → Domains**, redirect the `vercel.app` address to the custom domain |
| The build ends with "Secrets could reach the browser", naming a variable                 | That secret's value is in a file browsers download. Find where the code uses it, and keep it on the server                |
| The browser console on a preview shows Content Security Policy errors from `vercel.live` | That's the Vercel Toolbar. Turn it off for the project, under **Settings → General → Vercel Toolbar**                     |
