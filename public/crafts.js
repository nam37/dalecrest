import { formatDate } from '../engine/calendar.mjs';
import { craftCommodities } from '../engine/commodities.mjs';

const stamp = at => formatDate(at, 'short');
const by = batches => [...new Set((batches ?? []).map(b => b.name))].join(' and ');

// Keep the names from the batch, even if a maker has since left Dalecrest.
export function householdCrafts(cottage) {
  const result = [], { blanket, jar } = cottage ?? {};
  if (blanket) {
    const spun = by(blanket.from), fleece = by(blanket.from?.flatMap(b => b.from ?? []));
    result.push({ title: 'Woollen blanket', piece: blanket, household: true, detail: [
      (fleece && 'Wool gathered by ' + fleece), (spun && 'Yarn spun by ' + spun),
      'Keeps the household warm at night',
    ].filter(Boolean).join(' · ') });
  }
  if (jar) result.push({ title: 'Larder jar', piece: jar, household: true, detail: jar.uses > 0
    ? 'Keeps fresh food an extra day · ' + jar.uses + (jar.uses === 1 ? ' filling left' : ' fillings left')
    : 'Cracked and due for replacement' });
  return result;
}

export function craftStock(world) {
  return Object.entries(craftCommodities).filter(([key]) => world.supplies?.[key] > 0).map(([key, item]) => {
    const maker = by(world.crafts?.lots?.[key]);
    return [item.name, world.supplies[key] + ' / ' + world.capacity[key] + (maker ? ' · ' + maker : '')];
  });
}

export function villageCrafts(world) {
  const list = [], { hives, shearing, bake, jug, candle } = world.crafts ?? {};
  if (hives) list.push({ title: 'Two orchard hives', piece: hives,
    detail: hives.last != null ? 'Last harvest ' + stamp(hives.last) : 'The bees keep their stores through winter' });
  if (shearing) list.push({ title: 'Shearing day', piece: shearing,
    detail: shearing.count + (shearing.count === 1 ? ' bundle' : ' bundles') + ' of fleece' });
  if (bake) list.push({ title: bake.feast + ' bread', piece: bake,
    detail: (bake.loaves === 1 ? 'One loaf' : bake.loaves + ' loaves') + ' sweetened with orchard honey' });
  if (candle) list.push({ title: 'Candlelight in the hall', piece: candle,
    detail: world.minute < candle.until ? 'Burning now' : 'Last lit ' + stamp(candle.at) });
  if (jug) list.push({ title: 'Alehouse jug', piece: jug, detail: jug.uses
    ? (jug.last != null ? 'Last passed round on ' + stamp(jug.last) : 'Ready for company') : 'Cracked at the handle' });
  for (const cottage of Object.values(world.cottages ?? {})) list.push(...householdCrafts(cottage));
  return list.sort((a, b) => b.piece.at - a.piece.at);
}
