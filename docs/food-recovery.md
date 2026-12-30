# Dalecrest food recovery and winter stores

## Local review

The proposed rules kept **at least 16.81 village days of ready food** in a one-year replay with 18 adults and 8 children. At the start of **1 November 1313**, the barn held **759 of 760 measures of barley**, the oven held **133 flour**, and ready supplies covered **18.45 days**. The residents added a field in April and a granary in July through the normal civic process.

The snapshot was taken on 30 December 2026 at 19:53 UTC, when Dalecrest was at 02:18 on 25 January 1313. This is an offline test. Nothing in the engine automatically grants food on update.

## What the refund buys

In the 14 complete days from 11 through 24 January, residents ate 484 portions, of which 269 were preserved and 215 cooked. That is **34.57 portions per village day**. The saved day/night clock runs for 960 minutes at 15 real seconds each and 480 minutes at 7.5 seconds each. One village day takes five real hours, or 4.8 village days per real day at uninterrupted speed.

| Scope | Approximate portions | Village days | Real days |
|---|---:|---:|---:|
| 625 cooked meals and 1 apple, available immediately | 626 | 18.1 | **3.77** |
| Also preserve the raw food and bake the recovered barley | 1,269 | 36.7 | **7.65** |
| Instead cook the raw food and bake the recovered barley | 1,391 | 40.2 | **8.38** |

These are alternative uses of the same refund, based on observed portions eaten with no new production. The preservation example assumes 122 fish make 244 preserved portions and 117 of the 118 meat portions make 234 more. One meat portion remains. Cooking all 240 raw portions can make 600 meals. The recovered 44 barley can become 66 flour and 165 loaves. These are ordinary recipe yields before wear, special recipes, work delays, fuel limits or serving preferences. A portion of one food can satisfy more hunger than a portion of another.

**The separate delivery adds 596 barley** on this save. It brings the empty barn to 640 after restoring 44. The additional barley alone can yield up to 2,235 ordinary loaves, over time. It is excluded from all three refund estimates. No general provisions or new merchant are introduced. The seasonal linen-for-salted-fish peddler is unchanged.

The Welfare panel measures how much hunger food can relieve at the current temperature. In that calculation, the snapshot held 0.47 ready days. Applying the refund raised the total to 22.50 ready days, including existing meals. The full plan also held a theoretical 98.36 days in unprepared ingredients at that same temperature. Raw food, grain and flour count only in the latter figure. The year minimum below starts after recovery.

## Where the barley went

The first season opened with 12 measures of barley and 7 of flour. The village began in August, partway through the growing season, with two fields. A third field opened in September. Two more opened after growth stopped.

| Village month | Opening barley | Gathered | Milled | Rent | Ale | Storage loss | Closing barley | Closing flour | Loaves delivered |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| August 1312 | 12 | 390 | 182 | 0 | 0 | 11 | 209 | 10 | 675 |
| September | 209 | 345 | 300 | 21 | 0 | 18 | 215 | 104 | 890 |
| October | 215 | 147 | 252 | 0 | 3 | 13 | 94 | 114 | 920 |
| November | 94 | 0 | 92 | 0 | 0 | 2 | 0 | 0 | 630 |
| December | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| January 1313 through the snapshot | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| **First season** | **12** | **882** | **826** | **21** | **3** | **44** | **0** | **0** | **3,115** |

The barn peaked at 242 raw measures on 9 September at 12:07. On 1 November 1312, 94 raw barley plus 114 flour were equivalent to 170 barley. The last two barley were milled on 14 November at 14:55. The last flour went into the oven on 22 November at 08:00 and the loaves reached the storehouse at 08:19. The major draw on the barn was bread production. There were too few productive field-days before winter to put aside a long reserve.

**Evidence.** The snapshot contains 256 spoilage notices through event 110334. The recorded quantities include 624 cooked portions. The first notice omitted quantities, but two fish became three cooked portions in the early recipe, and Alice and Elena ate one each before the loss. The remaining cooked portion brings the total to 625. The household for the one lost apple was never recorded, so the apple returns to the shared hall.

Barley losses did not generate journal events. The reconstruction in [food-recovery.mjs](../food-recovery.mjs) replays stock movements and the former dawn loss calculation starting at minute 9000. Grise's arrival reduces the loss rate after the count at minute 34920. It reproduces the saved fractional loss accumulator (0.66187) and reconciles the grain balance exactly. The 44 are reconstructed losses. Unharvested growth and weather damage are excluded.

## Operating rules

- Shared and household supplies no longer disappear at dawn or when a freshness date passes. Old batch dates remain useful for ordering and preservation choices. Historical events stay intact. Rain and the standing field limit can still affect crops before gathering.
- The improved growth table yields 1,102.5 measures per field across a full season before harvest-year and weather adjustments, up from 735. The limit rises from 30 to 45 standing measures. The long-run land check for newcomers scales with field productivity. The separate food, housing, timing and population checks still apply.
- A worker can gather 3 or 6 measures per shift. A standard mill shift processes up to 8 barley into 12 flour. A standard firing uses up to 8 flour and one wood for 20 loaves. Small loads still work. Wear, built upgrades, room for deliveries and the separate honey bread firing still apply.
- With fewer than two measures of barley the menu offers no new grinding requests and reserves no slot for an oven inspection. A baker can still inspect or use available flour. Existing requests can still be answered.
- Shelving never shrinks. At this population the racks grow from 72 to 548 preserved portions, enough for fourteen days at maximum cold demand. Cooked capacity grows from 16 to 35, enough for one day. Bread capacity stays at 52 on this save. The refund moves out of a finite reserve as room opens. The engine counts each portion once.
- The winter plan budgets bread for half of the 151 days from November through March, or 152 across a leap February. It allows 1,876.992 hunger points per day for the 18 adults and all 8 children at maximum chill. At 53 points per loaf and 3.75 loaves per barley, the barn target rounds up to **714 measures**. The rest of the diet comes from other village food. No future catches are guaranteed.
- A granary needs a recent grain count, at least 90% of the barn in use, capacity below the mixed-diet target and evidence of an actual harvest in the last seven village days. A stretched farm has higher priority. Projects still need support and labour. A winter delivery alone cannot justify building.
- Welfare shows the winter target and separates restored food from the one-time delivery. The receipt folds up once all items have moved into stores.

## What changed in the replay

Both runs use the same starting save, fitted decision policy and seed. The comparison already includes the recovered food and 44 barley, the larger shelves, the end of stored-food spoilage and the empty-barn menu changes. The full plan adds the grain delivery, 50% faster growth, larger field limits, larger shifts and mixed-diet storage planning. These two stages isolate the effect of adding the farm and delivery package to the recovery.

| Measure | Refund and shelf changes | Full plan |
|---|---:|---:|
| Lowest ready days measured every minute | 15.23 | **16.81** |
| Lowest ready days at dawn | 15.29 | 17.11 |
| Dawn observations of adults at hunger 85 or more | 1 | 0 |
| Missed child breakfasts | 0 | 0 |
| Minutes below one ready day | 0 | 0 |
| Barley on 1 April | 0 | 194 |
| Barley on 1 November | 639 | 759 |
| Flour on 1 November | 114 | 133 |
| Measures gathered | 2,064 | 2,184 |
| Successful harvest shifts | 688 | 490 |
| Barley at the end of the year | 212 | 495 |
| Ready days at the end | 20.28 | 20.21 |

The full-plan low was **13 January 1314 at 23:32** with 545 preserved portions, six cooked portions, food in larders and 577 barley in the barn. The lowest dawn was 10 December 1313. On 1 November the count at midnight and 06:00 was identical for barley and flour. Ready food fell from 18.45 to 18.19 days between those readings.

The clearest effect was keeping barley available for bread through the first winter and rebuilding a larger grain reserve with fewer harvest shifts. The full plan brought in 5.8% more barley with 28.8% fewer successful shifts. The barn was within one minimum load of capacity at 149 daily checks. An extra 50% of potential growth does not translate into 50% more gathered barley when the barn is full. Some ripe barley was still gathered after October. No new barley ripened then.

The full plan finished with **495 measures**. The barn started with 640 after recovery and received 2,184 from the fields. Millers used 2,220, the reeve collected 101, brewing took 5 and the turnip plots used 3 for seed. The replay recorded two measures for sowing on 1 July and one on 2 July. All 365 daily grain balances reconciled with zero unexplained movement.

### Daily stock samples

The following readings are at 02:18 on the village calendar. Ready days include household food, the shared stores and any remaining ready refund. They exclude ingredients.

| Date | Comparison barley | Full barley | Full flour | Full ready days |
|---|---:|---:|---:|---:|
| 1 February 1313 | 0 | 560 | 56 | 40.31 |
| 1 March 1313 | 0 | 388 | 114 | 32.29 |
| 1 April 1313 | 0 | 194 | 112 | 25.17 |
| 1 May 1313 | 7 | 262 | 112 | 20.83 |
| 1 June 1313 | 61 | 622 | 105 | 21.48 |
| 1 July 1313 | 325 | 638 | 114 | 21.34 |
| 1 August 1313 | 633 | 758 | 134 | 22.17 |
| 1 September 1313 | 628 | 760 | 133 | 21.76 |
| 1 October 1313 | 572 | 679 | 133 | 20.45 |
| 1 November 1313 | 639 | 759 | 133 | 18.45 |
| 1 December 1313 | 500 | 760 | 132 | 21.10 |
| 1 January 1314 | 350 | 655 | 125 | 20.65 |
| 25 January 1314 | 212 | 495 | 112 | 20.21 |

### Why the admin forecast can be lower

The admission forecast is deliberately conservative. It credits half the recent daily delivery average, applies wood only on workdays and prioritises heating. The snapshot recorded 223 bundles over 14 days with 12 working days. At 8.0 bundles per workday the short forecast reaches zero on 28 February. Changing only wood to the observed 18.6 bundles per working day gives a low of 6.2 days over 86 days. Welfare shows both cases once seven days of history exist. The second case is read-only and does not affect who can move in.

The detailed year follows actual simulated choices, stock and work each minute. It uses the local fitted policy with seed 977, no paid model calls, no immigration or changes in population, normal weather and normal civic decisions. Both runs follow 525,600 village minutes from 25 January 1313 at 02:18 to the same time in 1314. This tests a fixed population and one weather sequence. It cannot predict future votes, migration, individual hunger between dawns or a second poor harvest. The simulation did not measure how residents spent the time saved on harvesting.

## Review and operation

1. Keep the raw save and event history private. [The year runner](../tools/food-year.mjs) takes an offline JSON snapshot containing `world`, `map`, `actors` and the ordered recovery `ledger`. Run `node tools/food-year.mjs <snapshot.json>` to write a starting record, daily JSON lines and a final summary. It never connects to the database.
2. [The recovery command](../food-recovery.mjs) uses the database specified by `DATABASE_URL`. Running `node food-recovery.mjs` without arguments is a read-only preview. Verify the amounts, latest loss ID, existing barley and proposed top-up against the intended save. A later snapshot may differ.
3. An approved rollout would first install the new rules, take a fresh preview and then run `node food-recovery.mjs --apply <last-loss-id>` once. The command locks the saved world, checks the latest loss ID and stores a single receipt. A new loss aborts the write. Repeating an applied recovery returns the existing receipt. The next simulation minute fills the barn and begins moving the other food onto shelves while respecting work in progress.
4. Check **Village Welfare** for the receipt and barn count. The receipt persists when empty. Recovered food appears as a store movement and cannot masquerade as a harvest, a fishing catch or new production. Review historical notices in place.

Local verification used an isolated PostgreSQL database populated from the snapshot. It checked preview immutability, the exact amounts, the first post-recovery tick, repeated application and the welfare report. The automated tests also cover stale confirmation, concurrent attempts, shelf limits, work in progress, saved batches, small loads and empty fields.

All 688 project tests passed with PostgreSQL enabled and the client build succeeded. A second run of the full plan matched every daily record and the final totals. The local Welfare screen was checked at 1,366, 820, 390 and 320 pixels wide.
