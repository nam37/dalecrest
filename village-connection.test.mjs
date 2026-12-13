import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillageConnection } from './public/village-connection.js';

function setup() {
  const streams = [], frames = [];
  class Source extends EventTarget {
    static CLOSED = 2;
    constructor(url) {
      super();
      assert.equal(url, '/api/village/stream');
      streams.push(this);
    }
    send(type, state, nextTickInMs = 5000) {
      this.dispatchEvent(new MessageEvent(type, { data: JSON.stringify({ state, nextTickInMs }) }));
    }
    close() { this.readyState = Source.CLOSED; }
  }
  const feed = createVillageConnection(Source);
  feed.connect();
  return { feed, streams, frames, listen: () => feed.listen((online, state) => frames.push({ online, state })) };
}
const snapshot = { map: { seed: 42, revision: 5 }, world: { mapRevision: 5, minute: 1 } };
const tick = minute => ({ world: { set: { minute } } });

test('early village stream gives a late UI one current state with the original clock deadline', () => {
  const { feed, streams, frames, listen } = setup();
  feed.connect();
  assert.equal(streams.length, 1);
  streams[0].send('snapshot', snapshot);
  const from = performance.now();
  streams[0].send('update', tick(2), 3000);
  const to = performance.now();
  listen();
  assert.equal(frames.length, 1);
  const { online, state } = frames[0];
  assert.equal(online, true);
  assert.equal(state.world.minute, 2);
  assert.ok(state.tickDueAt >= from + 3000 && state.tickDueAt <= to + 3000);
  streams[0].send('update', tick(3));
  assert.equal(frames[1].state.world.minute, 3);
  assert.equal(frames[1].state.map, state.map);
  feed.disconnect();
});

test('returning to the page ignores the old stream and requires a new baseline', () => {
  const { feed, streams, frames, listen } = setup();
  listen();
  streams[0].send('snapshot', snapshot);
  feed.disconnect();
  feed.connect();
  streams[0].send('update', tick(2));
  assert.equal(frames.length, 1);
  streams[1].send('update', tick(3));
  assert.equal(frames[1].online, false);
  assert.equal(streams[1].readyState, 2);
  feed.connect();
  streams[2].send('snapshot', snapshot);
  assert.equal(frames[2].online, true);
  assert.equal(frames[2].state.map, frames[0].state.map);
  feed.disconnect();
});

test('invalid early map revisions never reach the renderer', () => {
  const { feed, streams, frames, listen } = setup();
  streams[0].send('snapshot', { ...snapshot, world: { mapRevision: 8 } });
  listen();
  assert.deepEqual(frames, [{ online: false, state: undefined }]);
  feed.disconnect();
});
