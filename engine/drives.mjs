// Felt inclinations, never chores. The scores describe the pull of something
// now. Choosing an option or thinking about it cannot satisfy a drive.
import { driveMode } from './agency-mode.mjs';
import { sheetReady } from './character-sheet.mjs';

export const drives = ['belonging', 'pride', 'curiosity', 'ease', 'mischief'];
const DAY = 1440;
const bound = n => Math.max(0, Math.min(100, Math.round(n)));
const decayed = (row, minute) => row && row.at <= minute ?
  row.delta * Math.pow(0.5, (minute - row.at) / (DAY / 2)) : 0;
const clamp = n => Math.max(-44, Math.min(44, n));
const games = new Set(['tease','banter','wager','riddle','prank','dare','forfeit']);
const calm = new Set(['whittle','stitch','angle','birds','stars']);
const discover = new Set(['explore','herbs','birds','stars','walk','forage']);
const trouble = new Set(['sore','ashamed','worried','shaken','envious','low']);
const confident = new Set(['proud','cheerful','grateful','merry','fond']);

export function driveReadings(actor, world) {
  if (!driveMode(world) || actor.child || !sheetReady(actor,world)) return;
  const { minute } = world;
  const traits = new Set(actor.traits);
  const { loneliness=0, tedium=0, fatigue=0 } = actor.needs;
  const moods = (actor.moods ?? []).filter(m => m.until > minute);
  const rift = Object.values(world.haps?.matters ?? {}).some(m => m.kind === 'rift' &&
    m.stage === 'open' && (m.owner === actor.id || m.other === actor.id));
  const worried = rift || moods.some(m => trouble.has(m.kind));
  const bright = moods.some(m => confident.has(m.kind));
  const playful = actor.sheet.drives?.mischief?.at ?? actor.sheet.asOf;
  const quietDays = Math.max(0, Math.min(3, (minute - playful) / DAY));
  const away = Number.isFinite(actor.lastChat) && actor.lastChat >= 0 ?
    Math.min(2,Math.max(0,(minute-actor.lastChat)/DAY)) : 0;
  const base = {
    belonging: 18 + 0.56*loneliness + 10*away + (traits.has('gregarious') ? 14 : 0) + (worried ? 7 : 0),
    pride: 24 + (traits.has('meticulous') || traits.has('steadfast') ? 12 : 0) +
      (moods.some(m=>m.kind==='ashamed' || m.kind==='envious') ? 15 : 0),
    curiosity: 21 + 0.58*tedium + (traits.has('restless') ? 15 : 0),
    ease: 15 + 0.38*fatigue + (worried ? 22 : 0) + (traits.has('reserved') ? 10 : 0),
    mischief: 9 + (traits.has('restless') || traits.has('gregarious') ? 12 : 0) +
      Math.max(0,(actor.morale ?? 60)-55)*0.65 + 6*quietDays + (bright ? 8 : 0) - (worried ? 12 : 0)
  };
  return Object.fromEntries(drives.map(k => [k,bound(base[k]+decayed(actor.sheet.drives?.[k],minute))]));
}

// A structured outcome can touch several drives. Do not read mood from prose,
// give credit for hearsay or treat every voter like the losing claimant.
function impact(actor, event, adjust) {
  const o = event.outcome;
  if (!o) return;
  const h = o.happening, first = event.actorIds[0] === actor.id;
  if (h === 'dispute' && o.notable >= 5) {
    if (event.actorIds[1] === actor.id || first) {
      const won = o.notable > 6 && actor.moods?.some(m=>m.kind==='proud' && m.since===event.minute);
      adjust('pride',won ? -20 : 24);
      adjust('ease',won ? -5 : 18);
    }
  } else if (['quarrel','rift','coldShoulder'].includes(h) || (h==='tryst' && o.tone==='sour')) {
    adjust('belonging',18); adjust('ease',24); adjust('pride',8);
  } else if (h === 'peace' || h === 'comfort') {
    adjust('ease',-28); adjust('belonging',-20);
  } else if (['compliment','thanks','advice','knack','lesson'].includes(h)) {
    if (o.tone==='sour') { adjust('pride',8); adjust('ease',10); }
    else { adjust('pride',-17); adjust('belonging',-10); }
  } else if (games.has(h)) {
    adjust('mischief',-28); adjust('curiosity',-9); adjust('belonging',o.tone==='sour' ? 8 : -12);
  } else if (o.sharedMeal || (h && o.tone==='warm' && event.actorIds.length===2)) {
    adjust('belonging',-18); adjust('ease',-8);
  }
  if (h==='news' || h==='walkStory' || o.discoveredForage || o.learnedBy===actor.id) adjust('curiosity',-15);
  if (first && o.status==='completed' && o.job && event.type==='work') adjust('pride',4);
  if (o.goal?.status==='met' || o.verb==='kept') adjust('pride',-18);
  if (o.goal?.status==='missed' || o.verb==='broken') { adjust('pride',13); adjust('ease',12); }
}

// One bounded impulse per affected drive, held with the private sheet. Old
// effects fade in village time even when no tick has to write the sheet.
export function noteDriveExperiences(actors, world, events) {
  if (!driveMode(world)) return;
  const { minute } = world;
  for (const actor of actors) {
    const session = actor.interestHistory?.sessions?.at(-1);
    const relevant = events.filter(e=>e.minute===minute && e.actorIds?.includes(actor.id));
    const rest = actor.action?.kind==='rest' && actor.action.phase==='working' && actor.action.remaining===0;
    if (!rest && session?.minute!==minute && !relevant.length) continue;
    if (actor.child || !sheetReady(actor,world)) continue;
    const delta = {};
    const adjust = (key,n) => { delta[key] = (delta[key] ?? 0) + n; };
    if (rest) adjust('ease',-16);
    for (const event of relevant) impact(actor,event,adjust);
    if (session?.minute===minute) {
      if (session.finished) adjust('pride',-22);
      if (calm.has(session.key)) adjust('ease',-18);
      if (session.introduction || discover.has(session.key)) adjust('curiosity',-24);
      if (['tales','dance','music'].includes(session.key)) adjust('mischief',-14);
    }
    for (const [key,n] of Object.entries(delta)) {
      const state = actor.sheet.drives ??= {};
      if (state[key]?.at >= minute) continue;
      state[key] = { at:minute, delta:clamp(decayed(state[key],minute) + n) };
    }
  }
}

// Optional actions a particular inclination can make more attractive. These
// are hints for the chooser, never new permissions or a request to make a trip.
export function draws(action) {
  const keys = [];
  if (action.kind==='social' || action.company || action.walkStory || action.verb==='gift') keys.push('belonging');
  if (action.projectKey || ['skill','skillWork','teach','compose','report'].includes(action.kind) ||
      ['whittle','stitch'].includes(action.pastime) || action.verb==='raise') keys.push('pride');
  if (discover.has(action.pastime) || action.walkStory || action.kind==='report' || action.scoutingFishing ||
      action.kind==='skill' || action.kind==='song_lead') keys.push('curiosity');
  if (action.kind==='rest' || calm.has(action.pastime) || action.verb==='peace') keys.push('ease');
  if (action.company || ['tales','music','dance','dice','bowls'].includes(action.pastime) ||
      games.has(action.response) || games.has(action.matterKind)) keys.push('mischief');
  return keys;
}

export function personalPull(actor, action, readings) {
  if (!readings) return 0;
  const about = action.friendId ?? action.peerId;
  const wish = about && actor.goalBook?.some(g=>g.about===about && g.status==='active' && g.kind==='evidence');
  const favourite = action.pastime && actor.sheet.impressions.preferences.some(p=>p.pastime===action.pastime);
  const weight = Math.max(0,...draws(action).map(key=>readings[key]-25));
  return (wish || action.projectKey ? 5 : favourite ? 3 : 0) + Math.min(9,weight/5);
}

// The local rules have no language model. Only break a close contest, under
// the same emergency and obligation guards used for stamina and morale.
export function inclinedChoices(actor,world,choices) {
  if (!driveMode(world) || choices[0]?.commitmentId || choices[0]?.requestId || choices[0]?.feast ||
      choices[0]?.householdBreakfast || choices[0]?.urgentWood || !['leisure','social','work','report','rest','pastime','compose'].includes(choices[0]?.kind)) return choices;
  const readings = driveReadings(actor,world);
  if (!readings) return choices;
  return choices.map(action=>({ ...action,score:action.score+personalPull(actor,action,readings) })).sort((a,b)=>b.score-a.score);
}
