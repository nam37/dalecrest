// One-time operator command. Nothing runs on startup or during ordinary saves.
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { commodities } from './engine/commodities.mjs';
import { customFood } from './engine/custom-commodities.mjs';
import { dateOf } from './engine/calendar.mjs';

const earlyDawn = 9000;
const lastMill = 152095; // Hugh's last two measures on 14 November 1312.
const earlyNotice = 'Some fresh fish, game or cooked food spoiled in the hall’s stores overnight.';

// The first release did not record quantities. Its only known notice follows
// a catch of two, one pot of three and two meals, from an initially empty hall.
// Never assign a quantity to a notice just because its text is familiar.
function firstDawnLoss(events) {
  const relevant = events.filter(e => {
    if (Number(e.minute) >= earlyDawn) return false;
    if (e.kind === 'meal') return /cooked|pottage|fish|game|meat/i.test(e.description);
    const delta = e.outcome?.stockDelta;
    return delta && ['fish', 'game', 'meat', 'cooked'].some(id => delta[id]);
  });
  const [catchEvent, pot, alice, elena] = relevant;
  if (relevant.length !== 4 ||
      Number(catchEvent.minute) !== 8356 || catchEvent.outcome?.stockDelta?.fish !== 2 ||
      Number(pot.minute) !== 8402 || pot.outcome?.stockDelta?.fish !== -2 || pot.outcome.stockDelta.cooked !== 3 ||
      Number(alice.minute) !== 8482 || alice.description !== 'Alice Brook ate a cooked meal at the hall.' ||
      Number(elena.minute) !== 8614 || elena.description !== 'Elena Atwood ate a cooked meal at the hall.')
    throw new Error('Cannot verify the first unquantified spoilage against the early journal.');
  return pot.outcome.stockDelta.cooked - 2;
}

// Barley losses predate the journal fields. This reconstruction is specific to
// Dalecrest's first harvest. The initial 12 measures, the first dawn with
// storage loss and Grise's arrival are all part of that historical save.
export function barleyLedger(world, events) {
  const changes = [], months = {};
  const cat = events.find(e => e.outcome?.pet === 'pet-3' && e.outcome.came && e.description.includes('Grise'));
  if (Number(cat?.minute) !== 34920) throw new Error('Cannot verify the barn cat’s arrival.');
  for (const { minute, kind, description, outcome } of events) {
    if (Number(minute) > lastMill) continue;
    if (outcome?.rent?.grain) changes.push({ at: Number(minute), job: 'rent', delta: -outcome.rent.grain });
    if (kind !== 'work') continue;
    // Earlier releases wrote a sentence only. A structured movement wins.
    const delta = outcome?.stockDelta?.grain ??
      (description.endsWith('brought three measures of barley in from the fields.') ? 3 :
        description.endsWith('ground two measures of barley into three of flour.') ? -2 : 0);
    if (delta) changes.push({ at: Number(minute), job: outcome?.job === 'brewAle' ? 'ale' : delta > 0 ? 'harvest' : 'mill', delta });
  }
  for (let at = earlyDawn; at <= lastMill; at += 1440) changes.push({ at, job: 'lost' });
  changes.sort((a, b) => a.at - b.at || Number(b.job === 'lost') - Number(a.job === 'lost'));
  let stock = 12, fraction = 0, lost = 0, peak = stock, peakAt;
  for (const { at, job, delta } of changes) {
    const row = months[dateOf(at).monthName] ??= { opening: stock, harvest: 0, mill: 0, rent: 0, ale: 0, lost: 0 };
    if (job === 'lost') {
      // The cat arrived after the day's barn count.
      fraction += stock * 0.0033 * (at > Number(cat.minute) ? 0.85 : 1);
      const loss = Math.min(stock, Math.floor(fraction));
      fraction -= loss;
      stock -= loss;
      lost += loss;
      row.lost += loss;
    } else {
      stock += delta;
      row[job] += Math.abs(delta);
    }
    if (stock > peak) { peak = stock; peakAt = at; }
    if (stock < 0) throw new Error('Barley ledger goes below zero.');
    row.closing = stock;
  }
  if (stock !== 0 || lost !== 44 || !Number.isFinite(world.grainLoss) || Math.abs(fraction - world.grainLoss) > 1e-10)
    throw new Error('Barley ledger does not match the saved balance. Review before restoring.');
  return { months, lost, fraction, peak, peakAt, emptyAt: lastMill };
}

// Input is an ordered journal selection. Keep a separate total for unassigned
// larder losses. The old records did not identify a household to credit.
export function foodLosses(world, events) {
  const credited = {}, larders = {};
  let records = 0, lastLossId, inferredCooked = 0;
  for (const { id, minute, kind, description, outcome } of events) {
    if (kind !== 'village') continue;
    const tagged = ['spoiled', 'larderSpoiled'].filter(key => outcome && Object.hasOwn(outcome, key));
    if (!tagged.length && !/spoiled/i.test(description)) continue;
    if (!/^[1-9][0-9]*$/.test(id) || (lastLossId && BigInt(id) <= BigInt(lastLossId)) ||
        !Number.isSafeInteger(Number(minute)) || Number(minute) > world.minute)
      throw new Error('Unexpected spoilage event order or date at ' + id);
    lastLossId = String(id);
    records++;
    if (!tagged.length) {
      if (inferredCooked || Number(minute) !== earlyDawn || description !== earlyNotice || outcome != null)
        throw new Error('Review unquantified spoilage at event ' + id);
      inferredCooked = firstDawnLoss(events);
      credited.cooked = (credited.cooked ?? 0) + inferredCooked;
    }
    for (const key of tagged) {
      const loss = outcome[key];
      if (!loss || typeof loss !== 'object' || Array.isArray(loss) || !Object.keys(loss).length)
        throw new Error('Invalid ' + key + ' at event ' + id);
      for (const [item, n] of Object.entries(loss)) {
        const fresh = commodities[item]?.freshMinutes || customFood(world, item)?.freshMinutes;
        if ((item !== 'cooked' && !fresh) || !Number.isSafeInteger(world.supplies[item]) ||
            !Number.isSafeInteger(world.capacity[item]) || world.capacity[item] < 1 ||
            !Number.isSafeInteger(n) || n <= 0 || !Number.isSafeInteger((credited[item] ?? 0) + n))
          throw new Error('Unrecognised stock or invalid quantity for ' + item + ' at event ' + id);
        credited[item] = (credited[item] ?? 0) + n;
        if (key === 'larderSpoiled') larders[item] = (larders[item] ?? 0) + n;
      }
    }
  }
  const mill = events.find(e => String(e.id) === '47963' && Number(e.minute) === lastMill && e.outcome?.job === 'mill');
  if (mill || events.some(e => String(e.id) === '1415' && Number(e.minute) === earlyDawn && e.description === earlyNotice)) {
    if (!mill || inferredCooked !== 1) throw new Error('Dalecrest’s first harvest journal is incomplete.');
    credited.grain = barleyLedger(world, events).lost;
  }
  return { records, lastLossId, credited, larders, inferredCooked };
}

// Only Dalecrest's verified first harvest qualifies for the one-time barley
// delivery. Count both existing stock and the restored grain against the 640.
// Keep the amount fixed in the receipt, even after the mill draws it down.
export function recoveryReceipt(world, plan) {
  const remaining = { ...plan.credited }, receipt = { minute: world.minute, ...plan, remaining };
  if (remaining.grain) {
    const before = world.supplies.grain, target = 640;
    if (!Number.isSafeInteger(before) || before < 0 || !Number.isSafeInteger(world.capacity.grain) ||
        world.capacity.grain < target || before > world.capacity.grain)
      throw new Error('Check the barn before accepting the barley delivery.');
    const added = Math.max(0, target - before - remaining.grain);
    receipt.grainDelivery = { before, added, target };
    remaining.grain += added;
  }
  return receipt;
}

// A preview uses one read-only snapshot. A write shares the simulation's world
// lock and requires the last loss ID from the preview, so a new loss forces review.
// The permanent receipt survives an empty balance and prevents a second grant.
export async function recoverFood(db, applyThrough) {
  const apply = applyThrough !== undefined;
  await db.query(apply ? 'BEGIN' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    const { rows: [row] } = await db.query('SELECT state FROM dalecrest.world WHERE id=1' + (apply ? ' FOR UPDATE' : ''));
    if (!row) throw new Error('No saved village.');
    const world = row.state;
    if (Object.hasOwn(world, 'foodRecovery')) {
      await db.query('COMMIT');
      return { status: 'already applied', ...world.foodRecovery };
    }
    const { rows } = await db.query(`SELECT id, minute, kind, description, outcome FROM dalecrest.events
      WHERE (kind = 'village' AND (outcome ?| ARRAY['spoiled','larderSpoiled'] OR description ILIKE '%spoiled%'))
        OR (minute < $1 AND (kind = 'meal' OR outcome->'stockDelta' ?| ARRAY['fish','game','meat','cooked']))
        OR (minute <= $2 AND (outcome->'stockDelta' ? 'grain' OR outcome->'rent' ? 'grain'
          OR (kind = 'work' AND description LIKE '%barley%') OR (kind = 'life' AND outcome ? 'pet')))
      ORDER BY id`, [earlyDawn, lastMill]);
    const plan = foodLosses(world, rows);
    const receipt = recoveryReceipt(world, plan);
    if (apply) {
      if (!plan.records || String(applyThrough) !== plan.lastLossId)
        throw new Error('Losses changed or no food to restore. Run the preview again.');
      await db.query("UPDATE dalecrest.world SET state=jsonb_set(state,'{foodRecovery}',$1::jsonb) WHERE id=1", [receipt]);
    }
    await db.query('COMMIT');
    return { status: apply ? 'applied' : 'preview', ...receipt };
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}

async function main(args) {
  if (args.length && !(args.length === 2 && args[0] === '--apply' && /^[1-9][0-9]*$/.test(args[1])))
    throw new Error('Usage: node food-recovery.mjs [--apply LAST_LOSS_ID]');
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL for the village to inspect.');
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
  await db.connect();
  try {
    console.log(JSON.stringify(await recoverFood(db, args[1]), null, 2));
  } finally {
    await db.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main(process.argv.slice(2));
