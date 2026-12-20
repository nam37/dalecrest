# Stage 7E.4 · Did villagers improve their buildings?

**Yes. All 30 villages built a carpenter’s workshop, improved the millstones and converted at least one oven to a brick bakehouse within five days.** They took longer to pursue the advanced levels. Six villages reached all three advanced types. Two reached none. The earliest advanced project finished on day 107.

[Operator guide and replay commands](building-upgrades.md) · [Run and winter data](building-trials.csv) · [Earlier population study](population-study.md) · [Earlier data](population-results.csv)

## What residents chose

| Improvement | Villages completing it | Sites improved | First completion in each adopting village, by day of trial |
| --- | ---: | ---: | ---: |
| Improved millstones | 30 of 30 | 30 | 3–5 |
| Geared watermill | 15 of 30 | 15 | 163–987 |
| Brick bakehouse | 30 of 30 | 73 | 2–5 |
| Double-chamber oven | 22 of 30 | 26 | 107–970 |
| Carpenter’s workshop | 30 of 30 | 30 | 2–5 |
| Master joinery | 16 of 30 | 16 | 112–970 |

Residents raised **190 proposals**. The moot postponed 24 decisions and eventually approved all 190 projects. Residents finished all of them, using 2,257 bundles of timber. Each village had 4–8 proposers, 10–33 builders over the course of the trial and 5–9 completions. A site can appear in two rows as it progresses.

In the 20-adult poor-harvest-first trial, Maud proposed converting an oven, Bartholomew asked for a workshop and Hugh proposed millstones. On day one, the moot approved the workshop and postponed the mill. Residents finished the workshop on day two. On day three the mill passed with 20 supporters and Mabel won approval for the second oven. By day four both ovens and the mill had been improved.

**How voluntary was it?** The simulation supplied opportunities only. No operator selected a job, cast a ballot or gave away timber. The [local voting rule](../engine/civic.mjs) tends to support a motion when a voter has no conflicting priority or recorded objection. No opposing votes appeared on upgrade motions in these trials. Residents also needed the right trade and an eligible site. A building kept in good repair might never qualify for a higher level. An unbuilt level alone tells us little about preference. The live decision service could behave differently.

## Survival compared with the earlier runs

The first three result columns show ending adults, including children who came of age. Deaths, departures and hunger are totals across three histories per starting size. Only the **Earlier deaths** column uses the previous study. All other outcomes use the new sample plan.

| Starting adults | Normal | Poor harvest first | Bad fishing first | Earlier deaths | Deaths with upgrades | Adult departures | Hungry adult mornings | Missed child breakfasts |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 12 | 14 | 14 | 14 | 14 | 0 | 0 | 0 | 0 |
| 13 | 15 | 15 | 15 | 0 | 0 | 0 | 0 | 0 |
| 14 | 16 | 16 | 16 | 13 | 0 | 0 | 0 | 0 |
| 15 | 17 | 17 | 17 | 16 | 0 | 0 | 0 | 0 |
| 16 | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 0 |
| 18 | 20 | 20 | 20 | 0 | 0 | 0 | 0 | 0 |
| 20 | 22 | 22 | 22 | 0 | 0 | 0 | 0 | 0 |
| 30 | 32 | 32 | 32 | 0 | 0 | 0 | 0 | 0 |
| 40 | 42 | 33 | 39 | 12 | 10 | 2 | 1226 | 281 |
| 50 | 28 | 31 | 0 | 84 | 88 | 8 | 1843 | 356 |

- **12 through 30 adults.** All 24 runs at the eight tested sizes kept every starting resident and recorded no hungry adult mornings or missed child breakfasts. The smallest group passing that check across three histories moved from 16 to 12 adults. Twelve was the smallest tested and retained six couples with nine children. By July 1316 it had 14 adults and 14–16 children, so demand was still growing.
- **40 adults.** Deaths fell from 12 to 10, but hungry adult mornings rose from 404 to 1,226. The fishing-first village lost an adult and two more left. It had previously kept everyone.
- **50 adults.** The normal run still had 24 deaths, even with all three advanced building types completed by the end. The harvest-first run improved from 37 to 20 deaths. The fishing-first run went from 23 to 44 deaths. One child came of age, bringing the total number of adults over that trial to 51. Of those, 44 died and seven left. The last resident died on April 13, 1314, before the combined shock year. No children remained on the roster.

Across all runs, adult deaths went from 139 to 98. The three previously failed smaller villages account for 43 fewer deaths, while the two largest sizes together had two more. The number of adult departures fell from 13 to 10. Children lost from household rosters fell from 62 to 12 and are counted separately from adult deaths. These totals cover different amounts of time because empty villages stop early.

## What still limited survival?

Every one of **32,070 daily checks** found a usable mill and at least one usable oven. Previously, the normal 50-adult village had lost its entire bread production chain by November. In the new runs, the equipment stayed available even in villages that went hungry.

The earlier study recorded 121 dawns with zero ready food. On 61 of those days the village finished with enough flour for a batch. The new runs recorded 153 such dawns. On none of those days did the village finish with enough flour. On **149 of 153** it also lacked enough grain to mill a batch. These figures compare dawn food with later stock readings on the same day. They cannot tell us exactly what was on the shelf at breakfast.

For the next trial I would offer residents ways to raise and store more grain, then compare those options separately at 40 and 50 adults. I would track grain entering stores, how much goes to other uses and how many milling shifts lack grain. More oven capacity alone looks unlikely to feed those villages.

## Method and limits

We reran the [population study protocol](population-study.md#experiment) with the [sample plan](building-upgrades.md) open. Each size started with nine children, mortality enabled, immigration closed and the same voluntary farming settings. The normal history and poor-harvest-first history use seed 0. The bad-fishing-first history uses seed 1. In the two stress histories the shocks switch on April 1 and combine in year three, followed by a normal spring. The runs span July 1, 1313 to July 1, 1316 or the loss of the last adult. There were 29 full runs, one early stop and 88 observed winters.

The summary tool checks population accounting, calendar and shocks, evidence of a proposal and majority agreement before completion, prior level, timber cost and builder participation. Full rows include the winter subsets. Use only full rows for totals.

One map and one run per size and history give examples of what can happen. Adding decisions also changes the sequence of later actions. The runs cannot isolate the benefit of a single level, establish a minimum sustainable population over generations or give odds for a live village. No live settings changed.
