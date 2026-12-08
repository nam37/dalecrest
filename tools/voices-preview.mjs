// Adds residents' remarks to a replay, as the live village's voice worker would (see remarks.mjs).
// tools/interest.mjs records what the engine queued for that worker. Here each queued happening is put
// to the goal model with the same instructions and screen the server uses, and the remarks that pass
// are added to the candidate feed so tools/judge-interest.mjs reads the chronicle a visitor would.
//   node --env-file=.env tools/voices-preview.mjs feeds.json out.json [--model claude-haiku-5-5]
import { readFileSync, writeFileSync } from 'node:fs';
import { sendReview } from '../goal-reviews.mjs';
import { readRemark, remarkBody } from '../remarks.mjs';

const args = process.argv.slice(2);
const flag = (name, fallback) => { const i = args.indexOf('--' + name); return i < 0 ? fallback : args[i + 1]; };
const key = process.env.CLAUDE_KEY || process.env.ANTHROPIC_API_KEY;
if (!key) throw new Error('Set CLAUDE_KEY.');
const model = flag('model', 'claude-haiku-5-5');
const feeds = JSON.parse(readFileSync(args[0], 'utf8')), cand = feeds[1];
let tokens = 0, added = 0, asked = 0, refused = {};

for (const run of cand.runs) {
  const jobs = run.voiced || [], said = [];
  // A handful at a time, so a few hundred remarks take a minute or two.
  for (let i = 0; i < jobs.length; i += 6) {
    await Promise.all(jobs.slice(i, i + 6).map(async job => {
      const actor = { name: job.speaker, role: job.role, traits: job.traits, moods: [] };
      let reply = null;
      try { reply = await sendReview(remarkBody(actor, job, model), key); } catch { /* counted below */ }
      const read = readRemark(reply, job.speaker, job);
      asked++;
      tokens += read.tokens || 0;
      if (read.status !== 'applied') return void (refused[read.status] = (refused[read.status] || 0) + 1);
      said.push({ minute: job.minute + 2, day: job.day, type: 'intention', salience: 3, text: job.speaker + ': “' + read.remark + '”', actorIds: [job.actorId], shape: 'remark:' + job.id, thread: job.thread ?? null });
      added++;
    }));
  }
  run.feed = [...run.feed, ...said].sort((a, b) => a.minute - b.minute);
}
writeFileSync(args[1], JSON.stringify(feeds));
console.log(added + ' remarks from ' + asked + ' happenings, ' + tokens + ' tokens (' + Math.round(tokens / Math.max(1, asked)) + ' each)', JSON.stringify(refused));
const feed = cand.runs[0].feed;
for (let i = 1, n = 0; i < feed.length && n < 14; i++) if (feed[i].type === 'intention' && feed[i].shape?.startsWith('remark:')) { console.log('  ' + feed[i - 1].text.slice(0, 130)); console.log('     ' + feed[i].text); n++; }
