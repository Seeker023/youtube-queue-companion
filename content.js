(() => {
  if (window.__ytqContentLoaded) return;
  window.__ytqContentLoaded = true;

  const CARD_SELECTORS = [
    'ytd-rich-item-renderer',
    'ytd-video-renderer',
    'ytd-compact-video-renderer',
    'ytd-grid-video-renderer',
    'ytd-playlist-panel-video-renderer',
    'yt-lockup-view-model'
  ].join(',');

  let toastTimer = null;

  function safeSendMessage(payload, callback) {
    try {
      if (!chrome?.runtime?.id) return;
      chrome.runtime.sendMessage(payload, (res) => {
        if (chrome.runtime.lastError) return;
        if (callback) callback(res);
      });
    } catch {
      // Extension context invalidated after reload; ignore on stale tab
    }
  }

  function safeStorageGet(keys, cb) {
    try {
      if (!chrome?.runtime?.id) return;
      chrome.storage.local.get(keys, (data) => {
        if (chrome.runtime.lastError) return;
        cb(data);
      });
    } catch {
      // Ignore invalidated context
    }
  }

  function safeStorageSet(obj) {
    try {
      if (!chrome?.runtime?.id) return;
      chrome.storage.local.set(obj, () => {
        void chrome.runtime.lastError;
      });
    } catch {
      // Ignore invalidated context
    }
  }

  function extractVideoId(urlStr) {
    if (!urlStr) return null;
    try {
      const url = new URL(urlStr, window.location.origin);
      if (url.searchParams.has('v')) {
        return url.searchParams.get('v');
      }
      const shortsMatch = url.pathname.match(/\/shorts\/([a-zA-Z0-9_-]{11})/);
      if (shortsMatch) return shortsMatch[1];
    } catch {
      return null;
    }
    return null;
  }

  function showToast(text) {
    let toast = document.getElementById('ytq-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'ytq-toast';
      toast.innerHTML = `
        <span class="ytq-toast-msg"></span>
        <button class="ytq-toast-open" type="button">Open Player</button>
      `;
      toast.querySelector('.ytq-toast-open').addEventListener('click', () => {
        safeSendMessage({ type: 'OPEN_PLAYER', autoPlay: false });
      });
      document.body.appendChild(toast);
    }

    toast.querySelector('.ytq-toast-msg').textContent = text;
    toast.classList.add('ytq-visible');

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove('ytq-visible');
    }, 3200);
  }

  function sendTrackToQueue(track, mode = 'end') {
    safeSendMessage(
      {
        type: 'ADD_TO_QUEUE',
        mode,
        track
      },
      (res) => {
        if (res && res.ok) {
          const prefix = mode === 'next' ? 'Playing next' : 'Added to queue';
          showToast(`${prefix}: ${track.title}`);
        }
      }
    );
  }

  function extractCardMetadata(card) {
    const link =
      card.querySelector('a#wc-endpoint[href*="/watch"]') ||
      card.querySelector('a.yt-lockup-view-model__content-image[href*="/watch"]') ||
      card.querySelector('a#thumbnail[href*="/watch"], a#thumbnail[href*="/shorts/"]') ||
      card.querySelector('a[href*="/watch?v="], a[href*="/shorts/"]');

    if (!link) return null;
    const videoId = extractVideoId(link.getAttribute('href'));
    if (!videoId) return null;

    const titleEl =
      card.querySelector('#video-title') ||
      card.querySelector('a#video-title-link') ||
      card.querySelector('.yt-lockup-metadata-view-model__title') ||
      card.querySelector('h3 a') ||
      card.querySelector('h3');

    const channelEl =
      card.querySelector('#byline') ||
      card.querySelector('ytd-channel-name #text a') ||
      card.querySelector('ytd-channel-name #text') ||
      card.querySelector('#channel-name a') ||
      card.querySelector('.yt-content-metadata-view-model__metadata-text');

    const title =
      (titleEl && (titleEl.getAttribute('title') || titleEl.textContent)) ||
      'YouTube Video';
    const channel = (channelEl && channelEl.textContent) || 'YouTube';

    return {
      videoId,
      title: title.trim(),
      channel: channel.trim(),
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
    };
  }

  function injectCardButtons(card) {
    if (card.dataset.ytqInjected === '1') return;

    const isMixRow = card.tagName.toLowerCase() === 'ytd-playlist-panel-video-renderer';
    const thumbContainer = isMixRow
      ? card
      : card.querySelector('ytd-thumbnail') ||
        card.querySelector('yt-thumbnail-view-model') ||
        card.querySelector('a.yt-lockup-view-model__content-image') ||
        card.querySelector('#thumbnail-container') ||
        card.querySelector('#thumbnail');

    if (!thumbContainer) return;

    const meta = extractCardMetadata(card);
    if (!meta) return;

    card.dataset.ytqInjected = '1';

    if (getComputedStyle(thumbContainer).position === 'static') {
      thumbContainer.style.position = 'relative';
    }

    const bar = document.createElement('div');
    bar.className = isMixRow ? 'ytq-card-actions ytq-mix-actions' : 'ytq-card-actions';

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'ytq-btn';
    addBtn.textContent = '+ Queue';
    addBtn.title = 'Add to Queue';
    addBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const latestMeta = extractCardMetadata(card) || meta;
      sendTrackToQueue(latestMeta, 'end');
    });

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'ytq-btn ytq-btn-next';
    nextBtn.textContent = 'Next';
    nextBtn.title = 'Play Next (after current track)';
    nextBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const latestMeta = extractCardMetadata(card) || meta;
      sendTrackToQueue(latestMeta, 'next');
    });

    bar.appendChild(addBtn);
    bar.appendChild(nextBtn);
    thumbContainer.appendChild(bar);
  }

  function getWatchPageTrack() {
    const videoId = extractVideoId(window.location.href);
    if (!videoId) return null;

    const titleEl =
      document.querySelector('ytd-watch-metadata h1 yt-formatted-string') ||
      document.querySelector('h1.ytd-watch-metadata');
    const channelEl =
      document.querySelector('ytd-watch-metadata ytd-channel-name a') ||
      document.querySelector('#owner #channel-name a');

    const title =
      (titleEl && titleEl.textContent && titleEl.textContent.trim()) ||
      document.title.replace(/\s*-\s*YouTube$/, '').trim() ||
      'YouTube Video';
    const channel = (channelEl && channelEl.textContent && channelEl.textContent.trim()) || 'YouTube';

    return {
      videoId,
      title,
      channel,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
    };
  }

  function injectWatchPageButtons() {
    if (!window.location.pathname.startsWith('/watch')) return;
    if (document.querySelector('.ytq-watch-bar')) return;

    const actionsContainer =
      document.querySelector('ytd-watch-metadata #top-row #owner') ||
      document.querySelector('ytd-watch-metadata #actions-inner #top-level-buttons-computed') ||
      document.querySelector('ytd-watch-metadata #top-level-buttons-computed') ||
      document.querySelector('ytd-watch-metadata #actions');

    if (!actionsContainer) return;

    const bar = document.createElement('div');
    bar.className = 'ytq-watch-bar';

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'ytq-watch-btn';
    addBtn.textContent = '+ Queue';
    addBtn.title = 'Add current video to Queue';
    addBtn.addEventListener('click', () => {
      const track = getWatchPageTrack();
      if (track) sendTrackToQueue(track, 'end');
    });

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'ytq-watch-btn ytq-watch-next';
    nextBtn.textContent = 'Play Next';
    nextBtn.title = 'Insert right after current track';
    nextBtn.addEventListener('click', () => {
      const track = getWatchPageTrack();
      if (track) sendTrackToQueue(track, 'next');
    });

    bar.appendChild(addBtn);
    bar.appendChild(nextBtn);
    actionsContainer.appendChild(bar);
  }

  function scanPage() {
    const cards = document.querySelectorAll(CARD_SELECTORS);
    for (const card of cards) {
      injectCardButtons(card);
    }
    injectWatchPageButtons();
  }

  let scanScheduled = false;
  function scheduleScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    requestAnimationFrame(() => {
      scanScheduled = false;
      scanPage();
    });
  }

  const observer = new MutationObserver(scheduleScan);
  observer.observe(document.body, { childList: true, subtree: true });

  window.addEventListener('yt-navigate-finish', () => {
    const existingWatchBar = document.querySelector('.ytq-watch-bar');
    if (existingWatchBar) existingWatchBar.remove();
    endedFiredForSrc = false;
    const videoId = extractVideoId(window.location.href);
    if (videoId) {
      safeSendMessage({ type: 'TAB_NAVIGATED', videoId });
    }
    setTimeout(scanPage, 400);
    setTimeout(hookCompanionVideo, 500);
  });

  window.addEventListener('yt-page-data-updated', () => {
    setTimeout(scanPage, 300);
  });

  // --- Watch Page Video End / Companion Controller ---
  let hookedVideo = null;
  let endedFiredForSrc = false;

  function isCompanionPlayerTab() {
    return window.location.search.includes('ytq_player=1');
  }

  function hookCompanionVideo() {
    if (!window.location.pathname.startsWith('/watch')) return;
    const video = document.querySelector('video.html5-main-video') || document.querySelector('video');

    if (isCompanionPlayerTab() && !endedFiredForSrc) {
      const errorEl = document.querySelector('.ytp-error, ytd-player-error-message-renderer');
      if (errorEl && errorEl.offsetParent !== null) {
        endedFiredForSrc = true;
        const videoId = extractVideoId(window.location.href);
        showToast('Video unavailable — skipping to next');
        safeSendMessage({ type: 'TRACK_ENDED', videoId });
        return;
      }
    }

    if (!video || video === hookedVideo) return;

    hookedVideo = video;
    endedFiredForSrc = false;

    if (isCompanionPlayerTab()) {
      safeStorageGet(['ytqState'], (data) => {
        if (data.ytqState && typeof data.ytqState.playbackRate === 'number') {
          video.playbackRate = data.ytqState.playbackRate;
        }
      });
      if (video.paused) {
        video.play().catch(() => {});
      }
    }

    function triggerTrackEnded() {
      const moviePlayer = document.getElementById('movie_player');
      const isAd = moviePlayer && moviePlayer.classList.contains('ad-showing');
      if (isAd || endedFiredForSrc) return;
      endedFiredForSrc = true;

      const videoId = extractVideoId(window.location.href);
      safeSendMessage({ type: 'TRACK_ENDED', videoId }, (res) => {
        if (!res) return;
        if (res.finished) {
          video.pause();
          showToast('Queue finished');
          setTimeout(() => {
            const cancelBtn = document.querySelector('.ytp-autonav-endscreen-upnext-cancel-button');
            if (cancelBtn) cancelBtn.click();
          }, 300);
        }
      });
    }

    video.addEventListener('ended', triggerTrackEnded);

    video.addEventListener('timeupdate', () => {
      if (!video.paused && !video.seeking && Number.isFinite(video.duration) && video.duration > 5) {
        if (video.currentTime >= video.duration - 0.6) {
          triggerTrackEnded();
        }
      }
    });

    video.addEventListener('play', () => {
      endedFiredForSrc = false;
      const videoId = extractVideoId(window.location.href);
      safeSendMessage({ type: 'SYNC_PLAY_STATE', isPlaying: true, videoId });
    });

    video.addEventListener('pause', () => {
      if (video.ended) return;
      const videoId = extractVideoId(window.location.href);
      safeSendMessage({ type: 'SYNC_PLAY_STATE', isPlaying: false, videoId });
    });
  }

  function renderCompanionBanner() {
    if (!isCompanionPlayerTab() || document.getElementById('ytq-companion-badge')) return;
    const badge = document.createElement('div');
    badge.id = 'ytq-companion-badge';
    badge.innerHTML = `
      <span class="ytq-badge-dot"></span>
      <span>Queue Companion Player</span>
      <button type="button" class="ytq-badge-btn">Dashboard</button>
    `;
    badge.querySelector('.ytq-badge-btn').addEventListener('click', () => {
      safeSendMessage({ type: 'OPEN_PLAYER' });
    });
    document.body.appendChild(badge);
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type !== 'PLAYER_CMD') return;
    const video = document.querySelector('video.html5-main-video') || document.querySelector('video');
    if (!video) return;
    if (msg.cmd === 'toggle') {
      if (video.paused) video.play().catch(() => {});
      else video.pause();
    } else if (msg.cmd === 'replay') {
      video.currentTime = 0;
      video.play().catch(() => {});
    }
  });

  setInterval(hookCompanionVideo, 1000);
  if (isCompanionPlayerTab()) {
    renderCompanionBanner();
  }

  scanPage();
})();
