# YouTube Queue Companion

Have you ever been listening to music on YouTube, found three more songs you want to hear next, and ended up with five tabs open or constantly copying and pasting links?

**YouTube Queue Companion** fixes that. It's a lightweight, personal browser extension (no servers, no accounts, no API keys) that lets you browse YouTube normally, click **`+ Queue`** on any song you like, and let them play one after another automatically.

---

## What It Does

- **One-Click Queuing Everywhere on YouTube**
  - Hover over any video on **Home**, **Search**, **Subscriptions**, **Suggested videos**, or inside a **Mix / Playlist panel** and click **`+ Queue`** (adds to the end) or **`Next`** (plays right after the current song).
  - On any **Watch page**, use the **`+ Queue`** and **`Play Next`** buttons right below the video.
  - Or click the extension icon in your toolbar and hit **`+ Tab`** to queue whatever video you're currently watching.

- **Plays Smoothly in Your Real YouTube Tab**
  - Instead of a cramped mini-embed that breaks on copyrighted music videos, songs play inside a real YouTube tab—so every video works at full quality.
  - Browse on `Tab 2` and keep adding songs while `Tab 1` keeps playing your queue in order.
  - Want to move playback to another open YouTube tab? Open the **Dashboard** → **Active YouTube Tabs** and click **Play Queue Here**. It won't cut off the video already playing on that tab; as soon as it finishes, your queue picks up right there.

- **Controls & Shortcuts**
  - Play / Pause, Previous, Next, Shuffle, and Repeat (**Off**, **All**, **One**).
  - Reorder your queue by dragging and dropping (or with the `↑` / `↓` buttons).
  - Keyboard shortcuts on the Dashboard:
    - `Space` — Play / Pause
    - `N` — Next song
    - `P` — Previous song (remembers your actual Shuffle history!)
    - `S` — Toggle Shuffle
    - `R` — Cycle Repeat mode

- **Save Playlists (Local + Straight to Your YouTube Account)**
  - Save your current queue as a named playlist, or create playlists from scratch—synced automatically across browsers signed into your profile.
  - Click **Save on YouTube** to open your queue (up to 50 tracks) as an instant YouTube playlist where you can click YouTube's native **Save** button to store it on your account—no Google login or OAuth setup needed.

---

## How to Install (Takes 30 Seconds)

1. Download or clone this repository to your computer.
2. Open Chrome, Brave, or Edge and go to `chrome://extensions` (or `edge://extensions`).
3. Turn on **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select this project folder.
5. Open YouTube, refresh any already-open YouTube tabs once, and you're ready to queue!

---

## Project Structure

| File | What it does |
| :--- | :--- |
| `manifest.json` | Extension setup (Manifest V3) |
| `background.js` | Manages the queue, playback state, tab switching, and auto-advance |
| `content.js` / `content.css` | Adds `+ Queue` / `Next` buttons on YouTube and watches for when a video ends |
| `player.html` / `player.js` / `player.css` | The Queue & Playlists Dashboard |
| `popup.html` / `popup.js` / `popup.css` | Quick toolbar popup for fast controls and `+ Tab` queuing |
| `tests/run-tests.mjs` | Automated Node.js test suite (13 scenarios) |
| `CHANGELOG.md` | History of changes and fixes |

---

## Running the Automated Tests

```bash
node tests/run-tests.mjs
```
