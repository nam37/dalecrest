import { recalledOvenStores } from './engine/observations.mjs';
import { civicContext } from './engine/civic-news.mjs';
import { recentMissedMeeting, socialContext, villageTime } from './engine/exchanges.mjs';
import { ownWorkContext } from './engine/village-work.mjs';
import { lifeContext } from './engine/lives.mjs';
import { buildingsContext, restDay } from './engine/workday.mjs';
import { visitorContext } from './engine/visitors.mjs';
import { storehouseContext } from './engine/storehouse.mjs';
import { recall } from './engine/memory.mjs';
import { hasOutlook, personalRecall, connectedMemories } from './engine/personal-recall.mjs';
import { actionModel } from './deliberation.mjs';
import { agencyLevel, quietPilot } from './engine/agency-mode.mjs';
import { driveReadings, draws } from './engine/drives.mjs';
import { turnSchema, turnInstructions, driveAdvice, bodilyCues, earlierThought, turnsOn, validTurn } from './engine/resident-turn.mjs';
import { sheetContext } from './engine/character-sheet.mjs';
import { commitmentContext } from './engine/commitments.mjs';
import { activePursuit, pursuitContext, pursuitKey } from './engine/pursuits.mjs';
import { activeGoals, goalContext } from './engine/goals.mjs';
import { forageJobs, preferredOuting, processing } from './engine/foraging.mjs';
import { restockingPreference } from './engine/action-menu.mjs';
import { songwritingContext } from './engine/songwriting.mjs';
import { songLeadContext } from './engine/song-leads.mjs';
import { dogNeedingScraps } from './engine/pets.mjs';
import { ALEHOUSE_MOTION, alehouseJobs } from './engine/alehouse.mjs';
import { happeningsContext, on as happeningsOn } from './engine/happenings.mjs';
import { pastimeContext } from './engine/pastimes.mjs';
import { festivalContext } from './engine/festival.mjs';
import { wellbeingOf, lowStamina, lowMorale, quietPastime } from './engine/wellbeing.mjs';

// The memories put before the action model: what bears on the people the resident's goals, marriage and
// open requests concern and on where they are, weighed against recency and importance.
export function recalledFor(actor, world, archive = [], audit, extended = true) {
  const people = [...new Set([...activeGoals(actor).map(g => g.about), actor.spouse,
    ...(audit?.present ?? []),
    ...Object.values(actor.helpBook || {}).filter(r => agencyLevel(world) < 2 || ['asked', 'accepted'].includes(r.status))
      .flatMap(r => [r.askerId, r.helperId])])].filter(id => id && id !== actor.id);
  // Feelings, pending matters and the offered hobbies already supply context.
  // Keep the strongest memories (including a missed meeting) in the action
  // request. The full goal review has a larger allowance.
  const limit = turnsOn(actor,world) ? 4 : happeningsOn(world) ? 3 : 6;
  const options = { minute: world.minute, people, place: actor.action.target, limit, omitRoutine: quietPilot(world, actor) };
  const memories = recall(actor, options);
  const missed = recentMissedMeeting(actor, world.minute);
  const chosen = !missed || memories.includes(missed) ? memories :
    [...recall(actor, { ...options, limit: limit - 1 }), missed].sort((a, b) => a.minute - b.minute);
  const base = personalRecall(actor, world, chosen, archive, audit);
  return extended && turnsOn(actor,world) ? connectedMemories(actor,world,base,archive,{people,audit}) : base;
}

export const DECISIONS_MODEL = actionModel;

// Give this resident the advice relevant now. Keep the offers themselves
// stable so a reply can still be applied if their reserves have changed.
export function wellbeingGuidance(readings) {
  if (!readings) return '';
  const tired = lowStamina(readings), discouraged = lowMorale(readings);
  const lean = tired && discouraged ? ' Rest or a quiet interest could restore strength and spirits.'
    : tired ? ' Low stamina favors rest or a quiet interest.'
    : discouraged ? ' Low morale favors familiar company, an interest or a manageable task.'
    : readings.stamina >= 65 && readings.morale >= 65 ? ' Consider pursuing a demanding goal.'
    : ' Weigh the effort a goal needs.';
  return ' Stamina is strength, morale is confidence (100 high).' + lean + ' Urgent needs and commitments first.';
}

const choices = [
  { value: 'work', description: 'Work at a trade or replenish village supplies.' },
  { value: 'social', description: 'Spend time with another resident or offer help.' },
  { value: 'rest', description: 'Go home to recover from fatigue.' },
  { value: 'food', description: 'Find a meal to satisfy hunger.' }
];

export const DECISIONS_URL = 'https://api.openai.com/v1/decisions';
export const RESPONSES_URL = 'https://api.openai.com/v1/responses';

// Keep the exact wire request in the trace. All consumers, including the
// Codex trial, read the same information regardless of the transport.
export function actionPacket(request) {
  if (request.text?.format?.name==='resident_turn') {
    const {observation,choices} = JSON.parse(request.input);
    return { observation, choices, schema:request.text.format.schema, instructions:request.instructions, turn:true };
  }
  const {choices,instructions}=request.questions[0];
  return { observation:request.input[0].content[0].data, choices, instructions };
}

function structuredTurn(observation, choices, instructions, model) {
  return JSON.stringify({ model, store:false, reasoning:{effort:'none'}, max_output_tokens:384,
    instructions:turnInstructions+' '+instructions, input:JSON.stringify({observation,choices}),
    text:{format:{ type:'json_schema', name:'resident_turn', strict:true, schema:turnSchema(choices) }} });
}

// names maps a place ID to what residents call it, so a model never reads "cottage-3".
export function actionDescription(action, names = {}) {
  const note = action.leadNote ? 'Field note “' + action.leadNote + '” ' : '';
  if (action.verb === 'raise' && (action.clearing || [ALEHOUSE_MOTION, 'cottage', 'woodshed', 'workshop', 'upgrade', 'fair', 'salt'].includes(action.proposalKind))) return action.label + '. ' + action.reason;
  if (action.farm) {
    const { spec, crop, quantity } = action.farm;
    const cost = Object.entries(spec.takes).map(([item,n]) => n + ' ' + item);
    if (action.catalogTask === 'sowPlot' && crop.tool) cost.push('one tool use');
    const detail = action.catalogTask === 'sowPlot' ? ' Matures in ' + crop.maturity + ' days.'
      : quantity ? ' Up to ' + quantity + ' portions for the hall.' : '';
    return action.label + ' at ' + (names[action.target]?.name || action.target) + ' (' + action.remaining
      + ' minutes' + (cost.length ? ', costs ' + cost.join(', ') : '') + ').' + detail;
  }
  if (action.kind === 'ballot' || action.kind === 'civic') return action.label + '.';
  if (action.kind === 'review') return action.label + '.';
  if (action.describe) return action.describe + ' (' + action.remaining + ' village minutes' + (action.onSpot ? '' : ' after arrival') + ').';
  if (action.kind === 'report') return action.label + ' and taking eyewitness notes (' + action.remaining + ' village minutes).';
  if (action.scoutingFishing) return action.label + ' (' + action.remaining + ' village minutes after arrival).';
  if (action.onSpot) return note + action.label + ' here (' + action.remaining + ' village minutes).';
  const at = ' at ' + (names[action.target]?.name || action.target);
  if (action.company && !action.alehouseEvening) return 'Look for company' + at + ' (' + action.remaining + ' village minutes).';
  if (action.kind === 'conversation') {
    return note + 'Try to ' + action.label[0].toLowerCase() + action.label.slice(1) + at +
      ' if they are still there (' + action.remaining + ' village minutes after arrival).';
  }
  return note + action.label + at + ' (' + action.remaining + ' village minutes).';
}

// weather is what anyone out of doors can see and feel, in a few words. A resident also knows
// whether their own hearth had firewood this morning.
export function actionBody(actor, world, menu, names = {}, weather, menuContext = {}, audit, recalled, model = DECISIONS_MODEL) {
  const lively = happeningsOn(world);
  const pastimes = lively && [...menu.values()].some(action => action.kind === 'pastime');
  const last = actor.action.previous, hearth = actor.observations?.hearth;
  const outing = preferredOuting(actor, menu);
  const restocking = restockingPreference(actor, world, menu);
  const preparedMealNearby = menu.get('food:cooked:hall')?.preparedMealNearby;
  const hall = names.hall;
  const atHall = hall && Math.hypot(actor.position.x - hall.x, actor.position.y - hall.y) <= 3;
  const processingOptions = [...menu].flatMap(([choice, action]) => {
    const work = processing[action.job];
    if (!work) return [];
    const effect = action.largeCure ? '4 fish for 8 salted portions. Use one wood bundle or hot embers.' : work.effect;
    return [{ choice, effect,
      ...(atHall && forageJobs[action.job].makes.cooked && { preparedPortionsOnShelf: world.supplies.cooked }) }];
  });
  const ballot = [...menu.values()].find(action => action.kind === 'ballot');
  const isAlehouseBallot = ballot?.proposalKey === ALEHOUSE_MOTION;
  const lastAlehouseVisit = isAlehouseBallot && actor.lastAlehouseVisit;
  const trial = world.alehouseTrial;
  const keepingEvening = trial?.keeper === actor.id && [...menu.values()].some(action => Object.hasOwn(alehouseJobs, action.job));
  const civic = civicContext(actor, world, menu);
  const commitments = commitmentContext(actor, world, menu, audit);
  const songwriting = songwritingContext(actor, world);
  const songLead = songLeadContext(actor, world, names);
  const dog = [...menu.values()].some(action => action.job === 'fetchBread') && dogNeedingScraps(world, actor);
  const observation = {
    name: actor.name, role: actor.role, traits: actor.traits, goals: actor.goalBook ? goalContext(actor, names) : actor.goals,
    desires: actor.desires.map(({ focus, weight, target }) => ({ focus, weight, target })),
    ...(outing && { preferredActivity: outing }),
    ...(restocking && { restockingOpportunity: restocking }),
    ...(songwriting && { songwriting }),
    ...(songLead && { songLead }),
    ...(dog && { dogMissedScraps: { name: dog.name, noticedMinutesAgo: world.minute - dog.missedScrapsAt } }),
    ...(processingOptions.length && { processingOptions }),
    ...(preparedMealNearby && { preparedMealNearby }),
    ...menuContext,
    ...civic,
    ...(commitments && { commitments }),
    ...((ballot || civic.civicNews || [...menu.values()].some(action => action.kind === 'civic')) &&
      { home: names[actor.home]?.name || actor.home }),
    ...(ballot && { ballot: { moot: ballot.mootId, motion: ballot.title, proposalKey: ballot.proposalKey,
      ...(ballot.messenger && { delivery: 'A child has brought last night’s motion. Give your own answer here.' }),
      ...(ballot.presumed && { daysInLodgings: ballot.waitingDays,
        rule: 'With a quorum and all ballots returned, this cottage goes ahead unless more than half of the participants oppose it.' }) } }),
    ...(lastAlehouseVisit && { lastAlehouseVisit: { place: names[lastAlehouseVisit.site]?.name, at: villageTime(lastAlehouseVisit.minute) } }),
    ...(keepingEvening && { alehouseTrial: { place: names[trial.site]?.name, nextEvening: villageTime(trial.nextAt),
      volunteered: true, ...(trial.batch && { aleReady: villageTime(trial.batch.readyAt) }) } }),
    ...(world.moot && !ballot && { mootMeets: villageTime(world.moot.at) }),
    needs: Object.fromEntries(Object.entries(actor.needs).map(([need, value]) => [need, Math.round(value)])),
    wellbeing: wellbeingOf(actor),
    salmonFestival: festivalContext(actor, world, menu),
    lastActivity: last && { kind: last.kind, label: last.label, place: names[last.target]?.name || last.target },
    whyThisIsAChoice: actor.action.why,
    time: villageTime(world.minute), ...lifeContext(actor, world.minute), ...socialContext(actor, world.minute, lively ? menu : null, world), ...ownWorkContext(actor, world),
    ...(weather && { weather }), ...(restDay(world.minute) && { dayOfRest: restDay(world.minute) }),
    ...visitorContext(actor, world, names), ...happeningsContext(actor, world, audit), ...(pastimes && pastimeContext(actor, world, menu)), ...buildingsContext(actor, world, names), ...storehouseContext(actor, world, world.minute),
    ...(hearth && world.minute - hearth.minute < 1440 && !hearth.lit && { ownHearth: world.cottages?.[actor.home] ? 'Cold since this morning: the woodpile at home ran out.' : 'Cold since this morning: there was no firewood left in the common store for the hall.' }),
    ...(actor.trade === 'cut' && world.woodPlan && [...menu.values()].some(a => a.job === 'cut' || a.job === 'deliverWood') && {
      coppice: { lastTally: world.woodPlan.shared, minutesAgo: world.minute - world.woodPlan.minute,
        aim: world.woodPlan.target, winter: world.woodPlan.stocking, tomorrowClosed: world.woodPlan.beforeRest,
        householdsAsking: world.woodPlan.calls.length },
    }),
    lastOvenCheck: recalledOvenStores(actor, world.minute), recentMemories: (recalled ?? recalledFor(actor, world, [], audit)).map(m => villageTime(m.minute) + ': ' + m.text)
  };
  const p = activePursuit(actor, world);
  const outlook = hasOutlook(actor, world, menu);
  const drives = driveReadings(actor, world);
  const fullTurn = turnsOn(actor,world);
  const character = (outlook || fullTurn) && sheetContext(actor, world);
  if (drives) {
    observation.drives = drives;
    delete observation.needs;
    const body = bodilyCues(actor);
    if (body.length) observation.body = body;
    if (audit) audit.drives = drives;
    if (fullTurn) observation.background = actor.backstory?.slice(0,225);
    const earlier = earlierThought(actor,world);
    if (earlier) observation.lastThought = earlier;
    const relevant = [...menu.values()].some(a=>a.kind==='food' || a.requestId || a.commitmentId || a.householdBreakfast);
    if (!relevant && !body.length) delete observation.breadAllowance;
    if (!relevant && !restocking && !processingOptions.length) delete observation.lastStorehouseCount;
    if (![...menu.values()].some(a=>a.kind==='inspect' || ['bake','mill'].includes(a.job) || a.requestId)) delete observation.lastOvenCheck;
  }
  if (character) {
    observation.personalCues = character.data;
    if (audit) audit.sheetBasis = character.basis;
  }
  const follow = p && [...menu.values()].some(a => a.pursuitKey === pursuitKey(actor, p));
  if ((outlook || fullTurn) && p) observation.personalPlan = pursuitContext(actor, world);
  if (p && audit && (outlook || follow)) {
    audit.pursuit = { goal: pursuitKey(actor, p), basis: p.basis, outlook, follow };
  }
  const project = [...menu.values()].find(a => a.projectKey);
  if (project) {
    const p = actor.agency.craft;
    observation.handwork = { purpose: p.purpose, next: p.next, ...(p.about && { intendedFor: names[p.about]?.name ?? p.about }) };
    if (audit) audit.project = { goal: project.projectKey, done: p.done, basis: p.basis };
  }
  const options = Array.from(menu, ([value, action]) => ({
    value, description: actionDescription(action, names),
    ...(fullTurn && action.kind==='social' && action.friendId && { listener:action.friendId,
      ...(actor.goalBook?.some(g=>g.status==='active' && g.kind==='evidence' && g.about===action.friendId) && { concernsAnAim:true }),
      impression:actor.sheet.impressions.opinions.find(o=>o.who===action.friendId)?.feeling }),
    ...(drives && draws(action).length && { appealsTo: draws(action) })
  }));
  if (pastimes && lowStamina(actor)) {
    const quiet = [...menu.values()].filter(quietPastime).map(action => action.label);
    if (quiet.length) observation.quietPastimes = quiet;
  }
  const review = options.some(o => o.value.startsWith('retain:'))
    ? ' Reconsider whether you still need the help using the new information. Use only the offered choices. A reported delivery tells you how much was added. Supplies can be used afterward.' : '';
  const preference = outing ? ' Favor the preferred activity when the resident’s needs and responsibilities allow and timing suits.' : '';
  const resupply = restocking ? ' Favor processing the catch for a goal or known shortage if needs, time and ingredients allow.' : preference;
  const children = observation.ownHousehold?.children?.length ? ' Consider children’s activities and needs at home.' : '';
  const supper = preparedMealNearby ? ' If eating, favor the nearby prepared meal while fresh and save bread.' : '';
  const lead = [...menu.values()].some(action => action.leadKey) ? ' Consider which observation Robin would personally want to follow. An open lead can wait for another day. Weigh whether the conversation or a song is worth his time, and put the lead aside if it no longer interests him. Consider his responsibilities and urgent needs.' : '';
  const personal = drives ? 'Choose the next thing this resident actually wants to do now, in light of their own aims, unfinished business and memories. Care for urgent needs, family and commitments. If these are met, a private interest, useful work, company or time alone are equally legitimate. A report may be stale.'+driveAdvice : '';
  const instructions = ballot
    ? 'Cast this resident’s ballot on the motion before the moot. Choose support, opposition or abstention in light of their goals, obligations and observations. Consider who witnessed each claim and who passed it on. A report can be mistaken.' +
      (commitments ? ' Weigh your earlier position. You can change your mind.' : '')
    : (personal || 'Choose now by goals, needs (100 urgent), time, weather and memories. Oven counts are personal, possibly stale (null if unchecked).') +
      (review ? '' : wellbeingGuidance(observation.wellbeing)) + children + supper + (drives ? '' : resupply) + review + lead +
      (commitments ? ' Consider following through on what matters to you. You may defer or reconsider.' : '') +
      (outlook && agencyLevel(world) === 3 ? ' Consider what you want from today. Weigh your interests against duties and rest. Use stamina for effort and morale for ambition. You may leave time open.' : '');
  if (fullTurn) return structuredTurn(observation,options,instructions,model);
  return JSON.stringify({
    model: DECISIONS_MODEL, input: [{ role: 'user', content: [{ type: 'input_json', data: observation }] }],
    questions: [{ type: 'choice', name: 'next_action', choices: options, instructions }]
  });
}

export function decisionBody(observation) {
  return JSON.stringify({
    model: DECISIONS_MODEL,
    input: [{ role: 'user', content: [{ type: 'input_json', data: observation }] }],
    questions: [{ type: 'choice', name: 'priority', choices,
      instructions: 'Select this villager’s most plausible priority for the next few village hours. Use their goals, temperament, past encounters, available supplies and hour of day. Needs closer to 100 are more urgent.' +
        wellbeingGuidance(observation.wellbeing) }]
  });
}

export async function sendDecision(body, apiKey, request = fetch) {
  const url = JSON.parse(body).text?.format?.name === 'resident_turn' ? RESPONSES_URL : DECISIONS_URL;
  const response = await request(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
    body,
    signal: AbortSignal.timeout(30000)
  });
  const text = await response.text();
  // Some authentication errors echo credentials. Never persist an exact copy of our key.
  const redacted = text.includes(apiKey);
  return { status: response.status, requestId: response.headers.get('x-request-id'),
    body: redacted ? text.replaceAll(apiKey, '[credential redacted]') : text, redacted };
}

export function interpretAction(request, reply) {
  const packet=actionPacket(request);
  if (!packet.turn) return interpretDecision(packet.observation,reply,request.questions[0]);
  if (reply.status<200 || reply.status>=300) return {status:'http_error',error:'OpenAI HTTP '+reply.status};
  try {
    const message = JSON.parse(reply.body);
    const content = message.output.filter(item=>item.type==='message' && item.role==='assistant').flatMap(item=>item.content);
    if (content.some(c=>c.type==='refusal')) return {status:'refused',error:'Resident turn refused'};
    if (message.status==='completed' && content.length===1 && content[0].type==='output_text') {
      const turn=JSON.parse(content[0].text);
      if (validTurn(turn,packet.choices.map(c=>c.value)))
        return {status:'valid',focus:turn.action,confidence:null,turn};
    }
  } catch { /* Avoid logging model output. */ }
  return {status:'invalid_response',error:'Invalid resident turn'};
}

export function interpretDecision(observation, reply, question = { name: 'priority', choices }) {
  if (reply.status < 200 || reply.status >= 300) return { status: 'http_error', error: 'OpenAI HTTP ' + reply.status };
  let parsed;
  try { parsed = JSON.parse(reply.body); } catch { return { status: 'invalid_response', error: 'Invalid JSON response' }; }
  const answer = Array.isArray(parsed?.answers) && parsed.answers.find(a => a?.name === question.name);
  const invalid = 'OpenAI returned no valid ' + question.name;
  if (answer?.type === 'refusal') return { status: 'refused', error: invalid };
  if (answer?.type !== 'choice' || !question.choices.some(c => c.value === answer.choice)) return { status: 'invalid_response', error: invalid };
  const focus = answer.choice;
  if (question.name === 'next_action') return { status: 'valid', focus, confidence: Number.isFinite(answer.confidence) ? answer.confidence : null };
  const need = { food: 'hunger', social: 'loneliness', rest: 'fatigue' }[focus];
  const reason = need ? 'At decision time, ' + need + ' was ' + Math.round(observation.needs[need]) + '/100.'
    : 'Recorded work goal: ' + observation.goals[0] + '.';
  return { status: 'valid', focus, reason, confidence: Number.isFinite(answer.confidence) ? answer.confidence : null };
}

export async function choosePriority(observation, apiKey, request = fetch) {
  const result = interpretDecision(observation, await sendDecision(decisionBody(observation), apiKey, request));
  if (result.error) throw new Error(result.error);
  return { focus: result.focus, reason: result.reason };
}
