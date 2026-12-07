const DEFAULT_STATE = {
  queue: [],
  currentIndex: 0,
  isPlaying: false,
  shuffle: false,
  repeat: 'off' // 'off' | 'all' | 'one'
};

let state = { ...DEFAULT_STATE };
let playlists = [];
let dragSourceIndex = null;
let toastTimer = null;

// DOM elements
const heroStage = document.getElementById('hero-stage');
const heroThumb = document.getElementById('hero-thumb');
const focusYtBtn = document.getElementById('focus-yt-btn');
const emptyStage = document.getElementById('empty-stage');
const npTitle = document.getElementById('np-title');
const npChannel = document.getElementById('np-channel');
const playPauseBtn = document.getElementById('play-pause-btn');
const prevBtn = document.getElementById('prev-btn');
const nextBtn = document.getElementById('next-btn');
const shuffleBtn = document.getElementById('shuffle-btn');
const repeatBtn = document.getElementById('repeat-btn');
const queueListEl = document.getElementById('queue-list');
const queueCountEl = document.getElementById('queue-count');
const playlistCountEl = document.getElementById('playlist-count');
const playlistsListEl = document.getElementById('playlists-list');
const quickAddForm = document.getElementById('quick-add-form');
const quickAddInput = document.getElementById('quick-add-input');
const saveQueueBtn = document.getElementById('save-queue-btn');
const clearQueueBtn = document.getElementById('clear-queue-btn');
const openYtPlaylistBtn = document.getElementById('open-yt-playlist-btn');
const newPlaylistForm = document.getElementById('new-playlist-form');
const newPlaylistName = document.getElementById('new-playlist-name');
const statusToast = document.getElementById('status-toast');
const ytTabsListEl = document.getElementById('yt-tabs-list');
const refreshTabsBtn = document.getElementById('refresh-tabs-btn');
const vinylDisc = document.getElementById('vinyl-disc');
const tonearm = document.getElementById('tonearm');
const brandLed = document.getElementById('brand-led');
const playbackPill = document.getElementById('playback-pill');
const playbackStatusText = document.getElementById('playback-status-text');
const trackCounter = document.getElementById('track-counter');
const themeToggleBtn = document.getElementById('theme-toggle-btn');
const themeLabel = document.getElementById('theme-label');
const seekBar = document.getElementById('seek-bar');
const timeCurrentEl = document.getElementById('time-current');
const timeRemainingEl = document.getElementById('time-remaining');

let liveDuration = 0;
let isScrubbing = false;

function formatClock(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

const ICON_PLAY = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 4.75a1.25 1.25 0 0 1 1.9-.1l11.25 7.25a1.25 1.25 0 0 1 0 2.1L7.9 21.25A1.25 1.25 0 0 1 6 20.2z"/></svg>';
const ICON_PAUSE = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor"><rect width="5" height="16" x="5" y="4" rx="1.2"/><rect width="5" height="16" x="14" y="4" rx="1.2"/></g></svg>';
const ICON_REPEAT = '<svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="m17 2l4 4l-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4l4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></g></svg>';
const ICON_REPEAT_1 = '<svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="m17 2l4 4l-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4l4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3m8-8h1v4"/></g></svg>';
const ICON_UP = '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m5 12l7-7l7 7m-7 7V5"/></svg>';
const ICON_DOWN = '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 5v14m7-7l-7 7l-7-7"/></svg>';
const ICON_X = '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M18 6L6 18M6 6l12 12"/></svg>';

function showToast(msg) {
  statusToast.textContent = msg;
  statusToast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => statusToast.classList.remove('visible'), 2600);
}

const VIDEO_ID_RE = /^[\w-]{11}$/;

function parseYouTubeId(input) {
  const trimmed = (input || '').trim();
  if (VIDEO_ID_RE.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    let candidate = null;
    if (url.hostname.includes('youtu.be')) {
      candidate = url.pathname.slice(1, 12);
    } else if (url.searchParams.has('v')) {
      candidate = url.searchParams.get('v');
    } else {
      const shorts = url.pathname.match(/\/shorts\/([\w-]{11})/);
      if (shorts) candidate = shorts[1];
    }
    return candidate && VIDEO_ID_RE.test(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

async function fetchOEmbedMetadata(videoId) {
  const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(
    `https://www.youtube.com/watch?v=${videoId}`
  )}&format=json`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('oEmbed failed');
    const data = await res.json();
    return {
      videoId,
      title: data.title || 'YouTube Video',
      channel: data.author_name || 'YouTube',
      thumbnail: data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
    };
  } catch {
    return {
      videoId,
      title: `YouTube Video (${videoId})`,
      channel: 'YouTube',
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
    };
  }
}

async function persistState(partial) {
  state = { ...state, ...partial };
  await chrome.storage.local.set({ ytqState: state });
  renderAll();
}

function compactPlaylist(pl) {
  return {
    id: pl.id,
    name: pl.name,
    createdAt: pl.createdAt || Date.now(),
    tracks: (pl.tracks || []).map((t) => ({
      videoId: t.videoId,
      title: (t.title || 'YouTube Video').slice(0, 120),
      channel: (t.channel || 'YouTube').slice(0, 60)
    }))
  };
}

function hydratePlaylist(pl) {
  return {
    ...pl,
    tracks: (pl.tracks || []).map((t) => ({
      uid: t.uid || `${t.videoId}_${pl.id}`,
      videoId: t.videoId,
      title: t.title || 'YouTube Video',
      channel: t.channel || 'YouTube',
      thumbnail: t.thumbnail || `https://i.ytimg.com/vi/${t.videoId}/hqdefault.jpg`
    }))
  };
}

async function loadSyncPlaylists() {
  const all = await chrome.storage.sync.get(null);
  if (Array.isArray(all.ytqPlaylists) && all.ytqPlaylists.length > 0) {
    const migrated = all.ytqPlaylists.map(hydratePlaylist);
    const saved = await persistPlaylists(migrated);
    if (saved) {
      await chrome.storage.sync.remove(['ytqPlaylists']).catch(() => {});
    }
    return migrated;
  }
  return Object.entries(all)
    .filter(([k, v]) => k.startsWith('ytqPl_') && v && v.id)
    .map(([, v]) => hydratePlaylist(v))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

async function persistPlaylists(nextPlaylists) {
  const prevPlaylists = playlists;
  playlists = nextPlaylists.map(hydratePlaylist);
  let ok = true;

  try {
    const existing = await chrome.storage.sync.get(null);
    const keepKeys = new Set(playlists.map((p) => `ytqPl_${p.id}`));
    const toRemove = Object.keys(existing).filter(
      (k) => k.startsWith('ytqPl_') && !keepKeys.has(k)
    );
    const toSet = {};
    for (const pl of playlists) {
      toSet[`ytqPl_${pl.id}`] = compactPlaylist(pl);
    }
    if (Object.keys(toSet).length > 0) {
      await chrome.storage.sync.set(toSet);
    }
    if (toRemove.length > 0) {
      await chrome.storage.sync.remove(toRemove);
    }
  } catch (err) {
    ok = false;
    playlists = prevPlaylists;
    showToast(`Sync save failed (quota/size limit): ${err?.message || 'too large'}`);
  }
  renderPlaylists();
  return ok;
}

function openOnYouTube(tracks, label = 'Queue') {
  if (!tracks || tracks.length === 0) {
    showToast(`${label} is empty`);
    return;
  }
  const ids = tracks.slice(0, 50).map((t) => t.videoId).join(',');
  const url = `https://www.youtube.com/watch_videos?video_ids=${ids}`;
  if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.create) {
    chrome.tabs.create({ url, active: true });
  } else {
    window.open(url, '_blank');
  }
  if (tracks.length > 50) {
    showToast('YouTube temporary playlists support up to 50 videos (first 50 opened).');
  }
}

function renderHero() {
  const track = state.queue[state.currentIndex];
  if (!track) {
    heroStage.classList.add('hidden');
    emptyStage.classList.remove('hidden');
    return;
  }
  emptyStage.classList.add('hidden');
  heroStage.classList.remove('hidden');
  heroThumb.src = track.thumbnail;
}

function renderControls() {
  const current = state.queue[state.currentIndex];
  const total = state.queue.length;
  const activePlaying = Boolean(current && state.isPlaying);
  npTitle.textContent = current ? current.title : 'Nothing playing';
  npChannel.textContent = current ? current.channel : 'Add a video to start';

  playPauseBtn.innerHTML = state.isPlaying ? ICON_PAUSE : ICON_PLAY;
  vinylDisc.classList.toggle('spinning', activePlaying);
  tonearm.classList.toggle('engaged', activePlaying);
  brandLed.classList.toggle('live', activePlaying);
  playbackPill.classList.toggle('playing', activePlaying);
  playbackStatusText.textContent = current ? (state.isPlaying ? 'PLAYING' : 'PAUSED') : 'STANDBY';
  trackCounter.textContent = total > 0
    ? `${String(state.currentIndex + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`
    : '00 / 00';

  shuffleBtn.classList.toggle('active', state.shuffle);
  repeatBtn.classList.toggle('active', state.repeat !== 'off');
  repeatBtn.innerHTML = state.repeat === 'one' ? ICON_REPEAT_1 : ICON_REPEAT;
  repeatBtn.title = `Repeat: ${state.repeat.toUpperCase()} (R)`;
}

function renderQueue() {
  queueCountEl.textContent = String(state.queue.length);
  queueListEl.innerHTML = '';

  if (state.queue.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'playlist-meta';
    empty.style.padding = '16px';
    empty.textContent = 'No tracks queued yet.';
    queueListEl.appendChild(empty);
    return;
  }

  state.queue.forEach((track, index) => {
    const li = document.createElement('li');
    li.className = `track-item ${index === state.currentIndex ? 'current' : ''}`;
    li.draggable = true;

    li.addEventListener('dragstart', () => {
      dragSourceIndex = index;
      li.classList.add('dragging');
    });
    li.addEventListener('dragend', () => {
      li.classList.remove('dragging');
      dragSourceIndex = null;
    });
    li.addEventListener('dragover', (e) => e.preventDefault());
    li.addEventListener('drop', (e) => {
      e.preventDefault();
      if (dragSourceIndex === null || dragSourceIndex === index) return;
      reorderQueue(dragSourceIndex, index);
    });

    const num = String(index + 1).padStart(2, '0');
    li.innerHTML = `
      <span class="track-num">${num}</span>
      <img class="track-thumb" src="${track.thumbnail}" alt="" />
      <div class="track-info">
        <div class="track-title"></div>
        <div class="track-channel"></div>
      </div>
      <div class="track-actions">
        <button class="mini-btn" data-act="up" type="button" title="Move up" aria-label="Move up">${ICON_UP}</button>
        <button class="mini-btn" data-act="down" type="button" title="Move down" aria-label="Move down">${ICON_DOWN}</button>
        <button class="mini-btn danger" data-act="remove" type="button" title="Remove" aria-label="Remove track">${ICON_X}</button>
      </div>
    `;

    li.querySelector('.track-title').textContent = track.title;
    li.querySelector('.track-channel').textContent = track.channel;

    li.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act]');
      if (btn) {
        e.stopPropagation();
        const act = btn.dataset.act;
        if (act === 'up' && index > 0) reorderQueue(index, index - 1);
        if (act === 'down' && index < state.queue.length - 1) reorderQueue(index, index + 1);
        if (act === 'remove') removeTrack(index);
        return;
      }
      chrome.runtime.sendMessage({ type: 'PLAY_INDEX', index, focusTab: false });
    });

    queueListEl.appendChild(li);
  });
}

function remapIndexAfterMove(idx, from, to) {
  if (idx === from) return to;
  if (from < idx && to >= idx) return idx - 1;
  if (from > idx && to <= idx) return idx + 1;
  return idx;
}

function reorderQueue(from, to) {
  const queue = [...state.queue];
  const [moved] = queue.splice(from, 1);
  queue.splice(to, 0, moved);

  const currentIndex = remapIndexAfterMove(state.currentIndex, from, to);
  const history = (state.history || []).map((h) => remapIndexAfterMove(h, from, to));

  persistState({ queue, currentIndex, history });
}

function removeTrack(index) {
  const queue = [...state.queue];
  queue.splice(index, 1);
  let currentIndex = state.currentIndex;

  if (queue.length === 0) {
    currentIndex = 0;
  } else if (index < currentIndex) {
    currentIndex--;
  } else if (index === currentIndex) {
    currentIndex = Math.min(currentIndex, queue.length - 1);
  }

  const history = (state.history || [])
    .filter((h) => h !== index)
    .map((h) => (h > index ? h - 1 : h));

  persistState({ queue, currentIndex, history });
}

function renderPlaylists() {
  playlistCountEl.textContent = String(playlists.length);
  playlistsListEl.innerHTML = '';

  if (playlists.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'playlist-meta';
    empty.style.padding = '16px';
    empty.textContent = 'No saved playlists yet. Save your queue or create one above.';
    playlistsListEl.appendChild(empty);
    return;
  }

  playlists.forEach((pl) => {
    const card = document.createElement('div');
    card.className = 'playlist-card';
    card.innerHTML = `
      <div class="playlist-header">
        <span class="playlist-name"></span>
        <span class="playlist-meta">${pl.tracks.length} tracks</span>
      </div>
      <div class="playlist-actions">
        <button class="btn btn-sm btn-primary" data-pl="play">Play</button>
        <button class="btn btn-sm btn-ghost" data-pl="append">+ Queue</button>
        <button class="btn btn-sm btn-ghost" data-pl="add-current">+ Current</button>
        <button class="btn btn-sm btn-ghost" data-pl="yt">Save on YT</button>
        <button class="btn btn-sm btn-ghost" data-pl="delete">Delete</button>
      </div>
    `;
    card.querySelector('.playlist-name').textContent = pl.name;

    card.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-pl]');
      if (!btn) return;
      const act = btn.dataset.pl;

      if (act === 'play') {
        if (pl.tracks.length === 0) return showToast('Playlist is empty');
        await persistState({ queue: [...pl.tracks], currentIndex: 0, isPlaying: true });
        chrome.runtime.sendMessage({ type: 'PLAY_INDEX', index: 0, focusTab: false });
        showToast(`Playing "${pl.name}"`);
      } else if (act === 'append') {
        if (pl.tracks.length === 0) return showToast('Playlist is empty');
        await persistState({ queue: [...state.queue, ...pl.tracks] });
        showToast(`Appended ${pl.tracks.length} tracks to queue`);
      } else if (act === 'add-current') {
        const current = state.queue[state.currentIndex];
        if (!current) return showToast('No active track to add');
        const next = playlists.map((item) =>
          item.id === pl.id ? { ...item, tracks: [...item.tracks, current] } : item
        );
        await persistPlaylists(next);
        showToast(`Added "${current.title}" to "${pl.name}"`);
      } else if (act === 'yt') {
        openOnYouTube(pl.tracks, pl.name);
      } else if (act === 'delete') {
        await persistPlaylists(playlists.filter((item) => item.id !== pl.id));
        showToast(`Deleted "${pl.name}"`);
      }
    });

    playlistsListEl.appendChild(card);
  });
}

function renderAll() {
  renderHero();
  renderControls();
  renderQueue();
}

// Event listeners
function sendTransportCommand(type) {
  if (state.queue.length === 0) {
    showToast('Queue is empty');
    return;
  }
  chrome.runtime.sendMessage({ type, focusTab: false }, (res) => {
    if (chrome.runtime.lastError) {
      showToast(`Extension error: ${chrome.runtime.lastError.message}`);
      return;
    }
    if (res && !res.ok && res.error) {
      if (res.error === 'Unknown message type') {
        showToast('Please click Reload (↻) on this extension in chrome://extensions');
      } else {
        showToast(res.error);
      }
    }
  });
}

playPauseBtn.addEventListener('click', () => sendTransportCommand('PLAYER_TOGGLE'));
tonearm.addEventListener('click', () => sendTransportCommand('PLAYER_TOGGLE'));
nextBtn.addEventListener('click', () => sendTransportCommand('PLAYER_NEXT'));
prevBtn.addEventListener('click', () => sendTransportCommand('PLAYER_PREV'));

seekBar.addEventListener('pointerdown', () => { isScrubbing = true; });
seekBar.addEventListener('pointerup', () => { isScrubbing = false; });
seekBar.addEventListener('change', () => {
  isScrubbing = false;
  if (liveDuration <= 0) return;
  const target = (Number(seekBar.value) / 100) * liveDuration;
  chrome.runtime.sendMessage({ type: 'SEEK_VIDEO', time: target }, () => {
    void chrome.runtime.lastError;
  });
});

focusYtBtn.addEventListener('click', () => {
  if (state.queue.length === 0) {
    showToast('Queue is empty');
    return;
  }
  chrome.runtime.sendMessage({ type: 'FOCUS_YT_PLAYER' }, (res) => {
    if (chrome.runtime.lastError || !res?.ok) {
      const track = state.queue[state.currentIndex] || state.queue[0];
      const url = `https://www.youtube.com/watch?v=${track.videoId}&ytq_player=1`;
      chrome.tabs.create({ url, active: true });
    }
  });
});

async function refreshYouTubeTabs() {
  try {
    const [allTabs, { ytqPlayerTabId }] = await Promise.all([
      chrome.tabs.query({}),
      chrome.storage.local.get(['ytqPlayerTabId'])
    ]);

    const ytTabs = allTabs
      .filter((t) => t.url && t.url.includes('youtube.com'))
      .map((t) => ({
        id: t.id,
        title: (t.title || 'YouTube').replace(/\s*-\s*YouTube$/, '').trim(),
        url: t.url,
        isQueueTab: Boolean(
          (ytqPlayerTabId && t.id === ytqPlayerTabId) ||
          (!ytqPlayerTabId && t.url.includes('ytq_player=1'))
        )
      }));

    ytTabsListEl.innerHTML = '';

    if (ytTabs.length === 0) {
      const li = document.createElement('li');
      li.className = 'playlist-meta';
      li.textContent = 'No YouTube tabs currently open.';
      ytTabsListEl.appendChild(li);
      return;
    }

    ytTabs.forEach((tab) => {
      const li = document.createElement('li');
      li.className = `yt-tab-item ${tab.isQueueTab ? 'active-queue-tab' : ''}`;
      li.innerHTML = `
        <span class="yt-tab-title"></span>
        ${
          tab.isQueueTab
            ? '<span class="yt-tab-badge">Active Queue Tab</span>'
            : '<button class="btn btn-sm btn-hw" type="button">Play Queue Here</button>'
        }
      `;
      li.querySelector('.yt-tab-title').textContent = tab.title || tab.url;

      const btn = li.querySelector('button');
      if (btn) {
        btn.addEventListener('click', async () => {
          await chrome.storage.local.set({ ytqPlayerTabId: tab.id });
          chrome.runtime.sendMessage({ type: 'SET_PLAYER_TAB', tabId: tab.id }, () => {
            void chrome.runtime.lastError;
          });
          showToast('Switched queue target tab (current video will finish first)');
          refreshYouTubeTabs();
        });
      }

      ytTabsListEl.appendChild(li);
    });
  } catch (err) {
    ytTabsListEl.innerHTML = '';
    const li = document.createElement('li');
    li.className = 'playlist-meta';
    li.textContent = `Could not scan tabs: ${err?.message || 'unknown error'}`;
    ytTabsListEl.appendChild(li);
  }
}

refreshTabsBtn.addEventListener('click', refreshYouTubeTabs);

shuffleBtn.addEventListener('click', () => {
  persistState({ shuffle: !state.shuffle });
});

repeatBtn.addEventListener('click', () => {
  const order = ['off', 'all', 'one'];
  const next = order[(order.indexOf(state.repeat) + 1) % order.length];
  persistState({ repeat: next });
});

quickAddForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const videoId = parseYouTubeId(quickAddInput.value);
  if (!videoId) {
    showToast('Invalid YouTube URL or Video ID');
    return;
  }
  quickAddInput.value = '';
  const meta = await fetchOEmbedMetadata(videoId);
  const track = {
    uid: `${videoId}_${Date.now()}`,
    ...meta,
    addedAt: Date.now()
  };
  await persistState({ queue: [...state.queue, track] });
  showToast(`Added: ${track.title}`);
});

saveQueueBtn.addEventListener('click', async () => {
  if (state.queue.length === 0) {
    showToast('Queue is empty');
    return;
  }
  const name = window.prompt('Playlist name:', `Queue Mix (${new Date().toLocaleDateString()})`);
  if (!name || !name.trim()) return;
  const pl = {
    id: `pl_${Date.now()}`,
    name: name.trim(),
    tracks: [...state.queue],
    createdAt: Date.now()
  };
  await persistPlaylists([pl, ...playlists]);
  showToast(`Saved playlist "${pl.name}"`);
});

newPlaylistForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = newPlaylistName.value.trim();
  if (!name) return;
  newPlaylistName.value = '';
  const pl = {
    id: `pl_${Date.now()}`,
    name,
    tracks: [],
    createdAt: Date.now()
  };
  await persistPlaylists([pl, ...playlists]);
  showToast(`Created playlist "${pl.name}"`);
});

clearQueueBtn.addEventListener('click', () => {
  persistState({ queue: [], currentIndex: 0, isPlaying: false });
});

openYtPlaylistBtn.addEventListener('click', () => {
  openOnYouTube(state.queue, 'Queue');
});

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.remove('active');
      b.setAttribute('aria-selected', 'false');
    });
    document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));
    btn.classList.add('active');
    btn.setAttribute('aria-selected', 'true');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
  });
});

document.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;

  if (e.code === 'Space') {
    e.preventDefault();
    playPauseBtn.click();
  } else if (e.key.toLowerCase() === 'n') {
    nextBtn.click();
  } else if (e.key.toLowerCase() === 'p') {
    prevBtn.click();
  } else if (e.key.toLowerCase() === 's') {
    shuffleBtn.click();
  } else if (e.key.toLowerCase() === 'r') {
    repeatBtn.click();
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes.ytqState?.newValue) {
    state = { ...DEFAULT_STATE, ...changes.ytqState.newValue };
    renderAll();
  }
  if (areaName === 'sync') {
    loadSyncPlaylists().then((loaded) => {
      playlists = loaded;
      renderPlaylists();
    });
  }
});

function applyTheme(theme) {
  const resolved = theme === 'aluminum' ? 'aluminum' : 'obsidian';
  document.documentElement.setAttribute('data-theme', resolved);
  themeLabel.textContent = resolved.toUpperCase();
}

themeToggleBtn.addEventListener('click', async () => {
  const current = document.documentElement.getAttribute('data-theme') === 'aluminum' ? 'aluminum' : 'obsidian';
  const next = current === 'obsidian' ? 'aluminum' : 'obsidian';
  applyTheme(next);
  await chrome.storage.local.set({ ytqTheme: next });
});

function pollTelemetry() {
  if (state.queue.length === 0) return;
  chrome.runtime.sendMessage({ type: 'GET_PLAYER_TELEMETRY' }, (res) => {
    if (chrome.runtime.lastError || !res || !res.ok) return;
    liveDuration = res.duration || 0;
    if (!isScrubbing) {
      timeCurrentEl.textContent = formatClock(res.currentTime);
      const rem = Math.max(0, liveDuration - (res.currentTime || 0));
      timeRemainingEl.textContent = `-${formatClock(rem)}`;
      if (liveDuration > 0) {
        seekBar.value = String(((res.currentTime || 0) / liveDuration) * 100);
      }
    }
  });
}

async function init() {
  const [localData, loadedPlaylists] = await Promise.all([
    chrome.storage.local.get(['ytqState', 'ytqTheme']),
    loadSyncPlaylists()
  ]);
  applyTheme(localData.ytqTheme);
  state = { ...DEFAULT_STATE, ...(localData.ytqState || {}) };
  playlists = loadedPlaylists;
  renderAll();
  renderPlaylists();
  refreshYouTubeTabs();
  pollTelemetry();
  setInterval(pollTelemetry, 1000);
}

window.addEventListener('focus', () => {
  refreshYouTubeTabs();
  pollTelemetry();
});

init();
