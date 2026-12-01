# Running Prompt Library in production

What to set up before the team relies on the app, and how to check each part. The app is meant to run on [Vercel](https://vercel.com) with a hosted Postgres database (see PRO-8).

| Item                                     | State                                                             |
| ---------------------------------------- | ----------------------------------------------------------------- |
| Environment variables, secrets in Vercel | At deploy: [set them](#environment-variables)                     |
| Database backups, and a test restore     | At deploy: [turn them on and test one](#database-backups)         |
| Error monitoring                         | In the app, off until [you add a Sentry DSN](#error-monitoring)   |
| Custom domain and HTTPS                  | At deploy: [add the domain](#custom-domain-and-https)             |
| AI usage limits                          | In the app; [also set a spend limit in Claude](#ai-usage-limits)  |
| Security headers, no keys in the browser | In the app, checked in CI ([details](#security-headers-and-keys)) |

## Environment variables

Set these in Vercel, under **Project → Settings → Environment Variables**, for **Production** (and **Preview**, with values of their own). Mark the secrets as **Sensitive**, so they can't be read back from the dashboard. Secrets live only in Vercel: never in the repository, and never in a `NEXT_PUBLIC_` variable, since those are built into the code browsers download.

| Variable                 | Secret | What to put                                                                                         |
| ------------------------ | ------ | --------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`           | Yes    | The production database's connection string, from the database host                                 |
| `BETTER_AUTH_SECRET`     | Yes    | A new random value, not the one you use locally: `openssl rand -base64 32`                          |
| `BETTER_AUTH_URL`        | No     | The app's address, such as `https://prompts.example.com`                                            |
| `GITHUB_CLIENT_ID`       | No     | From a GitHub OAuth app made for production (below)                                                 |
| `GITHUB_CLIENT_SECRET`   | Yes    | From the same OAuth app                                                                             |
| `ANTHROPIC_API_KEY`      | Yes    | A key from the Claude Console workspace made for this app (see [AI usage limits](#ai-usage-limits)) |
| `ANTHROPIC_MODEL`        | No     | Optional. Defaults to `claude-opus-5-5`                                                             |
| `AI_DAILY_LIMIT`         | No     | Optional. AI requests per person per day. Defaults to 50                                            |
| `CRON_SECRET`            | Yes    | A new random value: `openssl rand -base64 32`. Vercel Cron uses it to empty the trash               |
| `NEXT_PUBLIC_SENTRY_DSN` | No     | Optional. Turns on [error monitoring](#error-monitoring)                                            |

**GitHub OAuth app.** Make a new one for production (GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**), rather than reusing the local one. Set **Homepage URL** to the app's address, and **Authorization callback URL** to that address followed by `/api/auth/callback/github`. If the local app's client secret was ever shared, regenerate it there too.

After changing any variable, redeploy: Vercel only applies them to new deployments.

## Database backups

Turn on the database host's automatic backups, and check how far back they go on your plan. On [Neon](https://neon.com/docs/postgres/backup-restore/branch-restore) that's the restore window, under the project's settings. On [Supabase](https://supabase.com/docs/guides/platform/backups), daily backups come with paid plans, and point-in-time recovery is an add-on.

Then test a restore once, so you know it works before you need it:

1. Restore a backup to a **new** database or branch, never over production.
2. Count the prompts in both, and check they match: `psql "<connection string>" -c 'SELECT count(*) FROM "Prompt";'`
3. Open one or two prompts in the copy, for example by pointing a local `DATABASE_URL` at it and running `npm run db:studio`.
4. Delete the copy, and note the date of the test in Linear.

To keep a copy that doesn't depend on the host, `pg_dump` makes one, and `pg_restore` puts it back into an empty database:

```bash
pg_dump "$PRODUCTION_DATABASE_URL" --format=custom --file=prompt-library.dump
pg_restore --no-owner --dbname="$EMPTY_DATABASE_URL" prompt-library.dump
```

A dump holds everyone's prompts, so keep it somewhere private.

Each person can also export their own library as JSON from **Settings**. That's a copy of their prompts, not a backup of the app.

## Error monitoring

The app reports errors to [Sentry](https://sentry.io), on the server and in the browser, once it has a DSN. Without one, monitoring is off and the browser never downloads Sentry's code.

1. In Sentry, create a project for the **Next.js** platform. The free plan is enough for a team.
2. Copy its DSN, from **Project Settings → Client Keys (DSN)**.
3. Set `NEXT_PUBLIC_SENTRY_DSN` in Vercel, for Production and, if you want preview errors too, Preview. The DSN isn't a secret: it only lets you send errors to the project.
4. Redeploy. The DSN is built into the app, so it only takes effect in a new build.
5. Check it: on the live site, open the browser console and run `setTimeout(() => { throw new Error("Sentry test") })`. The error shows up in Sentry within a minute.

Sentry gets the error, where it happened, the browser, and the page's address without its query. It doesn't get cookies, IP addresses, who was signed in, request bodies, search text, or the values of local variables. That's set in [`src/lib/monitoring.ts`](../src/lib/monitoring.ts).

Errors on the server carry the **Error ID** that the error page shows, so someone can tell you the ID and you can find the error in Sentry.

The app doesn't upload source maps, so errors in the browser point into minified code; server errors point to the right lines. To get readable browser errors, add Sentry's build plugin (`withSentryConfig`, with a `SENTRY_AUTH_TOKEN`).

## Custom domain and HTTPS

1. In Vercel, under **Project → Settings → Domains**, add the domain, and create the DNS records Vercel shows.
2. Vercel issues the HTTPS certificate and sends plain HTTP on to HTTPS by itself. The app also tells browsers to always use HTTPS, with `Strict-Transport-Security`.
3. Set `BETTER_AUTH_URL` to `https://` and the domain, and update the GitHub OAuth app's two URLs to match.
4. Redeploy, and sign in on the domain to check it.

## AI usage limits

The app limits what the AI features can cost, at the list prices in [`src/lib/ai/prices.json`](../src/lib/ai/prices.json):

- **Each person** can make 50 AI requests a day, optimizing and test runs together, counted over the last 24 hours. Set `AI_DAILY_LIMIT` to change it, or to `0` to turn the AI features off. **Settings** shows each person their requests and estimated cost this month.
- **Each optimization** sends at most a 50,000-character prompt, and gets at most 16,000 tokens back: under $0.40 at most.
- **Each test run** sends at most 100,000 characters, variables filled in, and gets at most 64,000 tokens back: under $1.40 at most.

Most requests cost far less than these limits, but in the worst case one person could spend about $70 a day. So set a hard limit in Claude too:

1. In the [Claude Console](https://platform.claude.com), create a workspace just for this app, and make its API key there.
2. In the workspace's limits, set a monthly spend limit the team is comfortable with.

When the workspace reaches its limit, the AI features show "Claude isn't available right now" until the next month or a higher limit. The rest of the app keeps working.

## Security headers and keys

Every response carries these headers, set in [`src/lib/security-headers.ts`](../src/lib/security-headers.ts):

- **Content-Security-Policy**: scripts, styles, fonts and connections only from the app itself (plus Sentry, when it's on), images also from GitHub for profile pictures, and no framing by other sites. Inline scripts are allowed, because partial prerendering builds pages ahead of time, so there's no per-request nonce to allow them by.
- **Strict-Transport-Security**, **X-Content-Type-Options**, **X-Frame-Options**, **Referrer-Policy**, **Permissions-Policy** and **Cross-Origin-Opener-Policy**.

Adding a script, font or service from another site means adding it to the policy, or the browser blocks it. The end-to-end tests fail on any policy violation. The Vercel Toolbar on preview deployments loads from another site too, so either turn it off for the project or add its addresses to the policy.

No key reaches the browser:

- The Claude client, the database and the auth secret are server-only. Importing them into browser code fails the build.
- After each build, CI runs `npm run check:bundle`, which fails if a secret's value, or anything shaped like a Claude API key or GitHub token, is in the files sent to browsers.
- The end-to-end tests check every response the browser gets while using the app, Claude included, for the server's secrets.

To check a live deployment's headers:

```bash
curl -sI https://prompts.example.com | grep -iE "content-security|strict-transport|x-frame"
```
