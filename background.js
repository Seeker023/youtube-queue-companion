const DEFAULT_STATE = {
  schemaVersion: 1,
  queue: [],
  currentIndex: 0,
  history: [],
  isPlaying: false,
  shuffle: false,
  repeat: 'off', // 'off' | 'all' | 'one'
  playbackRate: 1.0
};

const VIDEO_ID_RE = /^[\w-]{11}$/;
const TRACK_END_COOLDOWN_MS = 1500;

let stateLock = Promise.resolve();
function withStateLock(fn) {
  const next = stateLock.then(fn, fn);
  stateLock = next.catch(() => {});
  return next;
}

async function getQueueState() {
  const data = await chrome.storage.local.get(['ytqState']);
  const raw = data.ytqState && typeof data.ytqState === 'object' ? data.ytqState : {};
  const queue = Array.isArray(raw.queue) ? raw.queue : [];
  const currentIndex =
    typeof raw.currentIndex === 'number' && raw.currentIndex >= 0
      ? Math.min(raw.currentIndex, Math.max(0, queue.length - 1))
      : 0;
  return {
    ...DEFAULT_STATE,
    ...raw,
    schemaVersion: 1,
    queue,
    currentIndex,
    history: Array.isArray(raw.history) ? raw.history : []
  };
}

async function saveQueueState(nextState) {
  const sanitized = {
    ...DEFAULT_STATE,
    ...nextState,
    schemaVersion: 1,
    history: Array.isArray(nextState.history) ? nextState.history.slice(-50) : []
  };
  await chrome.storage.local.set({ ytqState: sanitized });
  return sanitized;
}

async function getPlayerTab() {
  const { ytqPlayerTabId } = await chrome.storage.local.get(['ytqPlayerTabId']);
  if (ytqPlayerTabId) {
    try {
      const tab = await chrome.tabs.get(ytqPlayerTabId);
      if (tab && tab.url && tab.url.includes('youtube.com')) {
        return tab;
      }
    } catch {
      await chrome.storage.local.remove(['ytqPlayerTabId']);
    }
  }
  const tabs = await chrome.tabs.query({ url: '*://www.youtube.com/*ytq_player=1*' });
  if (tabs.length > 0) {
    await chrome.storage.local.set({ ytqPlayerTabId: tabs[0].id });
    return tabs[0];
  }
  return null;
}

async function playTrackInYouTubeTab(track, focusTab = false) {
  if (!track || !VIDEO_ID_RE.test(track.videoId)) return null;
  const targetUrl = `https://www.youtube.com/watch?v=${track.videoId}&ytq_player=1`;
  const existing = await getPlayerTab();

  if (existing) {
    const updated = await chrome.tabs.update(existing.id, {
      url: targetUrl,
      active: focusTab
    });
    if (focusTab && updated.windowId) {
      await chrome.windows.update(updated.windowId, { focused: true }).catch(() => {});
    }
    return updated;
  }

  const created = await chrome.tabs.create({
    url: targetUrl,
    active: focusTab
  });
  await chrome.storage.local.set({ ytqPlayerTabId: created.id });
  return created;
}

async function openOrFocusDashboard() {
  const playerUrl = chrome.runtime.getURL('player.html');
  const tabs = await chrome.tabs.query({ url: playerUrl + '*' });

  if (tabs.length > 0) {
    const tab = tabs[0];
    await chrome.tabs.update(tab.id, { active: true });
    if (tab.windowId) {
      await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
    }
    return tab;
  }

  return chrome.tabs.create({ url: playerUrl, active: true });
}

function normalizeTrack(track) {
  if (!track || !VIDEO_ID_RE.test(track.videoId || '')) {
    throw new Error('Invalid YouTube video ID');
  }
  return {
    uid: track.uid || `${track.videoId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    videoId: track.videoId,
    title: (track.title || 'YouTube Video').trim(),
    channel: (track.channel || 'YouTube').trim(),
    thumbnail: track.thumbnail || `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`,
    addedAt: track.addedAt || Date.now()
  };
}

async function advanceTrack(direction = 1, autoAdvance = false, focusTab = false, overrideTabId = null, overrideBaseIndex = null) {
  const state = await getQueueState();
  if (state.queue.length === 0) return { state, finished: false };

  const baseIndex = overrideBaseIndex !== null ? overrideBaseIndex : state.currentIndex;

  if (autoAdvance && state.repeat === 'one') {
    const current = state.queue[baseIndex];
    const targetTabId = overrideTabId || (await getPlayerTab())?.id;
    if (targetTabId) {
      chrome.tabs.sendMessage(targetTabId, { type: 'PLAYER_CMD', cmd: 'replay' }).catch(() => {});
    } else {
      await playTrackInYouTubeTab(current, focusTab);
    }
    return { state, finished: false };
  }

  let nextIndex;
  let nextHistory = [...state.history];

  if (direction < 0) {
    if (state.shuffle && nextHistory.length > 0) {
      nextIndex = nextHistory.pop();
      if (nextIndex < 0 || nextIndex >= state.queue.length) {
        nextIndex = baseIndex > 0 ? baseIndex - 1 : state.queue.length - 1;
      }
    } else {
      nextIndex = baseIndex > 0 ? baseIndex - 1 : state.queue.length - 1;
    }
  } else if (state.shuffle && state.queue.length > 1) {
    nextHistory.push(baseIndex);
    do {
      nextIndex = Math.floor(Math.random() * state.queue.length);
    } while (nextIndex === baseIndex);
  } else {
    nextIndex = baseIndex + 1;
    if (nextIndex >= state.queue.length) {
      if (state.repeat === 'all' || !autoAdvance) {
        nextHistory.push(baseIndex);
        nextIndex = 0;
      } else {
        const stopped = await saveQueueState({ ...state, currentIndex: baseIndex, isPlaying: false });
        return { state: stopped, finished: true };
      }
    } else {
      nextHistory.push(baseIndex);
    }
  }

  const nextState = await saveQueueState({
    ...state,
    currentIndex: nextIndex,
    history: nextHistory,
    isPlaying: true
  });
  const nextTrack = nextState.queue[nextIndex];
  if (overrideTabId) {
    await chrome.storage.local.set({ ytqPlayerTabId: overrideTabId });
    await chrome.tabs.update(overrideTabId, {
      url: `https://www.youtube.com/watch?v=${nextTrack.videoId}&ytq_player=1`
    });
  } else {
    await playTrackInYouTubeTab(nextTrack, focusTab);
  }
  return { state: nextState, finished: false };
}

chrome.tabs.onRemoved.addListener((tabId) => {
  withStateLock(async () => {
    const { ytqPlayerTabId } = await chrome.storage.local.get(['ytqPlayerTabId']);
    if (ytqPlayerTabId === tabId) {
      await chrome.storage.local.remove(['ytqPlayerTabId']);
      const state = await getQueueState();
      if (state.isPlaying) {
        await saveQueueState({ ...state, isPlaying: false });
      }
    }
  });
});

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(['ytqState']);
  if (!existing.ytqState) {
    await saveQueueState(DEFAULT_STATE);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  withStateLock(async () => {
    try {
      switch (message.type) {
        case 'ADD_TO_QUEUE': {
          const state = await getQueueState();
          const track = normalizeTrack(message.track);
          const mode = message.mode || 'end'; // 'end' | 'next'
          const queue = [...state.queue];

          if (queue.length === 0) {
            queue.push(track);
            await saveQueueState({ ...state, queue, currentIndex: 0 });
          } else if (mode === 'next') {
            const insertAt = Math.min(state.currentIndex + 1, queue.length);
            queue.splice(insertAt, 0, track);
            await saveQueueState({ ...state, queue });
          } else {
            queue.push(track);
            await saveQueueState({ ...state, queue });
          }

          if (message.openPlayer) {
            await openOrFocusDashboard();
          }

          sendResponse({ ok: true, track, queueLength: queue.length });
          break;
        }

        case 'PLAY_INDEX': {
          const state = await getQueueState();
          if (state.queue.length === 0) {
            sendResponse({ ok: false, error: 'Queue is empty' });
            break;
          }
          const idx = Math.max(0, Math.min(message.index ?? 0, state.queue.length - 1));
          const track = state.queue[idx];
          const history = idx !== state.currentIndex ? [...state.history, state.currentIndex] : state.history;
          await saveQueueState({ ...state, currentIndex: idx, history, isPlaying: true });
          await playTrackInYouTubeTab(track, Boolean(message.focusTab));
          sendResponse({ ok: true });
          break;
        }

        case 'PLAYER_TOGGLE': {
          const state = await getQueueState();
          if (state.queue.length === 0) {
            sendResponse({ ok: false, error: 'Queue is empty' });
            break;
          }
          const tab = await getPlayerTab();
          const currentTrack = state.queue[state.currentIndex] || state.queue[0];
          if (!tab) {
            await saveQueueState({ ...state, isPlaying: true });
            await playTrackInYouTubeTab(currentTrack, Boolean(message.focusTab));
            sendResponse({ ok: true, isPlaying: true });
            break;
          }

          let nextPlaying = !state.isPlaying;
          let toggled = false;
          let hasVideo = false;
          if (chrome.scripting && chrome.scripting.executeScript) {
            try {
              const results = await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                func: () => {
                  const v = document.querySelector('video.html5-main-video') || document.querySelector('video');
                  if (!v) return { hasVideo: false };
                  if (v.paused) {
                    v.play().catch(() => {});
                    return { hasVideo: true, playing: true };
                  }
                  v.pause();
                  return { hasVideo: true, playing: false };
                }
              });
              const res = results && results[0] && results[0].result;
              if (res && res.hasVideo) {
                hasVideo = true;
                nextPlaying = Boolean(res.playing);
                toggled = true;
              }
            } catch {
              // Fallback below
            }
          }

          if (!hasVideo && !toggled) {
            // Selected tab has no <video> (e.g., YouTube Home/Search) -> load currentTrack there
            await saveQueueState({ ...state, isPlaying: true });
            await playTrackInYouTubeTab(currentTrack, Boolean(message.focusTab));
            sendResponse({ ok: true, isPlaying: true });
            break;
          }

          if (!toggled) {
            try {
              await chrome.tabs.sendMessage(tab.id, { type: 'PLAYER_CMD', cmd: 'toggle' });
            } catch {
              await playTrackInYouTubeTab(currentTrack, Boolean(message.focusTab));
              nextPlaying = true;
            }
          }

          await saveQueueState({ ...state, isPlaying: nextPlaying });
          sendResponse({ ok: true, isPlaying: nextPlaying });
          break;
        }

        case 'PLAYER_NEXT': {
          await advanceTrack(1, false, Boolean(message.focusTab));
          sendResponse({ ok: true });
          break;
        }

        case 'PLAYER_PREV': {
          await advanceTrack(-1, false, Boolean(message.focusTab));
          sendResponse({ ok: true });
          break;
        }

        case 'TRACK_ENDED': {
          const state = await getQueueState();
          const senderTabId = sender.tab?.id || null;
          const playerTab = await getPlayerTab();
          let baseIndex = state.currentIndex;
          if (playerTab) {
            if (senderTabId !== playerTab.id) {
              sendResponse({ ok: false, reason: 'not_active_player_tab' });
              break;
            }
          } else {
            const idx = state.queue.findIndex((t) => t.videoId === message.videoId);
            if (idx === -1) {
              sendResponse({ ok: false, reason: 'not_in_queue' });
              break;
            }
            baseIndex = idx;
          }

          const endedKey = `${senderTabId}:${message.videoId || ''}`;
          const now = Date.now();
          const { ytqLastEnded } = await chrome.storage.local.get(['ytqLastEnded']);
          if (
            ytqLastEnded &&
            ytqLastEnded.key === endedKey &&
            now - ytqLastEnded.at < TRACK_END_COOLDOWN_MS
          ) {
            sendResponse({ ok: false, reason: 'duplicate_track_ended' });
            break;
          }

          await chrome.storage.local.set({ ytqLastEnded: { key: endedKey, at: now } });
          const result = await advanceTrack(1, true, false, senderTabId, baseIndex);
          sendResponse({ ok: true, finished: result.finished });
          break;
        }

        case 'GET_YT_TABS': {
          const playerTab = await getPlayerTab();
          const allTabs = await chrome.tabs.query({});
          const tabs = allTabs.filter((t) => t.url && t.url.includes('youtube.com'));
          const list = tabs.map((t) => ({
            id: t.id,
            title: (t.title || 'YouTube').replace(/\s*-\s*YouTube$/, '').trim(),
            url: t.url || '',
            active: Boolean(t.active),
            isQueueTab: Boolean(playerTab && t.id === playerTab.id)
          }));
          sendResponse({ ok: true, tabs: list, playerTabId: playerTab?.id || null });
          break;
        }

        case 'SET_PLAYER_TAB': {
          if (!message.tabId) {
            sendResponse({ ok: false, error: 'Missing tabId' });
            break;
          }
          await chrome.storage.local.set({ ytqPlayerTabId: message.tabId });

          // Ensure content.js is active on already-open tabs and sync live state
          if (chrome.scripting && chrome.scripting.executeScript) {
            try {
              await chrome.scripting.executeScript({
                target: { tabId: message.tabId },
                files: ['content.js']
              });
            } catch {
              // Ignore if tab cannot be scripted
            }
            try {
              const results = await chrome.scripting.executeScript({
                target: { tabId: message.tabId },
                func: () => {
                  const v = document.querySelector('video.html5-main-video') || document.querySelector('video');
                  const u = new URL(window.location.href);
                  const vid = u.searchParams.get('v') || null;
                  return {
                    paused: v ? v.paused : true,
                    videoId: vid
                  };
                }
              });
              const info = results && results[0] && results[0].result;
              if (info) {
                const state = await getQueueState();
                const idx = info.videoId ? state.queue.findIndex((t) => t.videoId === info.videoId) : -1;
                await saveQueueState({
                  ...state,
                  isPlaying: !info.paused,
                  ...(idx !== -1 ? { currentIndex: idx } : {})
                });
              }
            } catch {
              // Ignore telemetry sync error
            }
          }

          sendResponse({ ok: true, playerTabId: message.tabId });
          break;
        }

        case 'SYNC_PLAY_STATE': {
          const senderTabId = sender.tab?.id || null;
          const playerTab = await getPlayerTab();
          if (!playerTab || senderTabId !== playerTab.id) {
            sendResponse({ ok: false, reason: 'not_active_player_tab' });
            break;
          }
          const state = await getQueueState();
          const idx = message.videoId ? state.queue.findIndex((t) => t.videoId === message.videoId) : -1;
          await saveQueueState({
            ...state,
            isPlaying: Boolean(message.isPlaying),
            ...(idx !== -1 ? { currentIndex: idx } : {})
          });
          sendResponse({ ok: true });
          break;
        }

        case 'TAB_NAVIGATED': {
          const senderTabId = sender.tab?.id || null;
          const playerTab = await getPlayerTab();
          if (!playerTab || senderTabId !== playerTab.id) {
            sendResponse({ ok: false });
            break;
          }
          const state = await getQueueState();
          const idx = message.videoId ? state.queue.findIndex((t) => t.videoId === message.videoId) : -1;
          if (idx !== -1 && idx !== state.currentIndex) {
            await saveQueueState({ ...state, currentIndex: idx });
          }
          sendResponse({ ok: true });
          break;
        }

        case 'GET_PLAYER_TELEMETRY': {
          const tab = await getPlayerTab();
          if (!tab) {
            sendResponse({ ok: false, reason: 'no_player_tab' });
            break;
          }
          if (!chrome.scripting || !chrome.scripting.executeScript) {
            sendResponse({ ok: false, reason: 'no_scripting' });
            break;
          }
          try {
            const results = await chrome.scripting.executeScript({
              target: { tabId: tab.id },
              func: () => {
                const v = document.querySelector('video.html5-main-video') || document.querySelector('video');
                const u = new URL(window.location.href);
                return {
                  paused: v ? v.paused : true,
                  currentTime: v ? v.currentTime : 0,
                  duration: v && Number.isFinite(v.duration) ? v.duration : 0,
                  videoId: u.searchParams.get('v') || null
                };
              }
            });
            const info = results && results[0] && results[0].result;
            if (info) {
              const state = await getQueueState();
              const idx = info.videoId ? state.queue.findIndex((t) => t.videoId === info.videoId) : -1;
              const nextPlaying = !info.paused;
              if (state.isPlaying !== nextPlaying || (idx !== -1 && idx !== state.currentIndex)) {
                await saveQueueState({
                  ...state,
                  isPlaying: nextPlaying,
                  ...(idx !== -1 ? { currentIndex: idx } : {})
                });
              }
              sendResponse({ ok: true, ...info, isPlaying: nextPlaying });
              break;
            }
          } catch {
            // Ignore script error
          }
          sendResponse({ ok: false });
          break;
        }

        case 'SEEK_VIDEO': {
          const tab = await getPlayerTab();
          if (!tab || !chrome.scripting?.executeScript) {
            sendResponse({ ok: false, error: 'No active YouTube tab' });
            break;
          }
          const targetTime = Number(message.time);
          if (!Number.isFinite(targetTime) || targetTime < 0) {
            sendResponse({ ok: false, error: 'Invalid seek time' });
            break;
          }
          const results = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            args: [targetTime],
            func: (t) => {
              const v = document.querySelector('video.html5-main-video') || document.querySelector('video');
              if (!v) return false;
              v.currentTime = t;
              return true;
            }
          }).catch(() => null);
          const sought = Boolean(results && results[0] && results[0].result);
          sendResponse({ ok: sought });
          break;
        }

        case 'SET_PLAYBACK_RATE': {
          const rate = Math.max(0.5, Math.min(2.0, Number(message.rate) || 1.0));
          const state = await getQueueState();
          await saveQueueState({ ...state, playbackRate: rate });
          const tab = await getPlayerTab();
          if (tab && chrome.scripting?.executeScript) {
            await chrome.scripting.executeScript({
              target: { tabId: tab.id },
              args: [rate],
              func: (r) => {
                const v = document.querySelector('video.html5-main-video') || document.querySelector('video');
                if (v) v.playbackRate = r;
              }
            }).catch(() => {});
          }
          sendResponse({ ok: true, playbackRate: rate });
          break;
        }

        case 'FOCUS_YT_PLAYER': {
          const state = await getQueueState();
          if (state.queue.length === 0) {
            sendResponse({ ok: false, error: 'Queue is empty' });
            break;
          }
          const track = state.queue[state.currentIndex] || state.queue[0];
          const tab = await getPlayerTab();
          if (tab) {
            const needsLoad = !tab.url || !tab.url.includes(track.videoId);
            await chrome.tabs.update(tab.id, {
              active: true,
              ...(needsLoad ? { url: `https://www.youtube.com/watch?v=${track.videoId}&ytq_player=1` } : {})
            });
            if (tab.windowId) {
              await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
            }
          } else {
            await saveQueueState({ ...state, isPlaying: true });
            await playTrackInYouTubeTab(track, true);
          }
          sendResponse({ ok: true });
          break;
        }

        case 'OPEN_PLAYER': {
          await openOrFocusDashboard();
          sendResponse({ ok: true });
          break;
        }

        case 'GET_STATE': {
          const state = await getQueueState();
          sendResponse({ ok: true, state });
          break;
        }

        default:
          sendResponse({ ok: false, error: 'Unknown message type' });
      }
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    }
  });

  return true;
});
