# Changelog

All notable changes to slowww. Versions follow `MAJOR.MINOR.PATCH`; while the major version is 0, anything can still change.

## 0.10.0 · 2026-12-01

- Three colorways under Settings → Colors: Ultramarine (standard), Neon and Greyscale, each with a main color and eight theme colors; the logo's www and the app icon follow the main color
- Ultramarine reordered so neighboring colors are easier to tell apart; your themes keep their colors
- Text on the taste-map bubbles turns dark where white would be hard to read
- Taste details are shorter: since when, how many channels, why, and a few channel names
- The axis words on the "why" field are set apart as small labels
- Optional automatic updates: the scheduled refresh installs new versions once a day, with a backup first
- The setup guide explains how to block youtube.com on computer, iPhone and Android while slowww keeps working

## 0.9.4 · 2026-12-01

- Video titles stop after two lines
- A pick's note sits in a grey bubble; on phones its spike points at the Watch button
- Micro-genres share their theme's color and brightness, in the list, the map, the bars and the dots on videos
- Videos that aren't sorted into a theme yet show in light grey
- Time over your budget is shown with fine stripes
- The watch screen adds the video in full color, with lighter numbers
- New "Theme colors" page in Settings shows the eight colors and which theme uses each; the taste map keeps to eight themes, one color each
- No double line at the end of the list; the buttons next to page titles sit a little higher

## 0.9.3 · 2026-12-01

- The watch screen is simpler: no title, just today's time as a bar with this video added as a light block that grows in ("22 + 12 min of 60 min today")
- For videos you've started, only the remaining minutes count
- "just bored" is gone from the reasons
- Micro-genres in two themes show as a bar split in two halves instead of hatching
- Each video shows the color of its micro-genre before the channel name (hover for the name on desktop)
- Saved has the same theme and micro-genre filters as Discover
- "Later" is now "Save"; adding a video by link needs only the link
- Desktop: two columns of videos from 1140px wide, smaller buttons aligned with the bottom of the thumbnail; a pick's note opens from the quote mark in the thumbnail's corner
- Taste: the list of themes and micro-genres sits next to the map on wide screens and under it on phones; tap a bubble or a row to see details
- Stats: on wide screens, "Why you watched" shows the list next to the field
- Less space between the header and the page title

## 0.9.2 · 2026-12-01

- No more double lines between sections

## 0.9.1 · 2026-12-01

- Queue is now called Saved

## 0.9.0 · 2026-12-01

About the videos only.

- Learn instead is gone, along with learned time in the header and stats
- Today's progress bar is split by theme, so you see what you've been watching
- Stats is its own tab again, with each theme's share of the last week and colored day bars; Taste is its own tab with a new icon
- Settings is a short list: Channels, Limits and lists, Keys, Updates, Backups and Scheduled refresh each open their own page
- "Automatic updates" is now "Scheduled refresh", so it isn't confused with app updates
- Backups: your data and earlier versions in one place; earlier versions can be deleted one by one or all at once
- Notes for Claude is gone; Claude works from your taste map and history
- The header sits a little lower on iPhones, clear of the status bar
- On phones, a slimmer iOS-style look: logo and today's time on one line with a thin bar, large page titles, true black, and a softer highlight in the tab bar
- My list is now called Queue
- Why you're watching: tap a spot on a field from relaxed to focused and from feeling to mind. Saved as a position, so the words can change; Claude freshens them each round, and older answers are converted automatically
- Stats shows where your reasons sit on the same field
- Videos from micro-genres in two themes show hatched in both colors; time over your budget is dimmed
- "Try channel" is just "Try"; on desktop a pick's note appears when you hover the video, so rows stay even

## 0.8.0 · 2026-12-01

Five tabs and a floating bar.

- Taste and Stats are now one tab, "You": your numbers, taste map, last 14 days, searches and history on one page
- On phones, the tab bar floats as a rounded bar above the bottom edge instead of leaving an empty strip
- The header keeps clear of the iPhone status bar, so the logo and watch time aren't blurred
- Smaller number tiles on phones

## 0.7.0 · 2026-11-30

Less on screen.

- Header: today's watch time sits next to the logo, so the header is much smaller
- Short explanation texts at the top of each tab are gone; Settings texts are shorter
- Taste map: theme names left out of the map, the legend above already names them
- Taste tab: "How your picks are found" is now "Your searches", with a one-line explanation
- Discover: one refresh button with two choices, new channel videos or new picks; the channel settings button moved out (Manage channels is in Settings)
- A pick's reason now sits under the buttons as a small note, without the search words, so every video card has the same layout
- Phone buttons look like on desktop again, with an X to hide; "Try channel" is just "Try" on phones
- My list: only Seen and Remove (Hide would also have counted as "not interested")

## 0.6.0 · 2026-11-30

Discover in one list.

- Discover shows channel videos and picks together; small filters narrow it to channels or picks, a theme, then a micro-genre
- Picks are spread over the week so they mix in with new uploads
- Saving a video to My list takes it out of Discover (with undo)
- Search for a specific video
- On phones, video buttons are labelled with words instead of icons
- Videos older than a year show years and months
- Taste map: every bubble shows its name, theme names sit right at their outlines and are never left out
- Taste tab: no more rename, hide, merge, recent changes or profile summary; Claude takes care of the map
- Settings: "Notes for Claude" replaces the taste profile text; Claude reads it but no longer rewrites it
- Undo buttons in your ratings line up

## 0.5.0 · 2026-11-30

A map of your taste.

- Taste map: themes as soft areas, micro-genres as bubbles, genres in two themes as yin-yang bubbles
- Your taste is now a lasting register of micro-genres that Claude refines each round instead of rewriting
- Each round only sends what's new since the last one
- Bubble size comes from what you actually watch, rate and save; quiet genres turn dormant, new ones get a dashed ring
- Tap a bubble for why it's there, its channels and searches
- Rename, hide or merge micro-genres; your changes always win
- Searches are grouped by micro-genre; recent changes to your map are listed below it

## 0.4.0 · 2026-11-30

Discover, Taste and quicker ratings.

- Discover: channels and picks in one tab, switch between them at the top
- Refresh buttons top right; new picks open a short guide (automatic with a Claude key, or by hand)
- Every video: Later, Seen and ✕ right on the card; Later shows "Saved"
- Seen asks whether it was worth it; rated videos fade out after a few seconds with Undo
- New Taste tab: your taste profile, how your picks are found, and your rating history with Undo
- Taste profile is edited in Settings; the "In your own words" box is gone
- Settings: setup guide at the top right; key fields no longer show example keys
- My list and Learn: add new things with the + button at the top right
- Full-width layout with a two-column list on large screens
- Learn tab fixed on phones

## 0.3.0 · 2026-11-30

My list and a new look.

- My list: "Continue watching" shows videos you've started, with progress; "Saved for later" below
- Progress line on every thumbnail you've started
- Cards are calmer: Watch, Later and a ⋯ menu with Already seen, More like this, Less like this, Not interested
- Already seen: removes a video everywhere without counting watch time
- Manage channels: its own page with search, subscription check and CSV import (out of Settings)
- Channel filter removed from the list
- Timezone is now a dropdown, with your device's timezone suggested
- Setup guide opens from a button and closes with an X
- New look: Roboto Flex, ultramarine highlight, "slowing down" wordmark, new www app icon
- Tab bar with icons on phones
- Learning in signal orange: a line inside the daily meter, stacked with watch time in the stats
- Over budget now shows as stripes
- Log exact minutes and the day (today, yesterday, the day before); remove logged times again
- Updates no longer copy documentation files to the server

## 0.2.0 · 2026-11-30

One-click updates.

- Settings → Updates: check for and install new versions from GitHub
- Automatic backup before every update; restore any of the last 5 versions
- Daily update check with a dot on the Settings tab when something's new
- Optional GitHub token for private repositories
- Safety checks: version must match the release tag, unsafe zip files are rejected

## 0.1.0 · 2026-11-30

First public version.

- Channels: new long-form videos from channels you picked, as a short list that ends
- Discover: weekly picks from new channels, chosen by Claude from an evolving taste profile (automatic with an API key, or by hand)
- Ratings that shape future picks
- Watch later, with a note on why you saved each video
- Daily watch budget, a short pause before playing, no end-screen suggestions
- Stats on watch time, reasons and channels, plus a "learn instead" list
- Works on phones as a home-screen app
