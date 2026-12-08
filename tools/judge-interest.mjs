// A blind comparison of two villages' public chronicles, day by day, by a model that is not told which
// is which. It reads the file tools/interest.mjs writes with --both --feed.
//   node --env-file=.env tools/judge-interest.mjs feeds.json [--days 5] [--span 1] [--model claude-opus-5-5]
// For each seed and day the two feeds are shown as A and B in an order drawn at random. The judge lists
// the entries a visitor would stop on, scores each day from 0 to 10, and says how many times more there
// is to follow in the better one. Needs CLAUDE_KEY. Nothing is written to the village.
import { readFileSync, writeFileSync } from 'node:fs';
import { sendReview, readReply } from '../goal-reviews.mjs';

const args = process.argv.slice(2);
const flag = (name, fallback) => { const i = args.indexOf('--' + name); return i < 0 ? fallback : args[i + 1]; };
const key = process.env.CLAUDE_KEY || process.env.ANTHROPIC_API_KEY;
if (!key) throw new Error('Set CLAUDE_KEY.');
const model = flag('model', 'claude-opus-5-5'), limit = Number(flag('days', 5));
const [base, cand] = JSON.parse(readFileSync(args[0], 'utf8'));
const clock = minute => String(Math.floor(minute % 1440 / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
const show = feed => feed.map((e, i) => (i + 1) + '. ' + clock(e.minute) + '  ' + e.text).join('\n') || '(nothing was recorded this day)';

const system = `You are judging how much there is to watch in a simulated medieval village. A visitor to its website reads the day's public chronicle to see what the villagers got up to. You will be shown one day of the chronicle from each of two versions of the simulation, labelled A and B. You are not told anything about how either was made.

Judge as that visitor would: is anything happening to these people? Entries count for more when they are specific, when they show a person choosing or feeling something, when something is at stake between people, when a thread carries on from an earlier entry, or when they are simply a pleasure to read. Entries count for little when they repeat the same kind of thing with the names changed, when they are inventory or logistics, or when nothing could follow from them.

For each day list the numbers of the entries a visitor would actually stop on, and give the day a score from 0 (nothing to follow) to 10 (I would come back tomorrow to see what happens next). Then say which day has more to follow, and roughly how many times more: 1 means about the same, 2 means twice as much, and so on. Be strict. Do not reward length for its own sake.`;
const schema = { type: 'object', additionalProperties: false, required: ['aStops', 'aScore', 'bStops', 'bScore', 'better', 'timesMore', 'why'],
  properties: { aStops: { type: 'array', items: { type: 'integer' } }, aScore: { type: 'number' }, bStops: { type: 'array', items: { type: 'integer' } }, bScore: { type: 'number' },
    better: { type: 'string', enum: ['A', 'B', 'same'] }, timesMore: { type: 'number' }, why: { type: 'string' } } };

// --span N judges N consecutive days at a time, as a visitor who comes back each day would meet them.
const span = Number(flag('span', 1));
const showDays = (feed, from) => Array.from({ length: span }, (_, i) => feed.filter(e => e.day === from + i)).map((day, i, all) => {
  const offset = all.slice(0, i).reduce((n, d) => n + d.length, 0);
  return '— Day ' + (i + 1) + ' —\n' + (day.map((e, k) => (offset + k + 1) + '. ' + clock(e.minute) + '  ' + e.text).join('\n') || '(nothing was recorded this day)');
}).join('\n\n');
let seed = 20261208;
const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const rows = [];
for (let v = 0; v < Math.min(base.runs.length, cand.runs.length); v++) {
  const days = Math.min(base.runs[v].days, limit + 1);
  // The first day is skipped: both villages start from the same morning and have had no time to differ.
  for (let day = 1; day + span <= days; day += span) {
    const within = e => e.day >= day && e.day < day + span;
    const b = base.runs[v].feed.filter(within), c = cand.runs[v].feed.filter(within);
    const candFirst = rand() < 0.5, [A, B] = candFirst ? [c, b] : [b, c];
    const content = span > 1 ? 'The two versions are shown over the same ' + span + ' consecutive days. Judge each run of days as a whole, as a visitor who came back every day would: where the instructions say “day”, read the whole run.\n\nVERSION A\n'
      + showDays(A, day) + '\n\nVERSION B\n' + showDays(B, day) : 'DAY A\n' + show(A) + '\n\nDAY B\n' + show(B);
    const body = JSON.stringify({ model, max_tokens: 8192, system, messages: [{ role: 'user', content }],
      output_config: { format: { type: 'json_schema', schema } } });
    const reply = readReply(await sendReview(body, key));
    if (reply.status !== 'valid') { console.log('seed', v, 'day', day, 'unusable:', reply.error); continue; }
    const r = reply.review, [cs, bs] = candFirst ? ['a', 'b'] : ['b', 'a'];
    const row = { v, day, baseEntries: b.length, candEntries: c.length, baseStops: r[bs + 'Stops'].length, candStops: r[cs + 'Stops'].length, baseScore: r[bs + 'Score'], candScore: r[cs + 'Score'],
      winner: r.better === 'same' ? 'same' : (r.better === 'A') === candFirst ? 'candidate' : 'baseline', timesMore: r.timesMore, why: r.why,
      // Which entries were stopped on and which were passed over, for seeing what kind of entry earns its place.
      candStopped: c.filter((e, i) => r[cs + 'Stops'].includes(i + 1)).map(e => [e.kind ?? e.type, e.text]), candPassed: c.filter((e, i) => !r[cs + 'Stops'].includes(i + 1)).map(e => [e.kind ?? e.type, e.text]) };
    rows.push(row);
    console.log('seed ' + v + ' day ' + day + ': baseline ' + row.baseStops + ' stops of ' + b.length + ' (score ' + row.baseScore + '), candidate ' + row.candStops + ' of ' + c.length + ' (score ' + row.candScore + '), ' + row.winner + ' ×' + row.timesMore);
  }
}
const mean = k => rows.reduce((s, r) => s + r[k], 0) / rows.length;
const signed = rows.map(r => r.winner === 'candidate' ? r.timesMore : r.winner === 'baseline' ? 1 / r.timesMore : 1).sort((a, b) => a - b);
const summary = { model, days: rows.length, baselineStops: +mean('baseStops').toFixed(2), candidateStops: +mean('candStops').toFixed(2), stopsRatio: +(mean('candStops') / Math.max(0.25, mean('baseStops'))).toFixed(1),
  baselineScore: +mean('baseScore').toFixed(2), candidateScore: +mean('candScore').toFixed(2), candidateWins: rows.filter(r => r.winner === 'candidate').length, baselineWins: rows.filter(r => r.winner === 'baseline').length,
  medianTimesMore: signed[Math.floor(signed.length / 2)], geometricMeanTimesMore: +Math.exp(signed.reduce((s, x) => s + Math.log(x), 0) / signed.length).toFixed(1) };
console.log('\n' + JSON.stringify(summary, null, 1));
console.log('\nWhat the judge said of three days:\n' + rows.slice(0, 3).map(r => '- ' + r.why).join('\n'));
if (flag('out')) writeFileSync(flag('out'), JSON.stringify({ summary, rows }, null, 1));
