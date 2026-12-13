import { warm } from './bonds.mjs';
import { remember } from './memory.mjs';

// The board is wiped after each sitting. Pupils keep their own record of who
// practised with them. Birth minutes distinguish residents who reuse an ID.
export function noteSchoolmate(child, partner, minute) {
  const mates = child.schoolmates ??= [];
  let mate = mates.find(m => m.id === partner.id && m.born === partner.born);
  if (!mate) {
    mate = { id: partner.id, born: partner.born, name: [partner.name, partner.surname].filter(Boolean).join(' '),
      first: minute, sessions: 0 };
    mates.push(mate);
  }
  if (mate.last >= minute) return;
  mate.last = minute;
  mate.sessions++;
}

// Older saves have just the last turn. Recover only that turn, and only with
// another actual pupil, before either can grow up or acquire a new partner.
export function recoverSchoolmate(child, world) {
  const writing = child.writing;
  if (!writing || child.schoolmates?.some(m => m.id === writing.partner && m.last >= writing.at)) return;
  const partner = Object.values(world.cottages).flatMap(c => c.children ?? [])
    .find(p => p !== child && p.id === writing.partner && p.born < writing.at);
  if (partner) {
    noteSchoolmate(child, partner, writing.at);
    noteSchoolmate(partner, child, writing.at);
  }
}

export function schoolRecord(child) {
  return {
    ...(child.lastLessonAt != null && { lastLessonAt: child.lastLessonAt }),
    ...(child.writing && { writing: { ...child.writing } }),
    ...(child.schoolmates?.length && { schoolmates: child.schoolmates.map(m => ({ ...m })) }),
  };
}

// Give credit once, when both former pupils are residents, without inventing
// a meeting at the time of the second birthday.
export function recogniseSchoolmates(grown, actors) {
  const { writing } = grown;
  if (writing) {
    const text = grown.name + (writing.complete ? ' learned to write their first name' : ' practised “' + writing.letters + '”') + ' at the hall.';
    remember(grown, writing.learnedAt ?? writing.at, text, [grown.id], 'life', { place: 'hall', importance: 7 });
  }
  for (const mate of grown.schoolmates ?? []) {
    const other = actors.find(a => a.id === mate.id && a.born === mate.born);
    if (!other || other === grown) continue;
    const text = grown.name + ' and ' + other.name + ' practised their letters together at the hall' +
      (mate.sessions > 1 ? ' on ' + mate.sessions + ' days.' : '.');
    const fondness = 30 + 4 * Math.min(5, mate.sessions);
    warm(grown, other.id, fondness, mate.last, text);
    warm(other, grown.id, fondness, mate.last, text);
  }
}

// A complete first name earns exactly that ability.
export function signRoll(actor, mootId, minute, emit) {
  if (!actor.writing?.complete || actor.signedRoll) return;
  const name = actor.writing.letters;
  actor.signedRoll = { minute, mootId };
  const text = actor.name + ' wrote “' + name + '” on the moot roll for the first time, at the hall where they learned it.';
  remember(actor, minute, text, [actor.id], 'life', { place: 'hall' });
  emit('life', text, [actor.id], { writing: 'signed', mootId, name }, 'hall');
}
