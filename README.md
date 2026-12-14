# Prompt Library

A web app for saving prompts, organizing them into folders, categories and tags, and improving them with Claude.

![The library: folders, categories and tags in the sidebar, and prompts in a grid](docs/screenshots/01-library.png)

Work is planned in Linear, in the **Prompt Library** team (issue keys `PRO-*`). To deploy it, see [docs/deploy.md](docs/deploy.md); to run it in production, see [docs/production.md](docs/production.md).

## Screenshots

Taken from a local copy filled with the sample data from `npm run db:seed`. The optimization shown is part of that sample data, not real Claude output.

|                                                                                                       |                                                                                                           |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| ![A prompt's page](docs/screenshots/02-prompt-detail.png)<br>A prompt, with its variables highlighted | ![The fill-in dialog](docs/screenshots/03-fill-variables.png)<br>Filling in variables before copying      |
| ![Version history](docs/screenshots/04-version-compare.png)<br>Comparing two versions                 | ![An optimization](docs/screenshots/05-optimization-review.png)<br>Reviewing what Claude changed, and why |
| ![A folder's page](docs/screenshots/06-folder.png)<br>A folder, with its subfolders                   | ![The command palette](docs/screenshots/07-command-palette.png)<br>The command palette                    |
| ![Dark mode](docs/screenshots/08-library-dark.png)<br>Dark mode                                       | <img src="docs/screenshots/09-prompt-mobile.png" alt="A prompt on a phone" width="200"><br>On a phone     |

## Using Prompt Library

Sign in with your GitHub account. Everything you save is private to you.

**Start with ready-made prompts.** A new library offers **Add starter prompts**: 24 prompts for writing, work, coding, learning, planning and job hunting, in a **Starter prompts** folder. Each has `{{variables}}` to fill in, so you can try every feature right away. **Import** offers them too, and skips any you already have. Their topics follow what people use AI for most, from OpenAI's [How People Use ChatGPT](https://www.nber.org/papers/w34255) study and Anthropic's [Economic Index](https://www.anthropic.com/research/economic-index-march-2026-report).

**Discover popular skills.** **Discover** in the sidebar lists popular public skills and prompts from GitHub repos picked by hand, such as Matt Pocock's and Anthropic's, with who made each one, its repo's stars and its license. **Trending this week** at the top shows what people here added to their libraries most in the last 7 days, and the list comes trending first, or by most stars or newest. Filter by workflow, such as planning or testing, or by source, and search titles and descriptions. An entry's page shows its full text when its license allows that, and otherwise links to it on GitHub. Some entries have videos from YouTube or Bilibili on how to use them, marked with a play badge on their card; a video loads only when you click play. **Add to my library** makes it your own prompt, whose description says who made it and where it came from. **Export as Claude Code skill** downloads it exactly as published, in a zip to unzip at the top of a repository. The list is read from GitHub every day.

**Save a prompt.** Press **New prompt** (or <kbd>N</kbd>), give it a title, and paste the prompt. Write `{{name}}` for any part that changes each time you use it, such as `{{topic}}` or `{{audience}}`. You can also add a description, a folder, a category and tags now or later.

**Use it.** On a prompt's page, **Copy** (or <kbd>C</kbd>) copies it. If it has `{{variables}}`, you fill them in first and see the finished prompt before it's copied.

**Organize.**

- **Folders** hold prompts, and folders can hold folders. Make one with **New folder** in the sidebar, and a folder inside it from that folder's **More** menu. To move a prompt, drag it onto a folder in the sidebar, or use **Move to folder…** in its **More actions** menu.
- **Categories** say what kind of prompt it is, such as Writing or Coding. Each prompt has at most one, with a color.
- **Tags** are free-form labels, as many as you like. Type one and press Enter.
- **Favorites**: the star on a prompt puts it in Favorites in the sidebar.

**Find a prompt.** Search (<kbd>/</kbd>) looks through titles, tags, descriptions and prompt text. On the library page, narrow the list by folder, category, tags or favorites, sort it (for example by **Most used**), and switch between grid and list. The command palette (<kbd>⌘K</kbd>, or <kbd>Ctrl+K</kbd>) finds a prompt or folder by name, and can copy a prompt straight away. Press <kbd>?</kbd> for every shortcut.

**Improve it with Claude.**

- **Optimize** asks Claude to rewrite a prompt. Pick a goal, such as shorter or more structured, or write your own. You see the suggestion next to your version, with what changed and why. **Accept** saves it as a new version, and **Discard** keeps yours.
- **Test run** sends a prompt to Claude, with its variables filled in, and shows the answer as it's written. On a suggestion, you can run your version and Claude's side by side.
- Each person can make a limited number of AI requests a day (50 unless the server sets otherwise). **Settings** shows how many you've used and what they cost this month.

**History.** Every save keeps the earlier version, with an optional note about what changed. **View history** shows what changed between versions, and any version can be restored. Restoring adds a new version, so nothing is lost.

**Trash.** Deleting a prompt moves it to the trash, where you can restore it for 30 days. After that it's deleted for good.

**Import and export.** **Settings** exports your library as a JSON file, or as Markdown files in a zip, and **Import** brings prompts in from JSON or Markdown files, or from text you paste. A folder's **Export** does the same for that folder.

**Claude Code commands.** Export your library from **Settings**, or any folder, yours or a workspace's, from its **Export** menu, as **Claude Code commands**: a zip to unzip at the top of a repository. Each prompt becomes a skill in `.claude/skills/`, so `/review-my-code` runs "Review my code" in Claude Code there. Its variables become the command's arguments, such as `/release-notes "the v2 changes" developers`. Only people run these commands: Claude doesn't start them on its own.

## Tech stack

- [Next.js 16](https://nextjs.org) with the App Router and TypeScript (strict)
- [Tailwind CSS v4](https://tailwindcss.com) and [shadcn/ui](https://ui.shadcn.com) (Base UI primitives, `base-nova` style)
- [Postgres 17](https://www.postgresql.org) and [Prisma 7](https://www.prisma.io) (with the `pg` driver adapter)
- [Better Auth](https://www.better-auth.com) for sign-in with GitHub, with sessions stored in Postgres
- ESLint and Prettier
- Vitest and Testing Library for unit tests, Playwright for end-to-end tests, GitHub Actions for CI
- The [Claude API](https://docs.claude.com) for optimizing and test-running prompts
- [Sentry](https://sentry.io) for error monitoring, when it's set up (see [docs/production.md](docs/production.md))
- [Vercel](https://vercel.com) and [Neon](https://neon.com) for hosting, with a preview deployment for every pull request (see [docs/deploy.md](docs/deploy.md))

## Getting started

Requirements: **Node.js 22** (see [`.nvmrc`](.nvmrc); Node 20 is end-of-life and the test tools need 22.12 or newer), npm, and [Docker Desktop](https://www.docker.com/products/docker-desktop/) (for the local database).

```bash
nvm use                     # switch to the Node version in .nvmrc (or install it: nvm install)
npm install                 # also generates the Prisma client
cp .env.example .env.local  # local settings; the database URL already matches Docker
npm run db:start            # start Postgres in Docker and wait until it's ready
npm run db:migrate          # apply database migrations
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000). You'll be sent to the sign-in page. Signing in needs the GitHub setup in [Sign-in](#sign-in) first.

The Claude values in `.env.local` can stay empty until that feature lands.

## Sign-in

Sign-in uses [Better Auth](https://www.better-auth.com) with GitHub. (The plan originally said Auth.js. Auth.js is now part of Better Auth, which it recommends for new projects.)

**One-time setup:**

1. On GitHub, go to **Settings → Developer settings → OAuth Apps → New OAuth App** ([direct link](https://github.com/settings/applications/new)) and enter:
   - **Application name:** Prompt Library (local)
   - **Homepage URL:** `http://localhost:3000`
   - **Authorization callback URL:** `http://localhost:3000/api/auth/callback/github`
2. Copy the **Client ID**, then click **Generate a new client secret** and copy it.
3. In `.env.local`, set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`, and set `BETTER_AUTH_SECRET` to the output of `openssl rand -base64 32`.
4. Restart `npm run dev`.

Production (PRO-8) needs its own OAuth app with the production URLs.

**How pages are protected:**

- [`src/proxy.ts`](src/proxy.ts) sends visitors without a session cookie to `/sign-in?callbackURL=…`. This is a fast check of whether the cookie exists. It doesn't validate the cookie.
- The real check is in [`src/lib/session.ts`](src/lib/session.ts), which validates the session against the database:
  - `requireUser()` returns the signed-in user or redirects to `/sign-in`. Call it in every page, server action and route handler that touches a user's data, and pass `user.id` to the services, which only touch what the user can see (see [`src/lib/library/scope.ts`](src/lib/library/scope.ts)).
  - `getCurrentUser()` returns the user or `null`.
- Because these helpers read request headers, a component that calls them must be inside a `<Suspense>` boundary (Cache Components). See `CurrentUserMenu` in [`top-bar.tsx`](src/components/app-shell/top-bar.tsx).
- API routes (`/api/*`) aren't redirected by the proxy. A route handler that needs a user should call `getCurrentUser()` and answer `401` if it's `null`.

Server config is in [`src/lib/auth.ts`](src/lib/auth.ts), and the browser client (for sign-in and sign-out buttons) is in [`src/lib/auth-client.ts`](src/lib/auth-client.ts). Telemetry is turned off.

## Database

Local development uses Postgres 17 in Docker, defined in [`compose.yaml`](compose.yaml). Data is kept in a Docker volume, so it survives restarts.

- **Connection:** `DATABASE_URL` in `.env.local`. The default is `postgresql://postgres:postgres@localhost:5432/prompt_library`.
- **Port already in use?** If something else uses port 5432, set `POSTGRES_PORT=5433` (for example) in your shell before `npm run db:start`, and change the port in `DATABASE_URL` to match.
- **Schema:** [`prisma/schema.prisma`](prisma/schema.prisma). After changing it, run `npm run db:migrate` and give the migration a name. This creates a file in `prisma/migrations/`, applies it, and regenerates the client. (Prisma 7's `migrate dev` no longer regenerates the client by itself, so the `postdb:migrate` script does it.) Commit the migration files.
- **Hand-written SQL:** Prisma can't express partial indexes or check constraints, so a few are added by hand at the end of a migration file. Prisma leaves them alone in later migrations. See [Data model](#data-model).
- **Prisma config:** [`prisma7.config.ts`](prisma7.config.ts). Prisma 7.10 looks for this file name first. It loads `.env.local`, then `.env`.
- **Using the database in code:** import `prisma` from `@/lib/db`. It's server-only and reuses one connection pool across hot reloads.
- **Generated client:** written to `src/generated/prisma` (git-ignored) by `npm install` or `npm run db:generate`.
- **Sample data:** `npm run db:seed` fills one user's library with about 20 realistic prompts. The data is in [`prisma/seed-data.ts`](prisma/seed-data.ts) and the script in [`prisma/seed.ts`](prisma/seed.ts). You get nested folders, the six default categories, tags, `{{variables}}` with and without defaults, version histories, favorites, optimization runs and one prompt in the trash.
  - **Whose library:** the user in `SEED_USER_EMAIL` if it's set, otherwise the only user in the database (you, after signing in once), otherwise a new "Demo User" (`demo@prompt-library.test`, which can't sign in).
  - **Safe to run again:** it only adds what's missing and never overwrites your edits. Existing folders, categories and tags with the same names are reused.
- **Start over:** `npm run db:reset` drops every table, reapplies all migrations and runs the seed. **It deletes all data. Only use it on your local database.** To also delete the Docker volume, run `docker compose down -v`.

## Data model

```mermaid
erDiagram
  User ||--o{ Prompt : owns
  User ||--o{ Folder : owns
  User ||--o{ Category : owns
  User ||--o{ Tag : owns
  User ||--o{ OptimizationRun : runs
  User ||--o{ PromptFavorite : stars
  User |o--o{ PromptVersion : makes
  User ||--o{ WorkspaceMember : "is in"
  Workspace ||--o{ WorkspaceMember : has
  Workspace ||--o{ WorkspaceInvite : "invites with"
  Workspace ||--o{ Prompt : owns
  Workspace ||--o{ Folder : owns
  Workspace ||--o{ Category : owns
  Workspace ||--o{ Tag : owns
  Folder ||--o{ Folder : "contains (subfolders)"
  Folder |o--o{ Prompt : files
  Category |o--o{ Prompt : categorizes
  Prompt ||--o{ PromptVersion : "has versions"
  Prompt ||--o{ PromptTag : ""
  Prompt ||--o{ PromptFavorite : ""
  Tag ||--o{ PromptTag : ""
  Prompt ||--o{ OptimizationRun : "optimized by"
  PromptVersion ||--o{ OptimizationRun : "input of"
  PromptVersion |o--o| OptimizationRun : "created by accepting"
```

| Model             | What it holds                                                                                                                                  |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `User`            | A signed-in person. `User`, `Session`, `Account` (GitHub link) and `Verification` follow Better Auth's core schema.                            |
| `Prompt`          | The current title and body, plus description, folder, category, usage count, last used time and a soft-delete time.                            |
| `PromptVersion`   | An immutable snapshot for each save, numbered 1, 2, 3… per prompt. `source` is `MANUAL`, `OPTIMIZED` or `RESTORED`; `authorId` is who made it. |
| `Folder`          | A folder, optionally inside another folder.                                                                                                    |
| `Category`        | One per prompt, from its library's list. `color` is a palette token such as `blue`, not a hex value, so it works in light and dark.            |
| `Tag`             | Free-form labels. `PromptTag` links tags and prompts (many to many).                                                                           |
| `PromptFavorite`  | A prompt someone starred. Favorites are personal, so starring a shared prompt doesn't star it for teammates.                                   |
| `Workspace`       | A shared library for a team. `WorkspaceMember` gives each member a role (admin or member); `WorkspaceInvite` holds invite links.               |
| `OptimizationRun` | One Claude optimization: input version, optimized text, summary, changes (JSON), model, token usage and status.                                |

**Rules the database enforces**

- **Libraries:** every `Prompt`, `Folder`, `Category` and `Tag` is in exactly one library: someone's own (`ownerId` is set) or a workspace's (`workspaceId` is set). A check constraint makes sure exactly one is set. A prompt, its folder, its category and its tags are always in the same library. Versions and tag links belong to a library through their prompt. `createdById` records who made a row, and `PromptVersion.authorId` who made a version (null for versions from before it was recorded, or once that person deletes their account); neither gives access. `OptimizationRun.ownerId` is who ran it.
- **Access:** a user can see their own library and those of the workspaces they're in, and nothing else. **Every query must be scoped with the helpers in [`src/lib/library/scope.ts`](src/lib/library/scope.ts)** (`visibleTo`, `libraryFor`). Membership is checked by each query, so someone removed from a workspace loses access at once.
- **Unique names:** per library for categories and tags, and per parent folder for folders, top level included.
- **Versions:** version numbers are unique per prompt.
- **Deleting a folder or category** leaves its prompts unfiled or uncategorized; it never deletes them. A folder with subfolders can't be deleted until they're moved or deleted.
- **A folder can't be its own parent.** Deeper loops are checked in app code.
- **Deleting a user** deletes their own library. What they made in a workspace stays, with `createdById` cleared. **Deleting a workspace** deletes its library.
- **Soft delete:** a trashed prompt has `deletedAt` set. Filter with `deletedAt: null` everywhere except the trash view.

## Scripts

| Command                | What it does                                                   |
| ---------------------- | -------------------------------------------------------------- |
| `npm run dev`          | Start the dev server at http://localhost:3000                  |
| `npm run build`        | Build for production                                           |
| `npm run check:bundle` | After a build, check that no secret is in what browsers get    |
| `npm run vercel-build` | On Vercel: apply migrations, build, check for secrets          |
| `npm run start`        | Run the production build                                       |
| `npm run lint`         | Check the code with ESLint                                     |
| `npm run typecheck`    | Generate route types, then check types with `tsc`              |
| `npm run format`       | Format every file with Prettier                                |
| `npm run format:check` | Check formatting without changing files (for CI)               |
| `npm test`             | Run unit and component tests once (Vitest)                     |
| `npm run test:watch`   | Run unit tests and re-run them as files change                 |
| `npm run test:e2e`     | Run end-to-end tests in Chromium (Playwright)                  |
| `npm run db:start`     | Start local Postgres in Docker and wait until it's healthy     |
| `npm run db:stop`      | Stop local Postgres (data is kept)                             |
| `npm run db:migrate`   | Create and apply a migration from schema changes (development) |
| `npm run db:deploy`    | Apply existing migrations without prompts (production, CI)     |
| `npm run db:reset`     | Delete all local data, reapply migrations, run the seed        |
| `npm run db:seed`      | Add sample prompts, folders, categories and tags               |
| `npm run db:studio`    | Open Prisma Studio to browse and edit data                     |
| `npm run db:generate`  | Regenerate the Prisma client                                   |

## Testing and CI

`npm test` runs two groups of [Vitest](https://vitest.dev) tests (see [`vitest.config.mts`](vitest.config.mts)):

- **Unit and component tests** (`*.test.ts`, `*.test.tsx`) run in jsdom with [Testing Library](https://testing-library.com), and need no database. Example: [`src/lib/redirects.test.ts`](src/lib/redirects.test.ts). Vitest can't render `async` Server Components, so cover those with end-to-end tests.
- **Database tests** (`*.db.test.ts`) run against a separate **`prompt_library_test`** database on the same Postgres, so your data is never touched. It's created and migrated automatically ([`vitest.db-setup.ts`](vitest.db-setup.ts)), and the setup refuses any database whose name doesn't end in `_test`. Postgres must be running (`npm run db:start`). Example: [`src/lib/prompts/service.db.test.ts`](src/lib/prompts/service.db.test.ts).

Run one group with `npx vitest run --project unit` or `--project db`.

**End-to-end tests** use [Playwright](https://playwright.dev) and live in [`e2e/`](e2e). Run them with `npm run test:e2e`:

- The first time, install the browser with `npx playwright install chromium`. The very first launch can be slow while macOS checks the new browser.
- They test a production build on port 3100, which Playwright builds and starts for you. Your dev server on port 3000 can keep running.
- They use their own database, **`prompt_library_e2e`**, created and migrated automatically ([`e2e/support/global-setup.ts`](e2e/support/global-setup.ts)), so your library is never touched. Postgres must be running (`npm run db:start`).
- Failed runs leave a report in `playwright-report/`. Open it with `npx playwright show-report`.

The main flows are in [`e2e/flows/`](e2e/flows): signing in and out, creating, editing and copying a prompt, folders, categories and tags with filters and search, optimizing, restoring a version, and the trash. [`security.spec.ts`](e2e/flows/security.spec.ts) checks the security headers, and that no secret reaches the browser while the app is used. Every test there also fails if a page breaks the Content Security Policy. They need a signed-in user:

- **Signing in:** GitHub is the only way to sign in, and tests can't use it. So each test gets a fresh user with a session, made directly in the tests' database, as if they'd just signed in with GitHub ([`e2e/support/users.ts`](e2e/support/users.ts)). Use `test` from [`e2e/support/fixtures.ts`](e2e/support/fixtures.ts) for that. Fresh users keep tests apart, so they run in parallel.
- **Claude** is faked by [`e2e/support/fake-claude.mjs`](e2e/support/fake-claude.mjs), which answers like the real API. The app under test gets a made-up key and `ANTHROPIC_BASE_URL` pointing at it, so tests never call Claude or cost anything.

**Accessibility** is checked with [axe](https://github.com/dequelabs/axe-core) against WCAG 2.2 A and AA, in light and dark, at phone and desktop widths:

- [`e2e/accessibility.spec.ts`](e2e/accessibility.spec.ts) checks the signed-out pages, and [`e2e/flows/accessibility.spec.ts`](e2e/flows/accessibility.spec.ts) the main signed-in pages, with data in the library.
- Component tests call `axeViolations()` from [`src/test/axe.ts`](src/test/axe.ts). jsdom has no layout, so those skip checks that need one, such as color contrast; the browser tests run them.

**CI** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on every pull request and every push to `main`. One job, named **Checks**, runs these steps in order, against a throwaway Postgres container:

1. Formatting
2. Lint
3. Typecheck
4. Unit and database tests
5. Database migrations
6. Sample data (seeded twice, to prove it's safe to rerun)
7. Production build
8. A check that no secret, or anything shaped like an API key, is in the files the app sends to browsers ([`scripts/check-client-bundle.ts`](scripts/check-client-bundle.ts))
9. End-to-end tests

The env values in the workflow are test-only placeholders, not secrets.

## Project structure

```
.github/workflows/  CI workflow
e2e/                Playwright end-to-end tests
prisma/             Prisma schema, migrations and seed script
src/
  app/              Routes, layouts and global styles (App Router)
  components/ui/    shadcn/ui components (add more with `npx shadcn@latest add <name>`)
  generated/        Generated Prisma client (git-ignored)
  lib/              Shared helpers: database client (`db.ts`), auth (`auth.ts`, `session.ts`, `auth-client.ts`)
    prompts/        Prompt validation, data access and server actions (see below)
  proxy.ts          Redirects signed-out visitors to /sign-in
```

## Working with prompts on the server

Everything for saving and reading prompts is in [`src/lib/prompts/`](src/lib/prompts):

| File                                       | Use it for                                                                                                                                                                                                                                                             |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`schemas.ts`](src/lib/prompts/schemas.ts) | Zod schemas and limits for prompt input and list parameters. Safe to import in client components, so forms can validate with the same rules.                                                                                                                           |
| [`queries.ts`](src/lib/prompts/queries.ts) | Reads for the signed-in user, from Server Components: `getMyPrompt(id)` and `listMyPrompts({ page, sort, folderId, ... })`. Call them inside `<Suspense>`.                                                                                                             |
| [`actions.ts`](src/lib/prompts/actions.ts) | Server actions: `createPromptAction`, `updatePromptAction` (send only the fields that change) and `deletePromptAction` (moves to the trash). They return `{ ok: true, data }` or `{ ok: false, error: "invalid", fieldErrors }` / `{ ok: false, error: "not_found" }`. |
| [`service.ts`](src/lib/prompts/service.ts) | The data layer underneath. Every function takes the owner's ID and only touches that user's rows; another user's prompt is "not found".                                                                                                                                |

Saving a new title or body adds a version. Moving, tagging or starring a prompt doesn't.

## Editor setup

The repo includes VS Code settings that format with Prettier on save and fix ESLint problems when you ask. Install the recommended extensions when VS Code suggests them: Prettier, ESLint and Tailwind CSS IntelliSense.

## Notes for contributors

- **Next.js 16 is newer than most tutorials.** Check the docs bundled at `node_modules/next/dist/docs/` before using an API you aren't sure about (see `AGENTS.md`).
- **Cache Components is on** (`cacheComponents: true` in `next.config.ts`). Data fetching is dynamic by default. Opt into caching with the `use cache` directive.
- **Secrets stay on the server.** Never import server-only modules (database, Claude client) from client components.
- **Keep Prisma packages in sync.** `prisma`, `@prisma/client` and `@prisma/adapter-pg` are pinned to the same version. Upgrade them together.
- **`overrides` in `package.json`:** `@babel/core` is pinned to 7.x. Better Auth lists TanStack Start as an optional peer, and npm otherwise tries to resolve that unused chain, which wants a Babel 8 release candidate and fails to install. Remove the override once a plain `npm install` works without it.
