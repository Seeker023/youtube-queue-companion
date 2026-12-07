# Changelog

All notable changes to **YouTube Queue Companion** are documented in this file.

## [1.0.1] — 2026-12-08
### UI/UX Redesign
- **Studio Listening Deck (`player.html`, `player.css`, `player.js`):** Redesigned the dashboard with a warm-obsidian hardware console palette (`#110f0f` / `#1c1919` / `#242121`), spinning vinyl artwork indicator when playing, live status LED & monospace track counter (`01 / 06`), numbered queue rows, and crisp Lucide SVG icons (zero emoji UI).
- **Matching Studio Popup (`popup.html`, `popup.css`, `popup.js`):** Updated the toolbar popup with the same palette, active track thumbnail, live LED indicator, numbered queue items, and SVG transport controls.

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
