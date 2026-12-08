import { canContact, canSpeakHere, conversationDestination, missedConversation } from './exchanges.mjs';
import { memoryKey, remember } from './memory.mjs';
import { place } from './roads.mjs';

const DAY = 1440;
const RECENT_NOTES = DAY * 3;
const MAX_CANDIDATES = 3;
const MAX_CONSIDERED = 12;

export const songLeadPilot = (actor, world) => Boolean(world.songwritingPilot && world.songLeadsPilot &&
  actor.id === 'robin' && (actor.arrived ?? 0) === 0 && actor.songwriting);

function candidates(actor, { world, actors }) {
  const seen = new Set(actor.songLeads?.considered ?? []);
  const leads = [];
  for (const note of actor.memories.slice().reverse()) {
    if (note.kind !== 'fieldnote' || note.source !== 'witnessed' || !note.lead || !note.site || note.minute > world.minute ||
        world.minute - note.minute > RECENT_NOTES || seen.has(note.text)) continue;
    const witness = actors.find(other => other.id === note.lead.personId && other.id !== actor.id);
    if (!witness) continue;
    seen.add(note.text);
    leads.push({ key: memoryKey(actor, note), minute: note.minute, text: note.text, site: note.site,
      witnessId: witness.id, basis: [...note.lead.basis] });
    if (leads.length === MAX_CANDIDATES) break;
  }
  return leads;
}

function interviewOffer(actor, { world, actors, map }, lead, opening = false) {
  const witness = actors.find(other => other.id === lead.witnessId);
  if (!witness || !canContact(actor, witness, world.minute)) return null;
  const destination = conversationDestination(actor, witness, map);
  if (opening && !destination.onSpot) return null;
  const id = ['lead', 'ask', lead.key, witness.id, destination.target].join(':');
  return [id, { ...destination, kind: 'conversation', verb: 'ask_song_lead', friendId: witness.id, remaining: 2,
    label: 'Ask ' + witness.name + ' about what changed on my round', leadKey: lead.key, leadNote: lead.text,
    ...(opening && { leadTask: 'open_and_ask' }) }];
}

export function songLeadChoices(actor, state, menu, canWrite) {
  const { world } = state;
  if (!songLeadPilot(actor, world)) return;
  const time = world.minute % DAY;
  if (time < 7 * 60 || time >= 21 * 60) return;
  const target = actor.action.target ?? actor.home;
  const lead = actor.songLeads?.active;
  const onSpot = { kind: 'song_lead', target, onSpot: true, remaining: 1 };
  if (!lead) {
    if (time < 16 * 60 || actor.action.previous?.kind !== 'report') return;
    for (const note of candidates(actor, state)) {
      const interview = interviewOffer(actor, state, note, true);
      if (interview) menu.set(...interview);
      else menu.set('lead:open:' + note.key, { ...onSpot, leadTask: 'open', label: 'Keep this observation as a possible song subject',
        leadKey: note.key, leadNote: note.text });
    }
    return;
  }
  menu.set('lead:drop:' + lead.key, { ...onSpot, leadTask: 'drop', label: 'Drop this song lead', leadKey: lead.key, leadNote: lead.text });
  if (lead.askedAt != null) {
    if (canWrite) {
      const song = actor.songwriting;
      menu.set('compose:lead:' + lead.key, { kind: 'compose', songTask: 'lead', songVersion: song.version,
        leadKey: lead.key, leadNote: lead.text, target: 'green', remaining: 40,
        label: song.status === 'writing' && song.verses.length ? 'Put the current draft aside and begin a song about this lead' : 'Begin a song about this lead' });
    }
    return;
  }
  const interview = interviewOffer(actor, state, lead);
  if (interview) menu.set(...interview);
}

function record(actor, lead, stage, emit, text, participants = [actor.id]) {
  const action = actor.action;
  emit('song_lead', text, participants, { lead: { stage, key: lead.key, noteMinute: lead.minute, openedAt: lead.openedAt,
    witnessId: lead.witnessId, askedAt: lead.askedAt ?? null, traceId: action.decisionTraceId ?? null,
    ...(lead.basis && { basis: lead.basis }),
    ...(stage === 'asked' && { accountKey: lead.account?.key ?? null, accountSourceKey: lead.accountSourceKey ?? null }) } }, action.target);
}

export function finishSongLead(actor, state, emit) {
  const { world, actors, map } = state;
  if (!songLeadPilot(actor, world)) return;
  const action = actor.action;
  if (action.leadTask === 'open' || action.leadTask === 'open_and_ask') {
    const candidate = candidates(actor, state).find(note => note.key === action.leadKey);
    if (!candidate || actor.songLeads?.active) return;
    actor.songLeads ??= { considered: [] };
    const lead = actor.songLeads.active = { ...candidate, openedAt: world.minute };
    actor.songLeads.considered = [...(actor.songLeads.considered ?? []), lead.text].slice(-MAX_CONSIDERED);
    record(actor, lead, 'opened', emit, actor.name + ' marked a possible song subject in his notebook. ' + lead.text);
    if (action.leadTask === 'open') return;
  }

  const lead = actor.songLeads?.active;
  if (!lead || lead.key !== action.leadKey) return;
  if (action.leadTask === 'drop') {
    closeSongLead(actor, emit, 'dropped');
    return;
  }
  if (action.verb !== 'ask_song_lead' || lead.askedAt != null || action.friendId !== lead.witnessId) return;
  const witness = actors.find(other => other.id === lead.witnessId);
  if (!witness || !canSpeakHere(actor, witness)) return missedConversation(actor, world.minute, emit, 'they did not meet');

  // Only relay a record of the witness's own work at that site shortly after Robin saw it.
  const account = witness.memories.find(m => m.kind === 'work' && m.source === 'witnessed' &&
    m.actorIds?.includes(witness.id) && m.place === lead.site && m.minute >= lead.minute && m.minute - lead.minute <= 90);
  const site = place(map, lead.site);
  const text = actor.name + ' asked ' + witness.name + ' about what he had seen ' + (site ? 'at ' + site.name : 'on his round') + '.';
  const ids = [actor.id, witness.id];
  lead.askedAt = world.minute;
  if (account) {
    const heard = witness.name + ' gave this account of the work: ' + account.text;
    remember(actor, world.minute, heard, ids, 'social', { source: 'told', toldBy: witness.id, importance: 6 });
    lead.account = { key: `${actor.id}:${actor.memorySeq}`, minute: world.minute, kind: 'social', text: heard };
    lead.accountSourceKey = memoryKey(witness, account);
  } else {
    remember(actor, world.minute, text, ids, 'social', { importance: 4 });
  }
  remember(witness, world.minute, text, ids, 'social');
  actor.lastChat = witness.lastChat = world.minute;
  record(actor, lead, 'asked', emit, text + (account ? ' He added the account to his notebook.' : ' The conversation yielded no further account.'), ids);
}

export function closeSongLead(actor, emit, stage) {
  const lead = actor.songLeads.active;
  const text = stage === 'pursued' ? ' began making a song from his notebook lead.' : ' set his notebook lead aside.';
  record(actor, lead, stage, emit, actor.name + text);
  delete actor.songLeads.active;
}

export function songLeadContext(actor, world, names) {
  const lead = actor.songLeads?.active;
  if (!songLeadPilot(actor, world) || !lead) return null;
  return { observation: lead.text, daysSinceNoticed: Math.floor(world.minute / DAY) - Math.floor(lead.minute / DAY),
    witness: names[lead.witnessId]?.name ?? lead.witnessId, asked: lead.askedAt != null,
    ...(lead.askedAt != null && { account: lead.account?.text ?? 'The conversation yielded no further account.' }) };
}
