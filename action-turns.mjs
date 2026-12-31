import { DECISIONS_MODEL, DECISIONS_URL, RESPONSES_URL, actionPacket, actionBody, actionDescription, recalledFor } from './decisions.mjs';
import { activeGoals, goalKey } from './engine/goals.mjs';
import { memoryKey } from './engine/memory.mjs';
import { quietPilot } from './engine/agency-mode.mjs';
import { turnsOn, keepTurn, validTurn } from './engine/resident-turn.mjs';
import { sheetStamp } from './engine/character-sheet.mjs';
import { civicObservationKeys } from './engine/civic-news.mjs';
import { ballotOffers, mootAttendanceOpen } from './engine/civic.mjs';
import { collectionVisit } from './engine/moot-round.mjs';
import { availableActions, startChosen, locationsOf } from './sim.mjs';
import { residentState, writeActivities } from './decision-trace.mjs';
import { weatherAt } from './engine/seasons.mjs';
import { shapeActionMenu } from './engine/action-menu.mjs';
import { eveningPlanAudit } from './engine/songwriting.mjs';
import { songLeadPilot } from './engine/song-leads.mjs';
import { writeResident } from './resident-store.mjs';
import { hasOutlook, outlookDay } from './engine/personal-recall.mjs';
import { personalActivity, supplyDecision } from './engine/own-time.mjs';
import { personalArchive } from './knowledge.mjs';
import { activePursuit, pursuitKey } from './engine/pursuits.mjs';
import { importantChoice, tierAvailable, tiers } from './deliberation.mjs';

const villageHourlyCeiling = 480000;
export const hourlyActionBudget = Math.min(villageHourlyCeiling, Number(process.env.OPENAI_ACTION_TOKENS_PER_HOUR || villageHourlyCeiling));
const residentHourlyBudget = 48000;
export const estimateActionTokens = body => Math.ceil(Buffer.byteLength(body) / 3) + (body.includes('"name":"resident_turn"') ? 384 : 80);

// Both reservation and application run under the same world-row lock used by ticks.
export async function reserveAction(db, village, hourlyBudget, { enriched=true }={}) {
  const waiting = village.actors.filter(a => a.action.kind === 'waiting' || collectionVisit(a, village));
  if (!waiting.length) return;
  const { rows } = await db.query(`SELECT DISTINCT ON (actor_id) actor_id, decision_since, observed_minute, status, menu_audit ? 'doorstep' AS doorstep,
    requested_at > now() - interval '1 minute' AS cooling FROM dalecrest.decision_traces
    WHERE decision_since IS NOT NULL AND actor_id=ANY($1) ORDER BY actor_id,id DESC`, [waiting.map(a => a.id)]);
  const recent = new Map(rows.map(row => [row.actor_id, row]));
  const turn = actor => {
    const last = recent.get(actor.id);
    return Math.max(collectionVisit(actor, village)?.since ?? actor.action.since, Number(last?.observed_minute ?? 0));
  };
  const pressing = actor => ballotOffers(actor, village).length ? 2 : Number(Boolean(actor.action.why?.startsWith('would run into')));
  const eligible = waiting.filter(actor => {
    const last = recent.get(actor.id);
    if (!last) return true;
    if (['received','requested'].includes(last.status)) return false;
    const visit = collectionVisit(actor, village);
    return Boolean(visit) !== !!last.doorstep || (visit && last.status === 'applied') ||
      Number(last.decision_since) !== (visit?.since ?? actor.action.since) || !last.cooling;
  // A choice that something is about to overtake is served first, then whoever has waited longest.
  }).sort((a,b) => pressing(b) - pressing(a) || turn(a) - turn(b));
  if (!eligible.length) return;
  // A rolling hour limits total use. A smaller burst allowance spreads decisions across the hour.
  const { rows: [usage] } = await db.query(`WITH recent AS (
      SELECT actor_id, token_charge, requested_at, id FROM dalecrest.decision_traces
      WHERE token_charge IS NOT NULL AND requested_at > now()-interval '1 hour')
    SELECT coalesce(max(charged),0)::int AS spent,
      (SELECT coalesce(jsonb_object_agg(actor_id, tokens), '{}'::jsonb)
       FROM (SELECT actor_id, sum(token_charge) AS tokens FROM recent GROUP BY actor_id) residents) AS by_actor,
      greatest(0, max(charged - elapsed * $1::numeric / 3600))::float8 AS debt
    FROM (SELECT sum(token_charge) OVER (ORDER BY requested_at DESC,id DESC) AS charged,
      extract(epoch FROM now()-requested_at) AS elapsed FROM recent) rolling`, [hourlyBudget]);
  if (usage.spent >= hourlyBudget) return { budgetLimited: true };
  const names = locationsOf(village.map, village.actors);
  const weather = weatherAt(village.world.minute, village.map.seed).text;
  let limited = false;
  for (const actor of eligible) {
    const diagnostics = {};
    const feasible = availableActions(actor, village, diagnostics);
    const { menu, audit, context } = shapeActionMenu(actor, village, feasible, diagnostics.ownTrade);
    if (!menu.size) continue;
    const stamp = sheetStamp(actor, village.world);
    if (stamp) audit.sheetStamp = stamp;
    const outlook = hasOutlook(actor, village.world, menu);
    const turns = turnsOn(actor,village.world);
    if (turns) {
      const nearby = village.actors.filter(a=>a!==actor && a.action.phase==='working' && a.action.kind!=='rest' &&
        Math.hypot(actor.position.x-a.position.x,actor.position.y-a.position.y)<=3);
      audit.present = nearby.map(a=>a.id);
      audit.listeners = Object.fromEntries(village.actors.filter(a=>[...menu.values()].some(o=>o.kind==='social' && o.friendId===a.id))
        .map(a=>[a.id,a.arrived ?? 0]));
      if (nearby.length) context.inSight=nearby.map(a=>a.name);
      const here = Object.values(names).find(p=>Math.hypot(p.x-actor.position.x,p.y-actor.position.y)<=3);
      context.where = here?.name ?? 'On the way';
    }
    const extended = enriched && turns;
    const archive = outlook || extended ? await personalArchive(db, actor, village.world.minute, extended) : [];
    const recalled = recalledFor(actor, village.world, archive, audit, extended);
    const build = model => actionBody(actor, village.world, menu, names, weather, context, audit, recalled, model);
    let model = DECISIONS_MODEL;
    let body = build(model);
    // Reserve before sending. The provider's reported total replaces this estimate when available.
    let estimate = estimateActionTokens(body);
    const allowance = actor.id === 'robin' ? 60000 : residentHourlyBudget;
    const fits = n => (usage.by_actor[actor.id] || 0) + n <= allowance && usage.spent + n <= hourlyBudget &&
      usage.debt + n <= Math.max(n, hourlyBudget / 4);
    if (!fits(estimate)) {
      limited = true;
      continue;
    }
    const reason = extended && importantChoice(actor,menu);
    if (reason) {
      const candidate = build(tiers.action.model);
      const charge = estimateActionTokens(candidate);
      if (fits(charge) && await tierAvailable(db,'action',actor.id,charge)) {
        model = tiers.action.model;
        body = candidate;
        estimate = charge;
        audit.deliberation = reason;
      }
    }
    const goals = activeGoals(actor).map(g => goalKey(actor, g));
    const intention = activePursuit(actor, village.world);
    if (intention && audit.pursuit) goals.push(pursuitKey(actor, intention));
    if (audit.project) goals.push(audit.project.goal);
    const lead = songLeadPilot(actor, village.world) && actor.songLeads?.active;
    if (village.world.happeningsPilot && village.world.happenings) {
      audit.happeningMemories = recalled.filter(m => m.happening).map(m => ({
        key: memoryKey(actor, m), minute: m.minute, kind: m.happening, thread: m.thread ?? null,
        source: m.source, ...(m.toldBy && { toldBy: m.toldBy })
      }));
    }
    const seen = [...new Set([...recalled.map(m => memoryKey(actor, m)), ...civicObservationKeys(actor, village.world, menu),
      ...(audit.pursuit?.basis ?? []),
      ...(audit.project?.basis ?? []),
      ...(audit.commitment?.basis ?? []),
      ...[...menu.values()].flatMap(action => action.leadKey ? [action.leadKey] : []),
      ...(lead ? [lead.key, ...(lead.account ? [lead.account.key] : [])] : [])])];
    const eveningPlan = eveningPlanAudit(actor, village.world, menu);
    if (eveningPlan) audit.eveningPlan = eveningPlan;
    // The final menu protects every offered pastime. Keep the alternatives private
    // and count this offer only if the resident successfully starts a fresh action.
    if (diagnostics.pastimes) audit.pastimes = diagnostics.pastimes;
    const visit = collectionVisit(actor, village);
    if (visit) audit.doorstep = visit;
    // Charge the extra daily context once, when the funded request is
    // recorded. A late, stale or failed reply cannot buy a second outlook.
    if (outlook) {
      audit.outlookDay = outlookDay(village.world.minute);
      (actor.agency ??= {}).outlookDay = audit.outlookDay;
      await writeResident(db, actor);
    }
    const result = await db.query(`INSERT INTO dalecrest.decision_traces
      (actor_id,observed_minute,model,endpoint,request_body,decision_since,token_charge,goal_keys,observation_keys,menu_audit)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [actor.id, village.world.minute, model, turns ? RESPONSES_URL : DECISIONS_URL, body, visit?.since ?? actor.action.since, estimate, goals, seen, audit]);
    return { id: result.rows[0].id, body };
  }
  if (limited) return { budgetLimited: true };
}

// The menu can move on while a reply is on its way. The same activity offered for a different stretch
// of time is still what was chosen, so it starts instead of going back to the model.
const withoutMinutes = text => text?.replace(/ \(\d+ village minutes(?: after arrival)?\)\.$/, '');
export const sameOffer = (now, then) => now === then || withoutMinutes(now) === withoutMinutes(then);

export async function startChosenAction(db, trace, choice, village, recordEvents, turn) {
  const actor = village.actors.find(a => a.id === trace.actor_id);
  if (!actor) return { status: 'actor_missing' };
  if ((trace.menu_audit?.mindRebuild === 'quiet') !== quietPilot(village.world, actor)) return { status: 'superseded' };
  if ((trace.menu_audit?.sheetStamp ?? null) !== sheetStamp(actor, village.world)) return { status: 'superseded' };
  const doorstep = trace.menu_audit?.doorstep;
  if (doorstep ? collectionVisit(actor, village)?.since !== Number(trace.decision_since) :
      actor.action.kind !== 'waiting' || actor.action.since !== Number(trace.decision_since)) return { status: 'superseded' };
  const action = availableActions(actor, village).get(choice);
  const request = JSON.parse(trace.request_body);
  const {choices, observation:observed, turn:structured} = actionPacket(request);
  if (Boolean(structured) !== turnsOn(actor,village.world)) return {status:'superseded'};
  if (structured && (!validTurn(turn,choices.map(c=>c.value)) || turn.action!==choice)) return {status:'invalid_response'};
  if (structured && action?.kind==='social' && action.friendId) {
    const listener = village.actors.find(a=>a.id===action.friendId);
    if (!listener || (listener.arrived ?? 0)!==trace.menu_audit?.listeners?.[action.friendId]) return {status:'unavailable'};
  }
  const offered = choices.find(option => option.value === choice);
  if (!offered || !action || !!action.messenger !== !!doorstep ||
      !sameOffer(actionDescription(action, locationsOf(village.map, village.actors)), offered.description)) return { status: 'unavailable' };
  const minute = village.world.minute;
  const state = residentState(actor);
  // The request's minute also distinguishes the current moot from an earlier one.
  const mootWasOffered = mootAttendanceOpen(village.world.moot, Number(trace.observed_minute))
    && choices.some(option => option.value === 'meeting:hall');
  const preparedMealWasOffered = observed?.preparedMealNearby === true;
  const started = startChosen(actor, village, choice, { id: trace.id, model: trace.model, mootWasOffered, preparedMealWasOffered,
    wellbeing: observed?.wellbeing, pastimes: trace.menu_audit?.pastimes ?? null, reserved: true });
  if (!started) return { status: 'unavailable' };
  if (structured) keepTurn(actor,village,trace,action,turn);
  if (doorstep) {
    if (structured) await writeResident(db,actor);
    // This trace starts and ends in the same transaction. The resident's
    // existing work, activity log, instructions and open trace stay intact.
    await db.query("UPDATE dalecrest.decision_traces SET ended_minute=$2,end_reason='ballot_returned' WHERE id=$1", [trace.id, minute]);
  } else {
    await db.query(`UPDATE dalecrest.decision_traces SET ended_minute=$2,end_reason='replaced'
    WHERE actor_id=$1 AND status='applied' AND ended_minute IS NULL`, [actor.id, minute]);
    await writeResident(db, actor);
  }
  if (started.ballot) await db.query('UPDATE dalecrest.world SET state=$1 WHERE id=1', [village.world]);
  if (!doorstep) await writeActivities(db, [{ actorId: actor.id, minute, basis: 'fresh', routine: started.routine, reason: started.why,
    traceId: trace.id, waited: started.waited, action: { kind: action.kind, label: action.label, target: action.target,
      ...(trace.menu_audit?.ownTime && { ownTime: { ...trace.menu_audit.ownTime, purpose: personalActivity(action),
        provision: supplyDecision(action) } }) } }]);
  const site = started.ballot && village.map.places.find(p => p.id === action.target);
  const voting = { support: 'voted for', oppose: 'voted against', abstain: 'abstained on' };
  const [event] = await recordEvents(db, [started.ballot ? {
    minute, type: 'civic', actorIds: [actor.id], place: { id: site.id, x: site.at[0], y: site.at[1] },
    text: actor.name + ' ' + voting[action.choice] + ' ' + action.title + (doorstep ? ' by messenger.' : '.'),
    outcome: { civic: 'ballot', mootId: action.mootId, proposalKey: action.proposalKey, choice: action.choice, traceId: trace.id,
      ...(doorstep && { via: 'messenger', messenger: doorstep.child }) },
  } : { minute, type: 'plan', actorIds: [actor.id], text: actor.name + ' chose the next activity: ' + action.label + '.' }]);
  await db.query(`INSERT INTO dalecrest.decision_steps(trace_id,minute,kind,details,event_id)
    VALUES ($1,$2,'selected',$3,$4)`, [trace.id, minute, residentState(actor), event.id]);
  return { status: 'applied', state };
}
