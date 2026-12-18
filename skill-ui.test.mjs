import test from 'node:test';
import assert from 'node:assert/strict';
import { skillRow } from './public/skills.js';

test('resident skills distinguish earned ranks from recent interest', t => {
  globalThis.document = { createElement: tag => ({
    tag, children: [], append(...nodes) { this.children.push(...nodes); },
  }) };
  t.after(() => { delete globalThis.document; });
  const lines = skill => skillRow(skill).children.filter(n => n.tag !== 'br').map(n => n.textContent);

  assert.deepEqual(lines({ name: 'Pipe playing', level: null, interest: 'Curious', unlocked: [], next: [] }),
    ['Pipe playing', 'No rank earned yet', 'Recent interest · Curious']);
  assert.deepEqual(lines({
    name: 'Pipe playing', level: 'Hobbyist', interest: null, evidence: '5 completed practices',
    unlocked: ['Offer a tune'], next: ['Lead a dance (6 more practices)'],
  }), [
    'Pipe playing', 'Earned rank · Hobbyist', 'No recent interest', '5 completed practices',
    'Unlocked · Offer a tune', 'Next · Lead a dance (6 more practices)',
  ]);
});
