# YouTube Queue Companion — Roadmap & Discussed Ideas

This document captures the future enhancements and architectural ideas discussed during the initial design of **YouTube Queue Companion**.

---

## 1. Multiple Queues (Next Priority)
- **Goal:** Create, name, and switch between multiple independent queues (e.g., *Coding Lo-Fi*, *Late Night*, *Workout*), with optional per-tab queue assignment.
- **Planned State Shape (`schemaVersion: 2`):**
  ```json
  {
    "schemaVersion": 2,
    "activeQueueId": "q_default",
    "queues": {
      "q_default": {
        "id": "q_default",
        "name": "Main Queue",
        "tracks": [],
        "currentIndex": 0,
        "history": [],
        "playerTabId": null
      }
    }
  }
  ```

## 2. YouTube Music (`music.youtube.com`) Support
- Add `ytmusic-*` custom element selectors (`ytmusic-responsive-list-item-renderer`, `ytmusic-two-row-item-renderer`, `ytmusic-player-bar`) in `content.js` and re-enable `music.youtube.com` in `manifest.json`.

## 3. Mobile & Cross-Device Integration (Optional v2)
- **Android (PWA Web Share Target):** Lightweight static companion PWA with `share_target` in `manifest.webmanifest` so sharing from the YouTube Android app sends tracks directly into a room queue.
- **iOS (Shortcuts):** 2-step Share Sheet Shortcut posting shared YouTube URLs to `?add=<url>` or a lightweight sync endpoint.
- **Room-Code Sync:** Optional zero-login Room Code (`GET /api/rooms/:id/events` via SSE + `POST /api/rooms/:id/add`) so phone and desktop share a live queue.

## 4. Direct YouTube Account OAuth (Optional)
- Currently handled with zero setup via `https://www.youtube.com/watch_videos?video_ids=...` (up to 50 tracks).
- Optional future enhancement: Google OAuth + YouTube Data API v3 (`playlists.insert` / `playlistItems.insert`) for one-click background saving of playlists with 50+ tracks.
