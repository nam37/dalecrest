# Stage 7F · Can a walk lead to salt?

**Explorers found brine in 11 of 12 winter villages within 90 days.** With Exploration switched off, none of the matched villages found it. Both sides assumed residents continued passing up deliberate salt scouting, as they had in the live village. Just one explorer found the spring in the first 30 days. Two villages eventually uncovered rock salt. None opened a mine in the 90-day comparison.

[Results for each run](exploration-trials.csv) · [Trial runner](../tools/exploration-trials.mjs) · [Exploration rules](../engine/exploration.mjs) · [Saltworks](saltworks.md) · [Roadmap](roadmap.md#7f-exploration)

## What the residents chose

On 13 February 1313, day 23 of winter run 4, Amice could play the pipe or explore the Lower fell. She had been hunting recently. The option mentioned game trails. She chose the walk at 10:06, reached the fell at 11:05 and noticed a white crust at 11:44, her 40th minute there. The walk, the discovery and her memory all belong to the same decision. She later explored the riverbank and the coppice.

In winter run 1, Henry Greenway chose a walk over whittling on day 52. He found the spring and proposed a boiling house five days later. On day 84 the moot approved it with nine in favour, four against and two abstentions. Builders finished on day 86. Edith Vale found rock salt on day 87. The mine still needed a separate decision.

## What happened over 90 days?

The same 12 January pairs ran through 21 April, before the first ripe bilberries. Each longer run reproduced its original 30-day walk and search counts. The day of discovery ranged from 23 to 89, with a median of 61 among the 11 finds. The longest string of misses was in run 7, where 22 searches turned up nothing.

| Run | Who found the spring | Day found | Searches | First boiling house proposal | House finished | Seam found |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 4 | Amice Greenway | 23 | 1 | 32 | — | — |
| 9 | Giles Underhill | 38 | 13 | 41 | — | — |
| 1 | Henry Greenway | 52 | 7 | 57 | 86 | 87 |
| 0 | Alice Brook | 61 | 11 | 73 | — | — |
| 5 | Stephen Thorne | 61 | 14 | 65 | — | — |
| 11 | Elena Atwood | 61 | 11 | 70 | — | — |
| 8 | Giles Underhill | 65 | 11 | 65 | — | — |
| 6 | Mabel Ash | 69 | 11 | 73 | 77 | 79 |
| 2 | Bartholomew Shepherd | 86 | 11 | — | — | — |
| 3 | Henry Greenway | 87 | 15 | — | — | — |
| 10 | Bartholomew Shepherd | 89 | 15 | 90 | — | — |
| 7 | — | — | 22 | — | — | — |

Nine villages proposed a boiling house. The moot postponed 17 votes for lack of a majority across the runs. Amice proposed the house eight times in her village, with five postponements and one rejection. In Mabel’s village the moot approved the house on day 76. Hugh Fen found the seam on day 79 and proposed a timber-supported mine the next day. Three first discoveries came in the last five days, leaving little time for a vote.

Across the 12 villages, residents completed 633 walks, including 226 on the riverbank, 184 at the coppice and 223 on the fell. Only 142 fell visits qualified for a search. Of those, 131 missed. The traces link all 11 discoveries to the original choice, arrival and completed outing. Five of those finds came on a return visit to the fell. Between six and 13 residents per village went exploring on more than one day.

The 90-day comparison recorded 41 hungry adult mornings with Exploration off and 56 with it on. No child missed breakfast. Broken promises fell from 477 to 445. Average stamina went from 82.63 to 82.38 and morale from 66.68 to 66.63. The rise in hungry mornings is worth watching alongside the live food reserve.

## Matched 30-day trials

Each comparison below has 12 pairs. Both sides of a pair began with the same save and random streams. Exploration was the only switch changed within a pair. These are offline simulations, and each row describes a separate set of villages.

| Decisions and starting season | Found brine with Exploration off | Found brine with Exploration on | First finders with Exploration on |
| --- | ---: | ---: | --- |
| Stand-in, January | 0/12 | 1/12 | 1 explorer |
| Stand-in, July | 12/12 | 12/12 | 2 explorers, 10 berry pickers |
| Local rules, January | 12/12 | 12/12 | 12 scouts |
| Local rules, July | 12/12 | 12/12 | 5 scouts, 7 berry pickers |

The stand-in tested what would happen if residents continued to pass over deliberate scouting. The live village had done so on all 2,147 occasions when that choice appeared from 7 December 1312 through 19 January 1313. The test left scouting on the menu and gave it zero selection weight in **both** arms. Nobody can pick bilberries in January. In July the berries are ripe, and all 24 stand-in villages found brine on day 2 or 3. Thomas Pike and Nicholas Stiles made the two summer discoveries while exploring.

The ordinary local rules strongly favour scouting. In the January runs the median discovery was day 4 either way. In July all local villages found brine on day 1. All 48 local villages opened a mine within 30 days. None of the 48 stand-in villages finished a boiling house in that time. The choice model makes a substantial difference to both discovery and follow-through.

### Did the interest last?

| Stand-in, Exploration on | January | July |
| --- | ---: | ---: |
| Decisions where a walk was feasible | 21,564 | 31,859 |
| Menus showing the walk | 3,876 | 5,351 |
| Walks chosen | 217 | 350 |
| Arrivals | 217 | 350 |
| Completed visits | 216 | 350 |
| Visits to the Lower fell | 76 | 122 |
| Qualifying searches on those visits | 65 | 6 |
| Completed walks linked to a neighbour’s introduction | 10 | 18 |
| Residents who completed a walk per village | 4–12 | 10–15 |
| Residents who went again on another day per village | 2–9 | 3–10 |

Every stand-in village with Exploration enabled had repeat walkers. A completed visit can earn interest and morale even when someone else already found the spring or the trip did not qualify for a search. A resident who turns back earns neither credit nor a search.

### Village life

Totals are across 12 villages per column. Stamina and morale are the means of each run’s hourly adult averages, on a 100-point scale.

| Stand-in measure | January off | January on | July off | July on |
| --- | ---: | ---: | ---: | ---: |
| Hungry adult mornings | 18 | 24 | 1 | 1 |
| Missed child breakfasts | 0 | 0 | 0 | 0 |
| Broken promises | 212 | 190 | 29 | 20 |
| Mean stamina | 82.01 | 81.59 | 82.85 | 82.48 |
| Mean morale | 66.29 | 66.23 | 67.68 | 67.70 |
| Fresh choices | 110,385 | 110,549 | 142,993 | 141,082 |
| Estimated tokens, millions | 190.24 | 191.19 | 254.62 | 250.27 |

The winter difference was half an additional hungry adult morning per village over 30 days. Adult headcounts stayed level in every pair. Average stamina was slightly lower with walking and average morale changed by less than a tenth of a point. These small differences do not establish a broader effect on welfare. The stand-in answers immediately, so the runs cannot measure live decision waits. Token figures estimate request volume. No model calls were made.

## How to repeat the comparison

Use a private village save containing the world, map and residents, including their memories, with Happenings and Interests enabled and the spring still undiscovered. The winter snapshot was taken at 12:21 on 21 January 1313 with 18 adults. The summer save was a separate projection to 07:51 on 1 July 1313 with 24 adults. Both maps have seed 26111. The July save predates Saltworks, so the runner gives it the same open sample plan as January. Immigration is disabled in all arms. No resident is assigned to go exploring.

```sh
node tools/exploration-trials.mjs january.json 12 30 standin
node tools/exploration-trials.mjs july.json 12 30 standin
node tools/exploration-trials.mjs january.json 12 30 local
node tools/exploration-trials.mjs july.json 12 30 local
node tools/exploration-trials.mjs january.json 12 90 standin
```

Each command prints CSV. The optional fifth argument picks the first variant, numbered from zero. A sixth argument names a new JSON Lines file for tracing particular walks and decisions. Event times are village times. Day 1 is the first 24 hours after the snapshot. Blank milestone fields mean that event did not happen during the run.

To follow Henry’s proposal, run `node tools/exploration-trials.mjs january.json 1 90 standin 1 henry.jsonl`. Match the walk records by decision ID. Proposal and resolution records in the trace show what the villagers did after the find. The snapshot and full traces stay local. The CSV contains the aggregate counts and the first finder in each run.

The [stand-in](../tools/interest.mjs) uses recorded rates for activity categories and picks uniformly among the available pastimes once it chooses that category. It can test whether an opportunity is reachable and what follows. It cannot tell how persuasive a particular story or option will be to a live resident. The local comparison uses the game’s own scoring rules with all ordinary scouting choices available.

The published brine chance stayed at 12%. The existing salt rule uses the map seed, search number and village day to resolve a search. Two villages reaching the same numbered search on the same date get the same answer. Repeated runs on this landscape are correlated, so their success fractions should not be read as odds for the live village.
