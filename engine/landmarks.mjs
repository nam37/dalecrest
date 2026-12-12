import { daylight } from './seasons.mjs';
import { place, placesOf } from './roads.mjs';
import { outdoorExchanges, personAtVisitSite } from './visits.mjs';

// where is a kind of place. sittings are the evenings of work it takes. after is said of it once it stands.
export const WORKS = [
  { key: 'bench', title: 'Oak bench', name: 'a bench for the green', the: 'the bench', where: 'green', sittings: 4, begun: 'has begun a bench for the green, of split oak from the coppice',
    done: 'set a bench of split oak on the green, wide enough for three', after: ['{a} and {b} agreed there was room for a third on {m}’s bench.', '{a} ran a hand along the grain of the oak bench {m} made.'] },
  { key: 'swing', title: 'Ash tree swing', name: 'a swing for the children', the: 'the swing', where: 'green', sittings: 3, begun: 'has begun plaiting rope for a swing to hang from the big ash on the green',
    done: 'hung a swing from the big ash on the green', after: ['{a} tried the knots on {m}’s swing and pronounced them sound.', '{a} said a little wistfully that nobody had made a swing like {m}’s in the old days.'] },
  { key: 'scarecrow', title: 'Field scarecrow', name: 'a scarecrow for the fields', the: 'the scarecrow', where: 'field', sittings: 2, begun: 'has begun a scarecrow for the fields, and is asking round for an old hood',
    done: 'stood a scarecrow in the fields, in a patched hood', after: ['The rooks have taken to sitting on {m}’s scarecrow.', '{a} raised a hand to {m}’s scarecrow in the dusk before seeing what it was.'] },
  { key: 'fingerpost', title: 'Carved fingerpost', name: 'a fingerpost for the lane end', the: 'the fingerpost', where: 'green', sittings: 3, begun: 'has begun carving a fingerpost for the lane end',
    done: 'set a carved fingerpost at the lane end, pointing one arm to Ashby and one to the mill', after: ['A carter said {m}’s fingerpost was the first thing that told him he had found Dalecrest.'] },
  { key: 'wellseat', title: 'Stone seat', name: 'a stone seat by the well', the: 'the seat by the well', where: 'well', sittings: 4, begun: 'has begun hauling flat stones from the brook for a seat by the well',
    done: 'built a seat of flat brook stones beside the well, for whoever is waiting a turn', after: ['{a} showed {b} the pale streaks of quartz in {m}’s stone seat by the well.'] },
  { key: 'footbridge', title: 'Pasture footbridge', name: 'a footbridge over the ditch', the: 'the footbridge', where: 'pasture', sittings: 3, begun: 'has begun squaring two planks for a footbridge over the pasture ditch',
    done: 'laid a two-plank footbridge over the pasture ditch, with a hazel handrail', after: ['{a} crossed the ditch dry-shod by {m}’s footbridge and said so to everyone met that day.'] },
  { key: 'lantern', title: 'Horn lantern', name: 'a lantern post by the well', the: 'the lantern post', where: 'well', sittings: 2, begun: 'has begun a post and horn lantern to stand by the well',
    done: 'set a post with a horn lantern by the well, to be lit on dark mornings', after: ['{a} wiped the soot from the horn panes of {m}’s lantern by the well.'] },
  { key: 'handrail', title: 'Rope rail', name: 'a rope rail down the fishing bank', the: 'the rope rail', where: 'fishing', sittings: 2, begun: 'has begun driving stakes for a rope rail down the fishing bank',
    done: 'strung a rope rail on stakes down the steep of the fishing bank', after: ['{a} came up the fishing bank by {m}’s rope rail with both hands full of fish.'] },
];

// A finished project belongs to the parish, even after its maker leaves or a pilot ends.
export function addLandmark(world, feature) {
  const list = world.landmarks ??= [];
  if (!list.some(f => f.key === feature.key)) list.push(feature);
}

// Recover the exact site and record for an older village, including one whose pilot has ended.
// Old JSON snapshots may only have the maker and key. The original build always chose the first site.
export function restoreLandmarks(world, map, records = []) {
  for (const row of records) {
    const work = WORKS.find(w => row.text.includes(' ' + w.done));
    if (!work || !row.site || !row.by) continue;
    const [byName, tail] = row.text.split(' ' + work.done);
    const help = tail.match(/^, with a hand from (.+)\.$/);
    addLandmark(world, { key: work.key, byName, by: row.by, minute: Number(row.minute), site: row.site,
      helpers: help ? help[1].split(/, | and /) : [], thread: row.thread, eventId: String(row.id) });
  }
  if (world.haps?.features) {
    for (const { key, by, byName, minute } of world.haps.features) {
      if (WORKS.some(w => w.key === key)) addLandmark(world, { key, by, byName, minute, helpers: [] });
    }
    delete world.haps.features;
  }
  if (map) for (const f of world.landmarks || []) {
    if (!f.site) f.site = placesOf(map, WORKS.find(w => w.key === f.key)?.where)[0]?.id;
  }
}

// The two views share the same finite seats. This is part of an existing visit or break.
export function usersOf(f, map, people, minute, pairs) {
  const site = place(map, f.site);
  if (!site) return [];
  const present = people.filter(a => a.action.phase === 'working' && !a.action.indoors &&
    !a.action.queued && personAtVisitSite(a, site));
  if (f.key === 'swing') {
    const children = present.filter(a => a.child && a.action.kind === 'play');
    return children.length ? [children[Math.floor(minute / 10) % children.length]] : [];
  }
  if (f.key === 'lantern') return present.slice(0, 1);
  if (f.key !== 'bench' && f.key !== 'wellseat') return [];
  pairs ??= outdoorExchanges(people);
  return present.filter(({ id, action }) => !pairs.has(id) && (action.kind === 'social' ||
    action.kind === 'leisure' || (action.kind === 'matter' && action.response === 'watch')))
    .slice(0, f.key === 'bench' ? 3 : 2);
}

// No new decisions or random draws. Record just the first use, then let the scenery tell the story.
export function useLandmarks({ world, map, actors }, children) {
  const { minute } = world;
  for (const f of world.landmarks || []) {
    if (minute <= f.minute) continue;
    const lamp = f.key === 'lantern';
    if (lamp) {
      const { sunrise, sunset } = daylight(minute), hour = minute % 1440;
      if (hour >= sunrise && hour < sunset) { delete f.lit; continue; }
      if (f.lit) continue;
    } else if (f.firstUse || !['bench', 'wellseat', 'swing'].includes(f.key)) continue;
    const users = usersOf(f, map, f.key === 'swing' ? children : actors, minute);
    if (!users.length) continue;
    if (lamp) f.lit = { minute, name: users[0].name };
    f.firstUse ??= { minute, names: users.map(a => a.name) };
  }
}
