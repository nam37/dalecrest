# Stage 7G · Personal Agency

The next stage, [Commitment](commitment.md), follows the people who turn a private interest into a public question. The measurements below describe the original 7G pilot.

**What does a resident want to do when the village can get by without them for a while?** The first trial follows people who go out because they are curious about a particular place. They can change their minds, turn back, tell a friend or keep the experience to themselves.

[Roadmap](roadmap.md#7g-personal-agency) · [How to trace a choice](decision-tracing.md#follow-a-personal-pursuit) · [Village Welfare](admin-control-panel.md#village-welfare) · [Trial runner](../tools/agency-trials.mjs)

## What changed over 90 days

**Residents spent much less time on practical checks and requests. What changed most about their personal lives was the likelihood of going back to a place that interested them.** In all 12 pairs, more people returned to the same place and average morale rose. Time devoted to interests increased in 11 pairs, by about three minutes per person per day in the January villages and eight minutes in the July villages.

The [main comparison](agency-recent.csv) uses recent choice rates, six matched pairs per starting save and ordinary Exploration available on both sides. Each cell compares the average for the existing village rules with the average for the full pilot. The January village had 18 adults. The July village began with 24 and one child came of age. Both saves use the same map. These were offline simulations with stand-ins for both decisions and goal reviews. [How closely they match recent choices](#checking-the-stand-in-against-recent-choices) matters, especially for food and summer work.

| Per resident per day, in minutes | January start, ordinary → pilot | July start, ordinary → pilot |
| --- | ---: | ---: |
| Practical checks, reports and requests | 90.8 → 27.4 | 54.7 → 23.3 |
| Personal interests, including walks | 46.3 → 49.2 | 46.3 → 54.1 |
| Interests other than walks | 44.1 → 45.3 | 44.4 → 49.8 |
| Company and social activity | 49.1 → 54.6 | 55.0 → 54.1 |
| Rest, including sleep | 861.8 → 918.7 | 902.8 → 907.1 |
| Work | 247.2 → 253.0 | 250.9 → 271.2 |

In the winter villages the largest increase was in rest, mostly during the day. In summer it was work. Residents also had more chances to do something of their own. The [opportunity estimate](#how-to-interpret-the-numbers) rose from 330 to 408 minutes in winter and 338 to 383 in summer. It counts time after a choice that offered a pastime, even when the resident chose to rest or work. Looking at each person across the six variants, 15 of 18 in winter and all 25 in summer spent more time on interests on average.

| Over 90 days | January start, ordinary → pilot | July start, ordinary → pilot |
| --- | ---: | ---: |
| Completed walks per village | 52.5 → 96.7 | 61.0 → 144.3 |
| Residents revisiting the same place on another date | 4.7 → 13.3 | 5.5 → 19.2 |
| Residents following the same version of a plan on multiple dates | 0 → 5.7 | 0 → 9.0 |
| Repeat attempts to pass on the same practical report | 507.7 → 217.5 | 959.2 → 331.7 |
| Ordinary visit choices | 2,220.0 → 2,291.2 | 3,519.5 → 3,101.3 |
| Average stamina | 86.8 → 90.3 | 90.3 → 90.5 |
| Average morale | 63.3 → 66.7 | 66.4 → 67.5 |

**What a plan added.** In a separate 30-day comparison, everyone could hear stories and take walks but declined every plan. By day 30 an average of 1.5 people in winter and 2.8 in summer had returned to a place. With plans those counts reached 4.7 and 7.0, even though time on interests rose by only 1.7 and 0.1 minutes a day over the always-decline setting. Across the full pilot, 908 of 1,446 completed walks followed a plan. Thirteen interrupted walks earned no credit. The reviewer sampled legal options, including passing. A live reviewer could take up fewer plans.

**What they found.** The brine spring turned up in four of six January controls and all six January pilots, each time on an exploratory walk. All twelve summer villages discovered it, eleven by foraging and one by exploring. The [earlier rates](#would-the-result-survive-different-assumptions) gave different results, including a January pilot that never found the spring. Returning to a place remained more common even with discovery disabled.

**Food and obligations.** These are totals across the six villages on each side, so a difficult day in one village is visible.

| Total over six runs | January start, ordinary → pilot | July start, ordinary → pilot |
| --- | ---: | ---: |
| Adult mornings with hunger at dawn | 21 → 1 | 0 → 0 |
| Episodes of at least two hours at hunger 85 or higher | 26 → 10 | 2 → 0 |
| Child breakfasts missed | 0 → 1 | 0 → 0 |
| Promises kept | 105 → 91 | 270 → 261 |
| Promises broken | 1,307 → 189 | 126 → 100 |
| Broken promises where the helper had a chance to act | 56 → 53 | 80 → 71 |

Most of the change in broken promises came from making fewer agreements that the helper never had a chance to fulfil. The number kept fell too. No helper picked a walk or a conversation about one while owing a promise that later failed. [Two winter shortages](#two-winter-shortages) illustrate why the totals still need watching.

**Model budget.** Estimated action reservations per village day fell in all 12 comparisons, averaging 733,105 → 483,351 tokens in winter and 752,569 → 655,508 in summer. Only the winter controls hit a limit, with 2,423 resident-minutes of waiting in total at the individual cap. [Goal reviews](#token-allowances) cost about 6% more per sample with an active plan. No paid model calls were made. These estimates cannot establish actual savings.

## What a life can look like

On 30 July Mélanie Carter chose a question. “I want to follow a game trail through the coppice just to see where it leads.” She went that afternoon, returned on 26 August and went again on the morning of 30 August. She left the game alone each time. Twelve minutes after the third walk she decided she had seen enough. All three outings followed the same version of her plan.

Alice Brook got curious about the riverbank. On 8 March Rohese Hollis told her she had spent an hour watching the water. Alice asked the way the next day. Rohese gave her directions on 10 March and Robin Marsh told her about the eddies on 11 March. On 18 March Alice went to look for tracks in the mud. She told Martin Turner about her walk the next day, put the idea aside on 21 March and let it go on 24 March.

These are recorded events from July variant 1 and January variant 2 in the earlier-rate comparison, both with the spring discovery chance set to zero. A local stand-in selected the actions and plans. The dates belong to the simulation. Neither story describes a live resident’s decisions.

## How the pilot works

**Keep meals routine where it is safe.** A resident can keep an existing meal instruction for three days instead of two. When hunger becomes urgent, eating can interrupt a repeat shift or sleep routine. Repeated observations of the same shortage can confirm earlier evidence. A known lack of barley can explain why a miller cannot help, without a trust penalty. Another delivery, contradictory evidence or an approaching deadline can still reopen a request. The pilot leaves production, yields and food reserves alone.

**Give news a reason to travel.** Once a resident has passed on an ordinary oven count, storehouse count or work report, the listener can carry it further. A failed visit leaves the report available. Evidence can still reach the person who asked for work or someone involved in a related open request. New readings and new work get their own chance.

**Begin with something the resident knows.** A completed outing, watching the river, a hunt or hearing about a walk can suggest a question about the coppice, riverbank or Lower fell. New suggestions use experiences from the last fortnight. The existing goal reviewer can choose one optional plan alongside the four ordinary goals. It can supply a private first-person reason. Starting, revising, pausing, resuming, finishing and abandoning a plan leave a versioned record. A resident can simply keep the day open.

**Remember selectively.** Each resident has a short personal history and a record of the places that caught their attention. A goal review or the first suitable funded action of the day can also look back through up to 240 of that resident’s archived observations for up to 16 candidates. One relevant memory can replace redundant material within the existing three action memories, subject to a byte limit. Ongoing promises and missed meetings are protected. The daily briefing can be sent once, from 06:00 to 21:00 village time. A failed response does not create another briefing that day. The plan and its supporting evidence survive a restart.

**Leave room to choose.** A free morning can include an interest even before a first shift. The resident can pick from up to two pastimes alongside other actions. Unfinished work on a piece keeps its place. A plan can have priority once in the morning and again after lunch if something else intervened. Picking a different offered pastime ends that priority for the day. The walk can still come up in the regular rotation.

**Check before leaving and along the way.** A plan needs a reachable destination, suitable weather and enough daylight for the trip home. Illness, low reserves, an accepted promise or hungry children can rule out a walk. An outing interrupted by a duty, a moot or deteriorating conditions earns no visit or search. A completed return records what happened, even if the resident found nothing.

**Let a story travel.** A resident can tell a nearby friend, ask about a route, answer or decline. A reply gives the direction from the village green. Both participants remember the exchange. The listener can act on it later and gets no credit for someone else’s visit. Normal chance encounters continue. The [salt rules](saltworks.md) decide whether a completed visit qualifies for a search. A goal cannot reveal a hidden deposit, raise the odds or grant a second search.

## Two winter shortages

In January variant 2 with recent rates, Idonea Barrow missed breakfast on 25 January. Maud and William’s cottage had three portions of preserved food for four children. The other four children in the village ate at home too. The hall had no breakfast to offer. At dawn, the reserve showed zero days of food, ready or unprepared. The first walk that day began at 10:37. By 11:00 the shared stores held four cooked portions and ten fish. Idonea ate at home the following morning. The diagnostic replay matched all 8,668 records in the first 30 days of that pilot.

In the first January pilot with recent rates, seven residents crossed the two-hour hunger threshold on Monday, 26 February. The dawn report had counted **zero** hungry adults. A replay matched the first 37 days, including 10,823 actions and events. Firewood had reached zero by 20:00 on Saturday. Woodcutting was unavailable on Sunday, the [day of rest](../engine/workday.mjs). On Monday at dawn the village had no ready meals and about 2.19 days of potential meals in uncooked food. At 08:00 the shared stores held 12 fish, 12 portions of meat and no firewood. Wood returned by 09:00. By 15:00 every adult was below the hunger threshold.

Five of the seven had no meal option at any of their high-hunger choices that morning before the two hours elapsed. One had chosen to eat, and one had seen two meal opportunities and passed. None was exploring when the threshold was crossed. The evidence points to a gap between available ingredients and ready meals. It cannot establish which earlier choice caused that gap.

Village Welfare now counts prolonged hunger between dawns, even with Personal Agency off. The count is read-only. The pilot leaves Sunday working hours, heat and food yields unchanged. To inspect a particular episode, run a single variant with `--recent --paced --choices --meals` and a new JSONL path. The log includes hourly fuel and food counts, high-hunger menus, missed breakfasts and meal outcomes.

## Would the result survive different assumptions?

The [earlier-rate trials](agency-trials.csv) keep the choice rates used for Stage 7F. Each cell below compares averages across six matched 90-day runs, with ordinary Exploration on both sides. The last two rows disable spring discovery in both villages.

| Measure | January start, ordinary → pilot | July start, ordinary → pilot |
| --- | ---: | ---: |
| Minutes on practical errands per resident per day | 35.9 → 18.3 | 35.9 → 17.1 |
| Minutes on interests per resident per day | 72.5 → 72.7 | 78.2 → 82.0 |
| Minutes on interests other than exploration | 70.4 → 68.9 | 75.8 → 76.7 |
| Walks completed | 48.7 → 91.3 | 77.7 → 174.0 |
| Residents revisiting a place | 5.2 → 13.5 | 8.8 → 21.3 |
| Walks with discovery disabled | 45.7 → 90.3 | 66.8 → 149.7 |
| Residents revisiting a place with discovery disabled | 4.3 → 12.8 | 6.3 → 20.5 |

The increase in repeat visits survived all 12 comparisons without a discovery. In the summer runs with discovery disabled, broken promises rose from 40 to 49 in total, with increases in five of six pairs. Six of the nine extra failures were baking commitments. No helper chose an exploration outing or walk conversation while owing one of those missed commitments. Other activities could still compete for time. With discovery enabled, summer failures fell from 40 to 21.

**What people talked about.** Detailed logs reproduced the first 30 days of each of the 12 ordinary pairs. Repeat attempts to pass on the same practical fact fell from 179 to 62 per winter village and from 303 to 98 per summer village. Ordinary visit choices were nearly unchanged in winter (1,792 to 1,783) and fell in summer (2,286 to 2,022). The pilot added 116 and 173 choices about specific walks, respectively, including questions and refusals. Attempts include meetings that never took place.

**Where the change starts.** With the earlier rates, routines alone cut practical errands from 34.3 to 16.9 minutes per winter resident per day in the first month. Interest time also fell, from 72.1 to 66.5 minutes. The full pilot brought it back to 68.6 minutes by day 30 and 72.7 across the full 90 days. The routines and recall settings produced identical actions in all 12 pairs, as expected for a chooser that cannot read the replaced memories. The recall comparison tests prompt size and opportunity for recall.

**Starting small.** Three additional 30-day pairs in the reproducible eight-adult demo averaged 8.0 → 17.7 walks, yet interest time fell from 62.3 to 59.3 minutes per resident per day. A walk can take the place of another hobby.

## How often should a plan come up?

Giving an active plan priority every time made walking unusually common. In the winter village, time on other interests fell from 70.4 to 66.1 minutes per resident per day. Offering priority only once a day made it harder to pick the idea back up when something else intervened. The pilot allows a second chance after lunch, while protecting unfinished work and respecting a choice of another pastime.

These [earlier prototypes](agency-alternatives.csv) used the original choice rates, with six 90-day runs per start. The first two columns count walks in the village. The next two count people who completed the same version of a plan on at least two different dates. The last two measure minutes per resident per day.

| Prototype | January walks | July walks | January repeat planners | July repeat planners | January other interests | July other interests |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Every eligible choice | 190.5 | 336.5 | 12.2 | 19.8 | 66.1 | 74.3 |
| Once a day | 92.7 | 121.8 | 4.3 | 6.0 | 68.6 | 78.1 |
| Morning and afternoon | 100.0 | 170.2 | 7.0 | 10.8 | 69.9 | 78.3 |

The third prototype also tightened the rules for meetings and accepted work. A July run exposed an 88-minute delay for one resident who kept offering neighbours the same work reports. The final pilot limits ordinary relays after a successful delivery, keeps direct obligations open and gives a distinct answer when someone asks for directions. These prototypes show how the design evolved. They are separate from the final comparisons.

## What was tested

- The [historical replay](../tools/agency-replay.mjs) found 2,919 attempts to pass on practical reports among 31,573 applied choices. On 905 of those attempts, the speaker had already tried to share that same fact. The count includes visits where the neighbours may have missed each other.
- The shorter history with complete request bodies contained 7,368 applied choices, including 895 forced reviews. The new rule would have treated 722 as confirmation, including 656 readings of unchanged empty flour bins. Another 147 involved changes and 26 were near a deadline. The original record cannot tell us what those residents would have chosen instead.
- [Engine tests](../agency.test.mjs) cover a household running out of meals during a walk, a choice after working memory has turned over, changing direction, stale offers, interruptions, private interests, second-hand knowledge and explicit refusal.
- A [PostgreSQL test](../agency-db.test.mjs) sends fixture responses through the real review and action paths. It exercises a blocked budget, duplicate application, a public record, switching the pilot off and on, finishing a walk across a restart and tracing the outcome back to the observation. A later sighting cannot become evidence for an earlier decision.
- The [matched simulations](../tools/agency-trials.mjs) start with ordinary [7F Exploration](exploration-study.md) available on both sides. The January save begins on 21 January 1313 at 12:21 with 18 adults and no grain or flour. The July save begins on 1 July 1313 at 07:51 with 24 adults and stores of both. Immigration is disabled. One child reaches working age during the summer runs. Daily rates use the actual minutes residents were present.
- Six variants per starting save use paired world and action seeds. Different actions naturally change which random draws are used later. Day 30 and day 90 on one run are cumulative checkpoints. The first 30 days count once. Eighteen overlapping control runs matched the earlier Exploration study on decisions, estimated tokens, walks, returners, discoveries, food outcomes, broken promises and wellbeing.

### Checking the stand-in against recent choices

The original action model for the offline study uses [7,000 earlier choices](../tools/standin-policy.json). People were much more likely to choose a visit in those records. That makes the comparison useful for continuity with 7F, but it underestimates the current attention paid to supplies.

The [second set of rates](../tools/agency-policy.json) uses the earliest 5,500 of the 7,368 retained choices, all before the January starting save. The file contains the training period and counts by category, job, time and need. Both versions then scored the same 1,868 later menus, which were held out of the fit. Each percentage is the mean chance of selecting that category over **all** those menus, including menus that lacked that option. This checks what the stand-in tends to do when given an actual choice. It does not test its ability to predict a particular person’s decision.

| Kind of choice | Recorded choices | Earlier rates | Recent rates |
| --- | ---: | ---: | ---: |
| Practical checks, reports and requests | 43.84% | 22.44% | 40.51% |
| Rest | 18.31% | 12.82% | 19.56% |
| Work | 13.76% | 22.60% | 13.81% |
| Visits | 6.00% | 17.47% | 6.38% |
| Eating | 5.57% | 3.17% | 3.62% |
| Interests | 3.37% | 7.33% | 3.55% |
| Other choices | 9.15% | 14.16% | 12.56% |

The recent rates give a closer match on these menus. They still understate eating. They come from a winter fortnight on one map, so summer work is less well represented. The two simulations use the same action selection algorithm, goal reviewer, clock, starting saves and seeds. Changing the action rates does not change the live planner or the previous Exploration study.

### How to interpret the numbers

The action stand-in uses [recorded choice rates](../tools/interest.mjs) by time, need and type of activity. It cannot read prose or reason about a personal intention. Walk conversations share the visit category. The separate reviewer samples uniformly from legal plan options, including keeping things as they are, at most once in three days per resident. It leaves ordinary goals unchanged. This is a test of the choices the engine makes possible. It can overstate adoption and changes of mind. The actual model may take up few or no plans.

Both sides retain the earlier study’s assumption that residents pass up deliberate salt scouting. Normal foraging and qualifying walks still have their usual chances. The no-discovery comparison sets only the spring chance to zero. The simulation makes no external requests, uses no paid model tokens and never reads or writes a live village.

**Opportunity** is an estimate. After a fresh choice offered an interest without a pressing need or an accepted duty, count up to the first hour of the following activity, even when the resident chose something else. It can overlap with time spent on an interest, a visit, work or rest. Do not add those minutes together.

**Time spent** on interests, company and practical decisions uses the activity selected at a fresh choice, including travel. Personal interests include pastimes, skills, deliberate skill work and composing. Company includes leisure, visits, festival activities and conversations about particular walks. Practical decisions count inspections, reviews, requests, reports, retaining or withdrawing a request and releases. These categories include some non-food work. A person angling for pleasure is still pursuing an interest if they bring home supper.

**Returning** counts distinct residents who chose and completed walks on different village dates. Revisiting a place requires the same destination. Returning to a plan requires the same goal identifier and version. A plan can begin with a friend’s story, so a first trip under a plan need not be a return visit. A walk after a story shows the order of events without establishing the story caused it.

**Safety** uses hungry adult mornings and missed breakfasts from the village’s dawn report. Prolonged hunger counts episodes of at least 120 consecutive minutes at hunger 85 or above. Cold minutes use cold 70 or above. Night rest measures time resting from 21:00 through 05:39. Stamina and morale are sampled hourly. The comparison describes two starts on one map. There is no direct forecast of a live winter.

### Token allowances

The trial builds the same action requests as the app, using the in-memory history available in a save. It estimates reservations at one token for three bytes, rounded up, plus 80 tokens. The paced runs use 15 real seconds per village minute from 06:00 to 22:00 and 7.5 seconds overnight. They enforce 480,000 tokens per rolling hour, 48,000 per resident or 60,000 for Robin, and a 120,000-token burst allowance. The simulator supplies immediate answers without provider latency or refunds. A blocked attempt counts as a resident-minute of waiting.

Goal reviews have their own allowance of 240,000 tokens per rolling hour and 1,440,000 per rolling 24 hours. The [review cost check](../tools/agency-review-cost.mjs) compared 42 profiles with the same sample woodland memory and no archive lookup. Offering a pursuit added about 547 reserved tokens in January and 544 in July. With a sample private reason for an active plan, the increases were 630 and 626. That is about 6% of a review reservation. Each reservation covers half the request bytes rounded up plus a 4,096-token reply allowance. Actual billed usage and real waiting time require a live trial.

## Trying it locally

For a new eight-adult village, run the following without credentials. The first command compares the two settings. The second uses the full pilot and makes spring discovery impossible.

```sh
node tools/agency-trials.mjs --demo 3 30 off,full 0 ordinary --paced
node tools/agency-trials.mjs --demo 1 30 full 0 none
```

For an existing pre-discovery snapshot containing `world`, `actors` and `map`, use the same commands with the snapshot path in place of `--demo`. The January and July snapshots are private and excluded from this repository. Run each start separately. The optional final argument after the salt setting is a new local JSONL file for detailed histories. Keep that file private.

```sh
node tools/agency-trials.mjs save.json 6 90 off,full 0 ordinary --paced
node tools/agency-trials.mjs save.json 6 90 off,full 0 ordinary --paced --recent
node tools/agency-trials.mjs save.json 6 30 open 0 ordinary --paced --recent
node tools/agency-trials.mjs save.json 6 90 off,full 0 none --paced
node tools/agency-trials.mjs save.json 6 30 routines,recall,open 0 ordinary --paced
node tools/agency-review-cost.mjs save.json
```

For the conversation breakdown, use a new private log for each setting and variant. The replay groups attempts by speaker and fact. Visits, conversations about a walk and reports count chosen actions. A successful telling appears separately in the trial’s `stories` column. The replay supplies the final eleven columns of [the main comparison](agency-recent.csv), from `visits` to `promiseWait`. The first three wait counts give the cap reached. The last two flag waits while hungry or owing accepted work and can overlap.

```sh
node tools/agency-trials.mjs save.json 1 90 full 0 ordinary --recent --paced --choices choices.jsonl
node tools/agency-replay.mjs --choices choices.jsonl 30
node tools/agency-replay.mjs --choices choices.jsonl
```

The optional profile fitter reads a private directory containing `usage.json.gz` and `requests.json.gz` in the format described by [the replay script](../tools/agency-replay.mjs). Use `node tools/agency-replay.mjs private-directory --fit 5500 new-rates.json` to reproduce the held-out comparison with the original records. It writes only aggregate rates to a new file. Normal simulations already have both profiles.

### Turning the feature on or off

The default is off. With `VILLAGE_HAPPENINGS=1` and `VILLAGE_INTERESTS=1`, set `VILLAGE_PERSONAL_AGENCY` and restart the app. The existing goal reviewer needs `CLAUDE_KEY` to choose new pursuits. Use the existing Decisions setup for model-driven actions. Without a reviewer, the simulation never assigns residents ambitions automatically.

| Setting | What changes |
| --- | --- |
| `0` or unset | Ordinary 7F choices. Retain personal history and collect baseline measurements. |
| `routines` | Quieter provisioning, meal routines and explanations for blocked work. |
| `recall` | Routines plus selective memory. |
| `1` or `full` | Add personal plans, morning opportunities, return walks and conversations about places. |

An existing save starts without invented plans. Switching off hides the pilot and restores ordinary decisions without erasing any stored history. No new worker, provider or token allowance is required. Watching, the resident pane and the permanent resident record show the selected question and observable events. They omit private reflections and unused suggestions.

For a limited live trial, start with a measured week and compare it with a week of the pilot in **Village Welfare → Daily life → Time of their own**. The two complete seven-day periods exclude today. The dashboard uses resident-days with recorded choices and caps activity intervals at three hours. The offline study measures every simulated minute. Check coverage before comparing. Review who actually follows through, who loses time for other interests, food safety, obligations, billed tokens and waits before expanding.
