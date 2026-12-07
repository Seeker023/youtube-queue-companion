const popTitle = document.getElementById('pop-title');
const popChannel = document.getElementById('pop-channel');
const popThumb = document.getElementById('pop-thumb');
const popLed = document.getElementById('pop-led');
const popCount = document.getElementById('pop-count');
const popList = document.getElementById('pop-list');
const popPlay = document.getElementById('pop-play');
const addCurrentTabBtn = document.getElementById('add-current-tab-btn');

const ICON_PLAY = '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 4.75a1.25 1.25 0 0 1 1.9-.1l11.25 7.25a1.25 1.25 0 0 1 0 2.1L7.9 21.25A1.25 1.25 0 0 1 6 20.2z"/></svg>';
const ICON_PAUSE = '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor"><rect width="5" height="16" x="5" y="4" rx="1.2"/><rect width="5" height="16" x="14" y="4" rx="1.2"/></g></svg>';
const ICON_X = '<svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M18 6L6 18M6 6l12 12"/></svg>';

let currentState = { queue: [], currentIndex: 0, isPlaying: false };
let activeTabTrack = null;

function extractVideoIdFromUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    if (!u.hostname.includes('youtube.com')) return null;
    if (u.searchParams.has('v')) return u.searchParams.get('v');
    const m = u.pathname.match(/\/shorts\/([\w-]{11})/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

function render(state) {
  currentState = state;
  const current = state.queue[state.currentIndex];
  popTitle.textContent = current ? current.title : 'No track queued';
  popChannel.textContent = current ? current.channel : 'Click + Queue on any YouTube video';

  if (current && current.thumbnail) {
    popThumb.src = current.thumbnail;
    popThumb.classList.remove('hidden');
  } else {
    popThumb.classList.add('hidden');
  }

  popLed.classList.toggle('live', Boolean(current && state.isPlaying));
  popPlay.innerHTML = state.isPlaying ? ICON_PAUSE : ICON_PLAY;
  popCount.textContent = String(state.queue.length);

  popList.innerHTML = '';
  state.queue.forEach((track, idx) => {
    const li = document.createElement('li');
    li.className = `q-item ${idx === state.currentIndex ? 'active' : ''}`;
    const num = String(idx + 1).padStart(2, '0');
    li.innerHTML = `<span class="q-num">${num}</span><span class="q-title"></span><button class="q-rm" type="button" title="Remove" aria-label="Remove track">${ICON_X}</button>`;
    li.querySelector('.q-title').textContent = track.title;
    li.querySelector('.q-rm').addEventListener('click', async () => {
      const nextQueue = state.queue.filter((_, i) => i !== idx);
      let nextIdx = state.currentIndex;
      if (idx < nextIdx) nextIdx--;
      if (nextIdx >= nextQueue.length) nextIdx = Math.max(0, nextQueue.length - 1);
      const nextHistory = (state.history || [])
        .filter((h) => h !== idx)
        .map((h) => (h > idx ? h - 1 : h));
      await chrome.storage.local.set({
        ytqState: { ...state, queue: nextQueue, currentIndex: nextIdx, history: nextHistory }
      });
    });
    popList.appendChild(li);
  });
}

function sendPlayerCommand(msgType) {
  chrome.runtime.sendMessage({ type: msgType, focusTab: false }, () => {
    void chrome.runtime.lastError;
  });
}

document.getElementById('open-player-btn').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'OPEN_PLAYER' }, () => {
    void chrome.runtime.lastError;
  });
});

popPlay.addEventListener('click', () => sendPlayerCommand('PLAYER_TOGGLE'));
document.getElementById('pop-next').addEventListener('click', () => sendPlayerCommand('PLAYER_NEXT'));
document.getElementById('pop-prev').addEventListener('click', () => sendPlayerCommand('PLAYER_PREV'));

document.getElementById('pop-yt').addEventListener('click', () => {
  if (!currentState.queue.length) return;
  const ids = currentState.queue.slice(0, 50).map((t) => t.videoId).join(',');
  chrome.tabs.create({ url: `https://www.youtube.com/watch_videos?video_ids=${ids}` });
});

document.getElementById('pop-clear').addEventListener('click', async () => {
  await chrome.storage.local.set({
    ytqState: { ...currentState, queue: [], currentIndex: 0, history: [], isPlaying: false }
  });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.ytqState?.newValue) {
    render(changes.ytqState.newValue);
  }
  if (area === 'local' && changes.ytqTheme?.newValue) {
    document.documentElement.setAttribute('data-theme', changes.ytqTheme.newValue);
  }
});

chrome.storage.local.get(['ytqTheme'], (data) => {
  if (data && data.ytqTheme) {
    document.documentElement.setAttribute('data-theme', data.ytqTheme);
  }
});

chrome.runtime.sendMessage({ type: 'GET_STATE' }, (res) => {
  if (chrome.runtime.lastError) return;
  if (res && res.ok) render(res.state);
});

chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  const tab = tabs && tabs[0];
  if (!tab || !tab.url) return;
  const videoId = extractVideoIdFromUrl(tab.url);
  if (!videoId) return;
  activeTabTrack = {
    videoId,
    title: (tab.title || 'YouTube Video').replace(/\s*-\s*YouTube$/, '').trim(),
    channel: 'YouTube',
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
  };
  addCurrentTabBtn.classList.remove('hidden');
});

addCurrentTabBtn.addEventListener('click', () => {
  if (!activeTabTrack) return;
  chrome.runtime.sendMessage({
    type: 'ADD_TO_QUEUE',
    mode: 'end',
    track: activeTabTrack
  });
});
