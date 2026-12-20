# Dalecrest over three winters

**Sixteen adults with nine children was the smallest starting group that sustained itself without recorded hunger across all three histories.** The 18- and 20-adult groups met the same test. I would plan around 18–20 adults for this village while addressing maintenance. Thirteen was the smallest to keep every resident, but its normal run had 38 hungry adult mornings and 20 missed child breakfasts. At 12, 14 and 15, one run each ended with no residents. Size alone did not determine the outcome.

## Outcomes

Thirty runs covered 32,236 village days and 89 winters. The first three result columns show **ending adults per run**, including children who turned 14. The four rightmost counts are **totals across all three runs** at each starting size. A zero in an ending column means no adults or children remained. In the stress runs, the second year switched to the other shock and the third combined both, if the village was still inhabited.

| Starting adults | Normal | Poor harvest first | Bad fishing first | Deaths | Adult departures | Hungry adult mornings | Missed child breakfasts |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 12 | 14 | 14 | 0 | 14 | 0 | 205 | 166 |
| 13 | 15 | 15 | 15 | 0 | 0 | 38 | 20 |
| 14 | 16 | 16 | 0 | 13 | 3 | 236 | 178 |
| 15 | 17 | 0 | 17 | 16 | 1 | 239 | 159 |
| 16 | 18 | 18 | 18 | 0 | 0 | 0 | 0 |
| 18 | 20 | 20 | 20 | 0 | 0 | 0 | 0 |
| 20 | 22 | 22 | 22 | 0 | 0 | 0 | 0 |
| 30 | 32 | 32 | 32 | 0 | 0 | 2 | 0 |
| 40 | 42 | 27 | 42 | 12 | 2 | 404 | 96 |
| 50 | 25 | 13 | 26 | 84 | 7 | 2105 | 307 |

- **16, 18 and 20** retained all starting residents. Two children came of age in every run. The 18-adult trials ended with 20 adults and 14–15 children. That raises demand in future winters.
- **30** also kept every resident. In the poor-harvest-first run, ready food fell below a day's supply April 6–12, 1314. It hit zero on April 10 and two adults woke hungry. None of the nine winters in this group had a hungry adult morning.
- **40** lost 12 adults to hunger-related illness and two to departure in the poor-harvest-first run. Five children also left the roster. The other two histories retained everyone. Later reserves in the damaged village reflect fewer mouths to feed.
- **50** lost 23–37 adults to hunger-related deaths per run. Even the normal village lost 24 adults and three departed. It had flour for baking on all 44 dawns when ready food was zero. In the poor-harvest-first run, the same size village had no flour on its 27 empty dawns. Both production and processing can be limiting.

**Next experiment.** Let residents propose and supply extra maintenance shifts and prioritize essential buildings when several are failing. Also let them reclaim food from empty homes. Test those options separately with the same weather and population mixes. Compare days with working ovens, bread deliveries, hunger and survival before inviting further growth. No jobs were assigned and no live settings changed.

## How to read the evidence

A village passes the three-year screen if it keeps at least its starting number of adults and total residents without immigration, with no hunger or cold deaths and no departures. The stricter food check also looks for missed child breakfasts and adults at 85 hunger or above at dawn. One adult can have several hungry mornings. The game models child hunger through missed breakfasts and household moves. The death count is adult deaths. Children who disappear from the roster when the last adult in a home is lost are counted separately.

### Why food sitting in stores did not guarantee survival

**The bread supply broke down.** I replayed the first 190 days of the normal 50-adult village with more logging. Daily population, food, work and illness records matched. On July 2, 12 buildings needed upkeep. By November 3 there were 32, including five ovens and a mill. All six were below the working threshold of 20 that morning. No more bread was made in the remainder of the replay. On December 11 the ready food count hit zero. On December 18 the first adult died of hunger-related fever with 754 grain and 285 flour still in stock.

The [maintenance rule](../engine/workday.mjs) spends at most three repair units each dawn. Each restores up to four points. A mill wears by 1.4 points and other maintained buildings by one, so the 32 sites needed 32.4 points per day against a ceiling of 12. Even a well-stocked repair shed cannot close that gap. The [baking and milling rules](../sim.mjs) stop work below 20 condition. The 18-adult runs also eventually lost oven capacity. Surviving on other foods for three years leaves that problem unresolved.

**Some food belonged to empty cottages.** The [reserve calculation](../engine/nutrition.mjs) counts edible food in the hall, storehouse and all larders, including emergency stock. It excludes raw ingredients. The small test villages inherited surplus houses. On March 4, 1316 the 12-adult fishing-first run reported 2.16 days of food. All of it was 59 loaves in empty cottages. On March 19, 1315 the 15-adult crop-first run reported 1.29 days, all 40 loaves in empty cottages. Both lost their last adult in April. The simulation stops when nobody remains. Private bread can overstate the food available to residents, especially after households disappear. These extra empty homes are partly an artifact of shrinking the starting village. The results use deaths, departures and actual hunger as the primary evidence.

### Experiment

- Each run started July 1, 1313 in a private copy of the [simulated harvest save](skill-harvest.md#replay) with nine children, five fields, four granaries, one mill and two ovens. Mortality stayed on. Ordinary arrivals, families and replacement storekeepers were disabled. Residents made their own decisions using the engine's built-in local rules. This differs from both the live decision service and the weighted stand-in used in the [earlier agriculture trials](agriculture.md).
- The source had 24 adults. Smaller groups omit unpartnered adults without children, working backwards through the roster. Twelve retains the six couples. Larger groups use the game's newcomer generator and trade selection, with enough completed cottages from the start. This bypasses the usual immigration cap and construction delay. Starting family and trade mixes, walking distances, private stocks and space per person vary with size. There was no food top-up. Farming used the enabled Stage 7E.3 defaults, including three optional turnip beds and room for up to eight fields. The older experiment's extra drying trees were not added.
- One normal run and one harvest-first run use seed 0 at each size. The fishing-first run uses seed 1. This changes resident randomness as well as shock order. All runs share one map and weather sequence. The first season starts in July. Subsequent changes occur on April 1. The third stressed season combines both shocks, followed by a normal spring through July 1, 1316. A full run is 1,096 days. Winters cover December through February, including the leap day in 1316.
- Poor harvests reduce standing barley and positive dawn growth to one quarter, roughly halve peas and apples, and halve turnip yield. Only a poor opening July cuts stored grain and flour by 75%. Bad fishing adds a 50% failure check per fisher-day and a shared check for the salmon net. Catch totals depend on how often residents go fishing. Hunting stays available.
- The scenarios are specific histories. They do not give survival probabilities, test a full generation, hold starting trade composition constant or establish a fixed carrying capacity. A death can reduce demand enough for later winters to look comfortable. A winter-only check also misses failures in March and April.

### Replay

Use Node 22 and the private July save from the earlier trial. Its SHA-256 is `45920e6093def2a928fbcf1605a0d1e9f0035d6429266853653b0d4e073e4476`. The following PowerShell 7 commands write new logs into a fresh directory. Keep these private as they contain resident histories. The [study runner](../tools/population-study.mjs) emits daily records and the [summary tool](../tools/population-results.mjs) checks calendar dates, shock order, population accounting and completion before printing CSV.

```powershell
$folder = New-Item -ItemType Directory -Path .local/pop-replay -ErrorAction Stop
foreach ($size in 12,13,14,15,16,18,20,30,40,50) {
  foreach ($plan in 'normal-0','stress-0','reverse-1') {
    $scenario, $seed = $plan.Split('-')
    $file = Join-Path $folder.FullName "pop-$plan-$size.jsonl"
    node tools/population-study.mjs .local/harvest-1313.json $size $scenario $seed 1096 > $file
    if ($LASTEXITCODE) { throw "Failed $file" }
  }
}
node tools/population-results.mjs $folder.FullName
```

In the [CSV](population-results.csv), `full` rows cover the whole run and each winter row is a subset. Do not add winter counters to the full totals. Heads, fields and original adults remaining are end-of-period values. Food, work and life event counts are for that interval. Ready food is measured in days of demand at each dawn. The final dawn of an empty village has no defined food coverage and is excluded from reserve statistics. An unobserved winter has no row.
