import { farmTrial } from './arrival-food.mjs';
import { dateOf } from './calendar.mjs';
import { breadJobs, HARVEST_LOADS, VILLAGE_DAY_MINUTES as DAY } from './commodities.mjs';
import { catalogInSeason, customFoods } from './custom-commodities.mjs';
import { tooIll } from './lives.mjs';
import { placesOf } from './roads.mjs';
import { FIELD_HOLDS, harvestYear } from './stores.mjs';
import { restDay } from './workday.mjs';

export function approvals(world) {
  return world.fieldApprovals?.year === dateOf(world.minute).year ? world.fieldApprovals.count : 0;
}

export function roomForField({ world, map }, plan = world.agriculture?.planning) {
  return approvals(world) < plan.annualLimit && placesOf(map, 'field', false).length < plan.maxFields
    && !world.projects.some(p => p.kind === 'field');
}

// Cross the next winter and include the first three weeks of spring barley.
function horizon(minute) {
  const { year, month } = dateOf(minute);
  let days = 1;
  for (; days <= 500; days++) {
    const date = dateOf(minute + days * DAY);
    if (date.year === year + Number(month >= 3) && date.month === 4 && date.day === 21) break;
  }
  return days;
}

// Credit standing crops once, and recurring catalog crops only after regrowth.
// Assume prompt use on the day picked. No future sowings or new workers.
function harvests({ world, map }, able, scale) {
  const catalog = customFoods(world).filter(food => food.active && able.some(a => a.id === food.worker)
    && map.places.some(p => p.id === food.site && p.stage === 2));
  const last = { ...world.catalogHarvests };
  const planted = Object.values(world.farmPlots ?? {}).map(plot => plot.planting).filter(Boolean);
  const picked = new Set();
  return when => {
    let points = 0;
    for (const food of catalog) {
      if (!catalogInSeason(food, when) || when < (last[food.id] ?? -Infinity) + food.regrowDays * DAY) continue;
      points += Math.min(food.harvest, food.capacity) * food.hungerRelief * scale;
      last[food.id] = when;
    }
    for (const plant of planted) {
      const { crop, sownAt } = plant, age = (when - sownAt) / DAY;
      if (picked.has(plant) || age < crop.maturity || age >= crop.maturity + crop.ripeDays
        || !crop.harvest.includes(dateOf(when).month) || !able.some(a => crop.workers === 'all' || a.trade === crop.workers)) continue;
      const factor = harvestYear(sownAt + crop.maturity * DAY, map.seed) * scale;
      const yieldCount = Math.max(1, Math.floor((plant.tended ? crop.tended : crop.base)
        * (1 + (factor - 1) * crop.sensitivity / 100)));
      points += Math.min(Math.max(0, yieldCount - plant.picked), crop.capacity) * crop.hungerRelief;
      picked.add(plant);
    }
    return points;
  };
}

export function farmOutlook(state, plan = state.world.agriculture?.planning) {
  const { world, map, actors } = state, { minute } = world;
  const fields = placesOf(map, 'field'), able = actors.filter(a => !tooIll(a));
  const hands = able.filter(a => a.trade === 'harvest').length;
  const days = horizon(minute);
  // One day for deliberation, then one clearing shift per willing hand per workday.
  let completionDays = 1, remaining = plan.shifts;
  while (remaining > 0 && completionDays <= days) {
    if (!restDay(minute + ++completionDays * DAY)) remaining -= Math.min(plan.crew, able.length);
  }
  function trial(expand, scale, fishing) {
    const standing = fields.map(p => world.fields[p.id] ?? 0);
    const load = breadJobs.harvest.makes.grain;
    return farmTrial(state, { days, fishing, yield: scale, wood: expand ? plan.wood : 0,
      cutters: able.filter(a => a.trade === 'cut').length,
      pick: harvests(state, able, scale),
      reap(day, weather, room) {
        if (expand && day === completionDays + 1) standing.push(0);
        let shifts = weather.work ? hands * 4 : 0, taken = 0;
        for (let i = 0; i < standing.length; i++) {
          standing[i] = Math.min(FIELD_HOLDS, standing[i] + weather.grain * scale);
          const count = Math.min(shifts * HARVEST_LOADS, Math.floor(Math.min(standing[i], Math.max(0, room - taken)) / load));
          standing[i] -= count * load;
          shifts -= Math.ceil(count / HARVEST_LOADS);
          taken += count * load;
        }
        return taken;
      },
    });
  }
  function compare(scale, fishing) {
    const current = trial(false, scale, fishing), expanded = trial(true, scale, fishing);
    return { current, expanded, extraDays: expanded.minimum - current.minimum };
  }
  const normal = compare(1, 1), poor = compare(plan.yieldPercent / 100, plan.fishPercent / 100);
  const limitingFactor = !hands ? 'harvest workers' : poor.current.limit ?? (poor.extraDays > 0 ? 'land' : 'season or storage');
  const canPropose = roomForField(state, plan) && plan.months.includes(dateOf(minute).month)
    && poor.current.minimum < plan.targetDays && poor.extraDays > 0 && limitingFactor === 'land'
    && world.supplies.wood >= plan.wood;
  const summary = 'With poor yields, another field could change the lowest food balance by '
    + poor.extraDays.toFixed(1) + ' days over the next ' + days + ' days. The first constraint is ' + limitingFactor + '.';
  return { fields: fields.length, approvedThisYear: approvals(world), days, completionDays,
    normal, poor, limitingFactor, canPropose, summary };
}
