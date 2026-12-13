import { applyVillageChanges, sameGround } from './village-update.js';

// Open the live feed independently of the map and resident UI. Keep only
// the latest complete state if several ticks arrive before they are ready.
export function createVillageConnection(Source = globalThis.EventSource) {
  let source, retry, latest, online, listener;
  function disconnect() {
    clearTimeout(retry);
    source?.close();
    source = null;
  }
  function connect() {
    if (source) return;
    clearTimeout(retry);
    const stream = source = new Source('/api/village/stream');
    let ready = false;
    function restart() {
      disconnect();
      retry = setTimeout(connect, 1800);
    }
    function failed() {
      if (source !== stream) return;
      ready = false;
      online = false;
      if (stream.readyState === Source.CLOSED) restart();
      listener?.(false);
    }
    function receive(event) {
      if (source !== stream) return;
      const now = performance.now(), baseline = event.type === 'snapshot';
      try {
        const { state: payload, nextTickInMs } = JSON.parse(event.data);
        if (!baseline && !ready) throw new Error('Missing village snapshot');
        const next = baseline ? payload : applyVillageChanges(latest, payload);
        if (!next.map || next.map.revision !== next.world.mapRevision || !Number.isFinite(nextTickInMs)) throw new Error('Invalid village update');
        if (sameGround(next.map, latest?.map)) next.map = latest.map;
        next.tickDueAt = now + nextTickInMs;
        latest = next;
      } catch {
        restart();
        online = false;
        listener?.(false);
        return;
      }
      ready = online = true;
      listener?.(true, latest);
    }
    stream.addEventListener('snapshot', receive);
    stream.addEventListener('update', receive);
    stream.onerror = failed;
  }
  return {
    connect, disconnect,
    listen(fn) {
      listener = fn;
      if (online !== undefined) fn(online, latest);
    },
  };
}

export const village = createVillageConnection();
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', village.disconnect);
  window.addEventListener('pageshow', village.connect);
  village.connect();
}
