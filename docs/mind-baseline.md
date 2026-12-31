# Mind Rebuild · Stage 7I.0

**Control period closed, 31 December 2026.** The first two complete days after the winter changes show where to look next. Residents made 37 trips to pass on news. They made two successful requests for help. We should examine the purpose and outcome of those trips before assuming that requests, or company itself, are taking over their lives.

[Roadmap](roadmap.md#7i-mind-rebuild) · [How choices are traced](decision-tracing.md) · [Firewood trials](firewood.md)

## Live baseline

The firewood release began partway through 25 January 1313. We kept **26–27 January 1313**, days 178 and 179, minutes 256320 up to but excluding 259200. The village ran at day/night pace with the Mind Rebuild switch off. The separate gift repair went live on day 180. Exclude the deployment day from before-and-after comparisons.

The read-only extract at 12:57 UTC on 31 December covered **26–27 January**, all 18 adults and two full days of hunger monitoring. Eight children were living in the village. At the current pace a village day takes five real hours. Two days give a starting point for measuring changes. They cannot tell us how common a rare event is, or how the village behaves across a season.

| What the record shows | First two days |
| --- | ---: |
| Fresh actions started | 647 |
| Comfortable, uncommitted choices with a feasible interest | 382 |
| Those choices with an interest in the final menu | 382 |
| Interest chosen at those opportunities | 40 |
| Interest chosen at other times | 2 |
| Sessions with a confirmed finish | 42 |
| Hands-on time, excluding travel | 30 h 10 min |
| Adults completing at least one session | 16 of 18 |
| Lowest ready food at dawn | 27.0 village days |
| Hungry adult mornings / episodes lasting two hours | 0 / 0 |
| Missed child breakfasts / cold hearths / broken promises | 0 / 0 / 0 |
| Mean Stamina / Morale at the last fresh turn per adult per day | 90.22 / 69.03 |

The 42 sessions included 21 whittling, 10 stitching, six practising the pipe, two playing with children, two singing and one angling. The village averaged **50.3 minutes per adult per day**. A session may advance an unfinished piece. It does not tell us what the maker wanted to do with it.

When a hobby was on offer during free time, residents chose rest 86 times, work 77 times, ordinary social visits 68 times, reports 44 times and a hobby 40 times. Other choices included leisure, personal matters, food, inspections and requests. Giles had 38 opportunities and Oswin 18, with no hobby sessions. Giles chose eight social visits and seven reports. Oswin worked nine times and rested five. Check that these choices remain open. A higher hobby count alone would tell us very little about agency.

### What took them to a neighbour

Of 81 attempts to pass on news, 37 involved setting out for someone else. Those trips concerned work 26 times, the storehouse ten times and the oven once. From the start to the end of the actions, the trips took **7 h 49 min** including travel, conversations and missed visits. The 44 on-the-spot reports took **1 h 28 min**. These are costs in residents’ time. The pilot may save only a fraction of it.

Across all 81 attempts, 64 reached the other person and 17 missed. Of the 64 delivered accounts, 62 concerned work or stores. The other two concerned a fishing spot and bilberries. Thirteen of the 62 repeated a fact already passed on somewhere in the village. A different recipient may still have learned something. Three accounts were over a day old.

Both delivered requests in the window concerned flour. One other attempt failed. There were 18 standalone oven inspections. No two requests from the same person for the same provision were less than a day apart. Looking back to the reply uncovered a useful case.

- On 25 January Maud asked Hugh for flour at 08:12. He declined at 09:27.
- At 08:17 on 26 January she asked William, 24 hours and five minutes after asking Hugh and 22 hours and 50 minutes after his answer. Both readings were zero. She withdrew the request at 13:47 after receiving newer evidence.
- Mabel asked William at 14:37. This was her own request. Separately, Agnes retained a request from the previous day and William completed it one minute later.

This is why the [report](../tools/mind-baseline.mjs) follows the person, provision, helper, evidence and reply. Its repeat counts flag cases to inspect. A matching quantity alone cannot establish whether the resident saw a delivery or a new hardship in between.

### Model use

| Worker | Charged requests | Recorded tokens | Peak rolling hour | Mean response | Slowest |
| --- | ---: | ---: | ---: | ---: | ---: |
| Actions | 656 | 836,632 | 153,956 | 0.328 s | 1.610 s |
| Goal reviews | 25 | 179,137 | 25,735 | 7.066 s | 10.115 s |

The combined charge was **1,015,769 tokens** across those two workers in ten real hours. The workers can peak at different times. Charge totals include replies that did not lead to a fresh action. Residents waited 36 village minutes across started actions, at most four minutes for any one start. The study makes no additional model requests. Other workers and monetary costs are outside this count.

## Village-wide pilot

Full Personal Agency, Interests and Happenings were all active in the live village before Mind Rebuild began. The first three-resident setting lasted 14 village minutes on 28 January. At minute 260177, `VILLAGE_MIND_REBUILD=quiet` applied the new rules to all 18 adults. At minute 260231, all 18 [private histories](mind-characters.md) were enabled. Use the earlier two-day window for the comparison. Shared work and relationships make residents within one village an unreliable control group for each other.

- **Requests.** Remember the latest declined or withdrawn request for each ordinary provision privately. A new witness or helper on its own leaves the question settled. An actual change in the count, news that the required input has arrived, urgent hunger or cold, a short household breakfast or a newly short public wood tally can reopen it. A delivery of the requested item retires the old low reading. A fresh shortage must be observed before asking again. Still require actual grain to request grinding or protect the oven check.
- **Reviews.** An open request can be reconsidered once as its deadline approaches, even if only the original dated evidence exists. New information remains eligible. Urgent needs keep ordinary care options available. An attempt to withdraw that fails to reach the helper leaves the request open.
- **Reports.** Keep routine counts and work news for nearby conversations while they are fresh. Preserve trips for a relevant shortage, an obligation or proof. Keep knowledge of a new fishing bank or forage patch separate. Passing meetings no longer invent a shortage conversation from a global stock reading.
- **Recall.** Rank memories for both ordinary actions and goal reviews after excluding unchanged counts. Keep the dated evidence, current stock observation, promises, personal moments and missed meetings. Each resident's own knowledge determines whether news repeats what they knew.

### Rehearsal results

On the private 25 January save at 10:09, the released engine drove a single timeline until each adult first reached a fresh choice. We compared the old and new menus at those identical moments. The simulation used the existing standing instructions and made no external calls.

| Across 18 decisions | Released rules | Local pilot |
| --- | ---: | ---: |
| Feasible work and store reports without a request ID | 208 | 31 |
| Such reports actually shown | 18 | 9 |
| Free choices with an interest available | 17 | 17 |
| Free choices with an interest shown | 17 | 17 |
| All options shown | 216 | 215 |

These are **options**, including alternatives for different recipients. We have no evidence of how the residents would have used the revised menus yet. The copy predates the firewood rollout, so keep these results separate from the January 26–27 measurements.

The recovery exercise gave the copy a new memory marker and started an available stitching session for Edith at 10:15. It saved the village mid-action and turned the pilot off. Removing the switch left the whole save unchanged, including stock, open promises and progress. The current code, [deployed gift repair](https://github.com/nam37/dalecrest/commit/0f565454b96c49477a345e1f5f65cdd116e03c09) and [pre-rebuild tag](https://github.com/nam37/dalecrest/tree/pre-mind-rebuild-2026-12-31) each completed the sitting once. State and events matched through 11:15. This was a scripted compatibility check. Edith did not independently choose that sitting.

A separate disposable PostgreSQL test switched off with an action and goal review pending. Both replies were superseded. The next ordinary action applied once. [Engine tests](../mind-rebuild.test.mjs) also exercise a late receipt after withdrawal, a failed visit, a new shortage, a deadline, an empty barn, duplicate recall and reloads.

## Repeat the measurement

Use an authorised read-only connection. Store the extract privately in a git-ignored directory. The [SQL](../tools/mind-baseline.sql) uses one read-only snapshot. It exports timing, counts and identifiers. It excludes prompts, answers, dialogue and memory text.

```sh
psql -XqAt -v ON_ERROR_STOP=1 -v first_day=178 -v span=2 -f tools/mind-baseline.sql -o .local/mind-pilot/current.jsonl
node tools/mind-baseline.mjs .local/mind-pilot/current.jsonl
```

The query uses only completed days, with `span` between one and fourteen. It looks back two days for the previous request and answer. It reports each adult, even those with no decisions. For later comparisons choose a new start day and keep the span equal. Check `pilotTurns` against the intended cohort. A pilot mark during the control period would invalidate it.

- [Own time](../engine/own-time.mjs) uses a conservative filter for daylight, health, household food and outstanding promises. A fresh action may be a hobby even when that filter is false. The trace links choice, arrival and completion. Count each successful trace once. A resident who arrives at a site works on that tick. An on-site action starts work on the next tick. Missing and interrupted outcomes have separate counts.
- Welfare uses the [same dawn records](../admin-welfare.mjs) as the admin panel. The hunger watch counts episodes reaching 120 consecutive minutes. The final fresh decision per adult per day supplies the Stamina and Morale sample. These are observations at choice time. The low point at dawn may differ from an intraday minimum.
- Day/night pacing uses 15 seconds per village minute from 06:00 to 22:00 and 7.5 seconds overnight. Compare elapsed time between logged starts to those intervals. The first two days had a spread of 8.4 seconds. A spread over 60 seconds flags possible downtime or a rate change for investigation.
- The live hunger watch keeps 14 complete days plus today. A saved earlier extract may be passed as a second argument to recover expired days. Only complete hunger days with the same starting window and matching choice history are accepted. Other data always come from the newest extract. Treat any remaining gaps explicitly.

## Repeat the rollback check

Use a disposable checkout or scratch directory and an authorised private save with full Personal Agency. The rehearsal expects the 25 January copy with a storekeeper and an available stitching or whittling session. Extract `engine/`, `sim.mjs`, `public/` and `package.json` from the two Git references above into separate directories with `git archive`. Then run the [rehearsal](../tools/mind-rehearsal.mjs) from the repository root.

```sh
node tools/mind-rehearsal.mjs path/to/save.json path/to/release path/to/checkpoint
node --test mind-rebuild.test.mjs tools/mind-baseline.test.mjs tools/mind-pilot-db.test.mjs
```

The integration test uses `DALECREST_TEST_ADMIN_URL` to create a temporary database on a test server. Without it, the integration test skips. Never point this variable at the live service.

To stop the pilot, set `VILLAGE_MIND_REBUILD=0` and restart the affected service on the compatible release first. Confirm the clock advances, pending replies from the prior mode are superseded, active work resolves once and fresh menus return. Keep the gift repair where possible. The tag predates that repair. Follow the [recovery procedure](roadmap.md#reversing-a-pilot) before any code or database rollback.

## Before advancing

Keep comparisons at the same pace. Investigate coverage, cost or welfare warnings as the pilot proceeds. Inspect the purpose and outcome of a sample of reporting trips, including ones a resident abandoned. Compare later choices for residents with many opportunities and few sessions. Keep character sheets, new dialogue and additional workers for their own stages. A fuller menu or more frequent hobby starts would not, on their own, tell us whether someone pursued a purpose they chose.
