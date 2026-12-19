import { dateOf } from './calendar.mjs';
import { catalogFor, progress, skillsOn } from './skills.mjs';
import { catalogSource, customFood, customFoods } from './custom-commodities.mjs';
import { nextFreshExpiry } from './fresh-food.mjs';
import { harvestYear } from './stores.mjs';
import { commodityJobs } from './commodities.mjs';

const DAY = 1440;
export function defaultAgriculture() {
  return { enabled: false, planning: { months: [3,4,5,6,7,8,9], targetDays: 3, maxFields: 8,
    annualLimit: 1, shifts: 16, crew: 4, wood: 0, yieldPercent: 50, fishPercent: 50 },
    sharedGarden: true, plots: 3, crew: 2, clearMinutes: 60, clearWood: 1,
    crops: [{ slug: 'turnips', name: 'Turnips', site: 'kitchen-garden', workers: 'harvest',
      sow: [7,8], harvest: [9,10,11], maturity: 55, ripeDays: 45, rotationDays: 30, seedGrain: 1,
      minutes: 45, base: 12, tended: 24, sensitivity: 100, capacity: 64, shelfDays: 120,
      hungerRelief: 40, reserve: 16, releaseMonth: 1, urgentHunger:85, releaseHours:48,
      preserve: false, cottages:false, skill: '', tool: '' }] };
}

function check(ok, message) {
  if (!ok) throw Object.assign(new Error(message), { status: 400 });
}
function bounds(obj, ranges, other) {
  check(obj && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).every(k => Object.hasOwn(ranges,k) || other.includes(k)), 'Unexpected agriculture setting.');
  for (const [k,[min,max]] of Object.entries(ranges))
    check(Number.isInteger(obj[k]) && obj[k] >= min && obj[k] <= max, k + ' must be between ' + min + ' and ' + max + '.');
}
function months(list, empty = false) {
  check(Array.isArray(list) && (empty || list.length) && new Set(list).size === list.length &&
    list.every(m => Number.isInteger(m) && m >= 1 && m <= 12), 'Select distinct calendar months.');
}
const foodId = c => 'custom-' + c.slug;
export function checkFarmSkills(config, catalog) {
  for (const c of config?.crops ?? []) for (const key of ['skill','tool']) {
    if (c[key] === '') continue;
    check(typeof c[key] === 'string' && c[key].split('/').length === 2, 'Choose a valid ' + key + '.');
    const [id, node] = c[key].split('/');
    const entry = catalog.get(id)?.nodes.find(n => n.id === node);
    check(entry && (key !== 'tool' || entry.benefit?.kind === 'tool'), c.name + ' requires a published ' + key + '.');
  }
}
export function validateAgriculture(config, {world,map,actors = []}) {
  bounds(config,{plots:[0,12],crew:[1,12],clearMinutes:[10,180],clearWood:[0,10]},
    ['enabled','planning','sharedGarden','crops']);
  check(typeof config.enabled === 'boolean' && typeof config.sharedGarden === 'boolean','Choose whether to enable farming and shared work.');
  bounds(config.planning,{targetDays:[0,365],maxFields:[0,32],annualLimit:[0,12],shifts:[1,365],
    crew:[1,20],wood:[0,100],yieldPercent:[0,100],fishPercent:[0,100]},['months']);
  months(config.planning.months,true);
  check(Array.isArray(config.crops) && config.crops.length <= 12,'Use up to twelve crops.');
  const catalog = catalogFor(world), ids = new Set(), known = new Set(customFoods(world).map(f => f.id));
  for (const c of config.crops) {
    bounds(c,{maturity:[1,365],ripeDays:[1,365],rotationDays:[0,730],seedGrain:[0,10],minutes:[10,180],
      urgentHunger:[1,85],releaseHours:[0,168],
      base:[1,128],tended:[1,128],sensitivity:[0,100],capacity:[1,256],shelfDays:[1,365],hungerRelief:[15,55],
      reserve:[0,256],releaseMonth:[1,12]},['slug','name','site','workers','sow','harvest','preserve','cottages','skill','tool']);
    check(c.cottages === undefined || typeof c.cottages === 'boolean','Choose whether to allow cottage collection.');
    check(typeof c.slug === 'string' && /^[a-z][a-z0-9-]{1,30}$/.test(c.slug) &&
      typeof c.name === 'string' && /^\p{L}[\p{L} -]{1,47}$/u.test(c.name),'Enter a short crop ID and name.');
    const id = foodId(c), prior = customFood(world,id);
    check(!ids.has(id) && (prior ? prior.agriculture : !Object.hasOwn(world.supplies,id)), 'Crop ID already used: ' + c.slug);
    ids.add(id);
    known.add(id);
    const committed = actors.reduce((sum,{action}) => {
      if (action?.carrying) return sum + (action.carrying[id] ?? 0);
      return sum + (action?.catalogTask === 'reapPlot' && action.commodity === id && action.remaining > 0
        ? action.farm.quantity : 0);
    },0);
    check(c.tended >= c.base && c.reserve <= c.capacity && c.capacity >= (world.supplies[id] ?? 0) + committed &&
      typeof c.preserve === 'boolean' && (!c.preserve || c.capacity >= 2), 'Check yield, storage and reserves for ' + c.name + '.');
    check(['all','harvest'].includes(c.workers) && typeof c.site === 'string' &&
      ['garden','pasture','orchard'].includes(catalogSource(map,c.site)?.kind),'Choose an eligible worker pool and reachable growing site.');
    months(c.sow);
    months(c.harvest);
    // Check one Julian leap cycle, including plantings whose harvest is in the following year.
    let possible = false;
    for (let d=0; d<1461 && !possible; d++) {
      if (c.sow.includes(dateOf(d*DAY).month)) possible = canRipen(c,d*DAY);
    }
    check(possible,c.name + ' cannot ripen during the selected harvest months. Check sowing and maturity.');
  }
  check(known.size <= 24,'The seasonal food catalog is full.');
  checkFarmSkills(config,catalog);
  for (const spec of catalog.values()) for (const n of spec.nodes) {
    for (const [id,qty] of Object.entries(n.benefit?.inputs ?? {})) if (customFood(world,id)?.agriculture) {
      const crop = config.crops.find(c => foodId(c) === id);
      check(crop && crop.capacity >= Math.max(qty + (n.benefit.policy?.keep ?? 0),n.benefit.policy?.surplus ?? 0),
        'Update the recipe for ' + n.name + ' before changing this crop.');
    }
  }
  return config;
}

// Keep disabled definitions and their stock. A published revision never rewrites a planting.
export function applyAgriculture(state, config) {
  const {world} = state;
  world.agriculture = structuredClone(validateAgriculture(config,state));
  delete world.fieldEstimate;
  for (const f of customFoods(world)) if (f.agriculture) f.active = false;
  for (const c of config.crops) {
    const id = foodId(c);
    (world.customCommodities ??= {})[id] = { id, name:c.name, site:c.site, agriculture:true,
      capacity:c.capacity, freshMinutes:c.shelfDays*DAY, shelfDays:c.shelfDays, hungerRelief:c.hungerRelief,
      preserve:c.preserve, cottages:!!c.cottages, harvestMonths:c.harvest, storage:'hall', unit:'portions', active:config.enabled,
      introducedAt:customFood(world,id)?.introducedAt ?? world.minute };
    world.capacity[id] = c.capacity;
    world.supplies[id] ??= 0;
  }
}

// Reserve against routine consumption only. The release is tied to a harvest, not an annual
// reset that could lock up leftovers again. Urgent meals and near-expiry batches take priority.
export function cropReserve(world,id,hunger = 0) {
  const hold = world.cropHolds?.[id];
  if (!hold || !world.agriculture?.enabled || hunger >= (hold.urgentHunger ?? 85) || world.minute >= hold.until ||
      nextFreshExpiry(world,id) <= world.minute + (hold.releaseHours ?? 48)*60) return 0;
  return Math.min(world.supplies[id],hold.portions);
}
function holdHarvest(world,c) {
  const id = foodId(c);
  let day = Math.floor(world.minute / DAY);
  while (dateOf(day * DAY).month !== c.releaseMonth) day++;
  (world.cropHolds ??= {})[id] = { until:day*DAY, portions:c.reserve, urgentHunger:c.urgentHunger, releaseHours:c.releaseHours };
}

function finishSeason(plot, minute) {
  const {crop} = plot.planting;
  (plot.restUntil ??= {})[crop.slug] = minute + crop.rotationDays*DAY;
  delete plot.planting;
}
export function dawnPlots(world,emit) {
  for (const plot of Object.values(world.farmPlots ?? {})) {
    const p = plot.planting;
    if (p && world.minute >= p.sownAt + (p.crop.maturity+p.crop.ripeDays)*DAY) {
      emit('work',p.crop.name + ' went to seed before the plot was fully harvested.',[],
        {job:'lostPlot',site:plot.site,commodity:foodId(p.crop),status:'lost'});
      finishSeason(plot,world.minute);
    }
  }
}

function qualified(actor,world,c) {
  if (c.tool && !(world.skillTools?.[c.tool]?.uses > 0)) return false;
  if (!c.skill) return true;
  const [id,node] = c.skill.split('/');
  const tree = catalogFor(world).get(id);
  return skillsOn(world) && tree && progress(actor,tree).earned.has(node);
}
const eligible = (actor,c) => c.workers === 'all' || actor.trade === 'harvest';
const plotId = (site,i) => site + ':' + i;

function canRipen(c,minute) {
  const first = minute + c.maturity*DAY;
  for (let d=0; d<c.ripeDays;) {
    const date = dateOf(first+d*DAY);
    if (c.harvest.includes(date.month)) return true;
    d += Math.max(1,29-date.day);
  }
  return false;
}
function yieldOf(p,state) {
  const c = p.crop, mature = p.sownAt+c.maturity*DAY;
  const factor = harvestYear(mature,state.map.seed) * (state.cropYieldFactor ?? 1);
  return Math.max(1,Math.floor((p.tended ? c.tended : c.base)*(1+(factor-1)*c.sensitivity/100)));
}
export function offerPlots(actor,state,offer,weary,daylight) {
  const {world,map,actors} = state, config = world.agriculture;
  if (!daylight || !config || actor.child) return;
  const {minute} = world, {month} = dateOf(minute);
  const busy = new Set(), crews = new Map(), tools = new Set(), free = {...world.supplies}, inbound = {};
  for (const other of actors) {
    const a = other.action;
    if (!a || other === actor) continue;
    if (a.carrying) {
      for (const [id,n] of Object.entries(a.carrying)) inbound[id] = (inbound[id] ?? 0)+n;
      continue;
    }
    if (!(a.remaining > 0)) continue;
    if (a.farm) {
      busy.add(a.farm.key);
      crews.set(a.target,(crews.get(a.target) ?? 0)+1);
      if (a.catalogTask === 'sowPlot') tools.add(a.farm.crop.tool);
      if (a.catalogTask === 'reapPlot') inbound[a.commodity] = (inbound[a.commodity] ?? 0)+a.farm.quantity;
    }
    if (a.benefit?.tool) tools.add(a.benefit.tool);
    const takes = a.farm?.spec.takes ?? a.benefit?.inputs ?? commodityJobs[a.job]?.takes;
    for (const [id,n] of Object.entries(takes ?? {})) free[id] -= n*(a.batches ?? 1);
  }
  const proposed = new Set();
  function suggest(task,key,c,label,result,score,takes={},quantity=0) {
    const id = foodId(c), group = task + ':' + (task === 'clearPlot' ? c.site : id);
    if (proposed.has(group) || busy.has(key) || (crews.get(c.site) ?? 0) >= config.crew ||
        Object.entries(takes).some(([item,n])=>free[item]<n)) return;
    proposed.add(group);
    const spec = { label, result, duration:task === 'clearPlot' ? config.clearMinutes : c.minutes,
      takes, makes:quantity ? {[id]:quantity} : {}, ...(quantity && {delivery:'hall',foodSource:'produce'}) };
    offer('gatherWild',c.site,score-weary,'This plot could help feed the village.',{
      seasonalFood:true, commodity:id, catalogTask:task, farm:{ key, crop:c, spec, quantity, revision:world.agricultureRevision ?? 0 } });
  }
  for (const [key,plot] of Object.entries(world.farmPlots ?? {})) {
    const p = plot.planting;
    if (!p || !eligible(actor,p.crop) || busy.has(key)) continue;
    const c = p.crop, id = foodId(c), age = (minute-p.sownAt)/DAY;
    if (!p.tended && age >= Math.min(7,c.maturity/3) && age < c.maturity)
      suggest('tendPlot',key,c,'Tending '+c.name,'weeded and watered the '+c.name,65);
    if (age < c.maturity || age >= c.maturity+c.ripeDays || !c.harvest.includes(month)) continue;
    const n = Math.min(yieldOf(p,state)-p.picked,world.capacity[id]-world.supplies[id]-(inbound[id] ?? 0));
    if (n>0) suggest('reapPlot',key,c,'Harvesting '+c.name,'harvested '+n+' portions of '+c.name,78,{},n);
  }
  if (!config.enabled) return;
  for (const c of config.crops) {
    if (!eligible(actor,c) || !c.sow.includes(month) || !qualified(actor,world,c) ||
        (c.tool && tools.has(c.tool)) || free.grain<c.seedGrain || !canRipen(c,minute) || !catalogSource(map,c.site)) continue;
    for (let i=0; i<config.plots; i++) {
      const key = plotId(c.site,i), plot = world.farmPlots?.[key];
      if (busy.has(key) || plot?.planting || plot?.restUntil?.[c.slug]>minute) continue;
      if (!plot) suggest('clearPlot',key,c,'Clearing a growing plot for '+c.name,'cleared a new growing plot',56,
        config.clearWood ? {wood:config.clearWood} : {});
      else suggest('sowPlot',key,c,'Sowing '+c.name,'sowed '+c.name,67,c.seedGrain ? {grain:c.seedGrain} : {});
    }
  }
}

export function plotObstacle(actor,state) {
  const {world,map} = state, {farm,target,catalogTask:task} = actor.action;
  const plot = world.farmPlots?.[farm.key], p = plot?.planting, c = farm.crop;
  const month = dateOf(world.minute).month;
  if (!catalogSource(map,target)) return 'the plot was unreachable';
  if (task === 'clearPlot' && !plot) return null;
  if (task === 'sowPlot' && plot && !p && c.sow.includes(month) && qualified(actor,world,c)) return null;
  if (p && p.crop.slug === c.slug) {
    const age = (world.minute-p.sownAt)/DAY;
    if (task === 'tendPlot' && !p.tended && age < c.maturity) return null;
    if (task === 'reapPlot' && age >= c.maturity && age < c.maturity+c.ripeDays &&
        c.harvest.includes(month) && p.picked+farm.quantity <= yieldOf(p,state)) return null;
  }
  return 'the plot was no longer ready';
}

export function finishPlot(state,{farm,catalogTask:task,target}) {
  const {world} = state;
  const plots = world.farmPlots ??= {}, plot = plots[farm.key], {crop,revision} = farm;
  if (task === 'clearPlot') plots[farm.key] = {site:target,index:Number(farm.key.split(':').at(-1))};
  if (task === 'sowPlot') {
    if (crop.tool) world.skillTools[crop.tool].uses--;
    plot.planting = {crop,revision,sownAt:world.minute,picked:0,tended:false};
  }
  if (task === 'tendPlot') plot.planting.tended = true;
  if (task === 'reapPlot') {
    holdHarvest(world,crop);
    plot.planting.picked += farm.quantity;
    if (plot.planting.picked >= yieldOf(plot.planting,state)) finishSeason(plot,world.minute);
  }
}
