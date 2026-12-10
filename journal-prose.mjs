import { formatDate } from './engine/calendar.mjs';

const DAY = 1440;
const list = new Intl.ListFormat('en-GB');
const capital = text => text[0].toUpperCase() + text.slice(1);
const numbers = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
function count(n) {
  if (n < 20) return numbers[n];
  if (n >= 100) return String(n);
  return ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'][Math.floor(n / 10) - 2]
    + (n % 10 ? '-' + numbers[n % 10] : '');
}

function when(minute) {
  const hour = minute % DAY / 60;
  if (hour < 5) return 'in the small hours';
  if (hour < 9) return 'early this morning';
  if (hour < 11.5) return 'this morning';
  if (hour < 12.5) return 'about noon';
  if (hour < 17) return 'this afternoon';
  return hour < 21 ? 'this evening' : 'tonight';
}

function place(name) {
  if (/^the /i.test(name)) return name.replace(/^The /, 'the ');
  if (/^(Village green|Village hall|Village well|Fishing bank|East Fishing Bank|Common oven|Watermill|Coppice|Strip fields|Long furlong|Storehouse|Alehouse|Apple orchard)$/.test(name)) {
    return 'the ' + name.toLowerCase();
  }
  return name;
}

function where(name) {
  const site = place(name);
  if (/ (green|bank)$/.test(site)) return 'on ' + site;
  if (/ (fields|furlong|coppice|orchard)$/.test(site)) return 'in ' + site;
  return 'at ' + site;
}

// Keep the original records together whenever a single paragraph uses more than one.
function together(lines, text) {
  const [first, ...others] = lines;
  return { ...first, text, ...(others.length && { additionalSources: others.map(line => line.source) }) };
}

// Work labels are written from the worker's point of view.
const work = activity => activity.replace(/\bmy\b/g, 'their').replace(/ (from|on) the bank$/, '');

function workAt(activity, site) {
  const task = work(activity);
  if (task.includes(site.toLowerCase()) || (site === 'Village hall' && task.endsWith('the hall'))) return task;
  return task + ' ' + where(site);
}

export function fieldNotes(notes) {
  const groups = new Map(), scenes = [];
  for (const note of notes) {
    const round = /^Robin finished a round at (.+?) without seeing anyone at work there\.(.*)$/.exec(note.text);
    if (round) {
      const [, site, change] = round;
      scenes.push({ ...note, rank: change ? 6 : 0, text: 'I saw nobody at work ' + where(site) + ' ' + when(note.minute) + '.'
        + change.replace(' He had seen ', ' I’d seen ').replace(' at work here', ' at work there') });
      continue;
    }
    const sight = /^At (.+?), Robin saw (.+)\.$/.exec(note.text);
    if (!sight) continue;
    const [, site, seen] = sight;
    const change = /^(.+?) (\w+ing .+?), after seeing the same person (.+) here yesterday$/.exec(seen);
    if (change) {
      const [, who, now, then] = change;
      scenes.push({ ...note, rank: 6, text: `Yesterday I saw ${who} ${work(then)}. Today I found ${who.split(' ')[0]} ${workAt(now, site)}.` });
      continue;
    }
    const visit = seen.endsWith(' there on a visit');
    const activity = visit ? 'there on a visit' : seen.match(/ ([a-z]+ing(?: .*)?)$/)?.[1];
    const key = site + '/' + (activity || seen);
    if (!groups.has(key)) groups.set(key, { site, activity, visit, lines: [], names: [] });
    const group = groups.get(key);
    if (group.lines.length < 3) {
      group.lines.push(note);
      group.names.push(activity ? seen.slice(0, -activity.length - 1) : seen);
    }
  }
  let firstWork = true;
  for (const { site, activity, visit, lines, names } of groups.values()) {
    const people = list.format(names), at = where(site);
    let text;
    if (visit) {
      const times = Map.groupBy(names, (_, index) => lines[index].minute);
      const visitors = [...times.values()].map(group => list.format(group));
      text = `I saw ${visitors.join(', then ')} ${at}.`;
    } else if (activity) {
      const action = workAt(activity, site);
      text = names.length === 1 && firstWork ? `I saw ${people} ${action}.`
        : `${people} ${names.length > 1 ? 'were' : 'was'} ${action}.`;
      firstWork = false;
    } else {
      text = `${capital(at)} I saw ${people}.`;
    }
    scenes.push({ ...together(lines, text), rank: visit ? 1 : activity?.startsWith('stopping') ? 2 : 3 });
  }
  return scenes;
}

export function outing(line) {
  if (line.text.startsWith('Gathering news at ')) return 'I went for news ' + where(line.text.slice('Gathering news at '.length)) + '.';
  if (line.text.startsWith('Visiting ')) return capital(when(line.minute)) + ' I went looking for ' + line.text.slice('Visiting '.length) + '.';
}

// Public accounts are written in the third person. Only retell a part Robin can
// be placed in. In particular, the owner of a burning roof is also in actor_ids.
export function encounter(line) {
  const { text } = line;
  const fire = /^(.+?) had the fire in (.+?)’s thatch out with buckets from the well before it took hold\. The roof is scorched and whole\.$/.exec(text);
  if (fire) {
    const helpers = fire[1].split(/, | and /), owner = fire[2];
    if (helpers.includes('Robin Marsh')) return { ...line, follow: { name: owner, event: 'the fire in ' + owner + '’s thatch' },
      text: `${capital(count(helpers.length))} of us carried water from the well to ${owner}’s cottage. We put the fire out before it took hold. The thatch is scorched, but the roof is whole.` };
  }
  const cart = /^(.+?) heaved the carrier’s cart out of the ford, mud to the thigh\. (.+)$/.exec(text);
  if (cart) {
    const helpers = cart[1].split(/, | and /);
    if (!helpers.includes('Robin Marsh')) return null;
    const reward = cart[2].replace(/^He gave Robin /, 'He gave me ');
    return { ...line, text: `Mud to the thigh, ${count(helpers.length)} of us heaved the carrier’s cart out of the ford. ${reward}` };
  }
  const lost = /^Robin Marsh found (.+?) in the grass near (.+?) and knew it for (.+?)’s\.$/.exec(text);
  if (lost) return { ...line, follow: { name: lost[3], event: 'finding ' + lost[1] + ' in the grass' },
    text: `I found ${lost[1]} in the grass by ${place(lost[2])}. I knew it for ${lost[3]}’s.` };
  const find = /^(.+?) found (.+?)\. (\S+) has it on the mantelshelf, and Robin has been round twice to look at it\.$/.exec(text);
  if (find) return { ...line, text: `${find[1]} found ${find[2]}. It’s on ${find[3]}’s mantelshelf now. I’ve been round twice to look at it.` };
  const missed = /^(.+?) waited at (.+?) for Robin Marsh, who had agreed to come and did not\.$/.exec(text);
  if (missed) return { ...line, text: `${missed[1]} waited for me ${where(missed[2])}. I’d said I’d come. I didn’t.` };

  // Recognise subjects and objects separately. Don't guess what Robin did
  // from a crowd list or turn a neighbour's reported speech into his own.
  if (!/\bRobin Marsh\b/.test(text)) return null;
  const pair = /^Robin Marsh and (\p{Lu}[\p{L}’'-]*(?: \p{Lu}[\p{L}’'-]*)*)(?=[ ,])/u;
  const personal = text.replace(/\bRobin(?: Marsh)?’s /g, 'my ')
    .replace(pair, '$1 and I').replace(/^([\p{L}’' -]+) and Robin Marsh\b/u, '$1 and I')
    .replace(/^Robin Marsh\b/, 'I').replace(/\b(to|for|with|from|asked|told|thanked|showed|gave|lent|brought|helped|beat|found|took) Robin Marsh\b/g, '$1 me')
    .replace(/\bRobin(?: Marsh)? (won|came|went|let|did|had|said|took|gave|brought|spoke|wedged|pulled|turned|agreed|has|owes|landed|lost|fell)\b/g, 'I $1')
    .replace(/\bI has /g, 'I have ').replace(/\bI is /g, 'I am ').replace(/\bI says /g, 'I say ').replace(/\bI owes /g, 'I owe ')
    .replace(/^my /, 'My ').replace('I have his suspicions', 'I have my suspicions')
    .replace('half made under a sack and has not touched it', 'half made under a sack and haven’t touched it since')
    .replace(/(brought me back the .+) he had lost\./, '$1 I had lost.')
    .replace('spoke to me about his ', 'spoke to me about my ').replace(/\b[Tt]hey parted on bad terms/, match => match[0] === 'T' ? 'We parted on bad terms' : 'we parted on bad terms')
    .replace(/\btheir (quarrel|wager|challenge)\b/g, 'our $1').replace('the two shook hands', 'we shook hands')
    .replace(/met at .+? to (.+?), as they had agreed\./, 'met to $1, as they had agreed.')
    .replace('They meet on the green', 'We meet on the green').replace('as they had agreed. They ', 'as we had agreed. We ')
    .replace('as they had agreed', 'as we had agreed').replace('We put the village to rights between them.', 'We put the village to rights between us.')
    .replace(/\b(at|near|to) (Village green|Village well|Common oven|Fishing bank|Village hall|Watermill|Storehouse|Apple orchard)\b/g, (_, preposition, site) =>
      preposition === 'at' ? where(site) : preposition + ' ' + place(site));
  if (personal === text || /\bRobin\b|^I(?:’s| and |, [^,]+ and )/.test(personal)) return null;
  return { ...line, text: personal };
}

export function followUp(visit, previous) {
  const name = visit.source.text.slice('Visiting '.length);
  const prior = previous.findLast(scene => scene.follow?.name === name);
  if (!prior) return null;
  const days = Math.floor(visit.minute / DAY) - Math.floor(prior.minute / DAY);
  const ago = days === 1 ? 'A day' : capital(count(days)) + ' days';
  return together([visit, prior], `${ago} since ${prior.follow.event}. I went looking for ${name.split(' ')[0]}.`);
}

// An exchange records both when the fact was seen and when it was told.
// The latter dates the conversation. Never make an old report today's sighting.
export function sharedNews(lines) {
  const reports = new Map(), counts = [];
  for (const line of lines) {
    const match = /^(.+?) told (.+?) what (.+?) witnessed on (.+?) at (\d\d):(\d\d)\. (.+)$/.exec(line.text);
    if (!match) continue;
    const [, from, to, witness, date, hour, minute, fact] = match;
    if (from !== 'Robin Marsh' && to !== 'Robin Marsh') continue;
    const key = [witness, date, hour, minute, fact].join('/');
    const report = reports.get(key);
    if (report) {
      if (report.to === 'Robin Marsh' && from === 'Robin Marsh' && !report.passed) report.passed = { line, to };
      continue;
    }
    reports.set(key, { from, to, witness, date, fact, line });
    const bread = /^The storehouse held (no|one|\d+) (?:loaf|loaves),/.exec(fact);
    if (bread && from === witness && date === formatDate(line.minute)) {
      counts.push({ line, from, to, at: Number(hour) * 60 + Number(minute), n: Number({ no: 0, one: 1 }[bread[1]] ?? bread[1]) });
    }
  }
  const scenes = [];
  counts.sort((a, b) => a.at - b.at);
  const own = counts.find(c => c.from === 'Robin Marsh');
  const later = own && counts.findLast(c => c.to === 'Robin Marsh' && c.at > own.at && c.n !== own.n);
  if (later) {
    const loaves = n => n === 0 ? 'no loaves' : n === 1 ? 'one loaf' : count(n) + ' loaves';
    scenes.push({ ...together([own.line, later.line],
      `I told ${own.to} I’d counted ${loaves(own.n)} in the storehouse ${when(own.at)}. ${capital(when(later.at))}, by ${later.from}’s count, there ${later.n === 1 ? 'was' : 'were'} ${later.n ? count(later.n) : 'none'}.`), rank: 5 });
  }
  for (const { from, to, witness, date, fact, line, passed } of reports.values()) {
    if (from !== witness) continue;
    let text, rank;
    if (passed && /^(Common oven|The storehouse) held /.test(fact)) {
      const subject = fact.startsWith('Common oven') ? 'flour and firewood at the oven' : 'bread in the storehouse';
      text = `${from} gave me the count of ${subject}. I passed it on to ${passed.to}.`;
      rank = 3;
    } else if (date === formatDate(line.minute) && fact.startsWith(witness + ' ')) {
      const action = fact.slice(witness.length + 1).split('. ')[0].replace(/\.$/, '').replace('at Strip fields', 'in the strip fields');
      text = from === 'Robin Marsh' ? `I told ${to} how I ${action}.`
        : `${from} ${action}. I heard it from ${from.split(' ')[0]}` + (passed ? ' and passed it on to ' + passed.to : '') + '.';
      rank = 4;
    } else continue;
    scenes.push({ ...together(passed ? [line, passed.line] : [line], text), rank });
  }
  return scenes.sort((a, b) => b.rank - a.rank || b.minute - a.minute)[0];
}
