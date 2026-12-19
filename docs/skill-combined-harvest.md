# When the harvest and fishing both fail

**All 33 original residents survived and stayed in all 15 runs from 1 July 1313 to 5 April 1314.** One child came of age in each village. There were no recorded deaths, departures or missed child breakfasts. The [per-run results](skill-combined-harvest.csv) distinguish the original population from final adult counts, which include arrivals.

**Recommendation.** Give the village a spring opportunity to vote on more land. Test a second garden with shared staffing and a winter release date for stored crops alongside the extra barley field. The turnip pilot shows that residents will take the work and eat the crop. Timing and access to stored food need their own tests.

## Winter results

Each row combines three runs of the same village. Winter covers 270 dawns per row, 1 December through 28 February. The first four rows repeat the [poor harvest experiment](skill-poor-harvest.md) with the extra fishing loss.

| Rules | Mean ready days, poor harvest alone | Mean ready days, both losses | Lowest winter dawn, days | Dawns below one day | Hungry adult mornings |
| --- | ---: | ---: | ---: | ---: | ---: |
| Piper only | 2.45 | 2.02 | 0.45 | 12 | 8 |
| Seasonal drying | 2.47 | 1.99 | 0.57 | 16 | 13 |
| Drying and reserved shelves | 2.46 | 2.01 | 0.52 | 12 | 15 |
| Shelves and fresh hold | 2.47 | 1.95 | 0.38 | 12 | 12 |
| Shelves, hold and turnips | — | 1.99 | 0.55 | 15 | 14 |

The shelf rule sets aside four preserved-food slots for peas in August through October. The hold delays routine cottage collection of up to four fresh portions for four hours. Hungry mornings count individual adults at or above 85 hunger at dawn. Ready days include edible hall, storehouse and cottage stocks. Grain, flour and uncooked fish still require work and are excluded. A low reading measures exposure to a disruption later that day. It does not mean anyone went a day without eating.

Fourteen of the fifteen runs fell below one day of food in winter. The lowest reading was 0.385 days, about nine hours, on 13 January with both pea protections in seed 1. The earlier poor harvest alone never crossed that threshold. Across the first four configurations, the combined loss produced 52 low readings out of 1,080 winter dawns.

### The cost of keeping food on the table

These totals cover all 278 days for the three seeds with both pea protections. Replaying the harvest-only runs with trip counters reproduced every previously recorded metric for all 834 daily records.

| Outcome | Poor harvest | Poor harvest and bad fishing | Change |
| --- | ---: | ---: | ---: |
| Completed fishing trips | 6,441 | 9,326 | +45% |
| Fish portions landed | 9,164 | 6,678 | −27% |
| Completed hunting trips | 5,079 | 6,208 | +22% |
| Game delivered | 2,423 | 2,925 | +21% |

Fish per trip fell from 1.42 to 0.72. Villagers made 4,014 extra fishing and hunting trips across the three runs. Winter hunger rose from eight adult mornings to twelve, although full-period hunger fell from 28 to 21. The clearest cost was the extra work and smaller reserve.

### Did villagers use the extra crop?

Yes. Rohese completed 39, 39 and 41 harvests, supplying 476 portions across the three runs. Villagers ate all 476 by the 1 December check. None spoiled. The pilot spent about 30 hours per village on gathering before travel. The most turnips left in stock at any daily check was 14 of 32. Raising the storage cap alone would have little evidence behind it.

Compared with the same seeds with the fresh hold, turnips changed mean winter food by −0.028, +0.057 and +0.101 days. The average increase was about one hour of ready food. The three villages averaged 71.1 preserved portions at daily winter checks compared with 69.5 without turnips. Low-food dawns rose from 12 to 15 and hungry adult mornings from 12 to 14. The crop supplied autumn meals, with no consistent improvement in winter security.

## Experiment

Start with the same July village, mortality enabled and a seeded stand-in for voluntary choices. Leave meals and cottage larders intact. Reduce starting grain from 282 to 70 and flour from 101 to 25. Keep one quarter of standing barley and positive net dawn growth for the rest of 1313. Halve pea and apple yields. Apply an additional 50% chance of failure to ordinary fishing per fisher per day and to the village salmon net per day throughout the run. A second trip by the same fisher cannot reroll that day's penalty. Hunting is unchanged. This affects the chance of bringing back fish, so total landings can respond to changes in effort.

The three seeds vary decisions with the same map, weather and fishing conditions. Choices can diverge after an extra job appears. These are paired scenarios from a single weather year, too few to estimate the probability of surviving a different winter. No policy, crop or simulated outcome was published to the live village.

## What the village can grow now

The July save has five finished barley fields, four granaries, one mill, two ovens and five residents with the harvest trade. Granaries already provide room for 640 grain in total. This village has two different ways to expand food production.

- **More land.** The [civic rules](../engine/civic.mjs) can put a new barley field to a village vote when grain strain reaches two or the existing fields, credited with feeding 6.5 people each, cannot support one more mouth. Clearing takes 16 shifts with up to four workers. A finished field starts empty. The strain trigger looks at less than two days of food, which can come long after the growing season.
- **More variety.** The [smallholding](../engine/smallholding.mjs) has one pea garden and one orchard. Agnes normally gets both jobs, with another farmer eligible if she is absent. Spring peas mature in 56 days, late peas in 42. Tending doubles a normal crop from four to eight portions. Three trees are mature and three saplings need two years to mature. The orchard limit is six trees.

### The value of an early field

These are estimates for one extra empty barley field completed just after dawn, using this map's weather and the same poor harvest. They assume prompt harvesting, adequate fuel and storage, healthy equipment and enough workers. No field was awarded to a simulated village.

| Field ready | Potential barley through October | Loaves from whole batches |
| --- | ---: | ---: |
| 1 July | 111.2 | 410 |
| 1 August | 75.5 | 275 |
| 1 September | 28.9 | 95 |
| 1 October | 6.9 | 20 |

Sum one quarter of [daily ripening](../engine/stores.mjs) from the following dawn through 31 October. Each [harvest shift](../engine/commodities.mjs) takes 80 minutes and gathers three grain. Two grain make three flour and two flour plus one wood make five loaves. Round down at each step. The July case needs 37 reaping shifts (49 hours and 20 minutes), 55 milling batches and 82 baking batches. At three batches per shift that is at least 19 mill shifts and 28 oven shifts. An untended field stops accumulating at 30 measures. A preview should show how much can actually reach the table.

### What can be tried in /admin today

Open **Commodities → Commodity catalog editor → New seasonal food**. The [editor](../admin-catalog.mjs) accepts up to 24 new foods. Choose a stable ID, one resident and one reachable, finished garden, orchard, wood or pasture. Set the months, yield (1–8), recovery time (1–30 days), shift (10–120 minutes), capacity (1–64), shelf life (1–365 days) and hunger relief (15–55). Optional preservation uses two portions and one wood to make two preserved portions. Preview the revision, supply a reason and publish. Rollback is available.

The offline pilot used the same settings as a draft with ID `turnips`, name Turnips, Rohese at the kitchen garden, October through November, four portions per 45-minute shift, one day to regrow, 32 portions of hall storage, 90 days of shelf life, 40 hunger relief and preservation off. Stock began at zero. Four portions was a chosen poor-year yield. [Catalog gathering](../engine/custom-commodities.mjs) has no automatic weather penalty or sowing cost. It also allows multiple crops to use the same land. A full bin gives 1,280 hunger relief, less than the 1,452 points the original 24 adults alone need on a mild day.

## Recommended /admin expansion

Start with **Commodities → Agriculture**, using the existing catalog for food identity. Keep a crop definition separate from the planted plots that refer to it. This lets several plots grow the same crop and lets residents resolve scheduling conflicts through existing work choices.

| Control | What the operator sets | What the village does |
| --- | --- | --- |
| Crop | Output commodity, compatible land, sowing and harvest windows, days to maturity, sowing costs, base and tended yields, weather sensitivity | Track each planting from sowing through harvest or loss. Apply the same seeded seasonal conditions to custom and built-in crops. |
| Plots and labor | Eligible sites, maximum plots, clearing cost, worker pool, optional skill or tool, crew limit, work minutes | Offer jobs voluntarily, allow a substitute when the usual worker is unavailable, claim plots once and reserve inputs. |
| Expansion vote | Planning month, target reserve in days, maximum new plots per year | Forecast the leanest week through spring and propose a field, garden or processing upgrade at the moot if it would cover a shortfall. |
| Storage and use | Hall or cottage access, spoilage, shelf reservations, fresh holds, minimum stock until a release month, recipes and tools | Allow validated catalog ingredients in skill recipes. Release held food for urgent meals and before expiry. Count each portion once. |

**First release.** Expose the existing field proposal settings and a spring forecast. Extend the [food outlook](../engine/arrival-food.mjs) to compare current land with one more field under normal and poor yields. Include standing crops, custom harvests, workers, fuel, mill and oven capacity, spoilage and days until completion. Show the first limiting factor and expected extra days of food. A shortage at the oven should not trigger another field automatically.

**Second release.** Add multiple garden plots and a pool of harvest workers. Start with peas and a storage root. Replace fixed recipe ingredient lists in [skill validation](../admin-skill-rules.mjs) with eligible food IDs from the same catalog revision. Use bounded data fields and existing job types. Save the definition revision on planting and on work already underway. Preserve existing gardens, inventories, expiry dates and claims through migration or rollback.

**Release test.** Preview a draft on a private save, compare matched runs with mortality enabled, then publish with a reason and a revision check. Test one earlier field, an extra garden with shared staffing, and the two together. Track deaths, departures, child breakfasts, hunger, low reserves, harvests eaten, waste, worker hours and displaced work. Repeat across weather years before setting defaults.

## Replay

Use the private [July snapshot](skill-harvest.md#replay) and Node. Example for one seed and all five configurations in PowerShell.

```powershell
foreach ($arm in 'control','seasonal','reserved','held','turnips') {
  node tools/skill-winter.mjs .local/harvest-1313.json $arm 0 combined 278
}
node tools/skill-winter.mjs .local/harvest-1313.json held 0 poor 278
```

Repeat for seeds 1 and 2. The [runner](../tools/skill-winter.mjs) emits cumulative JSON records. Subtract day 152 from day 242 for winter and divide the change in `reserveSum` by 90 for mean winter days of food. Use day 278 for full-period totals. The [poor harvest](skill-poor-harvest.md) comparison uses the same arms without the fishing penalty. The turnip pilot's direct comparison is `held` under combined losses.
