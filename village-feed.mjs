// What a visitor's page is sent of the village. The page shows a resident's last few memories and
// settled goals, so only those travel. Planner instructions, private observations and reports stay on
// the server, and the world's moot history reaches the page through the affairs summary instead.
import { pastimeProfile } from './engine/pastimes.mjs';
import { skillProfile, skillsOn } from './engine/skills.mjs';
import { customsOf } from './engine/customs.mjs';

export const FEED_PARTS = ['memories', 'goalHistory', 'goalBook', 'interestHistory'];
export const SHOWN_MEMORIES = 4;
export const SHOWN_GOALS = 2;
const SETTLED = new Set(['met', 'missed', 'overtaken']);
const PRIVATE = ['observations', 'instructions', 'reports', 'requestMemories', 'shoeWorn', 'songLeads', 'interestHistory'];
const WORLD_PRIVATE = ['mootHistory', 'told', 'commodityBalances', 'arrivalFoodHistory', 'haps', 'nextHappeningId', 'gatherings', 'skillDefinitions', 'buildingPlan', 'fairPlan', 'fairSeasonPlan'];

export function publicResident(actor, world) {
  const shown = { ...actor };
  for (const key of PRIVATE) delete shown[key];
  delete shown.skillProgress;
  if (skillsOn(world)) {
    const skills = skillProfile(actor, world.minute, world);
    if (skills.length) shown.skills = skills;
  }
  if (world?.happenings && actor.interestHistory) {
    const interests = pastimeProfile(actor.interestHistory, world.minute);
    if (interests.length) shown.interests = interests;
  }
  if (shown.action?.leadNote || shown.action?.benefit) {
    const { leadNote, benefit, ...action } = shown.action;
    shown.action = action;
  }
  if (Array.isArray(actor.memories)) shown.memories = actor.memories.slice(-SHOWN_MEMORIES);
  if (Array.isArray(actor.goalHistory)) shown.goalHistory = actor.goalHistory.filter(g => SETTLED.has(g.status)).slice(-SHOWN_GOALS);
  return shown;
}

export function publicVillage(state) {
  const world = { ...state.world };
  if (!world.saltPlan?.enabled && world.salt?.walkRules) {
    world.salt = { ...world.salt, walkRules: { crossings: world.salt.walkRules.crossings } };
  }
  delete world.saltPlan;
  if (world.festival?.fair && (!world.fairPlan?.enabled || world.festivalEnabled===false)) {
    world.festival={...world.festival,fair:{...world.festival.fair,paused:true}};
  }
  if (world.gatherings) world.customs = customsOf(world, state.actors);
  for (const key of WORLD_PRIVATE) delete world[key];
  return { ...state, world, actors: state.actors.map(actor => publicResident(actor, state.world)) };
}
