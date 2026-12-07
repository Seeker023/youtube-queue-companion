import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const backgroundCode = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');

function createHarness() {
  const localStore = {};
  const syncStore = {};
  const tabs = new Map();
  let nextTabId = 100;
  let messageListener = null;
  let tabRemovedListener = null;
  const tabMessages = [];
  const windowFocusCalls = [];

  const chrome = {
    runtime: {
      getURL: (p) => `chrome-extension://test-id/${p}`,
      onInstalled: { addListener: () => {} },
      onMessage: {
        addListener: (fn) => {
          messageListener = fn;
        }
      },
      sendMessage: async () => {}
    },
    storage: {
      local: {
        get: async (keys) => {
          const out = {};
          for (const k of keys) {
            if (k in localStore) out[k] = structuredClone(localStore[k]);
          }
          return out;
        },
        set: async (obj) => {
          for (const [k, v] of Object.entries(obj)) {
            localStore[k] = structuredClone(v);
          }
        },
        remove: async (keys) => {
          const list = Array.isArray(keys) ? keys : [keys];
          for (const k of list) delete localStore[k];
        }
      },
      sync: {
        get: async (keys) => {
          const out = {};
          for (const k of keys) {
            if (k in syncStore) out[k] = structuredClone(syncStore[k]);
          }
          return out;
        },
        set: async (obj) => {
          for (const [k, v] of Object.entries(obj)) {
            syncStore[k] = structuredClone(v);
          }
        }
      }
    },
    tabs: {
      get: async (id) => {
        if (!tabs.has(id)) throw new Error('Tab not found');
        return structuredClone(tabs.get(id));
      },
      query: async ({ url }) => {
        const list = [...tabs.values()];
        if (!url) return list;
        if (url.includes('ytq_player=1')) {
          return list.filter((t) => t.url.includes('youtube.com') && t.url.includes('ytq_player=1'));
        }
        if (url.includes('player.html')) {
          return list.filter((t) => t.url.includes('player.html'));
        }
        return list.filter((t) => t.url.includes('youtube.com'));
      },
      create: async ({ url, active = true }) => {
        const id = nextTabId++;
        const tab = { id, url, active, windowId: 1 };
        tabs.set(id, tab);
        return structuredClone(tab);
      },
      update: async (id, patch) => {
        const existing = tabs.get(id);
        if (!existing) throw new Error('Tab not found');
        const updated = { ...existing, ...patch };
        tabs.set(id, updated);
        return structuredClone(updated);
      },
      sendMessage: async (tabId, msg) => {
        tabMessages.push({ tabId, msg });
      },
      onRemoved: {
        addListener: (fn) => {
          tabRemovedListener = fn;
        }
      }
    },
    windows: {
      update: async (windowId, patch) => {
        windowFocusCalls.push({ windowId, patch });
      }
    }
  };

  const context = vm.createContext({ chrome, console, Math, Date, setTimeout });
  vm.runInContext(backgroundCode, context);

  function send(message, sender = {}) {
    return new Promise((resolve) => {
      messageListener(message, sender, resolve);
    });
  }

  function closeTab(tabId) {
    tabs.delete(tabId);
    if (tabRemovedListener) tabRemovedListener(tabId);
  }

  return { send, closeTab, localStore, tabs, tabMessages, windowFocusCalls };
}

function vid(ch) {
  return `vid_${ch}_00001`; // exact 11 chars matching /^[\w-]{11}$/
}

function mkTrack(ch) {
  return { videoId: vid(ch), title: `Song ${ch}`, channel: `Artist ${ch}` };
}

async function runTests() {
  // Test 1: Browse & Queue [A..E] -> sequential playback -> stops at end
  {
    const h = createHarness();
    for (const id of ['A', 'B', 'C', 'D', 'E']) {
      const res = await h.send({ type: 'ADD_TO_QUEUE', mode: 'end', track: mkTrack(id) });
      assert.equal(res.ok, true);
    }
    assert.equal(h.localStore.ytqState.schemaVersion, 1);
    assert.deepEqual(
      h.localStore.ytqState.queue.map((t) => t.videoId),
      ['A', 'B', 'C', 'D', 'E'].map(vid)
    );

    await h.send({ type: 'PLAYER_TOGGLE', focusTab: false });
    const playerTabId = h.localStore.ytqPlayerTabId;
    assert.ok(playerTabId, 'Dedicated player tab should be created');
    assert.ok(h.tabs.get(playerTabId).url.includes(vid('A')));

    for (const [prev, expected] of [['A', 'B'], ['B', 'C'], ['C', 'D'], ['D', 'E']]) {
      const r = await h.send(
        { type: 'TRACK_ENDED', videoId: vid(prev) },
        { tab: { id: playerTabId, url: h.tabs.get(playerTabId).url } }
      );
      assert.equal(r.finished, false);
      assert.ok(h.tabs.get(playerTabId).url.includes(vid(expected)));
    }

    const endRes = await h.send(
      { type: 'TRACK_ENDED', videoId: vid('E') },
      { tab: { id: playerTabId, url: h.tabs.get(playerTabId).url } }
    );
    assert.equal(endRes.finished, true);
    assert.equal(h.localStore.ytqState.isPlaying, false);
  }

  // Test 2: Normal tab watching D in [A, B, C, D, E, F] -> plays E, then F, then stops
  {
    const h = createHarness();
    for (const id of ['A', 'B', 'C', 'D', 'E', 'F']) {
      await h.send({ type: 'ADD_TO_QUEUE', mode: 'end', track: mkTrack(id) });
    }
    h.tabs.set(55, { id: 55, url: `https://www.youtube.com/watch?v=${vid('D')}`, active: true, windowId: 1 });

    const r1 = await h.send({ type: 'TRACK_ENDED', videoId: vid('D') }, { tab: h.tabs.get(55) });
    assert.equal(r1.ok, true);
    assert.equal(r1.finished, false);
    assert.ok(h.tabs.get(55).url.includes(vid('E')));
    assert.equal(h.localStore.ytqState.currentIndex, 4);

    const r2 = await h.send({ type: 'TRACK_ENDED', videoId: vid('E') }, { tab: h.tabs.get(55) });
    assert.equal(r2.finished, false);
    assert.ok(h.tabs.get(55).url.includes(vid('F')));

    const r3 = await h.send({ type: 'TRACK_ENDED', videoId: vid('F') }, { tab: h.tabs.get(55) });
    assert.equal(r3.finished, true);
    assert.equal(h.localStore.ytqState.isPlaying, false);
  }

  // Test 3: Repeat All & Repeat One + Manual Next in Repeat One
  {
    const h = createHarness();
    for (const id of ['A', 'B']) {
      await h.send({ type: 'ADD_TO_QUEUE', mode: 'end', track: mkTrack(id) });
    }
    h.localStore.ytqState.repeat = 'all';
    h.localStore.ytqState.currentIndex = 1;
    h.tabs.set(77, { id: 77, url: `https://www.youtube.com/watch?v=${vid('B')}&ytq_player=1`, active: false, windowId: 1 });
    h.localStore.ytqPlayerTabId = 77;

    const rLoop = await h.send({ type: 'TRACK_ENDED', videoId: vid('B') }, { tab: h.tabs.get(77) });
    assert.equal(rLoop.finished, false);
    assert.equal(h.localStore.ytqState.currentIndex, 0);
    assert.ok(h.tabs.get(77).url.includes(vid('A')));

    h.localStore.ytqState.repeat = 'one';
    const rOne = await h.send({ type: 'TRACK_ENDED', videoId: vid('A') }, { tab: h.tabs.get(77) });
    assert.equal(rOne.finished, false);
    assert.equal(h.tabMessages.at(-1).msg.cmd, 'replay');

    // Manual Next in Repeat One should still advance to B
    await h.send({ type: 'PLAYER_NEXT', focusTab: false });
    assert.equal(h.localStore.ytqState.currentIndex, 1);
  }

  // Test 4: Play Next inserts right after currentIndex
  {
    const h = createHarness();
    for (const id of ['A', 'B', 'C']) {
      await h.send({ type: 'ADD_TO_QUEUE', mode: 'end', track: mkTrack(id) });
    }
    h.localStore.ytqState.currentIndex = 1; // B
    await h.send({ type: 'ADD_TO_QUEUE', mode: 'next', track: mkTrack('X') });
    assert.deepEqual(
      h.localStore.ytqState.queue.map((t) => t.videoId),
      ['A', 'B', 'X', 'C'].map(vid)
    );
  }

  // Test 5: FOCUS_YT_PLAYER ("Watch on YouTube Tab")
  {
    const h = createHarness();
    const emptyRes = await h.send({ type: 'FOCUS_YT_PLAYER' });
    assert.equal(emptyRes.ok, false);

    await h.send({ type: 'ADD_TO_QUEUE', mode: 'end', track: mkTrack('A') });
    await h.send({ type: 'ADD_TO_QUEUE', mode: 'end', track: mkTrack('B') });
    h.localStore.ytqState.currentIndex = 1;

    const openRes = await h.send({ type: 'FOCUS_YT_PLAYER' });
    assert.equal(openRes.ok, true);
    const tabId = h.localStore.ytqPlayerTabId;
    assert.ok(h.tabs.get(tabId).url.includes(vid('B')));
    assert.equal(h.tabs.get(tabId).active, true);
  }

  // Test 6: Unqueued video on normal tab does NOT trigger queue advance
  {
    const h = createHarness();
    await h.send({ type: 'ADD_TO_QUEUE', mode: 'end', track: mkTrack('A') });
    h.tabs.set(88, { id: 88, url: `https://www.youtube.com/watch?v=${vid('Z')}`, active: true, windowId: 1 });
    const r = await h.send({ type: 'TRACK_ENDED', videoId: vid('Z') }, { tab: h.tabs.get(88) });
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'not_in_queue');
  }

  // Test 7: Shuffle + Previous returns to last actually played track via history
  {
    const h = createHarness();
    for (const id of ['A', 'B', 'C', 'D']) {
      await h.send({ type: 'ADD_TO_QUEUE', mode: 'end', track: mkTrack(id) });
    }
    h.localStore.ytqState.shuffle = true;
    h.localStore.ytqState.currentIndex = 0;
    await h.send({ type: 'PLAYER_NEXT', focusTab: false });
    const jumpedTo = h.localStore.ytqState.currentIndex;
    assert.notEqual(jumpedTo, 0);
    await h.send({ type: 'PLAYER_PREV', focusTab: false });
    assert.equal(h.localStore.ytqState.currentIndex, 0, 'Previous in shuffle should pop history back to 0');
  }

  // Test 8: Multi-tab queuing (tab_2 adds G, H while tab_1 plays D..H)
  {
    const h = createHarness();
    for (const id of ['A', 'B', 'C', 'D', 'E', 'F']) {
      await h.send({ type: 'ADD_TO_QUEUE', mode: 'end', track: mkTrack(id) });
    }
    h.tabs.set(11, { id: 11, title: 'Song D', url: `https://www.youtube.com/watch?v=${vid('D')}`, active: true, windowId: 1 });
    h.tabs.set(22, { id: 22, title: 'Browsing Tab', url: `https://www.youtube.com/watch?v=${vid('Z')}`, active: false, windowId: 1 });
    h.localStore.ytqPlayerTabId = 11;
    h.localStore.ytqState.currentIndex = 3;

    await h.send({ type: 'ADD_TO_QUEUE', mode: 'end', track: mkTrack('G') });
    await h.send({ type: 'ADD_TO_QUEUE', mode: 'end', track: mkTrack('H') });
    assert.equal(h.localStore.ytqState.queue.length, 8);

    const tab2End = await h.send({ type: 'TRACK_ENDED', videoId: vid('Z') }, { tab: h.tabs.get(22) });
    assert.equal(tab2End.ok, false);
    assert.equal(tab2End.reason, 'not_active_player_tab');

    for (const [prev, expected] of [['D', 'E'], ['E', 'F'], ['F', 'G'], ['G', 'H']]) {
      const r = await h.send({ type: 'TRACK_ENDED', videoId: vid(prev) }, { tab: h.tabs.get(11) });
      assert.equal(r.finished, false);
      assert.ok(h.tabs.get(11).url.includes(vid(expected)));
    }
  }

  // Test 9: GET_YT_TABS and SET_PLAYER_TAB switches target without interrupting current video
  {
    const h = createHarness();
    for (const id of ['A', 'B', 'C']) {
      await h.send({ type: 'ADD_TO_QUEUE', mode: 'end', track: mkTrack(id) });
    }
    h.tabs.set(11, { id: 11, title: 'Song A - YouTube', url: `https://www.youtube.com/watch?v=${vid('A')}`, active: false, windowId: 1 });
    h.tabs.set(22, { id: 22, title: 'Other Video - YouTube', url: `https://www.youtube.com/watch?v=${vid('Z')}`, active: true, windowId: 1 });
    h.localStore.ytqPlayerTabId = 11;
    h.localStore.ytqState.currentIndex = 0;

    const listRes = await h.send({ type: 'GET_YT_TABS' });
    assert.equal(listRes.ok, true);
    assert.equal(listRes.tabs.length, 2);

    const switchRes = await h.send({ type: 'SET_PLAYER_TAB', tabId: 22 });
    assert.equal(switchRes.ok, true);
    assert.equal(h.tabs.get(22).url, `https://www.youtube.com/watch?v=${vid('Z')}`);

    const afterEnd = await h.send({ type: 'TRACK_ENDED', videoId: vid('Z') }, { tab: h.tabs.get(22) });
    assert.equal(afterEnd.ok, true);
    assert.ok(h.tabs.get(22).url.includes(vid('B')));
  }

  // Test 10: Duplicate TRACK_ENDED cooldown prevents double-skipping
  {
    const h = createHarness();
    for (const id of ['A', 'B', 'C']) {
      await h.send({ type: 'ADD_TO_QUEUE', mode: 'end', track: mkTrack(id) });
    }
    h.tabs.set(11, { id: 11, url: `https://www.youtube.com/watch?v=${vid('A')}&ytq_player=1`, active: true, windowId: 1 });
    h.localStore.ytqPlayerTabId = 11;

    const first = await h.send({ type: 'TRACK_ENDED', videoId: vid('A') }, { tab: h.tabs.get(11) });
    const dup = await h.send({ type: 'TRACK_ENDED', videoId: vid('A') }, { tab: h.tabs.get(11) });
    assert.equal(first.ok, true);
    assert.equal(dup.ok, false);
    assert.equal(dup.reason, 'duplicate_track_ended');
    assert.equal(h.localStore.ytqState.currentIndex, 1, 'Must only advance once to B');
  }

  // Test 11: Closing active player tab clears ytqPlayerTabId and pauses state
  {
    const h = createHarness();
    await h.send({ type: 'ADD_TO_QUEUE', mode: 'end', track: mkTrack('A') });
    await h.send({ type: 'PLAYER_TOGGLE', focusTab: false });
    const tabId = h.localStore.ytqPlayerTabId;
    assert.ok(tabId);
    h.closeTab(tabId);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(h.localStore.ytqPlayerTabId, undefined);
    assert.equal(h.localStore.ytqState.isPlaying, false);
  }

  // Test 12: Concurrent ADD_TO_QUEUE calls serialize via mutex (no lost tracks)
  {
    const h = createHarness();
    await Promise.all(['A', 'B', 'C', 'D', 'E'].map((id) => h.send({ type: 'ADD_TO_QUEUE', mode: 'end', track: mkTrack(id) })));
    assert.equal(h.localStore.ytqState.queue.length, 5);
  }

  // Test 13: Empty queue & invalid videoId handling
  {
    const h = createHarness();
    const tRes = await h.send({ type: 'PLAYER_TOGGLE' });
    assert.equal(tRes.ok, false);
    const badAdd = await h.send({ type: 'ADD_TO_QUEUE', track: { videoId: 'bad' } });
    assert.equal(badAdd.ok, false);
  }

  // Test 14: TAB_NAVIGATED & SYNC_PLAY_STATE keep currentIndex and isPlaying synced
  {
    const h = createHarness();
    for (const id of ['A', 'B', 'C', 'D', 'E']) {
      await h.send({ type: 'ADD_TO_QUEUE', mode: 'end', track: mkTrack(id) });
    }
    h.tabs.set(11, { id: 11, url: `https://www.youtube.com/watch?v=${vid('A')}`, active: true, windowId: 1 });
    h.localStore.ytqPlayerTabId = 11;
    h.localStore.ytqState.currentIndex = 0;

    // User manually jumps to E on the active tab
    await h.send({ type: 'TAB_NAVIGATED', videoId: vid('E') }, { tab: h.tabs.get(11) });
    assert.equal(h.localStore.ytqState.currentIndex, 4, 'currentIndex should jump to E');

    // Tab reports playing = true, then paused = false
    await h.send({ type: 'SYNC_PLAY_STATE', isPlaying: true, videoId: vid('E') }, { tab: h.tabs.get(11) });
    assert.equal(h.localStore.ytqState.isPlaying, true);
    await h.send({ type: 'SYNC_PLAY_STATE', isPlaying: false, videoId: vid('E') }, { tab: h.tabs.get(11) });
    assert.equal(h.localStore.ytqState.isPlaying, false);
  }

  console.log('ALL 14 TEST SUITES PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
