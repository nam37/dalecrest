// Fits the stand-in decision policy that tools/interest.mjs uses, from recorded live choices.
//   node tools/fit-standin-policy.mjs path/to/traces.json
// traces.json holds { traces: [[actorId, minute, choiceId, offeredIds, needs, role], ...] }. Only pick rates
// are written out: how often each kind of option was chosen when it was on the menu, by time of day and
// need. No request text or resident detail is kept.
import { readFileSync, writeFileSync } from 'node:fs';

export const categoryOf = id => {
  const [kind, second] = id.split(':');
  return kind === 'leisure' && second === 'company' ? 'leisure:company' : kind;
};
export const bucketOf = (minute, needs) => {
  const t = minute % 1440;
  const slot = t >= 1260 || t < 300 ? 'night' : t < 540 ? 'early' : t < 780 ? 'morning' : t < 1020 ? 'afternoon' : 'evening';
  return [slot, needs.hunger >= 50 ? 'hungry' : '', needs.fatigue >= 65 ? 'tired' : '', needs.loneliness >= 45 ? 'lonely' : ''].filter(Boolean).join('+');
};

export function fitPolicy(traces, category = categoryOf) {
  const buckets = {}, overall = {}, jobs = {};
  const add = (table, key, chosen) => { const row = table[key] ??= [0, 0]; row[1]++; if (chosen) row[0]++; };
  for (const [, minute, choice, offered, needs] of traces) {
    const table = buckets[bucketOf(minute, needs)] ??= {};
    const picked = category(choice, needs);
    for (const kind of new Set(offered.map(id => category(id, needs)))) {
      add(table, kind, kind === picked);
      add(overall, kind, kind === picked);
    }
    if (picked === 'work') for (const id of offered) if (id.startsWith('work:')) add(jobs, id.split(':')[1], id === choice);
  }
  return { fittedFrom: { choices: traces.length, firstMinute: Math.min(...traces.map(t => t[1])), lastMinute: Math.max(...traces.map(t => t[1])) },
    overall, buckets, jobs };
}

if (process.argv[1]?.endsWith('fit-standin-policy.mjs')) {
  const { traces } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const out = fitPolicy(traces);
  const { buckets, overall } = out;
  writeFileSync(new URL('./standin-policy.json', import.meta.url), JSON.stringify(out));
  console.log('fitted from', traces.length, 'choices,', Object.keys(buckets).length, 'buckets');
  console.log(Object.entries(overall).sort((a, b) => b[1][1] - a[1][1]).map(([k, [c, a]]) => k + ' ' + (100 * c / a).toFixed(0) + '% of ' + a).join('\n'));
}
