// What a visitor's page is sent of the village. The page shows a resident's last few memories and
// settled goals, so only those travel. Planner instructions, private observations and reports stay on
// the server, and the world's moot history reaches the page through the affairs summary instead.
import { pastimeProfile } from './engine/pastimes.mjs';
import { skillProfile, skillsOn } from './engine/skills.mjs';
import { customsOf } from './engine/customs.mjs';
import { publicPursuit, pursuitsOn } from './engine/pursuits.mjs';
import { publicCommitments } from './engine/commitments.mjs';

export const FEED_PARTS = ['memories', 'goalHistory', 'goalBook', 'interestHistory', 'agency'];
export const SHOWN_MEMORIES = 4;
export const SHOWN_GOALS = 2;
const SETTLED = new Set(['met', 'missed', 'overtaken']);
const PRIVATE = ['observations', 'instructions', 'reports', 'requestMemories', 'shoeWorn', 'songLeads', 'interestHistory', 'agency', 'sheet'];
const WORLD_PRIVATE = ['mootHistory', 'told', 'commodityBalances', 'arrivalFoodHistory', 'woodPlan', 'foodRecovery', 'haps', 'nextHappeningId', 'gatherings', 'skillDefinitions', 'buildingPlan', 'fairPlan', 'fairSeasonPlan'];

// The Data tab serves a larger record than the feed. Keep the pilot's
// private assessments out of both paths, including after switching it off.
export function residentData(actor) {
  const { interestHistory, sheet, ...shown } = actor;
  if (shown.agency?.craft) {
    const { craft, craftVersions, craftRevision, ...agency } = shown.agency;
    shown.agency = agency;
  }
  if (shown.action?.projectKey) {
    const { projectKey, projectStep, describe, choiceId, ...action } = shown.action;
    shown.action = action;
  }
  if (shown.observations?.settledAppeals) {
    const { settledAppeals, ...observations } = shown.observations;
    shown.observations = observations;
  }
  if (actor.helpBook && Object.values(actor.helpBook).some(r => r.appealReview)) {
    shown.helpBook = Object.fromEntries(Object.entries(actor.helpBook).map(([id, { appealReview, ...r }]) => [id, r]));
  }
  return shown;
}

export function publicResident(actor, world) {
  const shown = residentData(actor);
  for (const key of PRIVATE) delete shown[key];
  delete shown.skillProgress;
  const pursuit = publicPursuit(actor, world);
  if (pursuit) shown.pursuit = pursuit;
  const commitments = publicCommitments(actor, world);
  if (commitments) shown.commitments = commitments;
  if (shown.action?.appeal || shown.action?.plannedFor || shown.action?.business || shown.action?.checkReport) {
    const { appeal, plannedFor, business, checkReport, choiceId, describe, ...action } = shown.action;
    shown.action = action;
  }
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
  if (shown.action?.pastime === 'explore') {
    const { saltTask, saltRevision, describe, ...action } = shown.action;
    shown.action = action;
  }
  if (shown.action?.pursuitKey || shown.action?.walkStory) {
    const { pursuitKey, pursuitTopic, walkStory, choiceId, ...action } = shown.action;
    if (!pursuitsOn(world)) delete action.walkEvidence;
    else if (walkStory) {
      // Show the actual public outing or question behind this conversation.
      // A later visit to the same place must not explain an earlier choice.
      const source = actor.agency?.places?.[walkStory.site];
      if (walkStory.question != null) {
        const question = actor.memories?.findLast(m => m.minute === walkStory.question &&
          m.happening === 'walkStory' && m.actorIds?.[0] === action.friendId && m.actorIds?.[1] === actor.id);
        action.walkEvidence = question?.text ?? 'They were asked for directions.';
      } else if (source?.key === walkStory.key) action.walkEvidence = source.text;
    }
    shown.action = action;
  }
  if (Array.isArray(actor.memories)) shown.memories = actor.memories.slice(-SHOWN_MEMORIES).map(({ routineCount, ...m }) => m);
  if (Array.isArray(actor.goalHistory)) shown.goalHistory = actor.goalHistory.filter(g => SETTLED.has(g.status)).slice(-SHOWN_GOALS);
  return shown;
}

// Terms and the roll call are public. Keep private witness links, appeals,
// the itinerary and decision traces out of the village feed.
function publicMotion({ positions, ...motion }) {
  if (positions) motion.positions = Object.fromEntries(Object.entries(positions).map(([id, p]) =>
    [id, { position: p.position, minute: p.minute }]));
  return motion;
}

export function publicVillage(state) {
  const world = { ...state.world };
  if (!world.saltPlan?.enabled && world.salt?.walkRules) {
    world.salt = { ...world.salt, walkRules: { crossings: world.salt.walkRules.crossings } };
  }
  delete world.saltPlan;
  delete world.personalAgency;
  delete world.mindRebuild;
  delete world.reviewedSheetVersion;
  delete world.commitmentsEnabled;
  delete world.ballotRoundsEnabled;
  delete world.ballotRound;
  if (world.proposals?.length) world.proposals = world.proposals.map(publicMotion);
  if (world.moot?.agenda) {
    const { electorate, ...moot } = world.moot;
    moot.agenda = moot.agenda.map(publicMotion);
    moot.ballots = (moot.ballots ?? []).map(({ trace, ...vote }) => vote);
    world.moot = moot;
  }
  delete world.hungerWatch;
  if (world.festival?.fair && (!world.fairPlan?.enabled || world.festivalEnabled===false)) {
    world.festival={...world.festival,fair:{...world.festival.fair,paused:true}};
  }
  if (world.gatherings) world.customs = customsOf(world, state.actors);
  for (const key of WORLD_PRIVATE) delete world[key];
  return { ...state, world, actors: state.actors.map(actor => publicResident(actor, state.world)) };
}
