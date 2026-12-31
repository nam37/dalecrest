// Short, offline decision trials. No live database, API clients or credentials.
// See docs/codex-trials.md. The host can keep the entire save private and
// exchange only individual action/review requests and the summary over stdio.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { locationsOf, stepVillage } from '../sim.mjs';
import { reserveAction, startChosenAction } from '../action-turns.mjs';
import { actionPacket } from '../decisions.mjs';
import { configureMindRebuild } from '../engine/agency-mode.mjs';
import { driveReadings } from '../engine/drives.mjs';
import { chatGap } from '../engine/visits.mjs';
import { claimReview, reviewRequest, reviewReserve, settleReview, goalBudget, goalDailyBudget } from '../goal-reviews.mjs';
import { actionModel, tiers } from '../deliberation.mjs';
import { writeGoals, writeObservations } from '../knowledge.mjs';
import { clockPace } from '../engine/clock.mjs';
import { villageTime } from '../engine/calendar.mjs';
import { daylight, weatherAt } from '../engine/seasons.mjs';
import { personalActivity, supplyDecision } from '../engine/own-time.mjs';
import { sheetReady } from '../engine/character-sheet.mjs';
import { offerCraft } from '../engine/craft-projects.mjs';
import { likes } from '../engine/pastimes.mjs';
import { currentFood } from '../engine/arrival-food.mjs';
import { wellbeingOf } from '../engine/wellbeing.mjs';

export const roles = Object.freeze({ action:actionModel, review:tiers.action.model });
export const validRole = (kind,model) => Object.hasOwn(roles,kind) &&
  (model===roles[kind] || (kind==='action' && model===tiers.action.model));
const sum = list => list.reduce((n, x) => n + x, 0);
const round = n => Math.round(n * 100) / 100;
const inc = (obj, key, n = 1) => { obj[key] = (obj[key] ?? 0) + n; };
const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const personal = new Set(['pastime', 'gift', 'knack', 'performance', 'lesson', 'walkStory', 'thanks', 'peace']);

// Reuse the live reservation and settlement code, including menu audits,
// standing instructions, review evidence and stale offer checks. This adapter
// supplies only the records those paths need. It never forwards any SQL.
function trialStore(capture) {
  const { actions = [], reviews = [], archive = {}, ids = {}, extendedArchive = {} } = capture;
  const traces = new Map(), offers = new Map();
  let actionId = Number(ids.action ?? 0), reviewId = Number(ids.review ?? 0), eventId = Number(ids.event ?? 0);
  const store = { now: 0, traces, actions, reviews, peakAction: 0, peakReview: 0,
    record: async (_db, rows) => rows.map(e => ({ ...e, id: String(++eventId), description: e.text })) };
  const last = list => [...new Map(list.map(r => [r.actor_id, r])).values()];
  const recent = (list, seconds = 3600) => list.filter(r => r.at > store.now - seconds && r.token_charge != null);
  const result = rows => ({ rows, rowCount: rows.length });

  store.query = async (sql, p = []) => {
    const q = sql.trim().replace(/\s+/g, ' ');
    if (q.includes(' AS premium_tokens') && q.includes(' AS recent_calls')) {
      const list = q.includes('dalecrest.goal_reviews') ? reviews : actions;
      const hour = recent(list), deeper = hour.filter(r=>r.model===p[0]);
      return result([{recent_calls:hour.length, deeper:deeper.length, own:deeper.filter(r=>r.actor_id===p[1]).length,
        premium_tokens:sum(recent(list,86400).filter(r=>r.model===p[0]).map(r=>r.token_charge))}]);
    }
    if (q.startsWith('SELECT DISTINCT ON (actor_id) actor_id, decision_since')) {
      return result(last(actions.filter(r => r.decision_since != null)).map(r => ({ ...r, cooling: r.at > store.now - 60 })));
    }
    if (q.startsWith('WITH recent AS (') && q.includes('dalecrest.decision_traces')) {
      const by_actor = {};
      let spent = 0, debt = 0;
      for (const r of recent(actions).sort((a,b) => b.at-a.at || Number(b.id)-Number(a.id))) {
        spent += r.token_charge;
        inc(by_actor, r.actor_id, r.token_charge);
        debt = Math.max(debt, spent - (store.now - r.at) * p[0] / 3600);
      }
      store.peakAction = Math.max(store.peakAction, spent);
      return result([{ spent, debt, by_actor }]);
    }
    if (q.startsWith('SELECT coalesce(sum(token_charge)') && q.includes('goal_reviews') && q.includes('"daySpent"')) {
      const spent = sum(recent(reviews).map(r => r.token_charge));
      const daySpent = sum(recent(reviews,86400).map(r => r.token_charge));
      store.peakReview = Math.max(store.peakReview, spent);
      return result([{ spent, daySpent }]);
    }
    if (q.startsWith('SELECT DISTINCT ON (actor_id) actor_id, status, observed_minute')) {
      return result(last(reviews).map(r => ({ ...r, recent: r.at > store.now - 600 })));
    }
    if (q.startsWith('SELECT seq AS id') && q.includes('dalecrest.observations')) {
      const rows = (p[3] && extendedArchive[p[0]]) || archive[p[0]] || [];
      return result(rows.filter(m => m.minute <= p[1]));
    }
    if (q.startsWith('INSERT INTO dalecrest.observations(')) {
      for (const r of JSON.parse(p[0])) {
        const a = r.actor_id;
        const { happening, toldBy } = r.details;
        for (const [history,depth,limit] of [[extendedArchive,480,40],[archive,240,16]]) {
          const rows = (history[a] ?? archive[a] ?? []).filter(m => m.id > r.seq-depth && m.id !== r.seq);
          if (r.kind === 'life' || r.kind === 'fieldnote' || personal.has(happening) ||
              (history===extendedArchive && happening==='opening')) {
            rows.unshift({ id:r.seq, minute:r.minute, text:r.text, kind:r.kind, actorIds:r.actor_ids,
              importance:r.importance, source:r.source, place:r.place, happening, toldBy });
          }
          history[a] = rows.slice(0,limit);
        }
      }
      return result([]);
    }
    if (q.startsWith('INSERT INTO dalecrest.decision_traces ')) {
      const [actor_id, observed_minute, model, , request_body, decision_since, token_charge, , , menu_audit] = p;
      const id = String(++actionId);
      const row = { id, actor_id, observed_minute, decision_since, token_charge, at:store.now,
        status:'requested', doorstep:!!menu_audit.doorstep, model, request_body, menu_audit };
      traces.set(id, row);
      actions.push(row);
      store.peakAction = Math.max(store.peakAction, sum(recent(actions).map(r => r.token_charge)));
      return result([{ id }]);
    }
    if (q.startsWith('INSERT INTO dalecrest.goal_reviews(')) {
      const [actor_id, observed_minute, , model, , offered, token_charge] = p;
      const id = String(++reviewId);
      offers.set(id, offered);
      reviews.push({ id, actor_id, observed_minute, model, token_charge, at:store.now, status:'requested' });
      store.peakReview = Math.max(store.peakReview, sum(recent(reviews).map(r => r.token_charge)));
      return result([{ id }]);
    }
    if (q.startsWith('SELECT offered FROM dalecrest.goal_reviews')) return result([{ offered:offers.get(p[0]) }]);
    if (q.startsWith('UPDATE dalecrest.goal_reviews SET status=')) {
      reviews.find(r => r.id === p[0]).status = p[1];
      return result([]);
    }
    // These state transitions already happened on the in-memory actor/world.
    // No history rows or writes to any real database are needed.
    if (/^(?:INSERT INTO|UPDATE|DELETE FROM) dalecrest\.(?:actors|resident_parts|goal_versions|world|activity_log|decision_steps|decision_traces)\b/.test(q)) return result([]);
    throw new Error('Unrecognised trial operation ' + q.slice(0, 65));
  };
  return store;
}

// Only the JSON types used by the live review and action contracts are allowed.
export function validateReply(schema, value) {
  if (schema.enum) assert.ok(schema.enum.includes(value), 'Choice outside this turn’s options');
  if (schema.type === 'array') {
    assert.ok(Array.isArray(value), 'Expected list');
    for (const item of value) validateReply(schema.items, item);
  } else if (schema.type === 'object') {
    assert.ok(value && typeof value === 'object' && !Array.isArray(value), 'Expected object');
    for (const key of schema.required) assert.ok(Object.hasOwn(value, key), 'Missing ' + key);
    for (const [key, item] of Object.entries(value)) {
      assert.ok(Object.hasOwn(schema.properties, key), 'Unexpected field');
      validateReply(schema.properties[key], item);
    }
  } else if (schema.type === 'integer') assert.ok(Number.isSafeInteger(value), 'Expected integer');
  else assert.ok(schema.type === 'string' && typeof value === 'string', 'Expected text');
}

function packet(kind, body) {
  const request = JSON.parse(body);
  if (kind === 'review') return { instructions:request.system, observation:JSON.parse(request.messages[0].content),
    schema:request.output_config.format.schema };
  const { instructions, observation, choices, schema } = actionPacket(request);
  if (schema) return { instructions, observation, choices, schema };
  return { instructions, observation, choices,
    schema:{ type:'object', additionalProperties:false, required:['choice'],
      properties:{ choice:{ type:'string', enum:choices.map(c => c.value) } } } };
}

const health = a => ({ hunger:round(a.needs.hunger), cold:round(a.needs.cold ?? 0), ...wellbeingOf(a) });
const active = a => a.agency?.craft?.status === 'active';
const label = action => action.phase === 'travelling' ? 'travel' :
  action.kind === 'rest' ? 'rest' : action.kind === 'food' ? 'food' :
  supplyDecision(action) ? 'provisions' : personalActivity(action) || action.kind;
const totalChildren = w => Object.values(w.cottages ?? {}).reduce((n,c) => n + (c.children?.length ?? 0), 0);
const isInterest = x => ['pastime','skill','skillWork','compose','song_lead'].includes(x);
// Summarise the actual queue without forcing a review, importing more
// memories, or changing the funding available to the oldest request.
function queueSummary(data, db) {
  const { world, actors, map, meta, archive = {} } = data;
  const queue = actors.filter(a => a.reviewDue).sort((a,b) => a.reviewDue.since-b.reviewDue.since);
  const reasons = {};
  for (const a of queue) inc(reasons, a.reviewDue.why);
  const spent = sum(db.reviews.filter(r => r.at > db.now-3600).map(r => r.token_charge ?? 0));
  const daySpent = sum(db.reviews.filter(r => r.at > db.now-86400).map(r => r.token_charge ?? 0));
  const head = queue[0];
  const enriched = meta.enriched === true;
  const request = head && reviewRequest(head, {world, actors, map}, locationsOf(map,actors),
    (enriched && data.extendedArchive?.[head.id]) || archive[head.id] || [],undefined,{enriched});
  const eligible = a => !!offerCraft(a, {world, actors, map}, likes);
  const simultaneous = head ? queue.filter(a => a.reviewDue.since === head.reviewDue.since) : [];
  return { pending:queue.length, reasons, spent, remaining:meta.goalBudget-spent,
    ...(meta.goalDailyBudget != null && { daySpent, dailyBudget:meta.goalDailyBudget, dayRemaining:meta.goalDailyBudget-daySpent }),
    sameMinuteAsHead:simultaneous.length, eligible:actors.filter(eligible).length, eligibleWaiting:queue.filter(eligible).length,
    budget:meta.goalBudget, oldestMinutes:head ? world.minute-head.reviewDue.since : 0,
    head:head?.id ?? null, headReserve:request ? reviewReserve(request.body) : 0 };
}
const addMemory = async (db, people, log) => {
  await writeGoals(db, people);
  await writeObservations(db, people, log);
};

// Watch a visit without changing either participant. Use both people's
// previous chat times because this tick may itself contain the encounter.
// Reaching speaking distance does not prove willingness or delivery.
function observeVisits(turns, actors, world, lastChat) {
  for (const person of actors) {
    const action = person.action;
    if (action.kind!=='social' || !action.friendId || action.phase!=='working') continue;
    const row=turns.find(t=>t.visit && t.trace===action.decisionTraceId);
    if (!row) continue;
    const visit=row.visit, now=world.minute;
    visit.onSite ??= now;
    const other=actors.find(a=>a.id===action.friendId);
    if (!other || other.action.phase!=='working' || other.action.kind==='rest' ||
        Math.hypot(person.position.x-other.position.x,person.position.y-other.position.y)>3) continue;
    visit.together ??= now;
    const gap=chatGap(world);
    if (now-lastChat.get(person.id)>=gap && now-lastChat.get(other.id)>=gap) visit.clear ??= now;
  }
}

export async function simulate(save, decide, { minutes=180, maxTurns=72, mindMode, policy, onStart=()=>{} } = {}) {
  assert.ok(Number.isInteger(minutes) && minutes > 0 && minutes <= 360, 'Use 1 to 360 village minutes');
  assert.ok(Number.isInteger(maxTurns) && maxTurns > 0 && maxTurns <= 180, 'Invalid decision cap');
  // Isolate even a caller that passes the same loaded object to multiple trials.
  const data = structuredClone(save);
  const { actors, world:w, map, meta } = data;
  assert.ok(data.version === 1 && w.minute === meta.start && actors.length === meta.adults);
  assert.ok(meta.pending === 0 && meta.planner === 'openai', 'Capture again between open model requests');
  assert.ok(!policy || ['control','expanded'].includes(policy),'Unknown decision policy');
  if (policy) {
    assert.ok(Number.isSafeInteger(meta.goalDailyBudget), 'Use a capture with 24 hours of review history');
    meta.enriched = policy === 'expanded';
    if (meta.enriched) {
      meta.goalBudget = goalBudget;
      meta.goalDailyBudget = goalDailyBudget;
    } else {
      // Reproduce the pre-expansion defaults even on a new capture.
      meta.goalBudget = 120000;
      meta.goalDailyBudget = 720000;
    }
  }
  const enriched = meta.enriched === true;
  const sourceMode = w.mindRebuild;
  if (mindMode) {
    assert.ok(['projects','drives','turns'].includes(mindMode),'Unknown Mind Rebuild mode');
    configureMindRebuild(w,mindMode);
    assert.equal(w.mindRebuild,mindMode,'Full agency, interests and happenings are required');
  }
  const db = trialStore(data);
  const v = { world:w, actors, map };
  const start = w.minute, end = start + minutes;
  const paceEnv = meta.pace.period ? { VILLAGE_CLOCK_MODE:'day-night' } :
    { VILLAGE_SECONDS_PER_MINUTE:meta.pace.seconds/meta.pace.minutes };
  const people = Object.fromEntries(actors.map(a => [a.id, { name:a.name, sheet:sheetReady(a,w),
    ...(driveReadings(a,w) && {openingDrives:driveReadings(a,w)}),
    start:health(a), initial:a.action.kind, turnCount:0, reviews:0, standing:{}, minutes:{},
    peakHunger:a.needs.hunger, peakCold:a.needs.cold ?? 0, highHunger:0, severeHunger:0 }]));
  assert.equal(Object.keys(people).length, meta.adults);
  const overview = { start, end, when:villageTime(start), until:villageTime(end), captured:meta.at,
    ...(sourceMode!==w.mindRebuild && {sourceMode}), mode:w.mindRebuild, agency:w.personalAgency, interests:!!w.interests, happenings:!!w.happenings,
    ...(mindMode && {sun:daylight(start),weather:weatherAt(start,map.seed).phrase}),
    adults:actors.length, children:totalChildren(w), sheets:actors.filter(a => sheetReady(a,w)).length,
    initialProjects:actors.filter(active).length, openingFoodDays:round(currentFood(v).readyDays), models:roles,
    ...(enriched && {enriched:true, actionUpgrade:tiers.action.model}),
    openingReviews:queueSummary(data,db) };
  const totals = { actions:0, reviews:0, actionLimitedMinutes:0, reviewLimitedMinutes:0,
    highHunger:0, severeHunger:0, twoHourEpisodes:0, standing:0, handsOn:0, jobMinutes:0 };
  const turns = [], moments = [], minutesByActivity = {}, eventKinds = {};
  const measure = Boolean(policy || enriched);
  const reviewArrivals = [];
  const pending = new Map();
  let low = overview.openingFoodDays;
  onStart(overview);

  async function ask(kind, actor, request) {
    const number = turns.length + 1;
    assert.ok(number <= maxTurns, 'Trial stopped at the decision cap. Resume with an explicit larger cap.');
    const question = packet(kind, request);
    const apiModel = JSON.parse(request).model;
    const model = kind==='action' ? apiModel : roles.review;
    assert.ok(validRole(kind,model),'Unknown trial model');
    const ref = { number, kind, model, actor:actor.id, minute:w.minute };
    const key = digest([meta.at, ref, question]);
    const reply = await decide({ ...ref, key, ...question });
    validateReply(question.schema, reply);
    const o = question.observation;
    const turn = { ...ref, time:villageTime(w.minute), hunger:o.needs?.hunger ?? Math.round(actor.needs.hunger), requestDigest:digest(request),
      ...(measure && {apiModel,requestBytes:Buffer.byteLength(request),answerBytes:Buffer.byteLength(JSON.stringify(reply))}),
      ...(o.drives && {drives:o.drives, bodilyWarnings:o.body?.length ?? 0, rawNeeds:!!o.needs, rememberedThought:!!o.lastThought}),
      personalCues:!!o.personalCues, handwork:!!o.handwork, memories:(o.recentMemories ?? o.observations ?? []).length };
    turns.push(turn);
    return { reply, turn, question };
  }

  async function review() {
    // Older captures only recorded an hour of history and had no daily cap.
    const claim = await claimReview(db, v, { budget:meta.goalBudget, dailyBudget:meta.goalDailyBudget ?? Infinity,enriched });
    if (!claim) return false;
    if (claim.budgetLimited) { totals.reviewLimitedMinutes++; return false; }
    const actor = actors.find(a => a.id === claim.actorId);
    const { reply, turn, question } = await ask('review', actor, claim.body);
    const body = JSON.stringify({ stop_reason:'end_turn', content:[{ type:'text', text:JSON.stringify(reply) }] });
    turn.waitingMinutes = w.minute - claim.since;
    turn.reserved = reviewReserve(claim.body);
    const settled = await settleReview(db, v, claim, { status:200, body }, db.record);
    assert.equal(settled.status, 'applied');
    if (pending.has(actor.id)) {
      pending.get(actor.id).reviewedAt = w.minute;
      pending.delete(actor.id);
    }
    const { result } = settled;
    Object.assign(turn, { reason:question.observation.whyThisReview, changes:result.applied.map(d => d.action),
      rejected:result.rejected.length, statement:settled.statement, projectOffer:!!claim.craft,
      projectAnswer:reply.project?.action, projectApplied:result.project?.action,
      pursuitOffer:!!claim.personal, pursuit:reply.pursuit, pursuitApplied:!!result.pursuit });
    totals.reviews++;
    people[actor.id].reviews++;
    await addMemory(db, [actor]);
    return true;
  }

  async function action() {
    const request = await reserveAction(db, v, meta.hourlyActionBudget,{enriched});
    if (!request) return false;
    if (request.budgetLimited) { totals.actionLimitedMinutes++; return false; }
    const trace = db.traces.get(request.id);
    const actor = actors.find(a => a.id === trace.actor_id);
    const { reply, turn, question } = await ask('action', actor, request.body);
    const ids = question.choices.map(c => c.value), id = reply.action ?? reply.choice;
    const { status } = await startChosenAction(db, trace, id, v, db.record, reply.action ? reply : undefined);
    assert.equal(status, 'applied', 'Action did not pass the game’s final validation');
    trace.status = status;
    const kind = id.split(':')[0];
    const audit = trace.menu_audit;
    if (enriched) Object.assign(turn,{ extraMemories:audit.extraMemories?.length ?? 0, deliberation:audit.deliberation });
    if (reply.action) {
      const last = actor.sheet.turns.at(-1);
      assert.equal(last.trace,trace.id);
      const selected = question.choices.find(c=>c.value===id);
      const aimedAt = c => !!c.listener && actor.goalBook?.some(g=>g.about===c.listener && g.kind==='evidence' && g.status==='active');
      const interests = new Set(actor.sheet.impressions.preferences.map(p=>p.pastime));
      const known = c => c.value.startsWith('pastime:') && interests.has(c.value.split(':')[1]);
      Object.assign(turn,{ trace:trace.id, mood:last.mood, thought:!!last.thought,
        personOffered:question.choices.some(c=>c.listener), aimVisitOffered:question.choices.some(aimedAt),
        familiarOffered:question.choices.some(known), choseFamiliar:known(selected),
        retainedForDrive:!!audit.omitted?.some(row=>row.reason==='personal_interest'),
        ...(actor.action.pastime && {pastime:actor.action.pastime}),
        plannedLine:!!last.opening, offeredLine:!!reply.say, addressed:!!selected.listener,
        ...(selected.listener && {visit:{workplace:!!actor.action.workplaceVisit}}),
        personalAim:!!question.observation.personalCues?.ownAim,
        soughtPerson:!!aimedAt(selected),
        appealsTo:selected.appealsTo ?? [] });
    }
    Object.assign(turn, { reason:question.observation.whyThisIsAChoice, choice:kind, selectionDigest:digest(id),
      label:question.choices.find(c => c.value === id).description, options:ids.length,
      offerDigests:ids.map(digest),
      food:ids.some(s => s.startsWith('food:')), rest:ids.some(s => s.startsWith('rest:')),
      free:!!audit.ownTime?.offered, interest:ids.some(s => isInterest(s.split(':')[0])),
      project:!!audit.project, chosenProject:!!actor.action.projectKey, follow:!!actor.action.pursuitKey,
      provisions:supplyDecision(actor.action), outlook:audit.outlookDay != null });
    people[actor.id].turnCount++;
    totals.actions++;
    return true;
  }

  // Opening state is the exact capture. Make fresh choices only when the
  // engine requests them. End before requesting a choice at the closing bell.
  while (w.minute < end) {
    // One review at a time. Allow a live-like delay between review slots.
    if (db.now >= (db.reviewAt ?? 0) && await review()) db.reviewAt = db.now + 8;
    while (await action()) { /* Rebuild after each acceptance. */ }
    const before = actors.map(a => a.action);
    const lastChat = w.mindRebuild==='turns' && new Map(actors.map(a=>[a.id,a.lastChat??-Infinity]));
    const pace = clockPace(w.minute, paceEnv);
    db.now += pace.seconds / pace.minutes;
    const records = [], songDrafts = [];
    const events = stepVillage(v, { minutes:1, externalActions:true, records, songDrafts, allowImmigration:false });
    assert.equal(actors.length, overview.adults, 'Population changed during a fixed-cohort trial');
    // Record the cause while the triggering observation is still present.
    // No memory text, thought, or goal is copied into the report.
    if (measure) for (const a of actors) {
      if (!a.reviewDue || a.reviewDue.since <= start || pending.has(a.id)) continue;
      const {since,why} = a.reviewDue;
      const event = why === 'learned something consequential' &&
        a.memories.findLast(m=>m.minute===since && m.happening!=='opening' && m.importance>=8 && m.kind!=='goal');
      const arrival = { minute:since, cause:event?.happening || event?.kind || why };
      pending.set(a.id,arrival);
      reviewArrivals.push(arrival);
    }
    if (lastChat) observeVisits(turns, actors, w, lastChat);
    const log = await db.record(db, events);
    await addMemory(db, actors, log);
    if (w.haps?.say) w.haps.say.length = 0;
    if (songDrafts.length) inc(totals, 'draftsWithoutWorker', songDrafts.length);
    for (const r of records) if (r.basis === 'standing') {
      inc(people[r.actorId].standing, r.routine);
      totals.standing++;
    }
    for (const e of events) {
      inc(eventKinds, e.type);
      if (e.outcome?.happening==='opening') {
        const t=turns.find(t=>t.kind==='action' && t.trace===e.outcome.actionTraceId);
        if (t) {
          t.heardAt=e.minute;
          if (e.outcome.dropIn) t.briefGreeting=true;
        }
      }
      // Salt searches are recorded as work or observations. Connect the
      // outcome to its trace even when the search turned up nothing.
      const {salt,verb,fact,delivered}=e.outcome ?? {};
      const search=salt && ['scout','prospect'].includes(salt.task);
      if (search || ['social','pastime','life','conversation','walk','gift','interest','skill'].includes(e.type) || e.outcome?.happening) {
        moments.push({ minute:e.minute, type:e.type, what:e.outcome?.happening, actors:e.actorIds, text:e.text,
          ...(search && {search:{ task:salt.task, found:!!salt.found, method:salt.method, trace:e.outcome.actionTraceId }}),
          ...(verb==='share' && {report:{ delivered:!!delivered, subject:fact?.topic,
            age:Number.isFinite(fact?.minute) ? e.minute-fact.minute : undefined }}) });
      }
    }
    for (const [i,a] of actors.entries()) {
      const p = people[a.id], act = before[i];
      if (p.openingDrives) {
        const session = a.interestHistory?.sessions?.at(-1);
        if (session?.minute === w.minute) {
          inc(p.sittings ??= {},session.key);
          const t = turns.find(t=>t.kind==='action' && t.trace && t.trace===act.decisionTraceId);
          if (t) t.practisedAt=w.minute;
        }
      }
      // The old action receives its final minute. Arrival flips its phase
      // to working before the first on-site minute is spent.
      const key = label(act);
      inc(p.minutes, key);
      inc(minutesByActivity, key);
      if (act.phase === 'working' && isInterest(act.kind)) {
        totals.handsOn++;
        inc(p, 'handsOn');
        inc(p.interests ??= {}, act.pastime || act.kind);
        if (act.projectKey) inc(totals, 'projectMinutes');
      }
      if (act.phase === 'working' && act.kind === 'work') totals.jobMinutes++;
      p.peakHunger = Math.max(p.peakHunger, a.needs.hunger);
      p.peakCold = Math.max(p.peakCold, a.needs.cold ?? 0);
      if (a.needs.hunger >= 80) { p.highHunger++; totals.highHunger++; }
      if (a.needs.hunger >= 85) { p.severeHunger++; totals.severeHunger++; }
      if (w.hungerWatch?.since?.[a.id] === w.minute - 119) totals.twoHourEpisodes++;
    }
    low = Math.min(low, currentFood(v).readyDays);
  }
  for (const a of actors) {
    const p = people[a.id];
    if (p.openingDrives) {
      p.closingDrives=driveReadings(a,w);
      const calling = turns.find(t=>t.plannedLine && !t.heardAt && t.trace===a.action.decisionTraceId);
      if (calling) calling.visitStillUnderway = true;
    }
    p.end = health(a);
    p.final = a.action.kind;
    p.peakCold = round(p.peakCold);
    p.peakHunger = round(p.peakHunger);
    assert.equal(sum(Object.values(p.minutes)), minutes);
  }
  assert.equal(sum(Object.values(minutesByActivity)), minutes * overview.adults);
  return { overview, totals, turns, people, minutesByActivity, moments, eventKinds,
    ...(measure && {reviewArrivals}),
    close:{ minute:w.minute, children:totalChildren(w), projects:actors.filter(active).length,
      pendingReviews:actors.filter(a => !!a.reviewDue).length, reviews:queueSummary(data,db),
      foodDays:round(currentFood(v).readyDays),
      lowFoodDays:round(low), peakActionEstimate:db.peakAction, peakReviewEstimate:db.peakReview,
      secondsAtLivePace:db.now },
    // Detect divergent replays without writing any simulated state.
    endDigest:digest([w, actors, map]) };
}

async function main() {
  const [path, duration='180', limit='72',mindMode,policy] = process.argv.slice(2);
  assert.ok(path, 'Expected a private snapshot path or - for a first line on stdin');
  const lines = createInterface({ input:process.stdin, crlfDelay:Infinity });
  const source = lines[Symbol.asyncIterator]();
  const read = async () => {
    const line = await source.next();
    assert.ok(!line.done, 'Simulation paused, no decision received');
    return JSON.parse(line.value);
  };
  const send = obj => process.stdout.write(JSON.stringify(obj) + '\n');
  try {
    const save = path === '-' ? await read() : JSON.parse(readFileSync(path, 'utf8'));
    const final = await simulate(save, async request => {
      send({ type:'turn', request });
      const response = await read();
      assert.equal(response.key, request.key, 'Stale or mismatched decision');
      return response.answer;
    }, { minutes:Number(duration), maxTurns:Number(limit), mindMode, policy, onStart:overview => send({ type:'start', overview }) });
    send({ type:'complete', final });
  } finally { lines.close(); process.stdin.pause(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
