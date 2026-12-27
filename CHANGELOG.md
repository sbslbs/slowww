# Changelog

All notable changes to slowww. Versions follow `MAJOR.MINOR.PATCH`; while the major version is 0, anything can still change.

## 0.19.0 · 2026-12-28

- No more nudging at the daily budget: Discover keeps showing its list instead of "That's it for today", and the Watch button no longer turns into "Watch anyway". The budget bar still shows the time over, and "Pause video at budget" stays as an option
- Continue watching: stopping a saved video now says "Back in Saved", and the ⋯ menu of a saved video has "Stop and remove" to drop it from Continue watching and Saved at once

## 0.18.1 · 2026-12-19

- Asks search engines and AI crawlers to stay out: a robots.txt that disallows everything (AI crawlers named one by one), a robots meta tag on the page and an X-Robots-Tag header on every reply

## 0.18.0 · 2026-12-18

- Taste and Discover: next to when you last made picks or re-sorted, a word says whether it's worth doing now: not needed yet, could help, or recommended. The Claude button gets a small dot when something is recommended
- The New picks and Re-sort dialogs say why: for picks, a week since the last round; for a re-sort, rounds since the last one, new micro-genres, channels not sorted yet or seeds waiting

## 0.17.1 · 2026-12-18

- History: a round no longer repeats the wish you wrote for it

## 0.17.0 · 2026-12-18

- New picks: tap a micro-genre for more of it, again for less, a third time for as usual. It stays until you change it, and the weekly round follows it too
- New picks: a field for anything else you'd like. Claude serves it first in the next round and can start a new micro-genre from it; it's used once
- Taste: an open micro-genre says when you asked for more or less of it

## 0.16.1 · 2026-12-16

- A video now counts as watched when you close it in its last 8 %, but at most its last 90 seconds (before: the last 8 %, which for an hour-long video was almost 5 minutes)
- Closing a video in that stretch shows the same end screen as watching it to the end, with the question whether it was worth your time

## 0.16.0 · 2026-12-07

- Discover and Saved: a filter chip only shows when picking it, together with the filters already on, still leaves videos (language included)
- Taste: an open micro-genre lists its channels, one short grey line each
- Shapes: a circle is a micro-genre, a diamond is a channel, both in the micro-genre's colors (micro-genre channel lists, most watched channels, the watch history, moved channels in the History)
- Taste evolution: tapping a genre in the timeline or in the History opens it in the list above and scrolls there
- Stats: point at (or tap) a bar in the last 14 days, or at today's bar at the top, to see which video it was, its channel and minutes, in a bubble that follows light or dark mode
- Stats: most watched channels show their micro-genre's color; the dots in Why you watched take their theme's color and show which video they were
- Watch history: cleaner entries, with one line below each video and none inside it. Your rating shows as a small grey thumb after the minutes; the bottom right corner holds Rate (until it's rated) and …, and the four rating buttons open over the entry with a go back button
- Watch history: two tabs. Watched & rated has every video you watched, plus the ones you rated without watching (with the video's length, marked not watched, on the day you rated them); Not interested has the videos you passed on, with the time, and … to bring one back. Together they replace the ratings list at the bottom of Taste

## 0.15.3 · 2026-12-07

- History: every change now remembers its micro-genres by id, not only by name, so the colored dots stay right after a rename. Older entries get their ids once, following the recorded renames (also when a backup is restored); names stay as they were at the time

## 0.15.2 · 2026-12-07

- Filter chips stay in one row on every screen and scroll sideways (with the mouse wheel too); a soft fade shows there are more. Fixes the gap under the language chip on wider screens
- History: each moved channel or video is one line with its old and new micro-genre, in a simple list (stacked on phones); long names are shortened with … and show in full on hover. A brighter line between days, a full-width line between kinds of change and, on phones, the same line but shorter between channels

## 0.15.1 · 2026-12-06

- Taste: the Claude button opens the same small menu as the refresh button in Discover, with New picks and Re-sort my genres (and when each last ran); each opens its own short dialog
- Languages for videos from before 0.15 are now filled in right after the update, instead of waiting for the next channel check. If YouTube doesn't answer, slowww tries again later instead of guessing from the title
- Taste evolution (was How your taste evolved) without the long explanation; All changes is now History
- History is more compact: each change is one row with a small label (new theme, new, split, merged, renamed, moved, loose fit) and the genres as colored chips, new themes included. A micro-genre made in a re-sort shows where it split off from. Re-sorts no longer show Claude's prose summary, since the chips show the same; videos marked as only a rough fit appear as loose fit
- Fixed: re-sorting by hand (Copy prompt) didn't open

## 0.15.0 · 2026-12-06

- A new day can start later than midnight: Settings → Limits → "A new day starts at" (midnight up to 06:00). With 03:00, watching at 1 am still counts for the evening before, and the date at the top follows along
- Taste map: the same layout on phone and computer (it just scales). Every theme is one connected area again: themes that share micro-genres are placed next to each other, and a theme's bubbles are pulled together until they touch. Only if that's impossible are they joined by a thin neck that bends around other bubbles (the idea of Bubble Sets)
- One home per channel and per video: each sits in exactly one micro-genre (a seed's video also sits loosely in the closest one). Channels and videos that were in two keep the first until the next re-sort
- Discover and Saved: Rate in the … menu, like in Continue watching: the thumbs show right in the card and the video stays where it is (a "not worth it" takes it out of Discover and Saved)
- Share in every … menu and in the watch history: the phone's share sheet, or the link is copied
- Watch history: a rating can only be changed with … → Rate again; pages now open at the top
- After a video: only Go back, no extra Close button
- Videos not sorted into your taste yet are called newcomer (also in the change list)
- Language filter in Discover and Saved: a small round chip with a voice wave in front of the filters; its menu lists the languages with a count. The language comes from YouTube, otherwise from the title's script or the channel's other videos, and is filled in for existing videos at the next refresh
- Re-sort moved into the Claude button at the top of Taste, next to new picks; it no longer has its own box
- All changes in the timeline lists each moved channel or video with its old and new micro-genre as colored chips and an arrow; merges and renames look the same, and the whole re-sort summary is kept
- Timeline: names show when you point at a line (or tap it), the others dim; micro-genres in two themes are drawn as two stripes

## 0.14.1 · 2026-12-06

- The timeline's thickness is now worked out from your whole history: for each day (each week once the history is long), slowww replays what you watched, rated, saved and followed and calculates how strong each micro-genre was then, with the same formula as the map. It works for everything you already watched, and uses today's sorting so the lines stay consistent

## 0.14.0 · 2026-12-06

- Re-sort my genres: a new box in Taste. Claude looks at everything sorted so far (your channels, single videos, loose fits and seeds, with what YouTube says about them) and moves what fits better elsewhere (up to 30 at a time), renames, merges or splits micro-genres. Taste shows what changed. Works with the API key or by copy and paste
- Loose fits: a video that fits a micro-genre only roughly is marked as a loose fit. It counts less for that genre's strength, and Claude sees it again in later rounds, so it can move once a better micro-genre exists
- Seeds: when a video fits nothing, Claude may start a seed, a micro-genre with a single video. Seeds stay forever but don't appear on the map until a second video or a channel joins; then they become real micro-genres. Meanwhile the video sits loosely in the closest micro-genre, so it's never grey
- Micro-genre ids never change; names can be sharpened unless you locked them, and merged micro-genres are kept with a note where they went
- How your taste evolved: a timeline in Taste with every micro-genre as a line from when it appeared until now (or until it was merged), thicker when it was stronger, with markers for rounds and re-sorts, and a list of all changes. Strength is recorded from now on, after every round and re-sort; the full change log is kept
- Up to 10 themes instead of 8: every colorway has two more colors
- Tapping a bubble on the map scrolls to that micro-genre in the list on desktop too, when it's out of view

## 0.13.0 · 2026-12-06

- Watch history has no limit anymore: the newest 400 entries stay in the main data file, older ones move to an archive file instead of being deleted. The Watch history page and its search include everything (200 videos at a time, then "Show more"), and backups include the archive
- Better sorting into micro-genres: every video you watched, rated, saved or started now goes into the closest micro-genre instead of being skipped; only videos you disliked or marked not interested may stay unsorted
- Claude now sees what YouTube says about unsorted videos and channels: the YouTube category, a few tags and the start of the description (links, hashtags, timestamps and sponsor lines removed)
- This information is kept in a small separate file for everything you watched, rated, saved or hid and for all channels you follow; it's filled in the background with the next feed refresh, also for videos from before this version

## 0.12.3 · 2026-12-04

- Saving or removing a video: the line runs only where you tapped; in the other list the video is already there as a normal card
- Continue watching: Save works like the other buttons (the line, then it says Remove), and Stop watching moves a saved video to Saved right away
- Lists no longer flicker when they're redrawn, for example when a channel gets its trying flag
- Captions start off; YouTube's CC button still turns them on

## 0.12.2 · 2026-12-04

- Try channel has a new symbol, a little flag like the one on a first bike
- Tapping Try channel works like the other buttons: the line runs for 3 seconds (tap again to undo), then the button goes
- A channel you're trying gets the flag after its name everywhere its videos show up; "…" has Stop trying
- Tapping the tab you're already on scrolls back to the top

## 0.12.1 · 2026-12-03

- Continue watching: Save and Try channel are buttons on the card; "…" has Rate and Stop watching
- Rate in Continue watching only rates: the thumbs appear in the card (Save and Try channel step aside), a round arrow closes them, and the video stays where it is
- Saved: the button says Remove (the filled bookmark shows it's saved), and Try channel is a button on the card
- A channel you're trying shows a filled Try channel button; tap it again to stop trying
- Symbols next to every item in the "…" menus
- The line under a tapped button runs 3 seconds instead of 5 (the undo note too), and no longer starts over when you switch tabs

## 0.12.0 · 2026-12-03

- A fourth rating, "okay" (a thumb on its side), for videos that were fine but nothing more; it counts only a little for your taste and tells Claude not to look for more of the same
- Watch history is its own page under Stats, with a search; tap any video there to watch it again. Stats keeps the latest few
- Once a video is rated, history shows just your rating; tap it or "…" to change it
- Calmer card buttons: the button you tap turns on in a light tint of the main color, a thin line runs out under it (tap again to undo), then the card fades away. No more undo boxes with a timer
- Discover: Save and "× Not interested". Hovering Save fills the bookmark
- Saved: the Saved button has a filled bookmark (hovering empties it) and removes the video; "…" has "Not interested", which also keeps it out of Discover
- Continue watching: "…" has Rate, Save or Unsave, and Remove. A saved video you remove from Continue watching goes back to Saved, and a started video no longer shows up in both lists
- Actions from a "…" menu take the card away at once, with a short note to undo
- "Try channel" in a card's "…" menu for channels you don't follow
- When a video from a channel you don't follow ends, a "Try channel" button sits next to "Go back"
- Channel videos stay in Discover until you watch them, hide them with × or unfollow the channel; each refresh only adds new ones. Up to 10 recent videos are checked per channel (was 6)
- Saving a video in Discover no longer shows its undo countdown in Saved as well

## 0.11.13 · 2026-12-03

- A session that runs past midnight continues as a new entry for the new day, so day totals, bars and Recently watched agree; an earlier session that crossed midnight is split once
- Videos remember the micro-genre they were found for when you save, start or watch them, so they keep their color after Discover moves on
- The leftover data of the old Learn list is removed

## 0.11.12 · 2026-12-03

- A video found for one of your micro-genres keeps that genre's color everywhere (Saved, Continue watching, Recently watched, the bars), not only in Discover and before watching

## 0.11.11 · 2026-12-02

- Videos that aren't sorted into your taste yet get a grey dot in Discover and Saved, like unsorted time in the bars

## 0.11.10 · 2026-12-02

- The tab highlight on phones is filled with the main color (icon and label white) and slides with a gentle ease instead of a bounce

## 0.11.9 · 2026-12-02

- The tab bar on phones looks like iOS: fully round, with a slightly wider highlight that slides from tab to tab (darker than the bar in dark mode), and slightly larger icons and labels
- The Taste icon is a simpler fingerprint whose lines don't touch

## 0.11.8 · 2026-12-02

- The dot that marks a new version sits right after the word "Settings", centered on it, and also appears next to "Updates" in Settings
- Older watch history is completed once: sessions get back their channel (so their theme color shows everywhere) and their start time, which was hidden in the session id all along

## 0.11.7 · 2026-12-02

- Today's bar shows each video as its own block, in the order you watched, with a thin line between videos; sessions of the same video in a row join into one block
- Recently watched is grouped by day: each video appears once per day with one rating, the total minutes and a line per session with its time and why (times are saved from this version on)
- A rating shows up the same everywhere the video is listed

## 0.11.6 · 2026-12-02

- Stats: the bars under "By theme, last 7 days" all start and end at the same place

## 0.11.5 · 2026-12-02

- slowww no longer follows the device's Reduce Motion setting, so the bar always grows in slowly before a video

## 0.11.4 · 2026-12-02

- Today's bar fills up in the order you watched, so new minutes are added on the right
- The bar stays current: it updates while you watch, when you come back to slowww (also as a home-screen app), when you switch tabs and every few minutes
- The bar at the top is a little thicker on phones
- Before a video, its minutes grow into the bar slowly

## 0.11.3 · 2026-12-02

- The www in the logo at the top left is no longer colored; the app icon still follows the colorway
- Light or dark: under Settings → Colors, choose Automatic (like your device), Light or Dark
- Saved only shows "Continue watching" when there's a video to continue

## 0.11.2 · 2026-12-02

- The rating is one rounded control with three parts and new, rounder thumbs, ordered from not worth it to really good
- The screen after a video is centered and shows today's minutes like the screen before it ("23 + 12 min of 60 min today")

## 0.11.1 · 2026-12-02

- Channels take their current name when your channels are checked, so a renamed channel shows its new name everywhere
- Channels that can't be found on YouTube anymore are listed at the top of Manage channels, with a Remove button; the refresh message says how many
- A video that was deleted or made private says so on its card; playing it explains what happened and offers to remove it from Saved

## 0.11.0 · 2026-12-01

- Once today's budget is used up, Discover shows "That's it for today" instead of the list; "Show the list anyway" brings it back for the rest of the day
- A third rating, two thumbs up, for videos that were really good; it counts more for your taste map and picks
- Manage channels lists channels you haven't watched in three months under "Quiet lately", to keep or remove (channels from before this version count from today, unless you watched them earlier)
- The player's buttons follow the colorway

## 0.10.2 · 2026-12-01

- Taste details show a single line: since when, how many channels and the trend
- Files that earlier versions shipped and no longer use (the old `icons/` folder, `manifest.webmanifest`, three unused icons) are deleted once after updating
- After 8 wrong passwords in a row, the login pauses for 15 minutes

## 0.10.1 · 2026-12-01

- Fixed: the browser tab icon didn't show on many servers, because the folder `/icons/` is reserved by Apache; the icons now live in `assets/icons/`
- The iPhone home-screen icon no longer gets black corners
- An app installed on Android or from Chrome now uses the colorway's icon too (the manifest is generated by `manifest.php`)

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
