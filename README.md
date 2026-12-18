# slowww

**A calmer video feed.**

slowww shows you new long-form videos from channels you picked, and nothing else: no Shorts, no recommendations, no endless scrolling. Once a week it suggests a few videos from channels you don't follow yet, based on a taste map that improves with your ratings. A daily watch budget helps you decide what your time is worth.

It runs on any PHP web host, on its own domain or subdomain. The current video source is YouTube, through the official YouTube Data API.

Early and changing. See [CHANGELOG.md](CHANGELOG.md) for what's new in each version.

## Features

- **Discover:** new long-form uploads from your hand-picked channels and a weekly round of picks from channels you don't follow yet, in one short list that ends. Picks come with a reason and are made by Claude from your taste map (automatic with an API key, or by hand by copying a prompt into any Claude chat). Filter by channels or picks, by theme and then by micro-genre, or by language. Saving a video takes it out of Discover; channel videos otherwise stay until you watch them, hide them with × or unfollow the channel. "Try channel" lets you follow a channel you don't follow yet for three weeks, then decide
- **Search:** look up one specific video when you know what you want (longer videos only)
- **Taste:** a map of your interests (themes as soft areas, micro-genres as bubbles inside them, genres that belong to two themes as yin-yang bubbles). Next to it (under it on phones), the list of themes and micro-genres; tap a bubble or a row to see since when it's there, the trend and its channels. Below: Taste evolution (a timeline of your micro-genres, and the history of every round and re-sort, in which Claude improves how everything is sorted: moves, renames, merges, splits; tap a genre there to jump to it) and the searches behind your picks. Before a round you can ask for more or less of a micro-genre, and write down anything else you'd like
- **Channels:** add channels by handle or link, check your subscriptions or import them; channels you haven't watched in three months show up under "Quiet lately" to keep or remove
- **Stats:** today's watch time split by theme, shares per theme over the last week, the last 14 days (point at a bar to see the video), why you watched (dots in their theme's color), top channels and recently watched. The watch history has a second tab for the videos you're not interested in, with undo
- **Calm cards:** watch, save for later, mark as seen (and say whether it was really good, worth it, okay or not), or hide; every rating can be undone
- **Saved:** continue videos you've started and keep videos for later, filtered by theme and language like Discover; add any YouTube link
- **Mindful playback:** a short pause before each video showing your daily budget, and a field where you tap why you're watching (from relaxed to focused, from feeling to mind; saved as a position, with words Claude freshens each round); the player closes when the video ends, so no end-screen suggestions appear; once the budget is used up, Discover rests until the next day (you can still show the list); the day can start later than midnight, for night owls
- **Colorways:** Ultramarine, Neon or Greyscale for the whole app, including the app icon; light or dark like your device, or always light or always dark
- **Works on phones:** add it to your home screen and it opens like an app
- **One-click updates:** installs new releases from GitHub, with automatic backups and restore

## Requirements

- A web host with PHP 8.1 or newer, the `curl`, `mbstring` and `zip` extensions, and HTTPS
- No database: data is stored in protected files in `data/` (your settings and recent activity, the full watch history archive, and what YouTube says about the videos and channels that matter to you)
- A free YouTube Data API key. Its free daily quota of 10,000 units is plenty: refreshing your channels costs about one unit per channel, a weekly round of picks about 850 (eight searches), one search of your own about 100
- Optional: a Claude API key for automatic weekly picks

## Install

1. **Create a domain or subdomain** for slowww in your hosting panel, point it to its own folder and turn on HTTPS (e.g. Let's Encrypt). Video embeds and the home-screen app need HTTPS.
2. **Upload** all files from this repository into that folder. `index.php` must end up at the top level. You don't need to upload `README.md`, `CHANGELOG.md`, `CLAUDE.md` or `LICENSE`.
3. **Open your domain** in a browser and choose a password. This creates the `data/` folder. If you see an error, make the folder writable for PHP (usually 755, on some hosts 775).
4. **Get a YouTube Data API key:** in the [Google Cloud Console](https://console.cloud.google.com), create a project → APIs & Services → Library → enable *YouTube Data API v3* → Credentials → Create credentials → API key. Restrict the key to that API. Leave application restrictions at "None", because your server makes the requests. Paste the key into **Settings → Keys**.
5. **Add channels** under **Settings → Manage channels**: enter your own channel handle and check your subscriptions (they must be set to public on YouTube), import `subscriptions.csv` from [Google Takeout](https://takeout.google.com), or add channels one by one. Then remove the ones you don't really care about.
6. **Optional, Claude:** create an API key at [console.anthropic.com](https://console.anthropic.com) and paste it into **Settings → Keys**. Then open **Taste** and tap refresh to make your first picks. Picks are then renewed once a week, or anytime with the refresh button in Discover → **New picks from Claude**.
7. **Optional, timezone:** set it in Settings if your server's timezone differs from yours.
8. **On your phone:** open the page → Share → *Add to Home Screen*.

Your keys are stored on your server only and are never sent to the browser.

## Scheduled refresh (cron)

**Settings → Scheduled refresh** shows a personal URL. Add a cron job in your hosting panel that calls it every few hours, for example:

```
wget -q -O - "https://YOUR-DOMAIN/cron.php?key=YOUR_CRON_KEY"
```

If your host can run PHP directly, use this instead: `php /path/to/slowww/cron.php`

The cron job refreshes your channels. With a Claude key, it also makes new picks and updates the taste map once a week. Without a cron job, both happen when you open the page.

## How the taste map works

Your taste is kept as a lasting register of themes and micro-genres. Every round, the server sends Claude this register, and only what's new since the last round: channels you started following, videos you watched (minutes, the reason you chose, your rating) and your ratings on earlier picks. Claude refines the register instead of rewriting it: it may add a few themes and micro-genres, rename or merge them, and sort the new channels and videos into them. It then returns searches tied to micro-genres: mostly your strongest ones, some neighbouring ones and a wildcard. The server runs them for longer videos only, skips channels you already follow, adds channels that several of your channels feature, and builds the list.

How strong a micro-genre is gets calculated by the server, not by Claude: from the minutes you actually watched (older minutes count less), your ratings, saved videos and followed channels. Genres you haven't watched in a while turn dormant. Naming, merging and sorting are left to Claude.

In Discover, channel videos are ordered by upload date. Picks are ordered by their round and spread over the following week, strongest first, so they mix in with new uploads instead of piling up on top.

Without a Claude API key, you use the by-hand flow: copy the same prompt into any Claude chat and paste the reply back.

## Updating

**In the app:** Settings → Updates. Enter the GitHub repository you want updates from (e.g. `yourname/slowww`), then tap **Check for updates**. If a newer release exists, **Install** does the rest:

1. slowww saves a zip of the current program files in `data/backups/` (the newest five are kept).
2. It downloads the release from GitHub and checks that it's complete and that its version matches the release tag.
3. It replaces the program files. `data/` is never touched.

Under **Settings → Updates** you can also let the scheduled refresh install new versions automatically, once a day. **Settings → Backups** lists these earlier versions: **Go back** restores one the same way, and you can delete the ones you don't need. Your data can be downloaded and restored there too. slowww checks for new releases once a day while you use it and puts a dot on the Settings tab when one is available. It never installs anything without you tapping Install.

For this to work, PHP needs permission to overwrite the app's files, which is the default on most hosts. Public repositories need no token. For a private one, add a fine-grained GitHub token with read access to *Contents* under Settings → Updates.

**By hand:** replace the program files with the new version. Never overwrite or delete `data/`.

### Publishing a release (for maintainers)

1. Set `VERSION` in `lib.php` to the new version, e.g. `0.7.0`, and add an entry to `CHANGELOG.md`.
2. Commit the changes to the repository.
3. Create a release with the tag `v0.7.0`. Don't mark it as a pre-release, because the updater only sees the latest full release.

slowww refuses to install a release whose tag doesn't match the `VERSION` in its `lib.php`.

Versions follow `MAJOR.MINOR.PATCH`. While the major version is 0, everything can still change.

## Files

| File | Purpose |
|---|---|
| `index.php` | Login and app shell |
| `api.php` | All actions (JSON) |
| `cron.php` | Scheduled refresh and weekly picks |
| `lib.php` | Storage, video source, Claude, discovery and update logic |
| `assets/` | Interface (JS, CSS) |
| `manifest.php`, icons | Home-screen app |
| `assets/icons/` | App icon in each colorway |
| `CHANGELOG.md` | What changed in each version |
| `data/` | Your data and update backups, created on first run and blocked from web access |
