# Dalecrest's afternoon with longer memories

**29 January 1313, 1:29–4:29 PM village time** · Two three-hour Codex trials on 31 December 2026

The expanded run cleared every review waiting at the start by 1:40 PM. Residents spent **105 more minutes on interests** across the village, an increase of 31%. Two more adults took part. Time spent on named craft projects stayed at 90 minutes. One pair of afternoons is enough to show what the system can do, but the difference also reflects the particular choices and events of the day.

## What people did

| Across 18 adults | Previous rules | Expanded rules |
| --- | ---: | ---: |
| Hands-on interest minutes | 337 | 442 |
| Share of the 3,240 available minutes | 10.4% | 13.6% |
| Adults who spent time on interests | 10 | 12 |
| Completed practice sessions | 9 | 11 |
| New handwork projects accepted | 1 | 2 |
| Active projects at the end | 2 | 3 |
| Minutes working on named projects, included in interests | 90 | 90 |
| Minutes in ordinary jobs | 600 | 501 |
| Time in company, minutes | 657 | 580 |
| Minutes responding to village events | 142 | 273 |
| Spoken openings actually heard | 11 | 7 |
| Minutes eating | 145 | 148 |
| Adult-minutes at hunger 80 or above | 0 | 0 |
| Lowest ready food reserve, village days | 40.59 | 40.59 |
| Mean morale at the end | 70.44 | 71.61 |
| Mean stamina at the end | 78.56 | 78.22 |

Mabel, Robin and Elena each spent 35 minutes playing pipe in the expanded run. Bartholomew spent 35 minutes playing in the control. Giles went from a single minute of interest time to 36 and finished a solo performance. Nobody joined him. Those differences account for all 105 extra minutes.

Henry started a handwork project in both runs. Alice also started one under the expanded rules. Stephen gave Thomas an elder whistle in both. William spent the same 35 minutes on a search for salt in both runs and found no brine. Neither branch started a new exploration pursuit.

Bartholomew approached Amice about the smoke blowing across the lane both times. In the control, she was not ready to hear him. In the second run he brought a jug and two cups, waited until the jug was empty to raise the subject, and they were speaking again by 4:27 PM.

## Why the ending queue grew

| Review measure | Previous rules | Expanded rules |
| --- | ---: | ---: |
| Waiting at the start | 12 | 12 |
| Original requests completed | 9 | 12 |
| New requests during the afternoon | 0 | 14 |
| Reviews completed in total | 9 | 18 |
| Different adults reviewed | 9 | 15 |
| New goals accepted | 8 | 13 |
| Goal revisions accepted | 3 | 6 |
| Village minutes unable to fund the next review | 171 | 131 |
| Waiting at the end | 3 | 8 |
| Oldest outstanding wait at the end | 6 h 31 min | 2 h 17 min |

The expanded branch had no backlog for about half an hour. At 2:12 PM a chimney spark set Rohese Hollis's thatch alight. Nine people became due for a review. By 3:12 PM Agnes, Oswin, Maud and Stephen had put the fire out. The roof was scorched but intact. Four more reviews became due. The reconciliation two minutes before the end added one more.

Six of the thirteen fire-related requests were addressed. All eight remaining reviews came from the afternoon's events, seven from the fire and one from making peace. There was no fire in the control. The comparison supports tracking the age and cause of waiting requests alongside the headcount. A future experiment could group successive updates about the same incident for a resident who has just reflected on it.

## What changed in the requests

Both runs used the same 18 reviewed adult histories, eight children, one existing project and the same day/night clock. The starting point was a read-only copy of the 31 December 18:13:13 UTC pre-deployment backup. Both branches ran in `turns` mode with full Personal Agency, Interests and Happenings. Sunset was around 4:31 PM. Three village hours represented 45 real minutes at the saved pace.

| Measure | Previous rules | Expanded rules |
| --- | ---: | ---: |
| Rolling review limits, real hour / real day | 120k / 720k | 240k / 1.44M |
| Fresh actions / adults making them | 82 / 17 | 93 / 18 |
| Action minutes blocked by the budget | 0 | 0 |
| Average memories in each action / review | 4 / 10 | 8 / 16 |
| Luna / Terra action requests | 82 / 0 | 81 / 12 |
| Haiku / Sonnet review requests under the production rules | 9 / 0 | 13 / 5 |
| Estimated OpenAI tokens for the afternoon | 160,130 | 193,177 |
| Estimated Anthropic tokens for the afternoon | 70,781 | 150,546 |
| Estimated action and review cost for this window | $0.034 | $0.218 |

Eight Terra turns involved an active relationship goal, two an unfinished matter and two a personal plan. These are the options offered at decision time. The resident still chooses freely. The [admission rules](mind-turns.md#recall-and-consequential-decisions) count the preceding real hour, including calls before this afternoon. This explains why the short trial could exceed one in ten actions and one in four reviews.

Codex made 91 fresh decisions in the control and 111 in the expanded run. The sessions reported 1,055,103 and 1,331,556 tokens respectively, including their own overhead. Codex used Luna and Terra for actions, with Terra standing in for both Claude reviewers. **The trials made no production API calls.** They test Claude's proposed inputs and scheduling. They cannot establish how Claude itself would answer.

Each branch replayed through the final engine using only the saved answers. Every request matched and each ending village matched its original run. The engine validated actions and evidence, retained existing activities and held the cohort fixed. The trial counts full reservations and omits live API latency. Production replaces reservations with the provider's token counts, so the simulated queue can overstate budget delays. The residents' choices and resulting events differed between branches.

## A 31-day spending estimate

| Assumption | OpenAI tokens | OpenAI USD | Anthropic tokens | Anthropic USD |
| --- | ---: | ---: | ---: | ---: |
| Previous rules at last week's volume | 129.33M | $19.95 | 19.26M | $10.38 |
| Expanded rules at last week's volume | 137.33M | $37.84 | 20.28M | $24.70 |
| Expanded rules if the trial's call increases persist | 155.46M | $40.34 | 37.75M | $38.82 |
| Busier action rate and full 1.44M review tokens every day | 155.46M | $40.34 | 47.42M | $40.42 |

The weekly-volume case is about **5.08M tokens a day** across both providers, including the Daily. The busier case is about 6.23M a day. The older 5.1M figure was a planning estimate. These scenarios fall below the separate $50 monthly targets at the sampled mix. They are estimates before credits. A change in output length, cache use or activity can change the cost. The $60 warning in [Reports](admin-control-panel.md#monthly-ai-spending) is advisory.

The seven real days ending 31 December at 17:40 UTC contained 14,750 actions and 473 goal reviews. All the scenarios keep the Daily at that week's rate, including 17 calls per provider. The busier case scales actions by 93/82 and reviews by 18/9. It is a sensitivity check because the second run included a fire. For sustained traffic the [estimator](../tools/codex-forecast.mjs) applies the rolling model ratios, the daily Terra and Sonnet token limits and the overall daily review allowance. The full-review row assumes the same response mix. Higher prices or longer replies could increase the cost.

### Calibration

The [Codex trial guide](codex-trials.md#comparing-the-two-review-budgets) describes the inputs. The sample comprised 121 real Luna turns and 14 real Haiku reviews after the earlier deployment. It uses only aggregate byte and token counts. Each simulated request and compact answer was priced using its own size and that role's observed token-to-byte ratios. Terra actions use Luna's estimated token density and cache proportions. Sonnet reviews use Haiku's, including an approximation for unobserved reasoning. The [OpenAI](https://developers.openai.com/api/docs/pricing) and [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing) standard model rates differ by tier. The trial does not measure provider billing.

```json
{
  "action": {
    "inBytes": 981924, "outBytes": 28174, "input": 228174, "output": 7853,
    "reads": 0, "writes": 227811, "callsPerDay": 2107.1428571428573,
    "otherTokensPerDay": 56979.71428571428, "otherUsdPerDay": 0.079723
  },
  "review": {
    "inBytes": 222134, "outBytes": 13469, "input": 90703, "output": 18296,
    "reads": 0, "writes": 0, "callsPerDay": 67.57142857142857,
    "otherTokensPerDay": 89829.28571428571, "otherUsdPerDay": 0.24366314285714283
  }
}
```
