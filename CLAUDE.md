# slowww: notes for working on this repository

slowww is "a calmer video feed": a small self-hosted PHP app (no framework, no database) that shows new long-form videos from hand-picked channels, weekly picks from an evolving taste profile, a taste map and a daily watch budget. The current video source is YouTube via the Data API; picks are made by Claude (API or a copy-paste prompt).

## How we work

- **Never push to `main` directly.** Work on a branch named `claude/<short-topic>` and open a pull request. The owner reviews and merges.
- **Every app change that should reach users is a new version:**
  1. Bump `VERSION` in `lib.php` (semantic versioning, still `0.x`: features → minor, fixes → patch).
  2. Add an entry at the top of `CHANGELOG.md`.
  3. Put short release notes (plain dashes, no heavy markdown, since they're shown inside the app) in the PR description, ready to paste into the GitHub release.
  4. After merging, the owner creates a release tagged `vX.Y.Z` (never marked as pre-release). The in-app updater refuses releases whose tag doesn't match `VERSION`.
- Docs-only changes (README, CHANGELOG, this file) need no version bump and no release.
- **Removing or renaming a shipped file:** the updater only adds and replaces files, so add the old path to `RETIRED` in `lib.php`; the new version deletes it once after installing. Markdown files are never shipped by the updater.

## Rules

- **No personal data in the repository:** no real names, domains, email addresses, locations or anyone's personal interests, not even in placeholders, examples, defaults or prompts. The repo is public. Use neutral examples (`YOUR-DOMAIN`, `yourname/slowww`).
- **This also applies to commits and pull requests:** no links to Claude sessions or chats in commit messages or PR descriptions. A `Co-Authored-By: Claude` line is fine.
- **Describe the app as "a calmer video feed"**; mention YouTube only where it's functionally needed (API key, setup, source).
- **`data/` is sacred:** it holds the user's password hash, keys, history and profile. Never commit it, and never let code paths write into the app folder except the updater.
- **Keys stay server-side:** the browser never receives API keys (`client_state()` strips `auth` and `secrets`).
- Keep it dependency-free: plain PHP 8.1+ (curl, mbstring, zip), vanilla JS, one CSS file. Google Fonts and YouTube's iframe API are the only external scripts and styles.

## Structure

| File | Purpose |
|---|---|
| `index.php` | Login, app shell |
| `api.php` | JSON actions (`match` on `a`) |
| `cron.php` | Feed refresh + weekly picks (CLI or `?key=`) |
| `lib.php` | Storage (`mutate()` with file lock), auth, YouTube, Claude prompt/plan, discovery, updater |
| `manifest.php` | Home-screen app manifest (icons follow the colorway) |
| `assets/app.js` | All views (hash routes: feed, list, taste, stats, settings and its subpages), player, tracking |
| `assets/app.css` | Styles; bottom tab bar under 700px, two columns from 1140px |
| `assets/icons/` | Favicon and home-screen icons per colorway (not `/icons/`: Apache reserves that path) |

State lives in `data/state.php` (JSON behind a PHP exit guard). New fields need a default in `defaults()`; `load_state()` merges defaults into older states.

## Testing before a pull request

- `php -l` on every PHP file and `node --check assets/app.js`.
- Run `php -S 127.0.0.1:8790` in the repo folder, set a password, and click through all views with a headless browser (watch for page errors). Delete the generated `data/` afterwards.
- The YouTube, Claude and GitHub APIs can't be reached from the build environment; say so in the PR when a change depends on them, so the owner tests it on the server.
