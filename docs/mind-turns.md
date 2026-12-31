# Five emotional drives and the resident turn

[Mind Rebuild](roadmap.md#7i-mind-rebuild) · Stages 7I.3 and 7I.4

Suppose Agnes has been working on a pair of mittens for Martin. She might want to finish them while she has a free hour. After an awkward meeting she might prefer a quiet spell fishing. Either way the engine can check what she did, how far she got and whether the two actually met. It leaves the reasons and the next choice to her.

## 7I.3 · Five emotional drives

[Drive readings](../engine/drives.mjs) describe the appeal of an experience right now. Each ranges from 0 to 100. A high value gives a resident a reason to consider something. There are no quotas, missed-drive penalties or automatic outings.

| Drive | What can make it stronger | What can satisfy it |
| --- | --- | --- |
| Belonging | Loneliness, time apart, an argument | Welcome company, thanks or a shared meal |
| Pride | Repeated work, shame or a public setback | Recognition, finishing a piece or keeping a promise |
| Curiosity | Tedium and a restless disposition | News, a discovery or trying something new |
| Ease | Fatigue, a worry, an open rift | Making peace, resting or a quiet pastime |
| Mischief | High spirits and time without play | A joke, a wager, a dare or making music |

**What changes a reading.** The engine starts with the resident’s disposition, needs, spirits and circumstances. A completed activity or a recorded incident can move several readings. Each drive keeps one dated adjustment on the private sheet. Adjustments are capped at 44 points in either direction and halve every 12 village hours. A sparse update applies each minute’s effects once. Seeing an option, expressing a wish or generating a thought earns nothing. Stamina still describes capacity and Morale describes outlook.

**How it affects behaviour.** The [menu](../engine/action-menu.mjs) can use a spare place or an ordinary news slot for an appealing personal opportunity. It preserves protected options, including due meals, urgent rest, ballots and commitments. A resident’s preferences, projects and current goals about a neighbour matter too. The [encounter rules](../engine/encounters.mjs) use mischief to adjust the chance of eligible playful exchanges. The local planner can favour a personally appealing activity in a close choice. The model sees the drives and what an option might offer, and can choose freely.

**Care.** The engine still measures hunger, cold, fatigue and loneliness every minute. Routine meals, work, family care and rest keep their existing rules. The new prompts omit the numeric needs panel. They give practical advice at hunger 50, cold above 45, fatigue 60 or illness, with stronger wording at 70. A shortage or a specific job can still justify showing stock information. The [goal reviewer](../goal-reviews.mjs) also gets drives and physical warnings.

## 7I.4 · The resident turn

A [fresh choice](../action-turns.mjs) gets one model call. The resident receives a few cues from their reviewed history, their goals, the time, weather, location, nearby people, relevant memories and the available actions. A wish can recur when its original goal is still active. The previous thought can return for up to six village hours. A standing instruction still starts without a new model call.

The [request builder](../decisions.mjs) uses Luna or Terra with [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs) on the Responses API. The server sets `store: false` and allows 384 output tokens. The earlier [Decisions API](https://developers.openai.com/api/docs/guides/decisions) remains available for menu-only modes.

| Reply field | Meaning | Effect |
| --- | --- | --- |
| `action` | An ID from the exact menu | Recheck the activity, timing, sheet version, mode and any intended listener before starting |
| `thought` | A short first-person impression | Keep up to six recent turns on the resident’s private sheet |
| `mood` | A feeling from the vocabulary in the schema | Carry it with that impression. Changes to wellbeing still need experience |
| `topic` | What the speaker has in mind | Keep it with a screened opening for a directed visit |
| `say` | Words the resident would like to say, or an empty string | Speak only in a willing meeting with the intended adult on this very visit |

[Visit rules](../engine/resident-turn.mjs) check the visit trace, the listener’s identity and arrival, distance, activity, elapsed time and delivery status. An opening has at most three village hours to reach its listener. Both people must be present and awake. Empty, unsafe or inapplicable words leave the visit quiet. A valid action can still go ahead. At a meeting the game records the attributed line once and both people can remember hearing it. A spoken claim cannot by itself settle a promise, vote, gift or discovery. The speaker’s private impression stays out of the public feed, Data, published character pages and the listener’s memory.

**A brief stop at work.** The normal gap between conversations is 110 village minutes. A workplace drop-in lasts 12 minutes. When the whole visit would fall inside that gap, a host occupied with ordinary work, reporting, an inspection, leisure or a pastime can hear one screened greeting. Both must be well enough, in speaking range at the same place, with no open rift, intervening conversation or queue blocking the exchange. A regular conversation takes priority when it still fits. A greeting alone does not reset the conversation clock, award a social benefit, improve the bond or speed up work.

**What remains.** A listener’s own spoken answer, later reflection, a diary and public story threads belong to subsequent stages. A private thought can be wrong. Treat its appearance in a later prompt as an opportunity to follow through. Look for a later action and its outcome before counting progress.

## Enable and undo

Keep `VILLAGE_HAPPENINGS=1`, `VILLAGE_INTERESTS=1` and `VILLAGE_PERSONAL_AGENCY=full`. The new features apply village-wide to adults with valid, reviewed [character sheets](mind-characters.md). Children and unreviewed residents keep their existing behaviour. With `PLANNER_PROVIDER=openai`, choose a setting for `VILLAGE_MIND_REBUILD` and restart the app.

| Setting | Active stages |
| --- | --- |
| `projects` | Earlier quiet routines, histories and [handwork](mind-projects.md) |
| `drives` | Projects plus the five drives, with menu-only choices |
| `turns` | Both stages, including structured actions, thoughts, moods and optional speech |
| `0` | Disable the Mind Rebuild overlay while preserving the records |

Return to `projects` to switch off just these two stages. A pending decision from a different mode fails its version check. Earlier turns and drive history remain in the private sheet. No clock change, new service, schema migration or resident backfill is needed for a village with reviewed sheets. Check the deployed model and token charges before expanding usage. The old menu-only price estimate does not cover a structured turn.

## Daylight trial

The [Codex trial](codex-trials.md) used the 07:36 save on 29 January 1313 and ended at 10:36. Sunrise was 07:29 and sunset was 16:31. The village kept its existing activities, 18 adults, eight children and ordinary clock. The comparison uses the same hours of the original village. The new mode ran in a disconnected copy. This is a single morning with a different decision format. It cannot establish a long-term effect.

All 18 adults had drives. Luna made 81 fresh choices for 17 adults. Henry’s journey and work already occupied the full window. All 81 choices supplied a thought and mood. The resident’s preceding thought returned on 64. One prompt included a physical warning. Peak hunger was 53.32 and no adult reached 80. Ready food rose from 38.19 to 39.41 days.

- Oswin followed a game trail into the coppice, left the game alone and told Henry about his walk. William spent 35 minutes searching the fell and found no brine.
- Stephen finished an elder whistle, went looking for Thomas, missed him and tried again. Thomas received the whistle at 09:37. Alice gave Edith her newly finished cap. Martin gave Thomas a pair of mittens. The three gifts used existing craft and gift rules.
- Rohese asked Maud how a family could get a letter to a soldier. The record establishes that Maud heard her question. It records no answer about a letter.

| Same hours on 29 January | Isolated resident turns | Live handwork mode |
| --- | ---: | ---: |
| Fresh choices | 81 | 70 |
| Adults spending time on interests | 12 | 9 |
| Minutes on interests, excluding travel | 470 | 323 |
| Recorded pastime sessions | 11 | 7 |
| Visits and walk stories chosen | 32 | 22 |
| Completed goal reviews | 1 | 1 |
| New formal projects | 0 | 0 |

The difference was 147 adult-minutes across 3,240 available. Two immediate repeats in the trial were a second attempt at giving the whistle and staying to hear more of Mabel’s music. Three different supply reports from Mabel to Hugh in six minutes show why exact repeats alone miss some tedious activity. The live village retained its own model providers, timing and charging rules. No request was identical across the two decision formats.

**Limits exposed.** The goal queue grew from nine to 13. The review budget allowed one review, for Stephen. He passed on a formal handwork project. No new project started. The live village also completed only Stephen’s review, and 14 residents were waiting at 10:38. The [worker](../server.mjs) checks every four real seconds. At the time, the [allowance](../goal-reviews.mjs) was 30,000 tokens per real hour. The trial kept the conservative token reservation for simulated calls. Actual provider usage can free room sooner. The journal counted 921,807 input and 8,986 output tokens through the signed-in Codex CLI, including session overhead. The game’s production model accounts were unused by the trial.

**Delivery before and after the check.** Of 22 screened openings, two were heard and four visits were still open. Two callers never reached their listener. Fourteen had time together but could not clear the ordinary chat interval. That finding led to the workplace greeting change above. On detached copies of those 14 encounters, ten became eligible. A separate replay through 07:40 using the same first three prompts confirmed that Thomas heard Stephen’s invitation to walk to the well. Later decisions might have changed once Thomas heard it. The full morning’s totals describe the original run.

## Goal review capacity

The first change after the morning trial allowed 120,000 tokens per rolling hour and 720,000 per rolling 24 hours. These were the control settings for the [afternoon comparison](mind-budget-trial.md).

## Recall and consequential decisions

In `turns` mode a reviewed adult keeps their four strongest action memories and can receive up to four more that connect to an experience, intention, place or person. A goal review can draw on up to sixteen memories instead of ten. The [selector](../engine/personal-recall.mjs) checks ownership, age, duplicate text and evidence keys. It selects at most two extra memories of any one kind. Ordinary extra memories expire after fourteen village days. Evidence tied to ongoing work can stay relevant longer. The [archive lookup](../knowledge.mjs) considers up to forty relevant moments within the resident's latest 480 observations. This reuses existing observations without extending public history or copying the whole archive into a prompt.

The [review worker](../goal-reviews.mjs) can now reserve 240,000 tokens per rolling real hour and 1,440,000 per rolling 24 hours. Each reservation must fit both windows. The provider's reported usage replaces the reservation upon settlement. The oldest eligible request stays queued if there is too little room. The action planner and newspaper keep their own allowances.

The [model selection rules](../deliberation.mjs) operate inside the original reservation. Each fresh decision still has a single call and the same grounding checks.

| Task | Default | When a higher tier is available | Rolling 24-hour allowance inside the task budget |
| --- | --- | --- | ---: |
| Resident turn | GPT-6 Luna | GPT-6.1 Terra for a vote, promise, personal plan, relationship or unfinished matter | 450,000 Terra tokens |
| Goal review | Claude Haiku 5.5 | Claude Sonnet 5.5 after important news, a personal event, an active relationship goal or unfinished project | 260,000 Sonnet tokens |

Each admission looks back one real hour. Counting the next call, Terra needs at least ten funded action calls per upgrade and Sonnet needs four reviews per upgrade. Each adult can use each higher tier once per rolling hour. A shorter sample can show a larger percentage because the window includes earlier calls. Pending reservations and failures count. If an upgrade would exceed its allowance the base model takes the turn, provided the ordinary request fits. A configured `DALECREST_GOAL_MODEL` pins the reviewer.

Sonnet can see the adult's last four dated moods from the past village day, with their own recalled evidence. Private thought text stays out of this extra context. The deeper review has no authority to add a new action, infer another person's intentions, or change someone else's goals. Inspect the [monthly projections](admin-control-panel.md#monthly-ai-spending) in Reports.

The [admin report](admin-control-panel.md#decision-reports) shows the number due, the longest wait in village minutes, and usage in both real-time windows. To restore the control's review pacing, set `GOAL_REVIEW_TOKENS_PER_HOUR=120000` and `GOAL_REVIEW_TOKENS_PER_DAY=720000` and recreate the app. The journal and earlier charges stay in place.

## Verification

- [Behaviour tests](../resident-turns.test.mjs) cover event effects, fading, a change in the next choice, protected work, rifts, bodily warnings, personal context, speech, a missed visit, privacy and malformed replies.
- [Recall and tier tests](../deliberation.test.mjs) check ownership, relevance, limits and what goes into a review. [PostgreSQL checks](../deliberation-db.test.mjs) exercise cooldowns, settlement and per-provider totals. [Forecast tests](../ai-spending.test.mjs) check the separate dollar thresholds and incomplete pricing.
- [Storage tests](../resident-turns-db.test.mjs) exercise request reservation, settlement, old and new reports, rollback and reload against PostgreSQL. They use fixture replies.
- [Short Codex trials](codex-trials.md) can apply `turns` to an isolated copy of a `projects` save. Inspect adult coverage, exact repeats, interest time, practical warnings, completed visits, hunger and token use. Count the visits that were still in progress separately.
- [Decision traces](decision-tracing.md) retain the private request and response for authorised debugging. Public reporting uses the activity and any delivered line. The new replies supply no menu probability or confidence score.
