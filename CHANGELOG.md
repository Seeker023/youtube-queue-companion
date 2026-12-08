# Changelog

All notable changes to **YouTube Queue Companion** are documented in this file.

## [1.1.2] — 2026-12-08
### Figma & Precision SVG Upgrade
- **Figma Design File:** Created editable hardware deck in Figma (`https://www.figma.com/design/5BXHhdhNs77VdJUCTq4L4F`).
- **Curved SVG Radial Mode Dial (`player.html`, `player.css`):** Upgraded the 5-mode dial (`QUEUE`, `ROUTING`, `SHUFFLE`, `REPEAT`, `SPEED`) to true curved SVG arc segments with `<textPath>` labels and glowing cyan/amber strokes.
- **Metallic S-Curved SVG Tonearm (`player.html`, `player.css`):** Replaced straight CSS rectangles with a chrome-gradient S-curved SVG tonearm, gimbal base, counterweight, and angled headshell.

## [1.1.1] — 2026-12-08
### Performance & Responsiveness
- **Optimistic UI Updates (`player.js`):** Clicking Play/Pause, Tonearm, or any queued track now updates the turntable spin, tonearm angle, equalizer, and active track highlight immediately while reconciling with `background.js`.
- **Adaptive Telemetry (`player.js`):** Polls live playback telemetry every `500ms` while playing (and `1500ms` when paused) plus immediate refresh after transport commands.
- **Single-Pass Tab Routing (`background.js`):** Combined the `content.js` check and `<video>` state read in `SET_PLAYER_TAB` into a single `chrome.scripting.executeScript` call, cutting `ROUTE HERE` latency in half.

## [1.1.0] — 2026-12-08
### "DIAL // SPIN" Hardware UI Redesign
- **2-Column Anodized Hardware Chassis (`player.html`, `player.css`, `player.js`):**
  - Top fascia with corner hex screws, `YT // QUEUE`, glowing green sync LED, `DotGothic16` dot-matrix `04 / 07` counter, coral-red `+ ADD`, brushed-steel `SAVE ON YT`, and sliding `OBSIDIAN / ALUMINUM` switch.
  - Left deck with recessed turntable well, 5-mode **Radial Mode Dial** (`QUEUE`, `ROUTING`, `SHUFFLE`, `REPEAT`, `SPEED`), vertical **Pitch / Speed Fader** (`0.50x`–`2.00x`, double-click to reset `1.00x`), right-mounted clickable S-curved tonearm (rotates `8°`–`22°` with track progress), **OLED Transport Strip** with interactive 42-bar waveform scrubber, and **Output Tab Routing** bay (`ROUTE HERE` / `ACTIVE QUEUE TAB`).
  - Right bolted-on **Queue & Playlists Rack** with `DotGothic16` track indices, warm-amber active track glow, and animated 4-bar dot-matrix equalizer.
- **Core Playback & Tab Routing Fixes (`background.js`, `content.js`, `player.js`):**
  - Fixed `PLAYER_TOGGLE` when routing to a tab with no `<video>` (e.g., YouTube Home) so it loads and plays the active queued song immediately.
  - Added `SET_PLAYBACK_RATE` and fixed `SEEK_VIDEO` + waveform scrubbing.
  - Expanded automated test suite to **32 test cases** (`tests/run-tests.mjs`).

## [1.0.3] — 2026-12-08
### UI/UX & Live Sync Fixes
- **Screenshot-Inspired Matte Turntable + Frosted Glass Dock (`player.html`, `player.css`, `player.js`):** Darker obsidian turntable chassis (`#0f0f11` / `#17171a`), brushed metallic grooved platter with strobe rim, interactive S-curved tonearm (click the tonearm to Play/Pause!), and a floating frosted-glass transport pill with live `currentTime / remaining` seek bar.
- **Live Tab Injection & Telemetry Sync (`background.js`, `content.js`, `player.js`):**
  - Selecting **Play Queue Here** (`SET_PLAYER_TAB`) now injects `content.js` into already-open tabs and immediately syncs `isPlaying` and `currentIndex`.
  - Added `SYNC_PLAY_STATE`, `TAB_NAVIGATED`, `GET_PLAYER_TELEMETRY`, and `SEEK_VIDEO` so Play/Pause, seeking, and manual jumps to another queued song (`A` → manually play `E`) stay in sync with the active YouTube tab.

## [1.0.2] — 2026-12-08
### Fixed & Refined
- **Real Play/Pause sync (`background.js`, `manifest.json`):** Added `scripting` permission so `PLAYER_TOGGLE` directly toggles the YouTube `<video>` element on the active player tab and syncs `state.isPlaying` accurately—even on tabs that weren't refreshed after an extension reload.
- **Reliable Tab Scanning (`player.js`, `background.js`):** `Output Tab Routing` (`Scan Tabs`) now queries `chrome.tabs.query({})` directly and writes `ytqPlayerTabId` directly to `chrome.storage.local`, eliminating blank tab lists.
- **Beat YouTube Mix/Autoplay (`content.js`):** Trigger `TRACK_ENDED` at `duration - 0.6s` (600ms before the end) and pause the video when the queue finishes so YouTube's own Autoplay/Mix doesn't jump to a random video.
- **Focused Turntable UI (`player.html`, `player.css`, `player.js`):** Removed non-functional decorative elements (Pitch fader and 8-bar LED meter) and enlarged the vinyl platter (`292px` housing, `130px` center artwork label) as the clear centerpiece.

## [1.0.1] — 2026-12-08
### UI/UX Redesign
- **YQC-01 Tactile Turntable Console (`player.html`, `player.css`, `player.js`, `popup.*`):** Redesigned the dashboard as a direct-drive turntable console with a strobe-dot platter, spinning vinyl record with track artwork on the center label, articulated tonearm that swings onto the groove while playing, segmented LED meter, pitch fader detail, and an **Obsidian (Dark) / Aluminum (Light)** chassis theme toggle synced across the dashboard and popup.

### Fixed & Hardened
- **Unavailable / private video auto-skip (`content.js`):** Detects YouTube's error screen (`.ytp-error`, `ytd-player-error-message-renderer`) on the active player tab and automatically skips to the next queued track.
- **Shuffle history cleanup (`player.js`):** `removeTrack()` and `reorderQueue()` now remap and prune `state.history` so **Previous** in Shuffle mode never jumps to a deleted or shifted index.
- **Playlist migration safety (`player.js`):** Only removes the legacy `ytqPlaylists` key after per-playlist `ytqPl_<id>` writes succeed, preventing deleted playlists from reappearing if a sync quota error occurs.
- **Strict video ID validation & cooldown (`background.js`):** Enforces `/^[\w-]{11}$/` on incoming track IDs and uses a 1.5s `ytqLastEnded` cooldown to prevent duplicate `TRACK_ENDED` triggers.
- **Context invalidation & seeking guards (`content.js`):** Wrapped `chrome.runtime` / `chrome.storage` calls in safe helpers for stale tabs after extension reloads, and added `!video.seeking` to the near-end `timeupdate` guard.
- **Minimal manifest (`manifest.json`):** Removed unused `rules.json`, `declarativeNetRequestWithHostAccess`, and `music.youtube.com` for v1.
- **Documentation:** Added human-friendly `README.md`, `PROJECT_SUMMARY.txt`, and `CHANGELOG.md`.

### Added (Earlier v1 Iterations)
- **Native YouTube Tab Playback (`background.js`, `content.js`):** Replaced `youtube.com/embed` inside `chrome-extension://` (which triggered YouTube `Error 152-4` on label-owned music videos) with playback inside a dedicated YouTube tab.
- **Multi-Tab Queuing & Active YouTube Tabs Switcher (`background.js`, `player.html`, `player.js`):** Queue songs from any YouTube tab while another tab plays uninterrupted; switch which tab plays the queue without cutting off its current video.
- **Mix Panel & Watch Page Integration (`content.js`, `content.css`):** Added `+ Queue` and `Next` / `Play Next` buttons on watch pages, video cards, and right-side Mix/Playlist panel rows (`ytd-playlist-panel-video-renderer`), plus `+ Tab` in `popup.html`.
- **Per-Playlist Sync Storage (`player.js`):** Split playlists into `ytqPl_<id>` keys in `chrome.storage.sync` with derived thumbnail stripping to stay within the 8 KB per-item quota.
- **Automated Test Suite (`tests/run-tests.mjs`):** 13 mocked `chrome.*` test suites covering sequential playback, normal-tab continuation, Repeat All/One, Play Next, Shuffle + Previous history, multi-tab queuing, non-disruptive tab switching, cooldown dedup, `onRemoved` cleanup, and mutex serialization.
