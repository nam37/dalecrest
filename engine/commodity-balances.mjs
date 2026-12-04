import { COMMODITY_REPORT_DAYS, VILLAGE_DAY_MINUTES } from './commodities.mjs';

// Keep actual shelf counts for the reporting window. A missing count remains missing
// when an older executable advanced the clock.
export function openCommodityBalance(world) {
  const next = world.minute + 1;
  const day = Math.floor(next / VILLAGE_DAY_MINUTES);
  const days = world.commodityBalances ??= [];
  if (days.at(-1)?.day === day) return;
  while (days.length && days.at(-1).day >= day) days.pop();
  while (days.length && days[0].day <= day - COMMODITY_REPORT_DAYS) days.shift();
  days.push({ day, from: next, opening: { ...world.supplies } });
}

export function closeCommodityBalance(world) {
  if ((world.minute + 1) % VILLAGE_DAY_MINUTES === 0) world.commodityBalances.at(-1).closing = { ...world.supplies };
}
