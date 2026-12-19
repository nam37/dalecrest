# Harvest through spring · Stage 7E.2

**All 33 starting residents survived all 18 runs.** Nobody died or departed, including newcomers. The current village also had perfect survival, so these runs show no improvement in survival odds. No child missed breakfast and no dawn had less than a day of ready food. The seasonal rules did reduce the number of racks needed and left more fish for other uses than unrestricted drying.

## Winter results

Each row covers three villages. Ready food is the mean across 270 winter dawns. The minimum is the lowest single dawn in that group. Hungry mornings count individual adults across all three villages. The final column includes the entire July–April period.

| Outings | Rules | Winter ready food (days) | Winter minimum (days) | Hungry adult mornings in winter | Hungry adult mornings overall |
| --- | --- | ---: | ---: | ---: | ---: |
| Normal | Current | 3.95 | 2.22 | 11 | 21 |
| Normal | Unrestricted | 3.95 | 2.10 | 11 | 25 |
| Normal | Seasonal | 4.04 | 2.12 | 12 | 32 |
| Reduced | Current | 3.94 | 1.69 | 9 | 22 |
| Reduced | Unrestricted | 3.81 | 1.21 | 10 | 20 |
| Reduced | Seasonal | 3.91 | 1.35 | 11 | 22 |

Winter reserve averages improved over unrestricted drying in four of the six matched pairs. Against the current village, the seasonal rules increased average reserves in three pairs and reduced them in three. The seasonal village had fewer hungry adult mornings than the current village in two winter comparisons, the same number in two and more in two. One reduced-outing run had seven hungry adult mornings compared with two in its control. Average reserves alone would miss that result.

## Adoption and food use

Across the six seasonal runs, 28–30 residents per village tried preserving, 26–29 returned another day and 21–27 actually dried food. Four sheds were built. The two villages without a shed both produced dried fish. Cooks used another resident’s rack in 674 of 693 batches (97%). Workshops handled 236 batches including six double shifts.

| July to April, totals over six runs | Current | Unrestricted | Seasonal |
| --- | ---: | ---: | ---: |
| Racks made | 0 | 692 | 119 |
| Fish drying batches | 0 | 4,131 | 693 |
| Ordinary curing jobs | 3,773 | 1,611 | 3,324 |
| Fish brought in | 15,668 | 17,970 | 15,414 |
| Fish spoiled | 1,802 | 1,132 | 1,392 |
| Peas harvested | 96 | 96 | 96 |
| Pea drying batches | 0 | 1 | 0 |
| Peas spoiled | 53 | 65 | 58 |

Of the seasonal batches, 409 qualified because of approaching expiry, 269 because of surplus and 15 because of low firewood. The seasonal runs spoiled about 9% of incoming fish, compared with 11.5% for the current village and 6.3% with unrestricted drying. Fewer spoiled fish can still leave people hungry if the alternative recipe yields fewer portions. Catch totals also changed as residents chose different work.

**The pea recipe is the weak point.** Each village harvested eight portions in August and eight more in October. The seasonal recipe appeared only 19 times across three of the six villages and nobody picked it. This rules out a missing harvest as the explanation. These logs do not identify which check kept a particular recipe off the menu. Household larders can receive peas and spoil them outside the common stores.

**Follow-up.** The [poor-harvest trial](skill-poor-harvest.md) traces the original pea harvests and tests reserved shelves and a timed hold on routine cottage transfers. This village entered July with substantial stores and even the reduced-outing controls brought in 7,596 fish versus 8,072 under normal conditions. The experiment gave little information about a genuinely severe shortage.

## Experiment

The [first winter trial](skill-winter.md) started in November after the pea harvest. To start before harvest without inventing a crop or restocking the stores, I advanced a private copy of that same 27 November 1312 village for 216 days under the current piper catalog. This produced a **simulated** 1 July 1313 village. Every comparison below starts with the same people, histories, weather calendar and resources. The village starts with 24 adults, nine children, four residents with enough prior whittling experience to make a rack, 94 preserved portions, 15 loaves, four fish, 282 grain, 101 flour and 29 bundles of wood. The peas have been sown but are still growing.

Each of three random seeds runs under each of three catalogs and two conditions. Mortality stays on throughout. The 278 days end on 5 April 1314. The winter comparison covers the 90 dawns from 1 December through 28 February inclusive. The reduced outing test redirects half of selected fishing or hunting outings on average when an alternative is available. Villagers can try again. The actual catch depends on their subsequent choices.

| Catalog | Terms |
| --- | --- |
| Current | Piper only. The original cooking and curing jobs remain available in every run. |
| Unrestricted drying | Food preservation and woodworking. A rack lets someone make one batch in 30 minutes at the hall. The village can still propose and build a shed. |
| Seasonal drying | Same skills, plus the [recipe rules](skill-benefits.md#seasonal-drying). One 30-minute batch at the green in fair weather or up to two in 20 minutes at a usable shed. Each batch spends one rack use and two peas or fish for two preserved portions. |

Three whittling sessions unlock a rack, six unlock the shed proposal and two completed preservation practices unlock both recipes. No one is assigned work, given evidence or supplied with equipment. An eligible resident can make a rack for one willow and one wood. It lasts six batches. An approved shed costs seven wood and six shifts. Ordinary curing makes four preserved portions from two fish with fire or embers. Drying uses no direct firewood, but the rack and shed still cost wood.

The seasonal fish recipe keeps two fish for other uses and allows drying within six hours of expiry, with two or fewer wood bundles, or at ten available fish in July through November. Peas keep one unit, with a 12-hour expiry window or four available units in the same months. Either recipe can respond to imminent expiry year-round. These thresholds were chosen for the experiment and can all be edited in [Admin → Skills](skills.md#when-to-preserve-food).

## Interpretation

- A hungry dawn counts one adult with hunger at least 85 at 6 a.m. A low reserve day has less than a day of ready food at dawn, including household larders. Raw food and unprocessed grain do not count. The study also tracks missed child breakfasts and hearths without fuel.
- Original adult retention uses identity and arrival time. On 23 August one of the starting children turned 14 in every run. The child count falls from nine to eight as that resident enters the adult roster. Check mortality and departure events independently of changes in population.
- The [offline choice model](../tools/interest.mjs) chooses among feasible actions. New skill work has a default relative weight of 0.2. A vote can succeed or fail without the live planner considering the particular case. This tests voluntary choices under a proxy. The same seed can produce different later decisions as soon as the menus diverge.
- Three seeds per comparison and a single starting village limit what the trial can establish about rare deaths. The seasonal setup changes several settings together. It cannot identify the independent effect of the shed, reserve or any single trigger.

## Replay

Keep the full private save outside source control. The last argument of the setup command creates a new snapshot and refuses to overwrite an existing one. Use each catalog with seed indices 0, 1 and 2 in both `normal` and `scarce` conditions.

```sh
node tools/skill-winter.mjs .local/winter-7e2-start.json control 0 normal 216 .local/harvest-1313.json
node tools/skill-winter.mjs .local/harvest-1313.json control 0 normal 278
node tools/skill-winter.mjs .local/harvest-1313.json open 0 normal 278
node tools/skill-winter.mjs .local/harvest-1313.json seasonal 0 normal 278
node tools/skill-winter.mjs .local/harvest-1313.json seasonal 0 scarce 278
```

The [runner](../tools/skill-winter.mjs) emits one cumulative record per day. Subtract day 152 from day 242 to isolate winter dawn counts. Divide the difference in `reserveSum` by 90 for average winter days of ready meals. Use day 278 for full-period totals. Batch counters include both batches of a double shift. The three trigger counters count the recorded reason at completion, in expiry, fuel and surplus priority order.
