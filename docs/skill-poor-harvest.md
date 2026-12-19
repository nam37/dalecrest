# Pea drying and the poor harvest

The [follow-up study](skill-combined-harvest.md) adds a bad fishing year and tests an autumn turnip crop.

**All 33 original residents survived and stayed in every village through 5 April 1314.** Across the 12 poor-harvest runs there were no deaths, departures, missed child breakfasts or dawns with less than one day of ready food. Reserving shelves and delaying routine larder trips reduced pea spoilage. There was no measurable survival gain. Across the entire July–April period, the three villages with both features recorded 28 hungry adult mornings against 17 with seasonal drying alone, including 14 in a single run.

## Where the peas went

I replayed the six seasonal villages from the [previous harvest experiment](skill-harvest.md) through 14 October, after both harvests and the last possible pea expiry. For each replay the original cumulative metrics matched every day, including decision counts, stocks reported, harvests, offers, spoilage and completed work.

Of **96 harvested portions, 95 went to cottage larders**. All 58 portions that spoiled did so at home. Peas were present in common stock for 641 village minutes in total, about 53 minutes per harvest across twelve harvests. The expiry trigger only activates in the final 12 hours of a pea's three-day shelf life. By that time the peas were in private larders and could no longer be used for the village recipe.

The runner recorded the first failed check for each decision with peas in common stock. Counts refer to opportunities, so one person or batch can appear many times. Checks run in order and can overlap. Clearing one obstacle does not guarantee an offer.

| First result | Decisions |
| --- | ---: |
| Had yet to earn the recipe | 153 |
| Work site unavailable or exposed to bad weather | 118 |
| Insufficient unclaimed preserved-food space | 105 |
| Another job using the rack or recipe | 20 |
| Needs or commitments took priority | 13 |
| Too little unclaimed food after protecting the reserve | 12 |
| No preservation trigger | 2 |
| Drying offered | 19 |
| Total | 442 |

On the 19 menus with drying, the offline decision model chose to bring peas home three times, dry fish twice, and spend the other turns on meals, rest, conversation and other activities. There was no forced choice. The offline model has no observed preference for the new recipe. These runs cannot tell us how a live resident would explain a decision.

## Poor-harvest setup

All twelve runs use the same simulated 1 July 1313 village, 24 starting adults and nine children, mortality on, and the original weather and decision model. A child turns 14 in August and is counted among the adults thereafter. Each setup uses seed indices 0, 1 and 2. Each run lasts 278 days through 5 April 1314. The winter window covers the 90 dawns from 1 December through 28 February.

The poor year is an offline stress test with depleted carryover. The common stores start with 70 grain and 25 flour, one quarter of their prior grain and flour rounded down. Fields start with one quarter of their standing barley. Each positive net dawn gain in the fields is reduced by 75% for the rest of 1313. Half the standing peas are lost at ripening for each sowing and half the apple crop is lost. Prepared meals, preserved food, household supplies, hunting, fishing and the spring recovery keep their usual rules.

| Setup | What changes |
| --- | --- |
| Current village | The piper catalog and existing food jobs. |
| Seasonal | The [seasonal drying rules](skill-benefits.md#seasonal-drying) for peas and fish, a shared rack and optional shed. |
| Reserved shelves | Seasonal rules plus four preserved-food slots for dried peas in August, September and October. |
| Shelves and fresh hold | The same reservation plus a four-hour delay on routine larder transfers for up to four fresh peas per delivery window. Hall meals and urgent child breakfasts remain available. |

The [Skills editor](skills.md#seasonal-storage) supports all recipe settings used here. The production village was left unchanged. A new menu or choice can change later random draws. These are three matched seeds per setup in a single village. Count deaths directly and check original residents separately from total population. More drying is useful only if it improves outcomes for the village.

## What happened to the poor pea harvest

Each village got two harvests of four portions. Each row combines three villages, 24 fresh pea portions in all. A portion that went home can also count as spoiled. A completed batch uses two portions.

| Rules | Minutes in hall per harvest, mean | Offers | Jobs started | Portions dried | Taken home | Spoiled |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Current village | 51 | — | — | 0 | 23 | 18 |
| Seasonal | 55 | 0 | 0 | 0 | 24 | 18 |
| Reserved shelves | 51 | 7 | 1 | 0 | 22 | 13 |
| Shelves and fresh hold | 281 | 19 | 3 | 6 | 15 | 8 |

The shelf reservation removed storage as the first obstacle in all three matched villages. One cook started drying but did not complete the job. The logs do not establish which completion condition failed. With a timed hold, each of the three villages completed one batch voluntarily. Spoilage fell from 7, 7 and 4 portions under seasonal rules to 3, 4 and 1 with both settings. All spoilage happened in cottages. The hold expires after 240 minutes, after which people can still take time to fetch the remaining peas.

## Winter outcomes

Each row covers three villages and 270 winter dawns. Ready food measures how many days of meals were available at dawn, including larders. Hungry mornings count individual adults at or above 85 hunger at dawn.

| Rules | Average ready days | Lowest single dawn | Hungry adult mornings | Deaths |
| --- | ---: | ---: | ---: | ---: |
| Current village | 2.45 | 1.53 | 6 | 0 |
| Seasonal | 2.47 | 1.48 | 6 | 0 |
| Reserved shelves | 2.46 | 1.19 | 9 | 0 |
| Shelves and fresh hold | 2.47 | 1.49 | 8 | 0 |

The poor year reduced ready food substantially from the earlier normal seasonal trial, which averaged 4.04 days in winter. Adding both settings changed the poor-year average by less than four minutes of food relative to seasonal drying alone. Hungry mornings increased in two matched pairs and stayed the same in one. No child missed a winter breakfast. Three seeds cannot establish that the hold caused the difference in hunger.

**Recommendation.** Use both settings for a pea-drying trial if the goal is to reduce waste. All three matched villages dried peas and spoiled fewer than with seasonal drying alone. Continue to monitor hunger. The crop only supplied eight portions per village across the year. The bigger winter question is how well the village copes when fishing also has a bad year.

## Reproducing the comparison

Use the private starting snapshot from the [July study](skill-harvest.md#replay). For the diagnostic replay use the seasonal arm with normal and reduced outings. Repeat the commands below for each seed from 0 through 2. Each command writes one cumulative JSON record per day to standard output.

```sh
node tools/skill-winter.mjs .local/harvest-1313.json seasonal 0 normal 105
node tools/skill-winter.mjs .local/harvest-1313.json seasonal 0 scarce 105
node tools/skill-winter.mjs .local/harvest-1313.json control 0 poor 278
node tools/skill-winter.mjs .local/harvest-1313.json seasonal 0 poor 278
node tools/skill-winter.mjs .local/harvest-1313.json reserved 0 poor 278
node tools/skill-winter.mjs .local/harvest-1313.json held 0 poor 278
```

`peaBlocks` counts the first result while common peas were available. `peaAlternatives` counts choices when drying appeared. `peaDrawn` measures transfers and `spoiledAtHome` is part of `spoiledPeas`. A completed `peas` batch uses two fresh portions. Subtract day 152 from day 242 for winter dawn metrics. `hungry` counts adults with hunger of at least 85 at dawn. `low` counts dawns with less than one day of ready food. `missed` counts missed child breakfasts.
