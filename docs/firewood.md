# Firewood and time of their own

A resident who finishes cutting keeps the whole load. The stack under cover is useful for planning. Any overflow stays available beside it. Loading an older village gives it the new stocking rules and **no free bundles**.

## How the village prepares

- **One fire per occupied home.** People sharing a roof share a fire. A mild day costs nothing, a hard frost costs one bundle, and fractions carry over. Lodgings use the common pile. Each cottage uses only its own fuel until someone brings it more.
- **A winter goal.** Allow one bundle per occupied hearth each severe day, plus one for cooking per four people rounded up. At 13 hearths and 26 people that is 20 bundles a day. A week takes 140, but at least 49 must be common wood for cooking. Only the first seven bundles in each cottage count toward that week. Putting nine in one home cannot make up for an empty pile next door.
- **A seasonal tally.** In September the goal is four days. From October through March it is seven. Outside those months the aim is four heating days or two warm days. The village adds one day just before a rest day. The common cutting target subtracts usable cottage stocks, adds one dry shift of slack during stocking season and keeps a minimum of three dry loads. Covered space starts at 64 bundles and grows with hearths and the cooking allowance. Neither the target nor the roof limits a finished load.
- **A choice of work.** The tally is renewed at dawn and when residents handle the pile. A woodworker can act on a more recent personal count. Cutting takes 78 minutes and yields six bundles in open weather, four in light snow and two in deep snow. Work already in progress counts toward the target. In deep snow residents defer less urgent stocking. The usual daylight, illness, feast and Sunday rules still apply.
- **Help when needed.** When the pile is low or no healthy specialist is available, other trades can help. A woodworker who has counted a shortage can ask a nearby neighbour. Woodworkers who see an overflow can propose roofing another day's reserve through the moot. Approval costs four bundles and eight shifts, and the coppice stays open during construction.
- **The last few bundles.** Households normally leave two cooking days in the common pile. During heating or stocking season a home below two bundles can draw on that margin. People who live alone, are ill or are at least 60 can ask earlier, below four bundles. Requests come one bundle earlier before a rest day. Neighbours may carry up to three bundles to the door. One trip is reserved per home and any spare wood returns to the pile. Children can still bring kindling.

The read-only [Village Welfare](admin-control-panel.md#village-welfare) report distinguishes current cold hearths, thin piles and a severe-weather stress test. The latter assumes no new cutting and timely distribution. The seven-morning heating estimate uses the weather, existing private stocks and fractions owed. Its cooking figure is a planning allowance. Building and crafts can draw additional wood.

For the food outlook, a cottage's existing bundles offset only its own heating. The common pile meets any further heating need, including the fuel residents would have to carry home. The cautious projection credits half of actual wood deliveries per working day, including quiet working days. It skips closed days once. A second scenario credits the observed rate. Neither forecast guarantees timely deliveries.

## Full-year comparison

Three paired simulations began **25 January 1313 at 10:09** and ended at the same time on **25 January 1314**. Each side ran 525,600 minutes with the same saved 18 adults, eight children, weather seed 26111, food recovery and fitted offline policy. No live changes, further aid or model calls were involved. There were 151 November–March dawns per year, split between the end of the starting winter and the beginning of the next.

| Measure | Old rules | New rules |
| --- | ---: | ---: |
| Bundles on 1 November, average | 122 | 167 |
| Shared / private bundles at a winter dawn, average | 27.8 / 92.8 | 50.0 / 96.0 |
| Lowest combined winter stock in any run | 90 | 100 |
| Lowest common pile in any run | 0 | 1 |
| Full days of severe weather covered at winter dawn, average | 3.61 | 6.29 |
| At least a week covered, all winter dawns | 0 of 453 | 287 of 453 |
| Cold household mornings, all runs | 4 | 0 |
| Winter minutes without common wood, all runs | 177 | 0 |
| Completed cuts per year, average | 1,108 | 527 |
| Bundles gathered per year, average | 2,913 | 2,957 |
| Cutting shifts blocked by storage, all runs | 9,319 | 0 |
| Blocked household trips, all runs | 79 | 0 |
| Completed neighbour deliveries, all runs | 0 | 34 |
| Minutes per adult per day on firewood, including travel | 60.0 | 10.9 |
| Active interest minutes per adult per day | 38.0 | 41.6 |
| Active interest minutes per adult per winter day | 37.7 | 42.7 |
| Lowest ready food in any run, days | 15.83 | 16.81 |

**The weakest point was the start.** The save has 16 shared and 91 private bundles. The three revised common piles reached their lows of 1, 5 and 9 in the first four days. From 10:09 on 1 November through the end of the year-long replay, those minima were 10, 13 and 21. No cottage was below two bundles at any revised winter dawn. A full week was a goal, achieved on 63% of winter mornings. Some mornings still had less than three severe days of cover.

**How much time really changed hands?** The old offline policy attempted many more pointless cuts than the live village. It lost about 74% of cutting attempts to full storage, compared with nine of 138 in the observed fortnight. Treat the 49-minute daily difference as a result of this model. A comparison less sensitive to retries is the **581 fewer completed shifts** for similar output. At the standard 78 minutes that is about **755 hours a year** across the village before travel, interruptions and carrying. Carrying itself rose about 33 hours a year across all adults.

Interest time grew by **392 hours per village year**, or about **21 hours 45 minutes per adult**. The gain was 9.4% over the year and 13.5% in winter. Seventeen adults gained time on average across the three pairs, though individual years varied. Robin averaged about 40 extra hours, while Hugh averaged two fewer. The largest net changes elsewhere were 35.5 more minutes of rest and 11.6 more minutes of other work per adult per day. Changes in other activities also contribute to the totals. Each total compares two simulated lives. It cannot identify how residents used each recovered minute. The number of offline choices rose 4.4%. Live token costs were not measured.

| Choice seed | 1 November bundles | Winter low, shared / all | Dawns with a week of cover (of 151) | Cold homes | Added interest hours, all adults | Adults gaining interest time |
| --- | --- | --- | --- | --- | ---: | ---: |
| 977 | 115 → 170 | 0 / 93 → 1 / 101 | 0 → 90 | 1 → 0 | 457.4 | 15 |
| 1108 | 125 → 173 | 0 / 90 → 5 / 102 | 0 → 96 | 3 → 0 | 254.8 | 13 |
| 1239 | 126 → 158 | 6 / 90 → 9 / 100 | 0 → 101 | 0 → 0 | 462.4 | 17 |

The separate 86-day food outlook still shows risk under sustained half-rate deliveries. On the same opening save, the first fuel constraint moved from day 3 to day 16 under that assumption. At the observed wood rate it disappeared over the projection horizon and the ready-food low rose from 6.25 to 7.87 days. The short forecast and full simulations use different production assumptions.

## Repeating the study

Use an isolated copy of a post-recovery save with `world`, `actors` and `map`. Keep the save and the raw output private. The tool uses the existing food recovery receipt. With a pre-recovery save it instead expects the original loss ledger and applies the recovery in memory.

Run the commands below in the revised checkout. For the control, export commit `38370f6` to a separate working tree and copy only the revised `tools/food-year.mjs` and `tools/wood-metrics.mjs` into its `tools` directory. Run the same commands there with the same input and separate output paths. Each command writes a header, a line per village day, then the totals.

```sh
node tools/food-year.mjs snapshot.json --wood --seed 977 > year-977.jsonl
node tools/food-year.mjs snapshot.json --wood --seed 1108 > year-1108.jsonl
node tools/food-year.mjs snapshot.json --wood --seed 1239 > year-1239.jsonl
```

The seed changes the fitted choice stream only. Each run keeps the map, sky, population and starting activities. Residents may still pair up. Each winter dawn is sampled after the hearth burn. The minima use every minute, including the opening winter before anybody can finish a new shift. Stock in transit is excluded from both piles.

Wood duty is the sum of cutting and carrying minutes, including travel, partial trips, helping another household and unsuccessful shifts. Personal interest time counts minutes actually at a pastime, skill activity, composition or song lead. It includes exploration and excludes travel, ordinary company and rest. A minute saved on fuel can go to any activity. The tool counts these outcomes separately.
