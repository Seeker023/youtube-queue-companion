const popTitle = document.getElementById('pop-title');
const popChannel = document.getElementById('pop-channel');
const popCount = document.getElementById('pop-count');
const popList = document.getElementById('pop-list');
const popPlay = document.getElementById('pop-play');
const addCurrentTabBtn = document.getElementById('add-current-tab-btn');

let currentState = { queue: [], currentIndex: 0, isPlaying: false };
let activeTabTrack = null;

function extractVideoIdFromUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    if (!u.hostname.includes('youtube.com')) return null;
    if (u.searchParams.has('v')) return u.searchParams.get('v');
    const m = u.pathname.match(/\/shorts\/([a-zA-Z0-9_-]{11})/);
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
  popPlay.textContent = state.isPlaying ? '⏸' : '▶';
  popCount.textContent = String(state.queue.length);

  popList.innerHTML = '';
  state.queue.forEach((track, idx) => {
    const li = document.createElement('li');
    li.className = `q-item ${idx === state.currentIndex ? 'active' : ''}`;
    li.innerHTML = `<span class="q-title"></span><button class="q-rm" title="Remove">✕</button>`;
    li.querySelector('.q-title').textContent = track.title;
    li.querySelector('.q-rm').addEventListener('click', async () => {
      const nextQueue = state.queue.filter((_, i) => i !== idx);
      let nextIdx = state.currentIndex;
      if (idx < nextIdx) nextIdx--;
      if (nextIdx >= nextQueue.length) nextIdx = Math.max(0, nextQueue.length - 1);
      await chrome.storage.local.set({
        ytqState: { ...state, queue: nextQueue, currentIndex: nextIdx }
      });
    });
    popList.appendChild(li);
  });
}

function sendPlayerCommand(msgType) {
  chrome.runtime.sendMessage({ type: msgType, focusTab: false }).catch(() => {});
}

document.getElementById('open-player-btn').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'OPEN_PLAYER' });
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
    ytqState: { ...currentState, queue: [], currentIndex: 0, isPlaying: false }
  });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.ytqState?.newValue) {
    render(changes.ytqState.newValue);
  }
});

chrome.runtime.sendMessage({ type: 'GET_STATE' }, (res) => {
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
