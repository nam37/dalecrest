// Private, human-readable results. Comparing two different sets of options
// at the same time is useful for explanation, never for exact-choice scoring.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { formatTime } from '../engine/calendar.mjs';

const sum = a => a.reduce((n,x) => n+x,0);
const count = (rows,prop) => rows.filter(r => r[prop]).length;
const share = (n,d) => !d ? '—' : n>0 && n/d<0.0005 ? '<0.1%' : (100*n/d).toFixed(1) + '%';
const phrase = (n, singular, plural=singular+'s') => n+' '+(n===1?singular:plural);
const activities = {work:'Work',travel:'Travel',rest:'Rest',interest:'Interests',follow:'Following a personal plan',
  company:'Company and visits',matter:'Open matters and gifts',salt:'Salt work',provisions:'Supply checks and messages',
  food:'Eating and collecting food',story:'Telling a walk story',civic:'Village business'};
const esc = t => String(t).replaceAll('|','&#124;').replace(/\s+/gu,' ');
const describe = rows => {
  const kinds = {};
  for (const r of rows) kinds[r.choice] = (kinds[r.choice] ?? 0) + 1;
  return Object.entries(kinds).map(([k,n]) => k + ' × ' + n).join(', ') || '—';
};
const interests = new Set(['pastime','skill','skillWork','compose','song_lead']);
const requests = new Set(['ask','retain','defer','withdraw','release','inspect','share']);
function patterns(rows) {
  const last = new Map();
  let equal=0, pairs=0;
  for (const row of rows) {
    if (row.selectionDigest && last.get(row.actor)) {
      pairs++;
      if (last.get(row.actor)===row.selectionDigest) equal++;
    }
    last.set(row.actor, row.selectionDigest);
  }
  return {
    adults:last.size, equal, pairs, interests:rows.filter(t=>interests.has(t.choice)).length,
    requests:rows.filter(t=>requests.has(t.choice)).length,
    visits:rows.filter(t=>t.choice==='social').length
  };
}

function residentSummary(o, actions, people) {
  const participants = Object.values(people).filter(p=>p.openingDrives && p.closingDrives);
  if (!participants.length) return [];
  const total = participants.length;
  const drives = Object.keys(participants[0].openingDrives);
  const range = (point, k) => {
    const values=participants.map(p=>p[point][k]);
    return Math.min(...values)+'–'+Math.max(...values);
  };
  const a = patterns(actions);
  const kept = count(actions,'plannedLine'), heard=count(actions,'heardAt'), open=count(actions,'visitStillUnderway');
  const closed = actions.filter(t=>t.visit && t.plannedLine && !t.heardAt && !t.visitStillUnderway);
  const together=closed.filter(t=>t.visit.together!=null);
  const result = [
    '## Resident turns','',
    'The save used **'+(o.sourceMode ?? o.mode)+'**. The isolated trial used **'+o.mode+'**. '+
      total+' adults had five active drives. '+(o.weather?'At the start it was '+o.weather+'.':''),
    '',
    '| Drive | Range at start | Range at end | Adults whose reading changed |',
    '| --- | ---: | ---: | ---: |',
    ...drives.map(k=>'| '+k[0].toUpperCase()+k.slice(1)+' | '+range('openingDrives',k)+' | '+range('closingDrives',k)+' | '+
      participants.filter(p=>p.openingDrives[k]!==p.closingDrives[k]).length+' |'),
    '',
    'These are ranges across the adults. A reading is the pull someone feels. A rise can mean they still want something. '+
      'One outcome can affect several drives. Time, physical needs and earlier feelings change the readings too.','',
    count(actions,'drives')+' of '+actions.length+' action prompts included the drives. '+count(actions,'rawNeeds')+
      ' included numeric needs. '+count(actions,'bodilyWarnings')+' included advice about an immediate physical need. '+
      count(actions,'personalAim')+' included a wish from a current goal.',''
  ];
  if (o.mode==='turns') result.push(
    count(actions,'thought')+' actions recorded a private thought and a mood. '+count(actions,'rememberedThought')+
      ' prompts included the resident’s recent thought. Only the owner receives it.','',
    '| What residents could do | Menus offering it | Choices |',
    '| --- | ---: | ---: |',
    '| Pursue an interest | '+count(actions,'interest')+' | '+a.interests+' |',
    '| Return to a pastime in their character history | '+count(actions,'familiarOffered')+' | '+count(actions,'choseFamiliar')+' |',
    '| Visit a specific person | '+count(actions,'personOffered')+' | '+count(actions,'addressed')+' |',
    '| Visit somebody named in an active personal goal | '+count(actions,'aimVisitOffered')+' | '+count(actions,'soughtPerson')+' |','',
    'Rows can overlap. '+phrase(count(actions,'retainedForDrive'),'menu')+' used an ordinary news slot for a more appealing personal option. '+
      count(actions,'practisedAt')+' fresh decisions led to a recorded pastime session before the window closed.','',
    'Residents proposed '+phrase(count(actions,'offeredLine'),'opening line')+'. '+kept+' passed the initial checks. '+
      'Listeners heard '+heard+'. '+phrase(kept-heard-open,'visit')+' ended without delivery and '+phrase(open,'visit')+
      ' remained open. '+
      'The game records delivery only when a meeting actually takes place.','',
    ...(closed.length ? [
      'Among the '+closed.length+' completed visits with an undelivered opening, '+
        (closed.length-together.length)+' had no recorded minute together in speaking range. '+
        together.filter(t=>t.visit.clear==null).length+' had time together but never cleared the ordinary interval between chats. '+
        together.filter(t=>t.visit.clear!=null).length+' cleared that interval without a delivered line.',''
    ] : []),
    'Residents repeated the exact same choice in '+a.equal+' of '+a.pairs+' consecutive pairs of decisions. '+
      'This compares each resident to their own previous fresh choice and excludes standing instructions.','');
  return result;
}

export function compare(trial, played) {
  const { overview:o, turns } = trial;
  assert.ok(played.start === o.start && played.end === o.end && played.captured === o.captured, 'Different window');
  assert.ok(played.through === o.end && trial.close.minute === o.end, 'Wait for both windows to finish');
  assert.equal(played.live.adults,o.adults,'Different population');
  assert.equal(played.live.mode,o.sourceMode ?? o.mode,'Different pilot mode');
  const all = [...played.turns,...played.goals];
  assert.ok(!all.some(t => ['requested','received'].includes(t.status)), 'Some live replies are pending');
  const actions = played.turns.filter(t => t.status === 'applied');
  const reviews = played.goals.filter(t => t.status === 'applied');
  const simulated = turns.filter(t => t.kind === 'action');
  const matches = [], unmatched = [];
  const used = new Set();
  for (const t of simulated) {
    const actual = actions.find(a => !used.has(a) && a.minute === t.minute && a.actor === t.actor &&
      a.model === t.model && a.requestDigest && a.requestDigest === t.requestDigest);
    if (!actual) { unmatched.push(t); continue; }
    used.add(actual);
    assert.ok(t.selectionDigest && actual.selectionDigest);
    matches.push({ minute:t.minute, actor:t.actor, simulated:t.choice, actual:actual.choice,
      exact:t.selectionDigest === actual.selectionDigest, sameKind:t.choice === actual.choice });
  }
  // Compare availability separately. A shared option does not imply identical
  // memories, instructions, competing options or even identical wording.
  const differentInputs = [];
  for (const t of unmatched) {
    if (!t.offerDigests) continue;
    const actual = actions.find(a => !used.has(a) && a.minute===t.minute && a.actor===t.actor &&
      a.model===t.model && a.selectionDigest && a.requestDigest && a.requestDigest!==t.requestDigest);
    if (!actual) continue;
    used.add(actual);
    differentInputs.push({ minute:t.minute, actor:t.actor, simulated:t.choice, actual:actual.choice,
      offered:t.offerDigests.includes(actual.selectionDigest) });
  }
  return { actions, reviews, matches, differentInputs, exact:count(matches,'exact'), sameKind:count(matches,'sameKind'),
    other:all.length-actions.length-reviews.length };
}

export function markdown(trial, played) {
  const { overview:o, people, turns, totals:s, minutesByActivity:m, close } = trial;
  const actions = turns.filter(t => t.kind === 'action');
  const reviews = turns.filter(t => t.kind === 'review');
  const n = o.adults * (o.end-o.start);
  const p = Object.values(people);
  const lines = [
    '# Dalecrest · ' + o.when + ' to ' + o.until,
    '',
    'The simulation started with ' + o.adults + ' adults and ' + o.children + ' children. ' +
    o.sheets + ' adults had active character histories. The simulation kept the time of day, weather, ongoing activities and standing instructions from the save.',
    '',
    '## Time and welfare', '',
    '| Activity | Adult-minutes | Share |','| --- | ---: | ---: |',
    ...Object.entries(m).sort((a,b) => b[1]-a[1]).map(([k,v]) => '| ' + (activities[k] ?? k) + ' | ' + v + ' | ' + share(v,n) + ' |'),
    '| Total | ' + n + ' | 100% |', '',
    'The highest hunger reading was ' + Math.max(...p.map(a => a.peakHunger)) + '/100. Adults spent ' +
    s.highHunger + ' minutes at 80 or above, including ' + s.severeHunger + ' at 85 or above. ' +
    'The engine registered ' + s.twoHourEpisodes + ' new two-hour episodes at 85 or above. Ready food went from ' +
    o.openingFoodDays + ' to ' + close.foodDays + ' village days.', '',
    ...residentSummary(o,actions,people),
    '## What reached the residents', '',
    'The action model made ' + s.actions + ' choices for ' + p.filter(a=>a.turnCount).length +
    ' adults. Standing instructions started ' + s.standing + ' more activities. ' +
    count(actions,'personalCues') + ' action prompts contained character cues, ' + count(actions,'interest') +
    ' included an interest, and ' + count(actions,'project') + ' included a specific project. ' +
    'Hands-on interest time totalled ' + s.handsOn + ' minutes.', '',
    ...(o.openingReviews && close.reviews ? [
    'The review queue opened with ' + o.openingReviews.pending + ' residents and ended with ' + close.pendingReviews +
    '. The next goal review exceeded the remaining allowance on ' + s.reviewLimitedMinutes + ' of ' + (o.end-o.start) + ' simulated minutes. ' +
    'The trial keeps estimated reservations for new requests. The live village replaces each reservation with the actual charge.', '',
    '| Review queue | Start | End |','| --- | ---: | ---: |',
    ...[['Waiting','pending'],['Eligible for handwork','eligible'],['Eligible and waiting','eligibleWaiting'],
      ['Longest wait (village minutes)','oldestMinutes'],['Tokens left in rolling hour','remaining'],
      ...(o.openingReviews.dailyBudget == null ? [] : [['Tokens left in rolling 24 hours','dayRemaining']]),
      ['Tokens needed to start next review','headReserve']].map(([name,key]) =>
      '| '+name+' | '+(o.openingReviews[key] ?? '—')+' | '+(close.reviews[key] ?? '—')+' |'), ''
    ] : ['The trial ended with '+close.pendingReviews+' residents waiting for a goal review.','']),
    '| Goal review | Resident | Wait in minutes | Decisions | Handwork | Rejected |',
    '| --- | --- | ---: | --- | --- | ---: |',
    ...reviews.map(r=>'| '+formatTime(r.minute)+' | '+esc(people[r.actor].name)+' | '+(r.waitingMinutes ?? '—')+' | '+
      r.changes.join(', ')+' | '+esc(r.projectAnswer ?? 'No offer')+' | '+r.rejected+' |'), ''
  ];
  const searches=trial.moments.filter(m=>m.search);
  if (searches.length) lines.push('## Looking for salt','',
    ...searches.map(m=>'- '+formatTime(m.minute)+' · '+esc(m.text)),'');
  const sent=trial.moments.filter(m=>m.report);
  if (sent.length) lines.push('## News passed on','',
    'Of '+sent.length+' attempts, '+sent.filter(m=>m.report.delivered).length+' reached their listener. Times refer to the end of each attempt.','',
    ...sent.map(m=>'- '+formatTime(m.minute)+' · '+esc(m.text)),'');
  const spoken=trial.moments.filter(m=>m.what==='opening');
  if (spoken.length) lines.push('## Lines heard in the simulation','',
    ...spoken.map(m=>'- '+formatTime(m.minute)+' · '+esc(m.text)),'');
  const live = played && compare(trial,played);
  if (live) {
    const x=patterns(actions), y=patterns(live.actions);
    lines.push('## Same hours in the live village','',
    ...(o.sourceMode ? ['The simulation tested **'+o.mode+'** while live play used **'+o.sourceMode+'**. The instructions and response format changed. Different inputs cannot measure model agreement.',''] : []),
    'The table covers the full window. The match count below it uses only requests with the same adult, village minute, model and byte-identical request body. ' +
    'After one choice changes, the same people may receive different opportunities.', '',
    '| Measure | Codex | Live |', '| --- | ---: | ---: |',
    '| Fresh actions | '+actions.length+' | '+live.actions.length+' |',
    '| Adults with a fresh action | '+x.adults+' | '+y.adults+' |',
    '| Action prompts with character cues | '+count(actions,'personalCues')+' | '+count(live.actions,'personalCues')+' |',
    '| Action prompts with drives | '+count(actions,'drives')+' | '+count(live.actions,'drives')+' |',
    '| Interest choices | '+x.interests+' | '+y.interests+' |',
    ...(played.interestTime ? [
      '| Minutes spent on interests, excluding travel | '+s.handsOn+' | '+played.interestTime.minutes+' |',
      '| Adults spending time on interests | '+count(p,'handsOn')+' | '+played.interestTime.adults+' |',
      ...(p.every(a=>a.openingDrives) ? [
        '| Recorded pastime sessions | '+sum(p.map(a=>sum(Object.values(a.sittings ?? {}))))+' | '+played.interestTime.sittings+' |'
      ] : [])
    ] : []),
    '| Visits and walk stories chosen | '+x.visits+' | '+y.visits+' |',
    '| Supply requests, reviews, checks or reports | '+x.requests+' | '+y.requests+' |',
    '| Exact repeats in consecutive choices per adult | '+(x.pairs?x.equal+' of '+x.pairs:'—')+' | '+(y.pairs?y.equal+' of '+y.pairs:'—')+' |',
    '| Standing instructions followed | '+s.standing+' | '+sum(played.standing.map(x=>x.starts))+' |',
    '| Action menus including food | '+count(actions,'food')+' | '+count(live.actions,'food')+' |',
    '| Action menus including an interest | '+count(actions,'interest')+' | '+count(live.actions,'interest')+' |',
    '| Goal reviews applied | '+reviews.length+' | '+live.reviews.length+' |',
    '| Reviews offering handwork | '+count(reviews,'projectOffer')+' | '+count(live.reviews,'handwork')+' |',
    '| Projects started | '+reviews.filter(t=>t.projectApplied==='start').length+' | '+live.reviews.filter(t=>t.project==='start').length+' |','',
    (actions.some(t=>!t.requestDigest)?'Identical requests cannot be counted from this archived run. ':'There were '+live.matches.length+' identical action requests. ')+
    (live.matches.length?'The same exact option was chosen on '+live.exact+' and the same action type on '+live.sameKind+'. ':'')+
    'Live requests without an applied answer totalled '+live.other+'.','');
    if (live.matches.length) lines.push(
    '| Time | Resident | Simulation | Live | Same option |','| --- | --- | --- | --- | --- |',
    ...live.matches.map(t=>'| '+formatTime(t.minute)+' | '+esc(people[t.actor].name)+' | '+t.simulated+' | '+t.actual+' | '+(t.exact?'Yes':'No')+' |'),'');
  }
  if (live?.differentInputs.length) lines.push('### Same time, different circumstances','',
    'These residents decided at the same minute with different information or menus. '+
    'The final column checks whether the exact live option ID was available in the simulation. '+
    'These rows do not count towards agreement.','',
    '| Time | Resident | Simulation | Live | Live option offered in simulation |',
    '| --- | --- | --- | --- | --- |',
    ...live.differentInputs.map(t=>'| '+formatTime(t.minute)+' | '+esc(people[t.actor].name)+' | '+
      t.simulated+' | '+t.actual+' | '+(t.offered?'Yes':'No')+' |'),'');
  if (live?.reviews.length) lines.push('### Goal reviews in live play','',
    'Times show when a review was requested. Live charges affect when the next resident can be seen. ' +
    'Goal changes exclude decisions to keep an existing goal.','',
    '| Time | Resident | Goal changes | Handwork response | Rejected | Tokens charged |',
    '| --- | --- | ---: | --- | ---: | ---: |',
    ...live.reviews.map(r=>'| '+formatTime(r.minute)+' | '+esc(people[r.actor]?.name ?? r.actor)+' | '+
      r.changes+' | '+esc(r.projectAnswer ?? (r.handwork?'No answer':'No offer'))+' | '+(r.rejected ?? 0)+' | '+r.tokens+' |'),'');
  lines.push('## All adults','',
    'Rest, travel and peak hunger come from the simulation. Choices include only fresh action decisions. A dash indicates no such decision.', '',
    '| Adult | Rest (min) | Travel (min) | Peak hunger | Codex choices |'+(live?' Live choices |':''),
    '| --- | ---: | ---: | ---: | --- |'+(live?' --- |':''),
    ...Object.entries(people).map(([id,a])=>'| '+esc(a.name)+' | '+(a.minutes.rest??0)+' | '+(a.minutes.travel??0)+
      ' | '+a.peakHunger+' | '+describe(actions.filter(t=>t.actor===id))+' |'+(live?' '+describe(live.actions.filter(t=>t.actor===id))+' |':'')),
    '', '## Choices in the simulation', '',
    '| Time | Adult | Hunger | Choice |','| --- | --- | ---: | --- |',
    ...actions.map(t=>'| '+formatTime(t.minute)+' | '+esc(people[t.actor].name)+' | '+t.hunger+' | '+esc(t.label)+' |'), '',
    '## Limits','',
    'This is a single period in the village. Codex used '+o.models.action+
    (o.actionUpgrade ? ' and '+o.actionUpgrade+' ('+actions.filter(t=>t.model===o.actionUpgrade).length+' higher-tier turns)' : '')+
    ' for action choices and '+o.models.review+' as a stand-in for Claude reviews. '+
    'The engine validated each reply before advancing. This test does not replicate provider latency or the live goal model. ' +
    'The results cannot establish the effect of the rebuild relative to turning it off.', '');
  return lines.join('\n');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = path => JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''));
  const [report,live] = process.argv.slice(2);
  process.stdout.write(markdown(read(report),live && read(live)));
}
