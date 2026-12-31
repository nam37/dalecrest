// Stage 7I.1. An adult's starting point is a bounded, dated record.
// The simulation still owns all facts. A sheet cannot create a skill,
// change a bond, finish a goal, give away a keepsake or install a motive.
import { goalKey } from './goals.mjs';
import { projectMode, quietPilot } from './agency-mode.mjs';

const DAY = 1440;
const knownBy = (row, minute) => Number.isSafeInteger(row.minute) && row.minute <= minute;
const newest = (a, b) => b.minute - a.minute || String(a.id).localeCompare(String(b.id));
const days = rows => new Set(rows.map(row => Math.floor(row.minute / DAY))).size;
const strength = rows => days(rows) >= 3 ? 'strong' : days(rows) >= 2 ? 'moderate' : 'tentative';
const band = minute => minute % DAY < 720 ? 'morning' : minute % DAY < 1020 ? 'afternoon' : 'evening';
const group = (rows, key) => {
  const groups = new Map();
  for (const row of rows) {
    const k = key(row);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(row);
  }
  return [...groups].sort((a, b) => days(b[1]) - days(a[1]) || b[1].length - a[1].length ||
    newest(a[1][0], b[1][0]) || a[0].localeCompare(b[0]));
};

const voices = {
  reserved: 'Leave room for silence.',
  generous: 'Notice what the other person might need.',
  meticulous: 'Use a specific detail you noticed.',
  steadfast: 'Speak plainly about what matters to you.',
  gregarious: 'Invite the other person into the story.',
  restless: 'Let a question lead the way.'
};

function makeVoice(actor, identity, statements, cite) {
  const traits = [...new Set(actor.traits || [])].filter(t => Object.hasOwn(voices, t)).slice(0, 2);
  const recent = statements.slice(0, 5);
  const cues = traits.map(t => voices[t]);
  if (recent.length >= 3) {
    const median = recent.map(s => s.words).sort((a,b) => a-b)[Math.floor(recent.length / 2)];
    cues.unshift(median <= 12 ? 'Keep it brief.' : 'Give your thought room to unfold.');
  }
  return cues.length ? { cues, confidence: recent.length >= 3 ? 'moderate' : 'tentative',
    basis: [identity, ...recent.map(s => cite('statement', 'statement-' + s.id, s.minute, { words: s.words }))] } : null;
}

export function buildSheet(actor, world, archive = {}) {
  const owner = actor.id, at = world.minute;
  const ownRecord = row => row.owner === owner && knownBy(row, at) && row.minute >= (actor.arrived ?? 0);
  const facts = new Map();
  const cite = (kind, suffix, minute, data) => {
    const key = owner + ':' + suffix;
    if (!facts.has(key)) facts.set(key, { key, kind, minute, ...data });
    return key;
  };
  const identity = cite('identity', 'identity-' + at, at, { trade: actor.trade, traits: [...(actor.traits ?? [])] });
  if (actor.spouse) cite('spouse', 'spouse-' + at, at, { who: actor.spouse });
  for (const child of world.cottages?.[actor.home]?.children ?? []) {
    if (!child.parents?.includes(owner) || child.born > at) continue;
    cite('child', 'child-' + child.id + '-' + at, at, { who: child.id });
  }
  for (const gift of (actor.keepsakes ?? []).filter(k => k.from && k.from !== owner &&
      Number.isSafeInteger(k.since) && k.since <= at).sort((a,b) => b.since - a.since).slice(0, 8)) {
    cite('gift', 'gift-' + (gift.id ?? gift.since + '-' + gift.from), gift.since, { who: gift.from, item: gift.name });
  }

  // Only the owner's observations go in. Quoted speech remains an account.
  // Keep the original keys and look up the words only in the private archive.
  const memories = new Map();
  for (const m of [...(archive.memories ?? []).filter(ownRecord), ...(actor.memories ?? [])]) {
    if ((m.owner != null && m.owner !== owner) || !m.actorIds?.includes(owner) ||
        !Number.isSafeInteger(m.id) || !knownBy(m, at)) continue;
    const subject = m.happening ?? (m.kind === 'life' ? 'life' : m.missedMeeting ? 'missedMeeting' : null);
    if (['life','gift','knack','lesson','peace','walkStory','missedMeeting','performance','thanks'].includes(subject))
      memories.set(m.id, { ...m, subject });
  }
  for (const [subject, rows] of group([...memories.values()].sort(newest), m => m.subject)) {
    for (const m of rows.slice(0, 2)) cite('memory', m.id, m.minute,
      { subject, source: m.source, ...(m.eventId != null && { event: m.eventId }) });
  }

  const statements = (archive.statements ?? []).filter(s => ownRecord(s) &&
    Number.isSafeInteger(s.words) && s.words > 0).sort(newest);
  const voice = makeVoice(actor, identity, statements, cite);
  const preferences = [], habits = [];
  const entries = new Map();
  // Trace and short-term history overlap. A single sitting has one end
  // minute. A mere offer, missed trip or unfinished walk is never practice.
  for (const s of [...(actor.interestHistory?.sessions ?? []), ...(archive.sittings ?? []).filter(ownRecord)]) {
    if ((s.owner != null && s.owner !== owner) || !knownBy(s, at) || !s.key) continue;
    const id = s.minute + '-' + s.key;
    entries.set(id, { ...entries.get(id), ...s, id });
  }
  const sittingKey = s => cite('sitting', s.trace ? 'turn-' + s.trace : 'sitting-' + s.id, s.minute,
    { pastime: s.key, ...(s.finished && { item: s.finished }), ...(s.compared && { chosenOverAlternative: true }) });
  for (const [pastime, sessions] of group([...entries.values()].sort(newest), s => s.key).slice(0, 5)) {
    const evidence = sessions.slice(0, 8);
    const basis = evidence.map(sittingKey);
    const wins = evidence.filter(s => s.compared);
    // Returning on different days supports an inclination. One session
    // with no alternative establishes only that the person tried it.
    if (days(evidence) >= 2 || wins.length) preferences.push({ pastime, basis, confidence: strength(evidence) });
    const [when, repeated] = group(evidence, s => band(s.minute))[0];
    if (days(repeated) >= 2 && repeated.length * 2 > evidence.length)
      habits.push({ pastime, when, confidence: strength(repeated), basis: repeated.map(sittingKey) });
  }
  for (const [skill, progress] of Object.entries(actor.skillProgress ?? {}).sort(([a],[b]) => a.localeCompare(b))) {
    if (progress.counts?.practice > 0) cite('skill', 'skill-' + skill + '-' + at, at,
      { skill, practice: progress.counts.practice, finished: progress.counts.finished ?? 0 });
  }

  // A resident's impressions come from their own dated relationship
  // evidence. A low reading cannot be treated as another person's intent.
  const opinions = [], concerns = [];
  const bonds = (actor.evidence ?? []).filter(e => knownBy(e, at) && e.about && e.about !== owner &&
    e.id && (e.warmth || e.trust)).sort(newest);
  for (const [who, events] of group(bonds, e => e.about).slice(0, 5)) {
    const recent = events.slice(0, 5);
    const basis = recent.map(e => cite('bond', e.id, e.minute, { who, warmth: e.warmth ?? 0, trust: e.trust ?? 0 }));
    const signs = new Set(recent.map(e => Math.sign(e.trust || e.warmth)));
    const feeling = signs.size > 1 ? 'mixed' : signs.has(1) ? 'warm' : 'wary';
    const confidence = strength(recent);
    opinions.push({ who, feeling, confidence, basis });
    if (feeling === 'wary') concerns.push({ who, kind: 'strain', confidence, basis });
  }
  const wants = [];
  for (const g of (actor.goalBook ?? []).filter(g => g.status === 'active' && Number.isSafeInteger(g.since) &&
      g.since <= at && g.id && g.version && ['rest','social'].includes(g.focus)).slice(0, 4)) {
    const key = cite('aim', g.id + ':' + g.version, g.since, { focus: g.focus, ...(g.about && { who: g.about }) });
    wants.push({ goal: key, ...(g.about && { who: g.about }), confidence: 'stated', basis: [key] });
  }
  for (const g of (actor.goalHistory ?? []).filter(g => g.status === 'missed' && g.id && g.version &&
      Number.isSafeInteger(g.settled) && g.settled <= at && at - g.settled <= 14 * DAY &&
      ['rest','social'].includes(g.focus)).sort((a,b) => b.settled - a.settled).slice(0, 2)) {
    const basis = [cite('setback', g.id + ':' + g.version, g.settled, { focus: g.focus, ...(g.about && { who: g.about }) })];
    concerns.push({ kind: 'unfinished aim', ...(g.about && { who: g.about }), confidence: 'tentative', basis });
  }
  return { version: 1, owner, asOf: at, facts: [...facts.values()], wants,
    impressions: { preferences, habits, opinions, concerns, voice } };
}

// Review can be performed in place. The audit deliberately emits no
// utterances, goal text, private opinions, instructions or memory text.
export function sheetIssues(actor, minute) {
  const s = actor.sheet;
  if (!s || s.version !== 1 || s.owner !== actor.id || !Number.isSafeInteger(s.asOf) || s.asOf > minute ||
      !Array.isArray(s.facts) || !Array.isArray(s.wants) || !s.impressions) return ['wrong owner, schema or date'];
  const errors = new Set(), facts = new Map();
  for (const f of s.facts) {
    if (!f?.key?.startsWith(actor.id + ':') || !knownBy(f, s.asOf) || facts.has(f.key) || f.who === actor.id)
      errors.add('invalid source');
    else facts.set(f.key, f);
  }
  const check = (claim, kinds, matches) => {
    if (!claim || !['stated','tentative','moderate','strong'].includes(claim.confidence) ||
        !Array.isArray(claim.basis) || !claim.basis.length) return errors.add('missing confidence or basis');
    for (const key of claim.basis) {
      const f = facts.get(key);
      if (!f || !kinds.includes(f.kind) || !matches(f)) errors.add('unsupported impression');
    }
  };
  const { preferences, habits, opinions, concerns, voice } = s.impressions;
  if (![preferences, habits, opinions, concerns].every(Array.isArray)) return ['missing categories'];
  for (const w of s.wants) check(w, ['aim'], f => f.key === w.goal && f.who === w.who);
  for (const p of preferences) check(p, ['sitting'], f => f.pastime === p.pastime);
  for (const h of habits) check(h, ['sitting'], f => f.pastime === h.pastime && band(f.minute) === h.when);
  for (const o of opinions) check(o, ['bond'], f => f.who === o.who);
  for (const c of concerns) check(c, ['bond','setback'], f => f.who === c.who);
  if (voice) {
    check(voice, ['identity','statement'], () => true);
    const allowed = new Set([...Object.values(voices), 'Keep it brief.', 'Give your thought room to unfold.']);
    if (!Array.isArray(voice.cues) || !voice.cues.every(cue => allowed.has(cue))) errors.add('unsupported voice cue');
  }
  return [...errors];
}

// A live goal must still have the identical version. Do not infer a new
// intention from a keepsake or revive a goal that was already dropped.
export function currentWants(actor) {
  return (actor.sheet?.wants ?? []).flatMap(w => {
    const g = actor.goalBook?.find(g => g.status === 'active' && goalKey(actor, g) === w.goal);
    return g ? [g] : [];
  });
}

export function sheetReady(actor, world) {
  return quietPilot(world, actor) && actor.sheet?.reviewed === true && !sheetIssues(actor, world.minute).length;
}

export function sheetStamp(actor, world) {
  const s = actor.sheet;
  return sheetReady(actor, world) ? [s.version, s.asOf, s.reviewRevision].join('.') + (projectMode(world) ? '.' + world.mindRebuild : '') : null;
}

// Give the owner a few cues on an existing funded turn. No raw archive,
// relative's sheet, or guessed explanation of anyone else's behaviour.
export function sheetContext(actor, world) {
  if (!sheetReady(actor, world)) return;
  const { preferences, habits, voice, opinions } = actor.sheet.impressions;
  const day = Math.floor(world.minute / DAY);
  const rotate = rows => rows.length ? rows[day % rows.length] : undefined;
  const interest = rotate(preferences.slice(0, 2)), habit = habits.find(h => h.pastime === interest?.pastime);
  const want = rotate(currentWants(actor));
  const feeling = want?.about && opinions.find(o => o.who === want.about);
  const data = {
    ...(voice?.cues?.length && { voice: voice.cues.slice(0, 2).join(' ') }),
    ...(interest && { interest: interest.pastime, confidence: interest.confidence, ...(habit && { usualTime: habit.when }) }),
    ...(want && { ownAim: want.text.slice(0, 155) }),
    ...(feeling && { impression: { about: feeling.who, feeling: feeling.feeling, confidence: feeling.confidence } })
  };
  if (!Object.keys(data).length) return;
  return { data, basis: [...new Set([voice, interest, habit, feeling].flatMap(r => r?.basis ?? [])
    .concat(want ? [goalKey(actor, want)] : []))] };
}
