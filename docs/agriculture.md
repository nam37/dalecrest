# Stage 7E.3 · Voluntary agriculture

**All 33 original residents stayed alive and present through 5 April 1314 in each of nine runs.** No deaths, departures or missed child breakfasts were recorded. The new options increased agricultural output. Winter reserves improved on average, but hunger did not consistently improve.

| Rules | Fields finished by April | Mean winter food days | Lowest dawn in days | Winter dawns under one day | Hungry adult mornings in winter |
| --- | ---: | ---: | ---: | ---: | ---: |
| Previous rules | 3 | 1.95 | 0.38 | 12 | 12 |
| Field planning | 2 | 1.96 | 0.57 | 13 | 13 |
| Planning and gardens | 4 | 2.06 | 0.58 | 13 | 17 |

Each row covers three villages and 270 winter dawns. Hungry mornings count individual adults at 85 hunger or higher. The [nine records](agriculture-trials.csv) include year-round work, storage and winter outcomes. Replaying the baseline matched all previously recorded metrics over 834 daily records. The full villages ended with 83 adults in total compared with 78 under the earlier rules. They also made 791 more fishing trips. People joined over time, and worker decisions diverged. The food difference cannot be attributed to crops alone.

The full villages agreed on four fields, rejected two motions and postponed 33 decisions. The four fields opened on 19 July, 28 November, 28 February and 17 March. Only July contributed barley to the poor harvest. A useful next test would open planning before July and let residents see how much grain a delay could cost. Keep the decision and timing with the village.

## What the villagers chose

In all three villages with the full set of options, **Agnes, Giles, Gilbert, Piers and Rohese** shared the new work. Together they cleared, sowed, tended and harvested three beds per village. The first clearing and sowing happened on 1 July. The first harvest was 1 September. Each village spent 9 hours and 45 minutes on the twelve bed shifts before travel, plus three wood and three grain. Nobody received free stock.

| Paired seed | Previous rules, grain by 31 October | Field planning | Planning and gardens | New barley field under the full rules by 31 October |
| --- | ---: | ---: | ---: | --- |
| 0 | 603 | 615 | 600 | None |
| 1 | 603 | 597 | 690 | 19 July |
| 2 | 594 | 597 | 606 | None |

The full configuration delivered 1,896 grain across three villages, up 5.3% from 1,800. One village accounts for 87 of the 96 additional measures. On 17 July, Piers's motion passed with 11 in favor, two opposed and seven abstaining. The field was ready two days later. The November and February clearings in seed 2 could only help a later harvest. Existing rules already allowed new fields, so approval alone is a poor measure of the value of planning.

**Winter storage.** Each full village harvested 33 turnip portions, ate 17 in early September and carried 14 into December. The last portions were eaten on 29 December. None spoiled. The January release was a backstop. Urgent meals and the 48-hour expiry window made the crop available sooner. The September crop had a 120-day shelf life. A longer-lived crop or later sowing is worth testing for February coverage.

## Running a trial from /admin

Open **Reports → Commodities → Agriculture** as an operator. The initial editor shows a sample turnip crop and leaves the additional opportunities off. A village without a published configuration continues under its existing rules.

1. Open **Village activity** for the current field proposal or clearing project, growing beds and stored portions. This snapshot refreshes when the editor reloads.
2. Select **Offer new agricultural opportunities**. Adjust the forecast, field limits and costs. For a fields-only trial, remove the sample crop, use zero new beds and leave shared garden work off.
3. Add a crop with a stable ID. Select a reachable kitchen garden, orchard or pasture and a worker pool. Only eligible villagers see the work. The form offers no way to assign a person, change a vote or order construction.
4. Choose **Preview and test**. Compare current land with one more field under normal and poor assumptions. Review the two three-day private runs with mortality enabled. The short trial uses local choices and can miss a sowing season or a harvest. Use the longer replay below for winter outcomes.
5. Give a reason and publish within 30 minutes. A new draft, a different operator or a change to the relevant agriculture, catalog or skill revision requires a fresh preview. Use **Revision history** to preview and restore settings from before an earlier change.

Publication changes the available options. It creates no planted beds, food, learned skills or completed fields. Existing planted beds keep their growing terms, including when a crop is retired. Batches retain their expiry dates. Restoring an old configuration leaves completed work and actual stock in place. Existing IDs remain reserved, including retired foods. Seasonal foods and crops share a 24-ID limit with up to 12 crops per agriculture configuration.

## How residents decide

**Barley.** The village already had a way to request a field under strain. During planning months, farmers and millers can also bring a forecast to the moot if poor conditions threaten the target food reserve and more land would help. Existing shortage and population concerns remain available subject to limits. Residents may let a proposal lapse, take positions, vote against it, abstain or postpone. An agreement still needs willing workers to clear land. The field begins empty.

The forecast compares available land with one additional field through the next spring harvest. It accounts for growing weather, standing crops, processing capacity, observed fishing, fuel, workers and grain losses. It assumes stable staffing and building condition, prompt use of perishable crops, one day of discussion and a full clearing crew on workdays. It excludes future sowings. A negative balance is accumulated unmet demand in food days. The poor-yield percentages change the estimate only. The engine still uses its ordinary barley growth and milling rules.

**Garden beds.** Each site has room for a configurable number of additional beds. Clearing costs time and optionally wood. Sowing can cost grain, require an earned skill and consume a crafted tool use. The grower pool is either the harvest trade or all eligible workers. Sowing, optional tending and harvesting are separate choices. A different worker can pick up the next shift. Workers can rotate crops, let produce go to seed or choose other jobs. Tending changes yield, which also depends on the harvest year and crop sensitivity. Replanting the same crop waits for its rotation interval. A second switch opens the original garden and orchard to other harvest workers.

**Food.** Deliveries enter hall stock. A crop can be available to cottage larders, use an optional two-portion preservation recipe with one wood, or become an ingredient in **Skills** recipes. The harvest sets aside up to the configured quantity until the release month. Urgent hunger, a child without breakfast or approaching expiry can release food earlier. Original recipes and farm definitions are checked for broken references before publication. A change to the hall reserve affects the next harvest.

## Replaying a bad year

Run from the repository root with the private [July starting save](skill-harvest.md#replay). Substitute seeds 1 and 2 for 0. Each invocation produces cumulative daily JSON records. No external planner or live database is used.

```powershell
node tools/skill-winter.mjs .local/harvest-1313.json held 0 combined 278
node tools/skill-winter.mjs .local/harvest-1313.json fields 0 combined 278
node tools/skill-winter.mjs .local/harvest-1313.json farms 0 combined 278
```

All three configurations retain the previous seasonal recipes, pea shelf reservation and four-hour fresh hold. The second adds the field forecast with a three-day target, one new field per year and eight total. The third also opens garden and orchard work to harvest workers and allows three new beds at the existing kitchen garden. The example crop takes 55 days to mature and normally gives 12 portions or 24 when tended before weather adjustments. These trials use half yield for the new crop in addition to the [previous combined stress](skill-combined-harvest.md#experiment). The forecast uses 50% of normal crop growth and catch as its planning scenario. The actual stress is more severe for barley.

The runner records offers, successful proposals, resolutions, completed fields, plot shifts, participants and deliveries. Proposals can expire and return, so count actual fields separately. Winter covers the 90 dawns from 1 December to 28 February. Subtract day 152 from day 242 for winter counters. Grain delivered by 31 October uses day 122. Ready days include edible stocks in the hall, storehouse and cottages, including emergency reserves. They exclude unprocessed grain and raw fish. The simulations sample decisions using the existing offline stand-in. They use the same weather year and starting village, so the results cannot establish a long-run survival probability.
