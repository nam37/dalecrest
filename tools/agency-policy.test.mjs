import test from 'node:test';
import assert from 'node:assert/strict';
import { fitPolicy } from './fit-standin-policy.mjs';
import { offeredCategory, standinChoice, standinWeights } from './interest.mjs';

test('offline rates count each category once per menu and never replace the default profile', () => {
  const s = { world: { minute: 600 } }, a = { needs: { hunger: 12, fatigue: 15, loneliness: 15, tedium: 50 } };
  const ids = ['social:friend:hall', 'pastime:explore:wood', 'pastime:pipe:hall'];
  const menu = new Set(ids);
  const original = standinWeights(a, s, menu);
  const rows = Array.from({ length: 20 }, (_, i) => ['private-resident', s.world.minute, i < 17 ? ids[0] : ids[1], ids, a.needs]);
  const profile = fitPolicy(rows, offeredCategory);
  assert.deepEqual(profile.overall['pastime:mid'], [3, 20]);
  assert.doesNotMatch(JSON.stringify(profile), /private-resident|friend|wood|hall/);
  assert.deepEqual(standinWeights(a, s, menu, profile).map(([key, , chance]) => [key, chance]),
    [['social', 0.85], ['pastime:mid', 0.15]]);
  assert.equal(standinChoice(a, s, menu, () => 0.8, profile), ids[0]);
  assert.deepEqual(standinWeights(a, s, menu), original);
});
