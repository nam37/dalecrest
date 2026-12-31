# Dalecrest roadmap

**Canonical plan · 21 November 2026.** This document is the one plan for moving Dalecrest from a small simulated village to one people want to watch, follow and take part in. It describes work to be done. Nothing here is implemented or deployed by being written down.

- The accepted architecture is the [resident knowledge graph](knowledge-graph.md). Where this plan and that document differ, the knowledge graph governs and this plan is wrong.
- [Design decisions](design.md) describes the village as it runs today.
- [Give Dalecrest residents something worth following](proposal-village-life.md) is design background. It argued for the promise pilot that is now the first milestone, and its reasoning is worth reading. Its stage list is superseded by this one.
- The [illustrated edition](roadmap.html) is a rendering of this plan with the same marks. This document governs.

## State of the plan

**Under way · [7I. Mind Rebuild](#7i-mind-rebuild).** Start with a wish a resident already has. Give them the means to act on it, remember how it went and choose what comes next. The live pilot includes histories, purposeful handwork, five emotional drives and the resident turn. Two-way conversations come next. The current village and its history stay.

**Live pilot · [7H. Commitment](#7h-commitment).** Follow what happens after a resident sees something worth sharing. The [matched trials](commitment.md) separate the effects of the salt food rule, personal commitments and morning ballot collection.

**Live pilot · [7G. Personal Agency](#7g-personal-agency).** Give residents lives of their own. Keeping everyone fed should leave them time to wonder, make things, care for one another and change their minds. The [Exploration pilot](personal-agency.md) follows what becomes of a resident’s idea over 90 village days.

**Reviewed 31 December 2026.** The stage table tracks what has been built, what is under way and what remains proposed. A checked item has implementation and tests. Each stage’s live measurements are listed separately. Dated observations below describe the village at the time they were recorded.

**Live · [6b. Village welfare](#stage-6b-village-welfare).** Use the read-only admin overview to follow food, housing, firewood and how residents spend their time. Keep the operational tools under Reports.

**Under way · [7E. Interests, skills and invention](#7e-interests-skills-and-invention).** Let residents choose what they want to learn, use their skills to make something of their own and pass it on. The library now includes woodcarving, needlework, wayfinding and 19 other skills alongside pipe playing.

**Live pilot · [7F. Exploration](#7f-exploration).** Residents can explore for pleasure. The [paired simulations](exploration-study.md) follow their walks, discoveries and decisions about salt production.

| Stage | State | Done | Under way | Not begun |
| --- | --- | ---: | ---: | ---: |
| 0. Liveness and meaningful choices | Built, awaiting the pilot week | 5 | 2 | 0 |
| 1. The promise pilot | In hand | 7 | 1 | 0 |
| 2. Goals and memory | Built, live reviews to be read | 6 | 0 | 0 |
| 3. A village with stakes | Built, awaiting the live measure | 7 | 0 | 0 |
| 3a. The common store | Built, awaiting the live measure | 6 | 1 | 0 |
| 3b. A menu worth choosing from | Built, awaiting the live measure and wording pass | 5 | 0 | 1 |
| 3c. Families and village lessons | Families live, school memories built | 9 | 1 | 0 |
| 3d. What feeds the village | Built, awaiting live measures | 5 | 0 | 0 |
| 3e. Pets | Built, first stray due at the next live dawn | 4 | 0 | 1 |
| 3f. Foraging and household trades | Four trades built, flax proposed | 6 | 0 | 1 |
| 3g. Commodity catalog and bread chain | Existing supplies migrated. Seasonal food editor in testing | 1 | 4 | 0 |
| 3h. Stamina and morale | Meters, backfill and resident choices implemented | 3 | 0 | 0 |
| 3i. Winter food and the salmon run | Larger batches, shared breakfasts and travel provisions | 4 | 1 | 0 |
| 4. Voices: competing interests and the moot | Built, awaiting a live moot | 5 | 0 | 0 |
| 4a. Lead characters | Songwriting live, evening plans recorded | 5 | 1 | 2 |
| 5. Worth watching | In hand | 8 | 0 | 0 |
| 6. Worth following | In hand | 1 | 1 | 2 |
| 6a. Admin control panel | First release on the live site | 5 | 0 | 4 |
| 6b. Village welfare | Read-only panel live | 5 | 0 | 1 |
| 7. A living village culture (A–I) | Histories and handwork live for all adults. Drives and turns tested in isolation | 31 | 7 | 13 |
| 8. The world comes to Dalecrest (A–C) | First visitors and barter built, Salmon Fair and Saltworks configurable in administration | 1 | 2 | 8 |
| 9. Taking part | Groundwork only | 0 | 1 | 4 |
| 10. A wider world | Not begun | 0 | 0 | 1 |
| All stages | | 129 | 22 | 38 |

**Reading the live village.** `readout.mjs` reads every "Done when" measure the database can answer, stage by stage, and marks it met, not met, no data or needing a viewer. On the server: `docker exec dalecrest-app node readout.mjs`, for the last 168 real hours by default. It does not replace `tools/pilot-report.mjs`, which breaks Stage 0 down further.

Stage 3e was added on 25 November 2026, after it was built. Stage 3a was added on 22 November 2026 and built the same day. It is numbered to sit after the stage it builds on without renumbering the stages that follow. Stage 3b was added the same day as a proposal, from the first live readout.

The merge passed all 59 tests on 21 November, including eight tests with disposable PostgreSQL databases. With the director the suite has 78 tests. Nine of them need a PostgreSQL database and were not run for that change. The other 69 passed.

## The roles this plan keeps

Three responsibilities are fixed. Every stage below is written to preserve them.

| Role | Responsibility |
| --- | --- |
| A general-purpose model | Sets and revises each resident's persistent goals. |
| The Decisions API | Chooses a meaningful, feasible action in light of those goals, the resident's needs and what the resident knows. |
| The simulation | Executes the chosen action, establishes what actually happened and records it. |

The providers behind the two model roles can change without changing who is responsible for what. The current choices are recorded in [design decision 6](design.md).

## Measurements before Stage 0

Each figure is marked with where it came from. "Local rules" means the scoring in `choose` in `sim.mjs`, which runs in tests, the Sandbox and the preview. It is a stand-in for measurement, not the production decider. The mix of activities the Decisions API chooses in production has not been measured.

| What | Value | Source |
| --- | --- | --- |
| Activities a resident starts per village day | 23.2 to 23.3. About 184 a day for eight residents. | Measured, local rules, 60 days on seeds 26111, 26112 and 26113 |
| What those 23 are | Leisure 11.8, sleep 4.9, visiting 2.2, own trade 1.9, meals 1.4, other work and building 0.7, moot 0.3 | Measured, same runs, founding residents |
| Activities that repeat the one before, in the same place | 55% | Measured, same runs |
| Separate choices that make up one night's sleep | 4.9 | Measured, same runs |
| Tokens per action request | 589 | Historical production observation used in the original cost estimate |
| Action budget | 7,000 tokens per real hour in the original eight-person pilot, about 168,000 a real day | Historical configuration |
| Previous clock | 49 seconds until the next tick, which advanced one village minute. The planner reported "waiting for token budget". | One public snapshot before the fixed-clock release on 21 November 2026 |
| Wood store | Never below 10 of 32. Never below 20 while a building site was open. No minute with flour and no wood. | Measured, local rules, same runs |
| Daytime | 56% idling, 17% at a trade, 10% walking, 8% visiting | Measured, local rules, seed 26111 |
| The chronicle | 49 entries a day. One sentence, "took a loaf from the common oven", is 35% of them. Moots, building and arrivals are 4%. | Measured, local rules, seed 26111 |
| Memory given to the action model | The two latest memory texts. Changing an older promise or a relationship score leaves the request byte-for-byte identical. | Checked against `decisions.mjs` in the background proposal |

Walking to a worksite and doing the job there already count as one activity. The 23 a day cannot be reduced by merging the walk into the work.

Three conclusions shape the plan.

1. [x] **The former clock slowed when money for calls ran short.** Stage 0 moved timekeeping off the decision queue. *Done: the clock runs at a fixed pace whatever the models are doing.*
2. [x] **Many activities repeat.** One night's sleep spanned about five boundaries in the local runs. Stage 0 lets a still-valid model instruction cover routine repeats. *Done: standing instructions, in `engine/standing.mjs`.*
3. [x] **Promises need durable records.** The archive retains the terms, deadline and recorded ending. Each participant remembers the outcome they learned, and their three most recent request memories can inform the next decision.

## Review: how the residents think

Stage numbers refer to the plan below. A box is ticked once the fault it describes has been mended.

1. [x] **Clock and queue.** Stage 0 made the village clock independent of model latency. A resident can wait while others continue.
2. [x] **Routine decisions.** Stage 0 lets a resident continue sleeping under a valid earlier instruction. The activity log records the original model choice.
3. [x] **The action model is shown too little.** `actionBody` in `decisions.mjs` sends needs, stores, two memories and a menu. It leaves out relationships, open obligations and what the resident has learned. (Stages 1 and 2) *Done: the request carries the resident's goals as they now stand, recalled memories with their dates, open requests with the warmth and trust between the two, the household, their own life, cold and the weather.*
4. [x] **Place names.** Stage 0 added readable place names to option descriptions. Choice IDs still identify the exact action.
5. [ ] **Moot attendance.** A scripted test exercises quorum and construction on the model-driven path. How often real residents choose to attend remains a pilot measurement. [Standing-instruction tests](../standing.test.mjs) *Under way: the test is in. The live measurement is not.*
6. [x] **Memory is a short list of sentences.** `remember` in `engine/civic.mjs` keeps 18 strings with no source, importance or recall. (Stages 1 and 2) *Done: memories carry a source, importance and place, a resident keeps sixty, recall is scored, and every memory is stored in PostgreSQL.*
7. [ ] **Everyone knows everything.** The menu and the request use the true stores and every resident's true destination. "Bake" disappears from a menu the moment someone far away uses the last wood. (Stage 1) *Under way: flour and firewood are known only from an oven inspection or from being told. Barley and water are seen on depositing. Other knowledge is still shared by all.*
8. [x] **Residents cannot ask, agree, decline or vote.** The original encounters used templates and the moot assigned votes. Residents now choose social replies, public positions and individual ballots. The grain shortage is measured in days of food. (Stages 1, 3 and 4)
9. [x] **Relationships are one number that only rises.** After 60 days, 19 of 122 are at the maximum. (Stages 2 and 3) *Done: warmth and trust are separate, both fall, and warmth fades and fills more slowly near the top.*
10. [x] **People only arrive, and the economy has no pressure.** Nobody is born, grows old, falls ill or leaves. One harvest shift feeds the founding village for a day. (Stage 3) *Done: the harvest is seasonal and a winter has to be stored for, and residents are born, fall ill, marry and leave.*

What is already right and should be kept: the simulation is deterministic and replays from JSON; every model exchange is recorded before it is applied; the engine checks a chosen action again before starting it; and the map is data the village owns.

## Review: how it looks

The map and the walking view are sound and draw the same data. What is missing is legibility and life.

- [ ] Nothing marks that something is happening. A request, a moot and a building site look like an empty lane. *Under way: a resident who is deciding carries a question mark on the map and rests a hand on the chin in the walking view, and a site shows as stakes, then a frame. A note marks where each recent chronicle entry happened, in both views, and the director takes a watcher there. A request or a moot in progress still has no mark of its own.*
- [x] Every trade is the same arm movement, and a resting resident stands outside their door. *Both views draw the tools and motions of the work. Smoke and lit windows show where a hearth is in use.*
- [ ] A selected resident is not in the URL, a fresh page always starts with Agnes, and only the latest 100 chronicle entries can be reached. *Under way: the selected resident is in the address, so a link or a refresh keeps them. A bare address now opens on the director’s watch. The chronicle still stops at 100.*
- [x] There is no season, weather, sound or change with the hour on the map. *Both views show the weather and the hour. The Sound toggle brings in the river, weather, animals and nearby work.*
- [x] The walking view can only follow. It rebuilds the whole scene whenever the map changes. *A visitor can look around, follow a resident, or hold on a chronicle entry. Map revisions update the affected scenery while the camera and residents stay in place.*
- [x] The page fetches every resident's whole record every 2.5 seconds. *The server streams a snapshot when a viewer connects and sends changed fields and entries after that.*

## Principles

1. **The clock does not wait for a model.** Village time advances on its own schedule. Budget and latency limit how fresh a resident's decisions are, never how fast time passes.
2. **Models decide. The engine establishes what is true.** A goal, a choice and a ballot come from a model. Whether the action could start, what it changed and who saw it come from the engine.
3. **Ask a model when there is a choice to make.** Routine follows an instruction a model already gave. A real tradeoff gets a fresh decision.
4. **Keep three kinds of knowledge apart.** What the world holds, what each resident knows and what the chronicle can verify are different records, and the plan never lets one stand in for another.
5. **Record how each activity came about.** Fresh choice, standing instruction or a wait. A viewer and an operator can both tell which.
6. **Leave room for a life.** Residents need food, warmth and rest. They also need time they can spend as they please. Curiosity, affection, pride and the pleasure of doing something can sustain a story through a season of plenty.
7. **Everything notable has an address.** A resident, a promise, an event and a day can each be linked to and returned to.

## The stages

Stages 0 and 1 together are the first milestone, the promise pilot. Sizes are relative: S is days of work, M is one to two weeks, L is longer.

### Stage 0. Liveness and meaningful choices (M)

**Status · 21 November 2026.** The VPS deployed `19c3f47` from GitHub main at 15:35 EST. The timer was active and the app and PostgreSQL passed their health checks. The full-week live measurements are pending. In a scripted stand-in run, 31% of activity boundaries needed a fresh choice, about seven per resident per village day. [Clock and activity logging](design.md) · [Deployed commit](https://github.com/nam37/dalecrest/commit/19c3f47dea22bb374903dfae83c6c145562b590c)

**Marked off · 21 November 2026.**

- [x] **A clock that advances independently.** Done. Commit `19c3f47`, tested by "village time passes when no decision ever arrives".
- [x] **Standing instructions.** Done. An instruction keeps its routine, action, exchange, goals and lapse. Anything touching a request for help is always a fresh choice, so no commitment is stored on it.
- [ ] **When a fresh decision is needed.** Under way. The engine checks time needed for an accepted work request and an approaching moot. Personal appointments such as the breakfast example remain a design proposal.
- [x] **What happens when things go wrong.** Done. Each row of the table has a test in `standing.test.mjs` or `work-outcomes.test.mjs`.
- [x] **Record the basis of every activity.** Done. `dalecrest.activity_log`, reported by `tools/pilot-report.mjs`.
- [ ] **Pilot parameters.** Under way. Starting values are set. None has been tuned against a pilot week.
- [x] **Covered in Stage 0.** Done.
- **Done when:** not yet met. The pilot week has not been measured.

The clock advances independently. A routine follows a valid standing instruction from an earlier model choice. When no instruction fits, the resident waits for a fresh decision. The thresholds remain pilot parameters.

**A clock that advances independently.** Action requests run alongside the village clock. In OpenAI mode the default pace is 30 real seconds per village minute, or two village days per real day. The pilot will measure how that pace feels to viewers.

**Standing instructions.** A standing instruction is a past model choice that the engine may repeat while the situation it answered still holds. It records:

- the routine it covers, such as sleeping at night, a morning meal or the next shift at the resident's trade
- the action chosen, and the exchange that chose it
- the goal versions and open commitments in force when it was chosen
- when it lapses

**When a fresh decision is needed.** The engine requests one when any of these holds at an activity boundary:

- no standing instruction covers the situation
- the instruction has lapsed, or the goals or commitments it was chosen under have changed
- the resident has learned something consequential since, such as a request, a shortage seen or a promise broken
- following the instruction would cost the resident something they have a stake in, such as missing a commitment that falls due
- two needs are urgent at once
- the instructed action can no longer be started

Breakfast shows the difference. Alice's morning meal is routine and follows her standing instruction. On the morning she has promised to meet Edith at the well, the engine can see that eating first would run past the hour she promised. That is a tradeoff, so the same breakfast is put to the Decisions API as a choice, with the promise in view.

**What happens when things go wrong.**

| Situation | What the resident does | What is recorded |
| --- | --- | --- |
| A fresh decision is needed and the reply arrives in time | Starts the chosen action if the engine finds it still feasible | Fresh choice, with the exchange |
| The reply is late, or the request is queued behind the budget | Waits where they are. Needs keep rising and the wait is visible. If a valid instruction comes to cover the moment, such as nightfall, they follow it and the pending request is withdrawn. | A wait with its cause and length, then whatever ended it |
| The reply arrives after the resident has moved on or the situation has changed | Nothing. The reply is kept and marked superseded. | The exchange, its cost and that it was not applied |
| A standing instruction becomes stale | It is never followed. A fresh decision is requested. | The instruction's end and the reason |
| No instruction applies | A fresh decision is requested, and the resident waits for it | A wait, as above |
| The chosen or instructed action cannot start | The obstacle is recorded and the next choice goes back to the model | The obstacle as an outcome the resident can remember |

A wait never stops the clock or anyone else. When the budget is short, pending requests are served by how soon a commitment falls due and then by how long the resident has waited.

**Record the basis of every activity.** Each activity a resident starts is stored with how it came about: a fresh choice and its exchange, a standing instruction and the exchange that set it, or the wait that preceded it. This is what the pilot measures and what a viewer is later shown.

**Pilot parameters.** These are starting values to be tuned, not decisions: the clock pace; how long each kind of instruction stays valid; how far ahead the engine looks for a commitment that a routine would run into; the need levels that count as urgent; how long a reply may take before the situation is treated as changed; and how long a resident waits before their request is moved up the queue.

**Covered in Stage 0.** The action model sees place names. Scripted tests exercise a moot reaching quorum, superseded replies and standing instructions through the same action-selection code used in production.

Done when: across a full pilot week the clock is never more than one tick late, including through a deliberate provider outage; no resident has followed a stale instruction; every activity has a recorded basis; and the share of boundaries that needed a fresh choice is known.

### Stage 1. The promise pilot (L)

Build one promise that can survive a night's sleep, and let a viewer find out how it ended.

**Implemented so far.** Residents can check the communal oven, share dated observations, ask a neighbour for supplies and choose how to answer. An accepted request offers a specific shift the resident can choose to keep their word. A requester who learns of a later count or delivery can keep the request open, withdraw it in person or decide later. An ordinary shift changes the stores and earns its worker credit for that work alone. [Trace a request and its reply](decision-tracing.md#trace-a-request-and-its-reply) · [Trace a reconsideration](decision-tracing.md#trace-a-reconsideration)

**Marked off · 21 November 2026.**

- [x] **Outcomes.** Done. Commit `b6d7b8d`, with `work-outcomes.test.mjs`.
- [x] **Observations.** Done. Commits `ee1a785` and `2725032`, with `oven-observation.test.mjs`.
- [x] **Requests and commitments.** Done. All seven statuses exist in `engine/exchanges.mjs`. A request asks for one shift's output within 24 village hours.
- [x] **Choices.** Done.
- [x] **Credit.** Done. Commit `45e3e16` added reconsidering and release. Tested in `social-turns.test.mjs`.
- [x] **A thread a viewer can follow.** The request archive is live. Both views show the work at the oven and coppice, and the firewood pile follows the recorded stock.
  - [x] A link to a resident
  - [x] A permanent link to each delivered request
  - [x] The resident panel shows open requests and their status, with a link to the recorded changes
  - [x] History by participant or commitment beyond the latest 100 entries
  - [x] A follow button kept in the browser, and "since your last visit"
  - [x] Mabel with a peel at the oven, Oswin working at the woodpile, in both views
  - [x] A stack that changes with the store
  - [x] An oven that is lit during a bake
- [ ] **First proof in a test village.** Under way. The scripted branches, the changed stock and the restart are covered by automated tests. A run with budgeted model turns is not on record.
- [x] **Second proof: one ordinary pressure.** Done. Winter fuel. Seed 26113 gives 15 mornings with flour and no firewood, held as a test in `seasons.test.mjs`.
- **Done when:** not yet met. Five of the ten acceptance tests have automated cover, two are partly in place and three await the pilot.

Mabel Ash needs wood for the oven. Oswin Holt cuts it. Mabel may ask Oswin for help, and he may accept, decline or leave it unanswered. An accepted promise can be kept, broken or released by Mabel. Each ending has a record a viewer can return to find.

Helpers reconsider standing routines when walking and working would put a promise at risk. At the deadline both parties keep personal memories. Mabel can learn later that Oswin kept his promise. Viewers can follow a permanent request link and read the recorded outcome from PostgreSQL, even after it leaves the chronicle. The four-of-five viewer trial below remains open. [Request archive](https://dalecrest.trinsicstudios.com/requests.html)

**Three kinds of knowledge, kept apart.**

| Record | What it holds | In the pilot |
| --- | --- | --- |
| The world | What is true and what happened, established by the engine | The wood and flour in the store, each shift's actual result, the request and reply as events |
| A resident's knowledge | What that resident observed or was told, with its source and the village minute they learned it | Mabel saw the oven had flour and no wood at a certain hour. Oswin, at the coppice, did not. |
| The chronicle | What a viewer can be shown as verified | That Mabel asked, what Oswin answered, and whether wood arrived from his own shift |

The chronicle states a reason only when a record supports it. An action chosen as "Cut wood for Mabel's request" names the commitment and can be credited to it. A plain "Cut wood" establishes the work and its result and nothing about why.

**What gets built.**

- **Outcomes.** For oven and woodcutting shifts, record the site, the participants, the actual change to the stores and any commitment the choice named, in the same transaction as the change. Record a fruitless or interrupted shift too.
- **Observations.** A resident's knowledge of the stores comes from being there or being told. Away from the oven, Mabel's menu offers "Go and check the oven", and the trip has an outcome even when there is no fuel. Once there, the engine offers the jobs she can actually start.
- **Requests and commitments.** The record identifies both residents, the terms, the due time and the event that began the request. Its statuses are asked, accepted, declined, unanswered, kept, broken and released.
- **Choices.** Asking, accepting and declining are actions on the menu, chosen by the Decisions API on the resident's own turn. The request to the action model includes the open commitment, the relevant observation and the standing with the other party.
- **Credit.** Oswin keeps a promise when his chosen shift names the agreement and adds the wood on time. Someone else's delivery may relieve the shortage. Mabel can release Oswin if she learns enough to change her mind. An accepted agreement still open at its deadline expires as broken.
- **A thread a viewer can follow.** A link to a resident and to a promise. The resident panel shows the open promise, its status and the last verified change. History can be read by participant or commitment beyond the latest 100 entries. A follow button kept in the browser, and "since your last visit". Mabel with a peel at the oven, Oswin working at the woodpile, a stack that changes with the store and an oven that is lit during a bake.

The pilot uses the residents' existing goals. Goal reviews arrive in Stage 2.

**First proof in a test village.** Give Mabel flour and no wood. Exercise agreement, fulfilment, refusal, expiry and a withdrawal after a third party supplies wood. Change the stock between choice and execution and restart the server before an activity completes. Run the same starting position with budgeted model turns to see how residents respond to the information they receive.

**Second proof: one ordinary pressure.** A staged shortage shows that the branches work. It does not show that the story will ever happen. In 60-day runs today the wood store never falls below 10, and never below 20 while a site is open. Choose one ordinary pressure, such as a building project that draws its timber when the footings are set instead of a bundle a shift, and test whether it produces a morning with flour and no wood without scripting. One pressure is enough for the pilot. Personal inventories, deliveries and prices wait until a second story needs them.

**Status · 21 November 2026.** Winter fuel is the chosen pressure. It was merged to `main` in `db81515` and is part of the release that went live at 6:25 p.m. Eastern that day. Hearths draw firewood from the common store on cold mornings, and in seeded runs under local rules a morning with flour and no wood arises unscripted, with a baker learning of it by going to look. Whether it changes what the Decisions API chooses is not yet measured. [Design decision 11](design.md)

Done when: the acceptance tests at the end of this document pass.

### Stage 2. Goals and memory (M)

Give each resident goals that persist and change for reasons, set by the general-purpose model.

**Marked off · 21 November 2026.**

- [x] **Two kinds of goal.** Done. Each goal is a version with an id, kept in `actor.goalBook` by `engine/goals.mjs`. A goal with a condition names one from a fixed vocabulary: a store level, a place reached, a number of finished shifts, each within so many hours, or an open request kept. The engine settles it met, missed or overtaken each minute and records why. A goal on evidence has no condition and may name the resident it concerns. The founding goals became goals on evidence.
- [x] **Goal reviews.** Done. A review is called when a goal is settled, when a resident learns something of importance 8 or more, or at seven in the morning after three days without one. Haiku 5.5 and, for selected consequential reviews, Sonnet 5.5 review one resident at a time, from `goal-reviews.mjs`, with its own limits of 240,000 tokens per rolling hour and 1,440,000 per rolling 24 hours. The engine checks each decision before applying it, and a goal about another resident changes only on cited evidence. Between reviews, and without a key, residents keep the goals they have. A changed goal ends the standing instructions chosen under the old one. Reviews do not yet set standing instructions.
- [x] **The chain in PostgreSQL.** Done. `dalecrest.observations` holds every memory, linked to its chronicle entry. `dalecrest.goal_reviews` holds each exchange as sent and received. `dalecrest.goal_versions` holds every version with the observations and evidence it rests on and the review that made it. Each action trace records the goal versions and memories its request was given. The view `dalecrest.goal_chain` reads the chain from an observation to the outcome and its witness in one query.
- [x] **Memory.** Done. Memories carry an id, an importance, a source, the place and the people involved. A resident keeps sixty and forgets the least memorable first. `recall` scores them by recency, importance and relevance to the people and place at hand, and the action request and goal reviews are given what it recalls. Every memory is stored in PostgreSQL. Recall is scored in the engine, not yet in SQL.
- [x] **Relationships with substance.** Done. Warmth and trust are kept apart, in `engine/bonds.mjs`. Warmth rises with company, rises less between people already close, and fades between residents who stop meeting. Trust grows a little with acquaintance and otherwise moves on requests as each resident learns of them: a promise made or kept raises it, and a refusal, an unanswered request or a promise with no word of completion lowers it. Each move is kept as evidence about that person.
- [x] **A resident's own words.** Done. A review may return one sentence in the resident's voice about its most important change. A sentence that is not one plain sentence, or that carries a link or markup, is not published. One that passes is recorded as an "In their words" chronicle entry, worded as what the resident said.
- **Done when:** Met in tests, 22 November 2026. `goals.test.mjs` settles a goal from the record with what settled it, refuses an uncited change to a goal about another resident, gives two residents different counts of the same oven, and keeps a goal through a day and a half of activities and a night. `goal-chain.test.mjs` takes one observation through a review, a choice and its outcome, and reads it back from `dalecrest.goal_chain`. Reviews in the live village start with this release and have not yet been read.

**Two kinds of goal.**

| | A goal the engine can verify | A goal only evidence can inform |
| --- | --- | --- |
| Example | "Four buckets in the barrels by dusk." | "Earn Edith's trust." |
| What it carries | A completion condition from a fixed vocabulary the engine can evaluate: a store level by a time, a commitment kept, a place reached, a work finished | No condition. A statement of what the resident wants and whom it concerns. |
| What the engine does | Marks it met, missed or overtaken, and records the outcome that settled it | Never declares it achieved. Records the evidence that bears on it: promises kept and broken between the two, and Edith's own responses, such as accepting or declining a request, a visit returned, a vote. |
| Who decides it is finished | The engine, from the record | The goal-setting model, which reads the evidence and keeps, revises or retires the goal |

**Goal reviews.** A review is triggered when a resident needs direction, when a goal is met or missed, or when they learn something consequential. Between reviews the last valid goals are reused, including when the goal-setting model is unavailable. Reviews have their own spending cap so they never take turns from action choices. A review may also set or renew standing instructions for the resident's routines.

**The chain in PostgreSQL.** Each link is stored, so an operator can follow a resident from a source event to an outcome without replaying the village.

1. An event in the world becomes an observation for each resident who saw or heard of it, with source and time.
2. A goal review reads observations and returns goal versions. Each version records its owner, its kind, its condition if it has one, the observations it rests on and the exchange that produced it.
3. An action exchange records the goal versions, commitments and observations it was given, the menu and the choice.
4. The outcome is linked to that choice.
5. The outcome becomes an observation for whoever witnessed it, and may trigger the next review.

**Memory.** Replace the 18-sentence list with stored observations that carry source, time, the people and place involved and an importance. For any request, recall by recency, importance and relevance to the people and place at hand. Start with scored SQL.

**Relationships with substance.** Separate warmth from trust. Mabel can stay fond of Oswin and become less willing to rely on him after a missed promise. Both move on recorded events and both can fall.

**A resident's own words.** A review may return one sentence in the resident's voice explaining a revision. It is published as the resident's stated intention. It is not presented as a verified motive.

Done when: a verifiable goal is settled by the engine with the outcome that settled it; a relational goal is kept, revised or retired by a review that cites recorded evidence; two residents hold different beliefs about the same fact; a goal survives several activities and a night's sleep; and the chain from observation to outcome can be read with one query.

### Stage 3. A village with stakes (M, engine rules)

Give residents more to weigh. This stage is engine work and adds no model calls of its own. It adds situations in which a choice is real, which the pilot will have shown how to count.

**Marked off · 21 November 2026.**

- [x] **Seasons and weather.** Done. The year is the real one, as decided on 22 November 2026 under open decision 10. Barley ripens only from April to October, by an amount set for each month, in good and poor years, and heavy rain at harvest lays some of it flat. Nothing grows from November to March. The founding barn holds 160 measures and each granary 120, and barley in store is slowly lost to mice and damp. Cold air sharpens appetites, and nobody comes up the road between November and February. `engine/stores.mjs`.
- [x] **Households.** Done. Each cottage keeps its own woodpile and larder, and its people carry firewood and loaves home from the common stores by choice. A cottage hearth burns only from its own pile, so one household can wake cold while the village woodpile stands, and children eat from the larder. The hall keeps its lodgers’ fire from the common store. A broken bed, sweeping and rotten floorboards are as before. `engine/households.mjs`.
- [x] **Lives.** Done. Residents have ages. Days of hunger, cold or overwork bring illness, which mends when they are fed, warm and rested, and a resident too ill to work is offered no work. Close, trusting pairs with a spark between them walk out together. Asking to marry, and the answer, are the residents’ own choices, and the wedding is on the green on a Sunday. A married couple keep one house, children are born into it, and at fourteen a child becomes a resident. A lodger moves into a cottage that stands empty. Prolonged hunger or a lack of housing can lead to departure. Both the live village and the Sandbox allow death from severe illness or old age. `engine/lives.mjs`.
- [x] **A working day.** Done. Trades keep hours. Nobody works at a trade on a Sunday or a feast day, and on a feast day the village eats together on the green. The mill and each oven take one worker at a time, and a second waits their turn. The common buildings wear, the carpenter’s repair work goes to the worst first, and a mill, oven or well in poor repair turns out less, or nothing once out of use. `engine/workday.mjs`.
- [x] **Hunting and fishing.** Done. Residents can look for game in the coppice, gather bait and fish from a dry riverbank, and mend a worn fishing pole. They can dress game, tan hides, and cook, smoke or cure the catch. One catch of two fish can be cured and carried to the Storehouse. Raw catches and meat keep for 30 village hours. Processing uses the oldest stock first and a shift claims its ingredients. Cooked and preserved portions supply meals at the hall. Worn shoes make walking more tiring and can be re-soled with Storehouse leather. Oswin prefers hunting, and Hugh and Alice prefer fishing. Their live decisions weigh these preferences against their needs and responsibilities.
- [x] **Outside events.** Done. A peddler trades salt fish for linen on the green. The lord’s reeve takes a tenth of the barley and a length of linen at Michaelmas and Lady Day. Winter storms strip roofs, lay barley flat and bring down deadwood. Stray cattle eat a ripe field until someone who has seen them drives them out. `engine/visitors.mjs`.
- [x] **A chronicle that selects.** Done. Every event carries a salience from 0 to 10. The village snapshot serves the latest 100 notable entries. Meals, shifts and other routine stay in residents’ memories and the full record, which the Chronicle page fetches when asked. The same people doing the same thing within three days is routine the second time. Food and water are judged in days, so a granary no longer reads as a shortage. `engine/chronicle.mjs`.
- **Done when:** Not yet met. The harness half is met: in year runs under local rules no sentence is more than 10% of the public chronicle, and seed 26111 ended its first winter with one measure of barley in store. `tools/year.mjs` reports both, and `stakes.test.mjs` holds them. The live half, the count of real tradeoffs per resident per day, waits for the live village to run under these rules.

- **Seasons and weather.** A year of about 48 village days. Fields produce only in their season. Winter burns wood and eats the stores.
- **Households.** Each cottage has its own larder and woodpile, so one household can run short while the village does not.
- **Lives.** Courtship, marriage, children, old age and death. Illness from hunger, cold or overwork. A resident who is not housed or fed for long leaves.
- **A working day.** Trades have hours, the mill and oven have queues, buildings decay and need the carpenter, and feast days are for the green.
- **Outside events.** A peddler, a tax collector, a storm, a stray herd.
- **A chronicle that selects.** Each event carries a salience. Routine goes to a resident's own log. Measure food in days, not as a fraction of a bin, so that building a granary no longer reads as a shortage.

Local rules can exercise these mechanics cheaply in the Sandbox and in tests. They are a harness for the engine. What residents do about a hard winter is still chosen by the models.

Done when: in harness runs no sentence is more than 10% of the chronicle and a hard winter arrives that the stores can fail to cover; and in the live village the number of real tradeoffs per resident per day, as Stage 0 counts them, has risen without the clock or the budget giving way.

### Stage 3a. The common store (M, engine rules)

Dalecrest holds its goods in common. Nobody is paid, and nothing is bought or sold between residents. In the engine's books the stores are already one pool. They have no building, nobody keeps them, and a resident draws on them at whatever place the goods were made. This stage gives the common store a place, a keeper and a rule for drawing on it. It is engine work. It adds jobs and menu choices and no new kind of model call.

**Why this stage.** The figures below were measured on 22 November 2026, before households and their larders reached the live village.

| What | Value | Source |
| --- | --- | --- |
| Loaves ten residents need in a day | About 11.4. Hunger rises about 60 points a day and a loaf removes 53. | `EATS` in `engine/stores.mjs` and the hunger rules in `sim.mjs` |
| Loaves they took | At least 24 on each of 4 and 5 August 1312. Mabel baked 10 and 15. | The Dalecrest Daily's source records for those two days |
| The most one resident took | Agnes Reed took seven on 4 August, three of them within an hour | The same records |
| How a loaf came about | A fresh choice by the Decisions API in every case checked. The meal routine applies only from hunger 50, and by the times recorded Agnes took two of that evening's loaves at a hunger under 2. | Live plan events on 6 August, and the times of Agnes's loaves on 4 August |
| When the model takes a loaf | Standing at the oven, Agnes was given a visit at hunger 1 and 3 of 100 and a loaf at 5, 10, 25, 45 and 70. Oswin, at the coppice, took a loaf at 10. Thomas did not. | Their live requests replayed against the Decisions API at set hunger levels, 25 requests in all |

The engine offers a loaf at any hunger, and the model often takes it. By 6 August residents were discussing the dwindling bread reserve. A short bread store also feeds the case for a second oven and decides whether a newcomer stays, so the waste distorts both.

**Status · 22 November 2026.** Built, with `storehouse.test.mjs`. The "done when" is a week in the live village and has not been measured. Under local rules on seed 26112 residents drew under a loaf and a half a day each over twenty days, and none went hungry. [Design decision 15](design.md)

**Marked off · 22 November 2026.**

- [x] **A floor under meals.** Done. `MEAL_FLOOR` in `engine/storehouse.mjs`.
- [x] **A storehouse on the map.** Done. Every village gains one between the green and the oven, a stored village by migration on its next step. It wears like the other common buildings.
- [x] **Bringing goods in.** Done. The carry is the last leg of the shift, changed in place, so its decision trace follows it. The shift is recorded when the goods are on the shelf, with the place the work was done.
- [x] **A day's allowance.** Done. 1.25 loaves a grown resident, and a loaf for each child old enough to eat, since children eat a whole loaf from the larder. Drawing it is a meal, so the meal routine covers it.
- [x] **A keeper and a count.** Done. A storekeeper is sent for as soon as there is a storehouse, sleeps there, and counts the shelves about twice a day.
- [x] **Knowing what is short.** Done. A count is a fact that can be passed on. A count under six loaves can become a request to the baker to bake five for the storehouse.
- [ ] **Shown and reported.** Under way. The storehouse is on Robin's rounds and the map and walking view draw it with barrels and sacks at the door. The keeper's counts are in the records the Daily reads. Shelves that change with the stock are not begun.

**Preserved food and leather · 22 November 2026.** The live record on 7 August showed four fish cooked at the hall and Oswin's game still undressed. The Decisions API now sees what each processing shift yields. Residents at the hall can weigh the oldest ingredient's spoilage deadline, and a restocking goal or a dated count of an empty shelf can give processing priority. Processing and delivery are recorded as work.

- **A floor under meals.** A resident whose hunger is under 30 is not offered a meal, at the oven, at the hall or at home. Local rules already behave roughly this way through their scores. Only the model's menu has no floor. This depends on nothing else here and goes first.
- **A storehouse on the map.** One building holds the finished goods residents take for themselves: loaves, linen, salt fish and smoked game, and leather. The peddler's linen and the reeve's length come off its shelves. Barley stays in the barn and granaries, water at the well and cooked meals at the hall. The live village gains its storehouse by migration, as it gained its map.
- **Bringing goods in.** A shift that makes storehouse goods ends with the worker carrying them there. The walk is the last leg of the same activity, so it needs no decision of its own. The stock changes when the goods arrive, and the shift's outcome records it as now. Mabel's five loaves are in the store when she sets them on the shelf.
- **A day's allowance.** Once a day a resident draws bread for their household: a loaf for each grown person and one for each child old enough to eat. It goes to the larder at home, and meals are eaten from there. A lodger draws their own loaf. The allowance is a parameter. It starts at what a resident eats and is tuned against the live village. Drawing it is a routine, so a standing instruction covers it.
- **A keeper and a count.** One resident keeps the storehouse: counts the shelves each day and notices what is running down. The keeper is not a gate. Anyone may draw their allowance when the keeper is away, and the engine holds them to it. A village does not go hungry because one resident is waiting on a decision.
- **Knowing what is short.** A resident learns what the storehouse holds by going there or by being told, with the witness and the hour, as flour and firewood are known from the oven today. The keeper's count is news that can be passed on and asked about.
- **Shown and reported.** The storehouse is a place on Robin's rounds. Its shelves are drawn to change with the stock, as Stage 1 asks of the woodpile. The Daily can report the keeper's count.

Open decisions 12 to 15 belong to this stage. All four were settled on 22 November 2026: the building is the Storehouse, households keep their larders, flour and firewood stay at the oven, and a new resident keeps the store under an allowance the engine sets.

Done when: across a week in the live village residents draw between 1 and 1.5 loaves a day each; nobody has eaten at a hunger under 30; a household can still run short while the storehouse does not; a viewer can tell from the storehouse what the village is short of; and fresh choices per resident per day, as Stage 0 counts them, are known before and after.

### Stage 3b. A menu worth choosing from (M, engine rules)

The original fresh-choice menu offered a visit to nearly every neighbour and many pairings of news and recipients. The engine now builds the feasible choices and prepares a shorter menu for the Decisions API. Standing instructions and late replies use the full feasible list. The model chooses the activity and the simulation carries it out.

**Why this stage.** The figures below were measured on 22 November 2026 from the live village, over 682 applied action requests in the 24 real hours to 12:20 EST. They cover Saturday 5 and Sunday 6 August 1312. Sunday is a day of rest, when nobody works at a trade.

| What | Value | Source |
| --- | --- | --- |
| Options on a menu | 19.5 on average, and up to 36 | The menus in `dalecrest.decision_traces` request bodies |
| Options about people | 7.1 offers to tell someone news and 6.4 visits a menu, together 70% of it | The same menus |
| What was chosen | Visits 42%, telling news 38%, work 7%, meals 7%, rest 5%. Leisure on the green was on every menu and was chosen none of 682 times. | The same requests |
| A working day | By day on Saturday 5 August, menus held 13.6 options about people and 1.3 for work, and 90% of choices went to people. By day on the Sunday they held 16.7 and 2.9, and 74% went to people. | The same requests, by village day |
| Hunting and fishing | On 53% of menus. Chosen 6 times. | The same requests |
| What a request costs | 949 tokens. The menu is 63% of the request. | `token_charge`, and the request bodies' length |
| Fresh choices | 33.1 per resident per village day. 91% were needed because no standing instruction applied, and 60% of back-to-back fresh choices repeated the identical option. | `readout.mjs` and `tools/standing-coverage.sql` |

Saturday held a loop of missed conversations, fixed in `3076912`. Since `fe60da0`, a standing instruction can cover another stretch of the same visit.

**Pre-deploy baseline · 22 November 2026, 12:29–12:45 p.m. Eastern.** Eight fresh requests after the visit routine deployed, all applied, averaged 17.38 options with a maximum of 26. Visits and news made up 67.6% of the menu and six of eight choices. Work averaged two options and was chosen once. The average charge was 1,064 provider tokens, and the menu accounted for 57.9% of the serialized request text. The sample was Sunday evening in the village. Workday comparisons still need a working day.

On the same production snapshot at village minute 8428, the 11 residents averaged 17.36 feasible options and 9.27 curated options. The largest curated menu had 12 options and every protected choice was present. This comparison built menus locally from the snapshot.

- [x] **Company by place.** The green, village hall and alehouse share a single ordinary company choice. Weather, the hour, available seats and remembered visits affect the destination. The hall shows arrivals, activity, quiet periods and the last lesson board. An old alehouse trial can return to a vote after a week and a fresh visit.
- [x] **People who matter now.** Up to four ordinary named visits give priority to people involved in a goal, request, promise or courtship, then someone nearby, a close bond and neighbours longest unseen.
- [x] **News worth telling.** Up to two ordinary offers go to people the facts concern or people within speaking distance. Relevance comes before recency. Verified receipts for promised work keep their place alongside replies and requests.
- [x] **Work that can start.** The resident's own trade, including a reporting round, and a preferred outing stay visible when feasible. A resident whose trade is unavailable gets a reason they could know, such as the day's hours, a recent shelf count, a check still to make at the oven, or illness. The database records which rule applied.
- [x] **A size, and a record of what was left off.** The menu aims for 12 choices. Protected choices may exceed that target. Protection covers help and promises, courtship and marriage choices, village events, meals from hunger 50, night or urgent rest, the resident's trade, the baker's check when baking is unavailable, and preferred outings. The trace records the omitted IDs and reasons in `menu_audit`, outside the model request.
- [ ] **Words that vary.** Not begun. After the working-week baseline, start with visitor captions for existing activities. A model can draft phrases for review. Choose variants deterministically from the record and preserve the quantities, people, places and who witnessed what. Before varying stored event prose, move repeated-news checks and readout counts that depend on wording to structured facts. Test any changes to the Decisions menu against the same recorded situations with option IDs and order held fixed.

**New activities.** When measurement shows a missing activity, give it a named entry in the stage where the need emerged. Describe when residents can choose it, what it does and how to test it. Review the code and tests before release.

**Measuring in the live village.** `tools/menu-coverage.sql` reports the full and curated menus, charged tokens, recorded omissions and the work and outing counts from feasible to shown, chosen, started and recorded completion. Use `tools/standing-coverage.sql` and `readout.mjs` for standing instructions and fresh choices per resident per village day.

Done when a working week in the live village shows how often menus fit the 12-choice target, whether request size and actual tokens fell, and whether residents work at their trades on days when they can and take their preferred outings when they’re feasible. Every protected choice must remain visible. Compare fresh choices per resident before and after. A category taking over half of a working day’s choices is a reason to inspect the circumstances.

### Stage 3c. Families and village lessons (L)

Bring two families into Dalecrest, each with two parents and four children of different ages. Children already belong to a household, eat from its larder, and become residents at fourteen. Before then, they should have days of their own that visitors can follow.

The live village had eleven residents, two hall lodgers, no vacant finished cottage and two loaves on the Storehouse shelves when this stage was proposed. At the current allowance, four adults and eight children old enough to eat add thirteen loaves to what the village issues each day.

- [x] **Families arrive together.** Each family takes a finished vacant cottage after the village allows for its existing lodgers. One chronicle entry names the parents and children and records the Storehouse's first delivery to the larder. The second family waits for three consecutive fed dawns in the first household.
- [x] **Live family arrivals.** Both households reached the live parish. At the December review the village had eight children. New households can lodge in the barn or alehouse loft while waiting for a cottage. The arrival check counts food available at the hall and Storehouse.
- [x] **Children have their own days.** Younger children stay close to home. Older children walk to play on the green and can bring kindling home. A completed trip moves one bundle from the village woodpile to the cottage, at most once per household per day. The clock runs these routines until the child turns fourteen.
- [x] **Lessons in the hall.** A literate parent keeps their trade and can choose to teach letters and reading on Monday, Wednesday and Saturday mornings. The teacher must be present and the hall free of a moot. School-age children walk to the lesson and the record counts the time each actually attends. A dedicated schoolhouse can come later if the village asks for one. Pupils who attended lessons can return in pairs and practise one letter at a time. They keep their letters, schoolmates and lesson dates as adults. Shared practice contributes to friendship when both grow up. A finished first name lets a former pupil sign their first moot roll.
- [x] **See what children do.** Children can be selected and followed in Map and Walk. Household records show their activities and link to them on the map. Their IDs follow them into adult resident records. The first lesson with pupils appears in the chronicle.
- [x] **Arrive by ox-cart and lodge until a cottage is built.** Added 25 November 2026. With no cottage free, a family still comes once the food check passes and it is travel season. They come up the road with their goods on a two-wheeled ox-cart and keep house in the barn, drawing fuel from the common store and bread for the children as any household does. One parent asks the moot for a cottage for the family. When it is built, or a cottage stands empty, the whole household moves in together, with the children and the larder. The cart and the two oxen stay by the family’s home. The oxen graze for most of the year and eat a tenth of a bundle of stored hay each a day through the winter months. One family lodges in a place at a time. A cart was ordinary for a family moving in 1312; living in it was not, which is why they lodge.
- [x] **The alehouse keeps a loft.** Added 25 November 2026. Once the alehouse is finished, its loft takes an arriving family in place of the barn. A village alehouse in 1312 was a house where ale was brewed and sold, and one with a spare chamber putting up a newcomer family for a few weeks is in keeping. An ale-stake over the door marks it in both views. Travellers can use the loft later, with Stage 8A.
- [x] **The barn stands on the map.** Added 25 November 2026. The village has kept its barley in a barn since the seasonal year. It is now a building near the fields in both views, added once to existing maps.
- [x] **Children at play.** Added 25 November 2026, after it was built. Both views set children playing on the green running round it in a chasing game, spaced out and now and then turning to run the other way, instead of standing on one spot. A child taking kindling home carries the bundle. Checked in preview with stand-in children, since the live village has none yet.
- [ ] **Children in the residents’ thinking.** Under way. The household description includes each child’s name and age, a missed breakfast and a chore or lesson from that day. Children still follow local routines. Independent choices for older children remain open.

**Preview · 24 November 2026.** Open `/atlas.html?families=1&days=7` for a separate Sandbox village with spare cottages and stocked shelves. Seed 26111 brought in the Ashby household on 1 August and the Elmstead household on 4 August, with no missed breakfasts after either arrival. The preview recorded three lessons and six kindling deliveries. Set `VILLAGE_FAMILY_ARRIVALS=1` on a [separate server preview](../tools/preview-village.mjs) to queue the same two households behind the usual housing and bread checks. At the live preflight there were two hall lodgers, no vacant finished cottage and two loaves on the shelves.

Done when both families arrive on separate days and keep their children fed, and a viewer can follow a child from home to a lesson, chore or play. The records show which lessons took place and which chores helped the household.

### Stage 3d. What feeds the village (L)

**Built · 24 November 2026.** The Storehouse allowance measures bread drawn. The meal records show what reached the table, including seasonal produce and mutton. A parent can bring produce or preserved portions home for the children’s breakfast.

- [x] **Count food where it can be eaten.** The dawn count shows how long the ready food in the hall, Storehouse and cottage larders could feed the village, given adult appetites in the weather and the breakfasts of children old enough to eat. Grain, flour, raw fish, game and mutton are shown as potential food with enough labour and fuel. Drawing food changes where it is counted.
- [x] **Record what each household eats.** The meal record includes children’s breakfasts and feast portions, the food eaten and the hunger it relieved. A mixed portion divides the credit among its ingredients. The Stage 3d section of `readout.mjs` reports the last seven completed village days by food source, including hungry adults at dawn and missed child breakfasts. The Stage 3a bread-draw measure remains available.
- [x] **Follow fish and game to the table.** River fish, hunted game and salt fish from trade keep their origins through preparation, delivery, spoilage and serving. Older stock without a recorded origin contributes to the unknown category. Hungry residents near the hall weigh a fresh meal against their usual bread. Cooks count portions on the shelf and batches already underway before starting another.
- [x] **Grow vegetables and fruit.** The kitchen garden can be sown from March to June. Peas ripen after 56 days, and a tended plot yields more. A spent plot can be sown once more in July or August for a crop that ripens in 42 days. Established apple trees bear after spring blossom, pruning improves the yield, and saplings take two years to join the crop. A gardener can add trees in March or November, up to six once a harvest has been picked bare. Harvests go to the hall, where residents can eat them or draw them for home. Peas keep three days and apples 45, including time in a larder.
- [x] **Raise sheep for food.** The flock grazes in its pasture, needs tending for spring lambing, and eats stored hay from December through February. The barn’s hay target covers both sheep and oxen. Shepherding and haymaking take work time. Taking a grown surplus sheep reduces the flock and yields mutton for the hall, where it can be cooked or smoked. The meal readout credits livestock when someone eats it.

**Seeded verification.** In a breadless village, one family ate the preserved food it drew while a child in a cottage without food missed breakfast. A seasonal test followed peas, apples and mutton to meals, carried four sheep through winter on gathered hay and recorded three lambs in spring. In a separate 370-day run under local choice rules, seed 26111 recorded 20 pea portions, nine apples and four mutton portions eaten, and finished with seven sheep. The PostgreSQL readout reconciles portions and hunger relief across seven village days. Live measurements are pending.

Done when the following checks pass. In a seeded village with no bread for a day, a family with other food can feed its adults and children while a household with no access to a meal still goes hungry. A seven-day report reconciles portions eaten and hunger relieved by source with the meal records. A seasonal run shows a vegetable harvest, a fruit harvest and a flock carried through winter, with food from each reaching a table.

### Stage 3e. Pets (S)

**Built · 25 November 2026**, added to the plan afterwards. Dogs and cats join the households. Each belongs to a house and an owner, costs the household something and is useful to it. `engine/pets.mjs`, drawn by `public/pets.js`.

- [x] **Strays come and stay.** Now and then a stray dog or cat takes to a household and is named. The owner remembers it and the chronicle records it. The first arrives at the dawn after the update, and a village keeps at most about two for every five households. Every choice is drawn from the map’s seed and the day, so a stored village otherwise replays as before.
- [x] **Upkeep and loss.** A dog eats scraps from its household larder, about a loaf every four days, and goes off after several days with none. A cat feeds itself on mice. A pet stays with whoever else lives at its house when its owner leaves, and wanders off from an empty one.
- [x] **What they are for.** Each cat cuts the barley lost to mice in store, up to two cats’ worth. A dog’s owner is keener to drive out stray cattle and does it in 18 minutes instead of 30.
- [x] **Seen in both views.** A dog keeps at its owner’s heels, lies near them while they work, wanders off to sniff about and waits by the door when they go in. A cat keeps to its house: on the doorstep by day and prowling round the walls after dark. The resident card names the pet.
- [ ] **Pets in the residents’ thinking.** Not begun. Tell an owner about their pet in their requests: its name, whether it has been fed, whether it has gone missing. Offer small choices around it, such as walking the dog, sparing scraps or looking for a dog that has wandered off, and let a new or lost pet become a memory that matters to its owner.

Done when a stray has arrived in the live village and stayed a week, the larder and grain-loss records show its upkeep and its use, and a viewer can find the pet with its owner in either view.

### Stage 3f. Foraging and household trades (M)

Give residents a place to explore, a useful thing to bring back, and a reason to ask a particular neighbour for help. Extend the existing Storehouse and household records as each new good gets a use.

- [x] **Find wild food.** Residents can find juniper along Wood Lane and across the river, bilberries on the lower fell, and hazelnuts in the south wood and far-bank grove. Restless residents can scout unfamiliar ground. A seasonal lead takes priority when they can look for ripe berries or nuts. Passing the Wood Lane patch can give someone a lead, and residents can pass discoveries on in conversation. Juniper can be gathered in any month. Bilberries ripen July through September and hazelnuts September through October. A picked patch regains one handful every three village days while in season. Backfilled from `8e589df`.
- [x] **Bring it home and show where it grew.** Foragers deliver to the hall. Bilberries and hazelnuts can be eaten, drawn into a household larder and counted by source in meal and food-reserve records. Juniper seasons prepared meat. Both views scatter shrubs irregularly, and the Wood Lane patch sits off the road before the chopping ground. Backfilled from `8e589df` and `6c6659e`.
- [x] **Willow rods and baskets.** Oswin takes one household order at a time alongside his woodward duties. One successful wild harvest in the past fortnight lets the household ask for a basket. A household with a split basket can ask for a repair. After agreeing, Oswin can cut a bundle at the east-bank stand and deliver it to the Storehouse, then use a bundle to weave or mend the basket at home. A sound basket makes it worth scouting for seasonal crops and lets anyone in the household bring back a second handful if the patch and hall have room. The basket splits after three such loads. [Medieval fish basket woven from willow and hazel](https://museum.wales/collections/online/object/28afeeb4-7349-3a1b-94ef-55f8eb09a72d/Medieval-wooden-fish-basket/).
- [x] **Wool and blankets.** The shepherd shears the grown flock in dry weather and gathers loose wool after repeated flock checks. A spinner brings yarn to the hall. Edith can accept a neighbour’s order, weave two skeins into a blanket and carry it home. The household record names the suppliers. A blanket helps a sleeping resident through a cold night. [Medieval livestock evidence](https://historicengland.org.uk/research/results/reports/7503/SouthernEnglandAReviewofAnimalRemainsfromSaxonMedievalandPost-MedievalArchaeologicalSites#page=125).
- [ ] **Flax for linen.** Not begun. Try one small plot beside the kitchen garden. Growers sow and harvest the stalks, then prepare fiber for Edith’s loom. Start with one preparation activity and track the fiber used in a length of linen. [Medieval flax working at York](https://www.collections.yorkarchaeologicaltrust.co.uk/files/original/74500/GB2837-PUB-AY-17-11_Textile-Production-at-16-22-Coppergate_P-Walton.pdf#page=43).
- [x] **Honey and beeswax.** Agnes can set two straw hives by the apple trees. A mature summer harvest supplies honey for Mabel’s feast bread and wax for candles. Evening company can light one at the hall. Both Map and Walk show the hives and the light. [English honey and wax accounts](https://kclpure.kcl.ac.uk/ws/files/88269533/Bees_in_the_medieval_economy_SAPOZNIK_Accepted21February2018_GREEN_AAM.pdf#page=28).
- [x] **River clay and pottery.** Mabel gathers river clay and shares the oven with the bread queue. An accepted order uses clay and firewood and is fulfilled on delivery. A jar keeps newly stored produce an extra day. Regular use wears out jars and the Barley Mow’s serving jug. A separate kiln remains a possibility. [Medieval pottery production in rural Suffolk](https://www.mola.org.uk/discoveries/news/millennia-human-history-uncovered-east-anglia-two).

**Verification.** [Craft tests](../crafts.test.mjs) cover delivery, physical stock, seasonal limits and household use. [Customs tests](../customs.test.mjs) cover participation, continuity and fading.

**Seeded verification.** In 28 village days under local choice rules, seed 26111 recorded five finished baskets. Mabel brought two handfuls of bilberries back from the lower fell on each of two outings. [Basketmaking tests](../basketry.test.mjs) also cover saved maps and a split basket being mended.

Done when the live records show a discovery leading to a foraging trip, a named basket request leading to work across the river, and that household later using its basket to bring back more food. Give each later trade a similar check from raw material to a person using the finished good.

### Stage 3g. Commodity catalog and bread chain (L)

Use one definition for the goods Dalecrest already works with and the trades it adds later. The catalog describes stable item IDs, names and units, where goods are kept, and the inputs and outputs of supported jobs. The simulation decides what can start, what actually happens, and what residents know. The ledger and reports describe recorded outcomes, including a partial delivery or a mill in poor repair.

- [ ] **Start with bread.** Under way. Barley, flour, bread and the oven’s firewood input are in [one catalog](../engine/commodities.mjs). Founding stock and capacity, granary contributions, harvest quantities, milling and baking, shortage requests, and food estimates use it. Saved item IDs and past records still work. The allowance bylaw, work queues, condition losses, delivery and shelf observations use the existing rules.
- [ ] **Prove the first migration.** Under way. Two 14-day replays checked the original catalog extraction against the baseline. [Regression tests](../bread-chain.test.mjs) now cover yield under wear, quantities in requests and receipts, input and delivery records across midnight, cargo at the moot, partial deliveries, and an enacted allowance. Compare the first weekly report with the live village’s event records.
- [ ] **Inspect, monitor and report in `/admin`.** Under way. The panel covers common supplies, food in larders, current ale, recipes and activity. Common Supplies shows opening and closing stock, mismatched balances, and records behind each commodity and date. The shortage list counts actual blocked shifts. Each report marks its own partial dates and gaps. Compare the new balance view against live event records after deployment.
- [ ] **Manage definitions in `/admin`.** Under way. The first template adds a seasonal Hall food with a selected source and resident, bounded harvest rules, shelf life, hunger relief and an optional preservation recipe. Operators preview the changes and publish a new audited revision at a simulation boundary, or restore an earlier one without discarding stock or deliveries. Extend the template library and add previews for edits to existing definitions after testing the first editor in a separate village.
- [x] **Migrate the remaining supplies.** The catalog covers the bread and leather chains, wild foods and willow basketry, fishing and food preparation, garden and orchard produce, mutton and hay, linen, repair work, and the alehouse’s local batch. Saved item IDs, yields, seasonality, spoilage and storage rules carry through. August, autumn and winter replays matched the previous gameplay. Use flax as the first new crop added through the shared definitions.

Done when the migrated bread chain agrees with its baseline, `/admin` can account for stock and completed work using village records, and an operator can safely change and restore a supported setting in a preview.

### Stage 3h. Stamina and morale (M)

**Status · 12 December 2026.** A resident can be exhausted and still look forward to tomorrow. Track two positive scores from 0 to 100 separately from cold, hunger, fatigue and loneliness. [Design and backfill](design.md#resident-stamina-and-morale)

- [x] **Two distinct experiences.** Stamina tracks mental and physical strength. Rest and quiet interests help it recover. Morale reflects confidence in how things are going. It changes more slowly with needs, and responds to relationships, fulfilled promises, disappointments and interests the resident actually pursues.
- [x] **Continuity and visibility.** Estimate missing starting values from up to two days of activity and seven days of personal history. Keep existing scores, including zero. Show the readings on Watching cards and resident records, and explain recent changes.
- [x] **Choices and safeguards.** Residents can choose rest, company, meaningful work or a quiet interest. A newly low reading can prompt a fresh choice before repeating work. Keep opportunities to eat, feed a family, obtain fuel and fulfil promises on a crowded menu. The winter comparisons are in Stage 3i.

**Live check still due.** Verify the first backfill against the preview, then follow voluntary choices, hunger, decision waits and cost in the running village.

### Stage 3i. Winter food and the salmon run (M)

**Status · 12 December 2026.** The November stores cannot reliably last until the April harvest. The winter starvation fix reached main in `2875dca`. The [seasonal run](../engine/salmon.mjs), visible shoals and catch tally followed in `f045681` and `7296990`. The village still has to land, preserve and distribute its food.

- [x] **Give fishing a winter role.** From 12 November through Christmas one shared net can go out once a day. Snow, room in the hall and a variable run matter. An empty net is possible. Cure four available fish together, reserve shelf space and count the delivery once.
- [x] **Protect the route to a meal.** Conserve full portions, offer ways to replenish the stores, use hot embers for another batch and keep cottage fuel and children's breakfasts in view.
- [x] **Check whether another resident can eat.** [The traveller assessment](../engine/arrival-food.mjs) counts shared stores and larders, discounts seasonal deliveries, and checks the labour, fuel and space to turn ingredients into meals. A useful trade can close a shortfall only if the traveller takes that trade. Recent hardship and the emergency reserve take priority. [Tests](../arrival-food.test.mjs) cover a fisher arriving, a village with no bread welcoming a traveller and the two preserved meals the traveller brings.
- [x] **Make room for village life.** Millers and bakers can handle three batches in a shift. Cooks make five bowls of pottage from two fish or two measures of meat. Salt fish and smoked meat yield twice as many servings. Preserved storage grows with the village. Children can eat at the hall when a cottage runs out. A well-stocked village leaves room on the menu for other plans while keeping favourite outings. The forecast uses bread before the shared preserved reserve so a full shelf can turn over before a rest day.
- [ ] **Measure survival and hardship.** Under way. Follow the seasonal catch in the Chronicle. Compare missed breakfasts, time at hunger 85 or above, cold hearths, departures, deliveries and action costs through the spring harvest. Check actual decisions after rollout.

In three matched 165-day replays from 3 November 1312, the winter update reduced missed child breakfasts from 1,297 to 147 in total and all 18 starting adults stayed in each run. Adding the first decision changes raised missed breakfasts to 216. A trial that preserved meal choices brought that to 184. These are local runs using scripted decisions. They measure the combined changes and cannot isolate the contribution of the net or predict Luna's choices.

**Traveller comparison · 15 December 2026.** Nine pairs of [local replays](../tools/winter-replay.mjs) compared the stored food rule in `ea12547` with the forecast. Both sides used the same starting village and scripted choices with variants 0–2. The table totals three runs for each starting condition. Traveller counts exclude designated storekeepers. Severe hunger measures the share of all adult minutes at hunger 85 or above.

| Starting village | Travellers, old → new | Missed breakfasts, old → new | Severe hunger, old → new |
| --- | ---: | ---: | ---: |
| 16 November, 18 adults and 8 children, 165 days | 0 → 0 | 187 → 187 | 0.623% → 0.623% |
| Same save with 640 grain in the barn | 0 → 0 | 158 → 158 | 0.227% → 0.227% |
| 21 August, eight adults, 235 days | 9 → 8 | 0 → 0 | 0.132% → 0.127% |

The November runs used a public snapshot without private histories. No traveller arrived through 30 April under either rule. The August case deliberately tested a village where another fisher could make a difference. It started with 26 loaves, 18 preserved portions, 16 grain, 8 flour and 30 wood, and two weeks of daily deliveries of ten wood, two fish from one cast and one game animal. A fisher arrived on the first day in all three forecast runs. Severe hunger rose slightly in one pair and fell in two. Every starting adult stayed. The seven departures under the old rule and five under the new one were all attributed to waiting for housing. These comparisons test the decision under specific conditions. They cannot establish a general survival benefit or predict live choices.

**Travel provisions · 15 December 2026.** The original forecast reached main in `00e5e86`. A local follow-up removed the separate bread minimum and compared three scripted runs without a pack to three with two preserved meals per traveller. All started at 11:48 on 16 November 1312 from the same public village. Beatrix Greenway became the nineteenth adult on 23 August 1313 in all six runs. No traveller moved in through 31 October. Across the three runs with packs, shared stores held a full day of food on just two of 735 travel-season mornings. Ready food including cottage larders peaked at 2.74 days before crediting the pack. The two meals still left the village below its three-day minimum. In a separate two-week trial using the smaller August village above, six travellers ate 11 of their 12 packed meals across three runs.

**Two-day reserve · 15 December 2026.** The arrival check requires two days of ready food for everyone including the traveller, with at least half a day in shared stores. The recent hardship checks and the one-day floor throughout the forecast stay in force. Six 350-day replays repeated the November snapshot and scripted variants above, three with travel meals and three without. All six reached 1 November 1313 without a new traveller. Beatrix Greenway came of age on 23 August in each run.

In each group of three, 601 of 735 travel mornings were blocked by recent hardship or current severe hunger, 70 by land and 60 by reserves. On the four remaining mornings the forecast dropped below one day of food on day 9, 10 or 11. Those shortfalls describe the forecast with an extra resident. They do not predict anyone starving.

**Food and village life.** Across the three runs with packs, residents spent an average of 187 minutes per adult per day on food work. This counts time on jobs such as hunting, fishing, gathering, harvesting, processing and fetching food, including travel. In August, unprepared ingredients averaged 102 theoretical days of food at dawn while ready meals averaged 0.99 days. That gap prompted the production and distribution trials below.

A separate local experiment compared the first 60 days of each November run with a copy receiving up to 13 loaves at the storehouse before dawn, limited by shelf space. The simulated delivery averaged 12.7 loaves a day. It was an experiment only. The village engine has no automatic delivery.

| Measure across three paired winters | Current food supply | Added bread |
| --- | ---: | ---: |
| Missed child breakfasts | 69 | 12 |
| Share of adult minutes with hunger at least 85 | 0.82% | 0.12% |
| Dawns with at least one severely hungry adult | 8 | 11 |
| Food work per adult per day | 161 min | 135 min |
| Social visits, leisure, pastimes and festival time per adult per day | 151 min | 160 min |
| Menus with a social or leisure option hidden for an urgent meal | 3.78% | 0.81% |

**Production and shared breakfasts · 15 December 2026, local.** Six more 350-day simulations started with the same 18 adults, public snapshot, weather and three sets of scripted decisions, each with and without two travel meals. The new rules gave the first traveller a place on 4 or 5 May 1313 in every pair. Mélanie arrived first in these runs. The name is reserved for the next woman travelling alone, and the next traveller could still be a man. Each run admitted seven travellers by 31 October. Beatrix Greenway came of age on 23 August. Each run ended with 24 or 25 adults at 11:48 on 1 November. The two travel meals made no difference to the first arrival date.

We followed each traveller in the three runs with packs. Mélanie settled into a cottage and stayed in all three. She fished in two runs and worked the fields in one. All five departures across those runs followed long waits for a cottage.

The following comparison uses the three runs with packs on each side. The earlier runs already used the two-day reserve. Both versions draw only on village production, stores, trades and the travellers' own meals. A separate [failed harvest test](../arrival-food.test.mjs) still predicts a shortfall when the barley runs out.

| Measure | Two-day reserve alone | With production and sharing |
| --- | ---: | ---: |
| Average ready food at dawn | 0.73 days | 4.02 days |
| Dawns below a full day of food, out of 1,050 | 805 | 2 |
| Missed child breakfasts | 681 | 0 |
| Adult minutes at hunger 85 or above | 0.231% | 0.079% |
| Dawns with a severely hungry adult | 30 | 29 |
| Food work per adult per day | 187 min | 139 min |
| Social visits, leisure, pastimes and festival time per adult per day | 151 min | 163 min |
| Sleep and rest per adult per day | 785 min | 823 min |
| Menus hiding a social or leisure option for an urgent meal | 3.19% | 0.35% |
| Stamina, hourly mean | 82.1 | 84.5 |
| Morale, hourly mean | 66.8 | 67.3 |

Fewer trips to fish and hunt saved 37 minutes per adult per day. Gathering barley took another 20 minutes per adult as the village grew. Time spent cutting wood is separate from the food total and rose from 61 to 80 minutes per adult per day. The larger batches left more cooked food to spoil overnight, about 32% of cooked output across the three runs compared with 18% before. Watch overnight waste and housing as well as hunger after rollout. The [winter replay tool](../tools/winter-replay.mjs) records the wider food workload, recreation, rest, dawn reserves and hourly wellbeing alongside the earlier winter measures.

### Stage 4. Voices: competing interests and the moot (L)

Apply the pilot's mechanism to a second problem, and let the village decide things by people taking positions.

**Marked off · 22 November 2026.**

- [x] **A second story.** Lodgers and growers can raise competing motions. Residents who hear one can back it, oppose it or reserve judgment.
- [x] **Ballots.** Each attendee receives a separate Decisions API question for each motion. The engine records returned votes, quorum, abstentions, missing ballots and the outcome.
- [x] **News travels.** A proposal report keeps its original witness and each telling. Estimates can change in conversation and be checked against the motion at the hall.
- [x] **Words.** A settled motion can carry a labelled account reconstructed from two recorded ballots. The account has a separate model budget.
- [x] **A wider agenda.** The catalogue includes six works and a bylaw that raises the daily adult bread allowance to 1.5 loaves.

The PostgreSQL integration test exercises the production queue with scripted provider replies. The live readout counts linked ballots, positions taken on relayed news and moots with complete roll calls. [Follow a ballot](decision-tracing.md#follow-a-ballot)

- **A second story.** A lodger wants a cottage while the growers want another field. Residents who hear a proposal are offered positions on it.
- **Ballots.** When the moot opens, each attending resident receives an explicit ballot from the Decisions API, with their own goals, obligations and what they know. The engine counts recorded ballots, resolves quorum, deducts materials and builds through the existing civic rules. Support, opposition, abstention and a postponed work are all valid endings.
- **News travels.** Facts spread through conversation and witness, using Stage 2's observations. Two test villages with different witnesses give residents different evidence. Rumour can be wrong.
- **Words.** For an exchange that matters, the general-purpose model may write what was said. The positions and their effects are already decided and recorded. The words are labelled as an account.
- **A wider agenda.** A catalogue of works the engine can build and bylaws it can enforce. Residents propose from it. The catalogue grows by code.

Done when: a ballot can be traced to the goals and observations its voter was given; a piece of news can be followed from the person who saw it to the person who acted on it; and a moot runs to a valid outcome on the production path with every ballot recorded.

Future work on how residents weigh the same motion is listed under [Future considerations](#future-considerations).

### Stage 4a. Lead characters (M, Robin’s pilot live)

Give selected residents more developed motivations and access to the memories that matter to them. Start with Robin Marsh as the first lead and songwriting as his first solo project. His reporting takes him through the parish. Writing songs gives him something of his own to make time for, return to, revise or put aside.

**Pilot live · 25 November 2026.** The songwriting pilot shipped in `4a4c2b8`. Daily entries and the completed songs catalog shipped in `1796934`. The scripted preview exercised writing across several days and a moot interruption. Engine tests preserve the completed manuscript when Robin starts another song. The live Journal serves all nine backfilled entries, and the songwriting goal is active. The first live writing session and verse are still pending. [Robin’s Journal](https://dalecrest.trinsicstudios.com/residents/robin#journal)

[Pino’s Brain](https://pinos.world/brain) is a reference for showing projects and habits that carry forward across days.

- [x] **Enable Robin’s lead pilot.** `VILLAGE_SONGWRITING=1` enables it for the founding Robin. A repeatable update gives him a standing songwriting goal alongside his other goals. The existing review path handles a full goal book.
- [x] **Give Robin a song to work on.** He can choose a timed composing session on the green after his rounds, revise the draft, finish it or set it aside. The engine records the session and applies a screened verse separately. He can begin another song, and completed manuscripts remain in the catalog.
- [x] **Publish Robin’s Journal.** Daily Journal Entries come first, newest village day first. Songs shows the current draft and a collapsible catalog of completed songs with their dates and sources. The Journal is linked beside the Daily, which has its own editorial sources.
- [x] **Show an earned habit.** Count distinct village days Robin spent writing on the green and show that count with its window.
- [x] **Record Robin’s evening plans.** A regular goal review can save one dated writing intention. His Journal quotes it and his traces identify choices that can be replayed.
- [ ] **Measure when Robin needs a second opinion.** Under way. The menu and deferral previews are recorded. Collect live plans and composing menus, then compare timing, plan context and a second opinion in that order.
- [ ] **Count evidence for beliefs.** Use distinct firsthand observations with comparable outcomes. Define the window and what counts as one observation, then show supporting and contrary evidence counts.
- [ ] **Compare a stronger review model offline.** First capture a batch of default-model reviews that include the songwriting project. Replay the same stored requests against a candidate model and compare the replies side by side under a separate spending limit. Consider a live per-resident override only if the comparison shows a clear benefit.

#### Robin’s first song

Robin’s pilot biography reads “Robin was hired for a single harvest and stayed. In his spare hours he makes up songs about what he has seen or imagined.” His writing habit is earned in play.

Use the [founding biography and goals](../sim.mjs) for new villages. A live pilot needs a separate update because the village loads Robin’s saved resident state. Change an inherited biography only where the old text still matches, and seed a songwriting goal with a stable identity so restarts cannot add a second copy. Let the usual goal review handle a full goal book.

The personal stake is whether Robin makes time for something he enjoys when there is work or company elsewhere. A preview can put a promising story and a free evening on the same day. An evening spent on the song, an unfinished draft carried forward, and setting the project aside are all playable outcomes.

#### Composing sessions and verses

- **Start.** The action model can choose a composing session from the normal feasible menu. Record the resident lifetime, song and version, choice or standing instruction, place, and session start and end. Use a stable session ID so a retry cannot create a second result. A reason to spend an evening on the green is a personal goal Robin can weigh against his other choices.
- **Draft.** When a session finishes, queue a separately bounded request off the tick path. Give it the song so far, the subject Robin chose and the relevant memories available to him at the session. Capture their keys with the request. Ask for one verse and the keys that inspired it. Track the job separately from the activity so a provider delay or outage leaves the recorded session intact.
- **Check and record.** Every cited key must belong to Robin’s lifetime and be present in that request. An added verse needs at least one substantive memory that has yet to be used in the song. An older memory can qualify. A revision can return to material already used. Determine eligible material from recorded relevance and importance. A finished session without qualifying material records no new verse. Apply at most one result per session against the expected song version.
- **Publish.** Derive progress from accepted verses and their revisions. Date each verse and show approved sources alongside it. Label the verse as Robin’s song so its inventions read as creative work. Screen verse text before it goes public, including when it names another resident. Robin knows what he writes. In later work, a resident learns a verse through a recorded sharing or performance.

#### Robin’s evening plans

Robin can make one optional plan for the current draft in a regular goal review, even if every goal is kept. The review can name this evening or the next one when its writing cutoff has yet to pass. The engine checks the offered date, draft identity and version again when the reply arrives, and accepts one screened first-person sentence. The plan expires at the writing cutoff or stops applying once a session has taken place or the draft has changed. The Journal shows the saved words and their intended date alongside the existing action and writing records. The plan is a separate record from any goal change.

The first release is record-only under the existing songwriting setting. It uses the regular review budget and schedule. The source event and review ID are saved on the resident, and eligible-date action traces copy those references, the offered writing option if any, and the scheduled moot time into the menu audit. Join the audit event ID to the dated source event, then compare the saved request, reply and applied action. For the same resident state, recording a plan leaves the action prompt and menu identical. [Goal reviews](../goal-reviews.mjs) · [Songwriting](../engine/songwriting.mjs) · [Decision traces](../action-turns.mjs)

#### What the Journal can say

- **First-person source.** The Journal draws on Robin’s part in public encounters, news he heard or passed on, field notes, choices and writing outcomes. It gives priority to incidents and changes on his rounds. A later visit can recall an earlier incident, with both records under **Entry sources**. Only his recorded [remarks](../remarks.mjs), [goal review statements](../goal-reviews.mjs) and dated plans appear as his own words.
- **When an entry appears.** Each completed village day with enough records gets a dated entry, including days when the song makes no progress. The backfill found nine days from 5 through 13 August 1312, with Robin’s own recorded words on four. It uses existing records directly. Describing an evening he intended to spend composing and spent elsewhere still needs both the dated intention and the different recorded action.
- **Facts, interpretations and songs.** A short factual summary can describe what the engine recorded. Give a dated, attributed place to Robin’s stated thoughts and a separate place to his song. Use public records or a safe attribution for sources. If the Daily reports an event Robin took part in, identify his role, distinguish his firsthand account and cite independent witnesses where available.
- **Patterns with evidence.** The Journal shows how many of the last seven village days Robin spent writing on the green, or a shorter window for a newer project. Beliefs are a separate follow-up based on observations Robin personally witnessed.

#### Memory and later work

- **Diagnose memory before adding storage.** Start with the existing [60-entry memory and recall rules](../engine/memory.mjs). Find a real Robin decision where an older observation would have mattered. Check whether it was evicted or remained available but ranked out of the request. Also check whether the relevant person made it into the [recall context](../decisions.mjs). Use the trace to distinguish those cases. Consider retained memory references only after evidence of a consequential eviction. Preserve the original observation, owner, source and time in either case.
- **Appointments and gifts.** After the solo pilot, use a separate two-party record for an accepted appointment, validate the place and time, and offer a fresh decision when travel would make a routine run late. A missed appointment or meaningful gift should have an importance of at least 7 for each participant who witnessed it or learned about it. The existing short missed-visit reminder serves immediate retries. Check whether the older memory is actually offered to an ordinary-profile counterpart in a relevant choice several village days later.
- **The teacher.** Choose the second lead after [completed lessons with pupils](../engine/children.mjs) establish who regularly teaches. Give that resident concerns that grow from their own lessons and household ties. Singing to other residents, passing songs along and the teacher’s pilot are later work.

#### Action choices and reflections

The admin decision reports expose close calls and menu position. Across 158 applied Robin choices, the median menu had 12 options and the median gap between the leading two was 0.17. Gaps of at most 0.10, 0.20 and 0.30 covered 61 (39%), 87 (55%) and 103 (65%) choices. The order effect was observed on a synthetic menu. Replay stored Robin menus with the same options and context in different orders, then count winner flips and how often close calls overlap with meaningful songs, ballots, promises or intentions. If that supports shuffling, use a reproducible seed independent of the village’s random sequence. Measure whether averaging two orders for Robin improves stability enough to justify the extra request. [Decision reports](admin-control-panel.md#decision-reports)

**First paired replay · 25 November 2026.** The experiment ran 24 stored menus in their original order and again with the options rotated by half the menu. All original-order replies reproduced the recorded choice. Reordering changed seven winners, including five changes in activity type. The three groups of eight menus had five, one and one flips for gaps of at most 0.10, above 0.10 through 0.30, and above 0.30. The sample covered 11 village days before Robin’s first composing offer. It supports testing a Robin-only seeded shuffle in preview. Collect composing cases to measure whether it improves his choices around the song.

**Seeded shuffle and composing preview · 25 November 2026.** A seeded shuffle changed six winners across the same 24 menus, including three changes in activity type. All four original-order controls matched their stored winners. Averaging the original and shuffled probabilities kept the original winner in four of the six changed menus. Eight engine-generated composing cases kept the same winner in both orders. Hungry Robin chose food in all four runs of that case. Visiting Agnes won all 12 runs of the quiet, overdue and moot cases. Four evenings away from the draft had opposite effects on the combined probability of composing across two seeds. Test a recorded reason to return to the song and give the moot’s start and attendance deadline explicitly. Hold order fixed in the context test, then repeat on live composing menus as they arrive.

**Fixed-order context preview · 25 November 2026.** At fixed menu order, 36 Decisions requests across four preview seeds compared the current context with song material, a simulated prior intention, and precise moot timing. The start, attendance cutoff and latest departure changed the attendance choice from zero to four of four, both with and without the song material. In a local engine replay, all four timing-only moot selections attended, and the four baseline visits ended with attendance no longer feasible. On quiet evenings the highlighted field note alone kept all four visits as the top choice. Adding a simulated earlier intention to write produced three choices to compose, and all three completed their sessions in the engine. The hungry cases chose food with and without the highlighted note. Test genuine recorded intentions against urgent needs and civic commitments before trying them live. Repeat on live composing menus as they arrive.

**Competing needs preview · 25 November 2026.** The live check covered 166 applied Robin choices and nine goal reviews. The choices had no composing offers, and the reviews contained no intentions to write. In 24 fixed-order preview requests across four seeds, adding a simulated same-day intention to write reduced food choices at hunger 86 from four to one and choices to attend the moot immediately from four to one when the writing session would end after the last departure. The three competing writing choices completed their sessions and lost the opportunity to attend in the local engine replay. With time for both, the intention produced one writing-first choice. In the engine that session finished in time to attend when the replay explicitly started a meeting action afterward. Keep the factual timing context in preview. Before adding intentions to live choices, test how to defer a personal plan around urgent needs or a closing obligation and offer it again once the resident is free. Use genuine recorded intentions and live composing menus as they accumulate.

**Returning to a deferred intention · 25 November 2026.** A local replay used the matched controls to start the meal or attend the moot before showing the simulated writing intention again. In 24 fixed-order Decisions requests across four seeds, restoring the intention at the first choice after the 19:05 meal changed writing from zero to four of four. All four sessions finished at 19:48 in the replay. Restoring it after Robin had voted or after the moot closed at 19:40 produced zero writing choices in either comparison. All those civic menus offered time with Agnes at the hall, which won in both variants. A moot that closed at 20:40 was already past the 20:20 cutoff for starting a writing session, so the four late-close cases needed no model calls. Retain the original plan and resurface it only while its day, song and feasible window still match. Use the next live composing menus and source-backed plans to validate this behavior, with varied social opportunities, before trying a second model.

Replay live composing menus with their option order fixed, first with accurate timing alone, then with the recorded plan when it fits. Include cases where Robin is hungry, on a deadline, free after a meal or ballot, and with friends. Use their actual village state to account for travel and the last feasible departure. Carry the plan through a competing need and offer it again on a later feasible choice within the same window. Skip a planned reminder once its window has closed, the draft has changed, or the task is no longer offered. Compare what he chose, whether he followed through, and what competing work or company he chose instead.

#### When to try a second action model

First measure whether the timing and plan context are enough. For as many as 24 distinct stored menus across multiple village evenings, compare the existing Decisions answer with a separately budgeted Anthropic replay on exactly the same context and menu. Include plausible alternatives, urgent needs, hard deadlines, and real plans. Keep menu order fixed for these comparisons. Log offered-choice validity, disagreements, grounding of the first-person sentence, effects on commitments, tokens and latency. Judge each pair against the record and inspect the cases where Anthropic makes a meaningful improvement.

A live action trial requires a clear preview benefit. Start with Robin and consequential songwriting choices under an operator switch that defaults to off. The Decisions service answers first. Escalate when the leading options are close and a genuine tradeoff involves his song or stated plan. Measure the overlap and tune the threshold before turning it on. Start with one in flight, up to two second opinions per real day, and a short deadline measured from the first answer. Run the second request outside the shared planner slot and tick lock. Give it the same options and context and request one exact option plus one first-person sentence.

If the second reply times out, is refused, or fails validation, use the first answer while it is still feasible. Validate either choice against the current menu and waiting turn before starting it. A superseded turn goes through the regular decision path. Save both answers, the one applied, the trigger, the time spent and the reason for any fallback on the trace. Screen the sentence and quote it in the Journal only if its choice applied. Compare Robin’s added wait, ordinary residents’ wait, and costs against the baseline. Keep ballots and promises in offline comparisons during this first live trial.


#### Review model comparison

Use [stored goal review requests and replies](decision-tracing.md#follow-a-goal) as paired examples. Include Robin keeping a goal, returning to a song after an interruption, and reconsidering it after a meaningful consequence. Compare validity, source use, the continuity of his plans and token cost. Run the batch outside the live queues and keep it out of the village’s records.

If the replay shows a clear gain, give Robin a model override through the existing review path for a bounded live comparison. Keep reviews off the tick path and record model, token use, latency and ordinary residents’ review waits. Set the live allowance from the rehearsal and the baseline queue behavior. The operator can disable the lead profile while the regular action and goal systems handle his existing state.

#### Acceptance checks

1. **Preview exercised, live observation pending.** Robin pursues a song across several village days. His goal and progress survive other activities, sleep and a restart. Observe a live session and a choice that shows a tradeoff with another activity.
2. A completed session can yield one accepted verse, a revision or a recorded session without new material. An unsupported citation, stale result or duplicate reply cannot add progress. Habit and belief counts reconcile with the distinct records behind them.
3. For the later appointment and gift work, each participant remembers what they observed or were told. Several village days later an ordinary-profile counterpart is actually offered the consequential memory in a relevant decision. The test inspects the supplied context.
4. A reader can follow Robin’s song and a consequential choice in the Journal. His reflections link to words he recorded at the time. The Journal distinguishes intentions, observed outcomes and lyrics, and the Daily uses its own sources.
5. The paired menu replay measures order effects and likely second-step volume. The separate offline goal-review comparison measures plan continuity, source use and cost. Any later live trial has a repeatable switch and a baseline for ordinary decision or review waits.

**Done when** The live solo pilot shows Robin making and revisiting a personal choice across several village days, with a traceable outcome and readable Journal entries. Use those cases to judge whether a change in recall, choice ranking or review quality would improve his behavior. The second lead and later social commitments follow that evidence.

### Stage 5. Worth watching (M, can start alongside Stage 3)

Presentation. The pilot delivers the first of it: links, the promise thread and readable work at the oven and woodpile.

**Marked off · 21 November 2026.**

- [x] **Show events where they happen.** Done. A note marks the spot on the map, and a staff with a pennant and a note marks it in the walking view. A chronicle entry turns either view to its place and gives its time. Seeing the village as it stood at that minute waits for Stage 6’s archive, and entries for a resident’s own decisions carry no place.
- [x] **A director.** Done. A bare address opens on the watch. It follows whoever is in the middle of something, goes to a place when news arrives there, and shows the whole parish when everyone is indoors. A caption says what is in view and gives the recorded reason. Choosing a resident or moving the map ends it, and Watch brings it back. Scenes are ranked by fixed rules in `public/director.js`, tested in `director.test.mjs`. Visitors’ marks from Stage 9 do not inform it yet, and it has not been tried on first-time viewers.
- [x] **Show the basis.** Done. The resident panel and the map card show the recorded reason for an activity or a wait. A deciding resident carries a question mark on the map and a hand on the chin in the walking view.
- [x] **Dalecrest Daily.** Robin reports from around the village. Each morning’s edition includes his notes, village records and follow-ups.
- [x] **Seasons, weather and the hour.** Both views show seasonal change, weather, daylight and night, residents going indoors, and the tools and movements of their work.
- [x] **A richer parish.** Both views have fenced kitchen gardens, woodpiles that reflect firewood stocks, grazing sheep and stray cattle during herd events. Moving water, shaded relief, canopy woods and drifting cloud shadow are in place. The Sound toggle plays the river, weather, animal calls and nearby work in both views.
- [x] **Time-lapse.** Growth plays or scrubs through dated map revisions on a fixed view of the parish. The archive begins with the earliest saved map. A resident’s Heat map tab shows where their recorded village minutes were spent.
- [x] **Streaming.** One shared stream sends committed changes to Map and Walk, including decisions made between ticks. A reconnect starts with the current village. Walking continues in place as residents and scenery change.

- **Show events where they happen**, on the map and in the walking view. A chronicle entry takes you to its place and time.
- **A director.** A watch mode that follows whoever is in the middle of something and holds on the scene. It is what a first-time visitor sees.
- **Show the basis.** A resident who is waiting on a decision looks like someone making up their mind. A resident following routine looks like routine.
- **Dalecrest Daily.** The general-purpose editor uses Robin’s notebook and the public records to cover the previous village day. Each passage links to supporting events. “Since yesterday” follows earlier stories.
- **Seasons, weather and the hour** in both views. Tools in hand, a movement for each trade, residents who go indoors.
- **A richer parish.** Gardens, fences, woodpiles, animals, moving water, sound.
- **Time-lapse** of the village's growth from stored map revisions.
- **Streaming.** Send changes to the page as they happen. Update the walking view in place.

Done when: someone who opens the site with no explanation stays more than two minutes and can say afterwards what happened while they watched.

### Stage 6. Worth following (M)

**Marked off · 21 November 2026.**

- [x] **Pages with addresses.** Residents, households, promises, moots and village days have copyable links. Resident addresses distinguish people who reuse the same actor ID. Moot pages can read their results from the chronicle after they leave the live panel. The earlier resident and request links still open.
- [ ] **Follow.** Under way. Visitors can follow residents, households, promises and moots in their browser. Following shows updates for each record since it was last opened. The feeds, weekly letter and webhook are still planned.
- [ ] **Why did she do that?** Not begun.
- [ ] **An archive.** Not begun.

- **Pages with addresses** for every resident, household, promise, moot and day.
- **Follow** with no account, plus a feed for the village and for each resident, a weekly letter and a webhook.
- **Why did she do that?** A public, trimmed view of the record: what the resident knew, which goals were in force, whether the activity was a fresh choice or routine, and what happened. Motive is shown only where a record supports it. The full exchange stays private.
- **An archive** of every day of the chronicle with the map as it was.

Done when: in a small pilot, people voluntarily return to check on a resident, and it is known which unresolved matter brought them back.

### Stage 6a. Admin control panel

**First release · 24 November 2026.** The password-protected panel has a health view and audited clock changes. It was exercised in a separate PostgreSQL preview. The live panel is at [/admin](https://dalecrest.trinsicstudios.com/admin). See the [operator guide](admin-control-panel.md) for setup and read-only agent access.

- [x] **Operator access.** Named accounts have password-protected sign-in, expiring sessions and rate limits. Operator permissions are checked on every clock change. Monitors have read-only access. Agents use a separate read-only JSON URL with a bearer key.
- [x] **Live status.** The dashboard shows the village minute and pace, deployed revision, last successful backup, provider health and oldest pending decision. Charts report daily OpenAI and Anthropic tokens, activity starts by resident and decision waits. The dashboard dates its last health check and credentials stay in protected server configuration. Since 27 November 2026 the health report also gives the mean and worst tick time for each part of a tick (read, step, each write, commit) over the last two hours and day, and every table’s size with its growth per day, plus the database log written per day. Ticks record their timings by the real hour and sample sizes hourly, keeping 30 and 35 days.
- [x] **Clock controls.** Choose real time (1:1), fixed 1×, fixed 2× or day/night. Preview the length of a village day and when the Salmon Festival would take place locally. The [clock helper](../deploy/dalecrest-set-clock) applies and verifies a preset, with rollback on failure. A restricted host permission covers the helper’s approved operations. The panel shows the effective pace and the recorded request while the village app restarts.
- [x] **Agent reports.** Agents read the panel’s charts and four decision reports through `GET /admin/api/agent/metrics` with their read-only key: why fresh choices were needed, how often a fresh choice repeated what had just finished, how often the model’s two likeliest options were close for each resident, and how often each menu position was chosen. The reports cover the last real day and contain totals only, never requests or replies. Live since 26 November 2026.
- [ ] **Timed trials.** Schedule a start and end in real time and show both in the operator’s time zone. Require the agreed baseline before starting and show the reason if the trial is held. Capture decision waits, discarded replies and token use before and after. Keep the schedule through an app restart, flag conflicts with manual changes and restore the previous pace once at the end.
- [ ] **Separate pause controls.** A simulation pause holds the committed village minute and resumes from it. A planner pause stops new model requests while the clock and valid standing instructions continue. Show which pause is active and what happens to replies already in flight.
- [ ] **Rollout checks and budget limits.** Offer approved feature switches and spending caps with their effective values and restart requirements. Before enabling family arrivals, show spare cottages, hall beds and the bread reserve. State which changes apply only to future arrivals.
- [x] **Change history and recovery.** Requests and outcomes are written to a server journal. The record shows the operator, reason, timestamps, and the previous, requested and effective paces. Restore an earlier verified setting as a new audited change. A stale request is rejected if another operator has already changed the pace.
- [ ] **Rehearsal.** Try the same settings in a clearly labeled preview village with separate state and local decisions. Use it to exercise restart, rollback and family-arrival checks before applying settings to the live village.

The first release is ready when an operator can sign in, set and verify a clock pace, and reverse it from the change record. Tests must enforce operator-only changes through the API. The full stage is done when a preview trial survives a restart, captures its comparison, restores the previous pace once and records each step.

Commodity inspection, reporting and operator editing are tracked in [Stage 3g](#stage-3g-commodity-catalog-and-bread-chain-l).

### Stage 6b. Village welfare

**Read-only panel live · reviewed 31 December 2026.** Make it easy to see whether Dalecrest has enough to eat, whether newcomers can settle and whether residents still have time to enjoy village life. Use the existing records and simulation rules. Viewing a report must never advance the clock, run an arrival roll or change a resident.

- [x] **Make welfare the landing page.** Open `/admin` on a read-only overview for monitors and operators. Keep the existing status, clock, commodity controls and reports together under Reports.
- [x] **Count meals and hardship.** Separate shared shelves, private larders and unprepared ingredients. Show hunger, illness, cold hearths and missed breakfasts. Flag low reserves and repeated hungry dawns before someone leaves.
- [x] **Test the food outlook.** Reuse the arrival model for current residents, weaker fishing, no further salmon, a colder winter and one more traveller. Date the lowest reserve and the first dip below a day. Keep these estimates separate from observed hardship.
- [x] **Follow housing and arrivals.** Count cottages and lodging, trace each waiting household through the moot and construction, show departure risks and explain every ordinary arrival check, including the effect of a specialist.
- [x] **Check daily life.** Review thirty village days of meals, spoilage, housing outcomes, stamina, morale and time for company, interests, creative work and celebrations. Identify gaps in the record.
- [ ] **Verify after rollout.** Compare a dawn count, the next arrival check and a cottage move with the village record. Review alert frequency through winter before considering any controls.

### Stage 7. A living village culture (A–I)

**Status · 12 December 2026.** The variable clock is in use. Happenings and Interests can run continuously. The Chronicle’s Happenings view links current activities to the people involved, and Village affairs lists customs and craft orders. These changes use the existing decision process. Generated remarks have a separate allowance that is set to zero for the live village.

#### 7A. A continuous, variable-speed clock

- [x] **Clock rates.** Run 06:00–22:00 at 15 real seconds per village minute and 22:00–06:00 at 7.5 seconds per minute. Keep 30 seconds as the live comparison rate and support a fixed 15-second trial. A village day takes twelve real hours at the comparison rate, six at fixed 2× and five at the day and night rates.
- [x] **One minute at a time.** The rate changes on the committed minute at 06:00 and 22:00. Schedule from the tick deadline so each half-second survives. If the server misses a whole interval, resume from the current village minute. The clock runs independently of audience presence and the decision queue.
- [x] **One clock in both views.** Commit the upcoming interval and its rate with village time. Show the active multiplier in the observatory and use the same interval for movement in Map and Walk.

**Verification and rollout.** Replay the same choices at both rates and compare event order across 22:00, midnight and dawn. Run fixed 2× for one real day before testing 4× overnight. Compare village minutes spent waiting, replies that arrive too late to apply, and action tokens per real day. Inspect the dawn queue separately from the quiet part of the night.

**Clock settings.** Use `VILLAGE_CLOCK_MODE=fixed` with `VILLAGE_SECONDS_PER_MINUTE=15` for the first trial. Use `VILLAGE_CLOCK_MODE=day-night` for the variable rate. The live comparison remains fixed at 30 seconds. Run `docker exec dalecrest-app node tools/pilot-report.mjs 24` to compare daytime, night and the hour around dawn.

**First live trial.** Stage 3d became healthy at 09:25 EST on 24 November 2026. The VPS is scheduled to check the full real-day and village-minute baseline at 09:28 EST on 25 November. After those checks pass, it will run fixed 2× for 24 real hours, save the comparison and restore 1×.

**On the server.** Use [`deploy/dalecrest-set-clock`](../deploy/dalecrest-set-clock) with `real-time`, `1x`, `2x` or `day-night`. The helper takes the deploy lock, checks the installed Compose settings, and verifies the running pace after restarting the app on its current release. It restores the previous environment if the change fails.

**18th Salmon Festival clock.** The [one-time timer](../deploy/dalecrest-salmon-2026.timer) starts at 11:50 PM Eastern on 15 December 2026. The [service](../deploy/dalecrest-salmon-2026.service) switches from Day/night to real time and restores Day/night when the village reaches 8 PM on 19 November 1312, minute 159600. The [scheduler](../deploy/salmon_schedule.py) respects a later verified operator change and recovers after a restart. It runs on the host independently of the app deployment. The installed copy is `/usr/local/lib/dalecrest-salmon-2026/clock.py`. Run `python -B deploy/test_salmon_schedule.py` to exercise the transitions without changing the live clock.

#### 7B. Culture that emerges from shared experience

- [ ] **Proposed.** Record consequential events as verifiable world history, distinct from each resident's sourced memories and interpretations; nobody automatically knows or agrees on an event.
- [ ] **Proposed.** Let accounts travel through encounters and the Dalecrest Daily; readers may react, disagree, forget or pass stories along. Robin's reporting must remain grounded in recorded events, not create facts.
- [ ] **Customs.** Under way. Repeated meals, friendly visits, kept appointments, songs, stories and games can establish a custom at the hall or alehouse. The same two people must participate on different days. The hour and company influence later visits. A rift, departure or fortnight apart can end the custom. Formal institutions and contested gatherings remain open.
- [ ] **Learning from others.** Under way. Pupils carry their shared lessons into adulthood. Hearing a story or song and playing dice can lead a resident to try the activity later. Passing practices down through generations and newcomers remains open.

#### 7C. Cost-bounded growth and evidence

- [ ] **Proposed.** Measure real-time decision waits, meaningful choices per village day, token spending by role, and whether faster days increase the fraction of time residents spend waiting.
- [ ] **Proposed, 27 November 2026. Trim old history.** Nothing is deleted today. Add a nightly job that drops the request and reply text of decision traces after about two weeks while keeping the parsed decision, rolls `resident_presence` up by day, splits `events` by month, and keeps map revisions as changes rather than whole copies. Settle first what Stage 6’s archive of every day needs kept whole. The health report’s table sizes, live since 27 November 2026, are the before-and-after measure.
- [ ] **Proposed.** Pilot roughly 30–50 residents only after profiling; use standing instructions, household routines and event-triggered reflection to decouple routine activity from model calls, while preserving individual agency for consequential decisions.
- [ ] **Proposed.** Compare seeded villages over 30–60 simulated days: can observers trace a custom or shared belief from an event through transmission to later choices, and do villages develop different practices without scripted outcomes?

**Done when:** Replays with the same choices preserve event order at both rates. A timed live pilot demonstrates continuous progression independent of viewers, shows the active multiplier, and measures waits and token use against the comparison rate. At least one seeded 30–60-day run shows an evidence-linked cultural practice forming, spreading or fading through resident choices. A quiet run is valid evidence.

#### 7D. The 18th Annual Dalecrest Salmon Festival

**Implementation plan · 12 December 2026.** The festival runs when Happenings is enabled. The village dates its festival to 1295. The first observatory year is the eighteenth. Residents know the custom and why the winter catch matters. Earlier celebrations belong to village tradition. Keep the historical record free of invented witnesses, catches and newspaper editions. [Calendar, effects and replay instructions](design.md#the-dalecrest-salmon-festival)

1. [x] **Calendar and persistence.** Use the first Sunday after the salmon return on 12 November. In 1312 that is 19 November. Open plans a fortnight earlier. Keep the roll through saves and restarts. Next year is the nineteenth.
2. [x] **Resident plans and preparations.** Let people make plans from 5 November. From 12 November they may carve a wooden salmon, hang a reed garland or rehearse a reel. Use the ordinary action menu and local preferences. Record only completed work.
3. [x] **A voluntary party.** From 2 to 8 pm residents can dance, play or sit quietly by the green, change their plans or stay away. Keep the net, meals, fuel and household duties available. A poor run can still have a celebration.
4. [x] **Personal consequences and memories.** Anticipation, effort, thanks, enjoyment and missed plans affect stamina and morale differently. Show the village roll, actual decorations in both views and memories after the party. Give Robin what he can witness and let the Daily choose its story.
5. [ ] **Verification and release.** Under way. [Tests](../salmon-festival.test.mjs) cover an empty gathering, scarce supplies, late replies, an interrupted action, persistence and future years. The local browser checks covered Map, Walk, Happenings and resident records. Compare live decisions, attendance, costs and winter hardship with the matched winters below.

**Local comparison · 12 December 2026.** Six pairs of 165-day [winter replays](../tools/winter-replay.mjs) ran from the same 18-resident save on 3 November 1312 through 17 April 1313. Both sides used the winter food fix, stamina, morale and scripted decisions. The comparison switched only the festival. Counts below are totals across six winters unless stated otherwise.

| Measure | Without festival | With festival |
| --- | ---: | ---: |
| Starting adults who left | 0 | 0 |
| Missed child breakfasts | 372 | 280 |
| Share of adult time at hunger 85 or above | 0.729% | 0.773% |
| Unlit hearths at morning counts | 1 | 5 |
| Salmon portions landed by net | 1,134 | 1,140 |
| Estimated tokens per decision | 1,670 | 1,676 |

Between 10 and 14 residents attended each time. The scripted chooser made a plan for every adult, so it is a weak guide to actual interest. A separate rehearsal using residents’ local preferences had 16 planners, 15 contributors and 17 attendees. These trials show that a resident can come without signing up. They leave winter hardship and Luna's choices open for review.

Done when the record can explain who chose to prepare or attend, how they felt and what the village remembers, even if nobody held a party.

#### 7E. Interests, skills and invention

**Skill library · 31 December 2026 · L.** A resident can take up the pipe for the pleasure of it, become someone the village asks to play at a dance and eventually teach a tune that outlives them. Each step should open a choice that the resident or a neighbour can actually make. A hobby can also stay a private pleasure.

**First pilot.** The [skill catalog and replay](skills.md) cover branching prerequisites, persistent practice and completed work. Five pipe sittings unlock a tune for a friend. Eleven unlock a dance on the green. Three completed dances with guests earn mastery. Guests can join, decline, leave or ask for a repeat. See the resident record for evidence and next goals. Teaching, inventions and village motions remain open.

**Live · 31 December 2026.** The Skills panel published all 22 additions in one reversible update. Fifteen of the 18 adults had retained evidence for 118 sessions, including 12 finished carvings and five finished pieces of needlework. Those sessions predate publication. The new library shows each learner’s rank and next step.

1. [x] **Separate interest from ability.** Show the progression Curious → Interested → Hobbyist → Skilled → Mastered. A gift, encounter or lesson can spark curiosity. Voluntary returns on different days show sustained interest. Completed practice, finished work and demonstrated ability earn new actions in that particular craft. Let interest fade while learned skills persist beyond the seven-day [interest history](../engine/interests.mjs). Carry forward only milestones supported by saved evidence. A declaration, an offered choice or a retried decision earns no credit.
2. [ ] **Give skills consequences.** Under way. The 22 new trees link 15 existing pastimes and seven new routines to earned ranks. A woodcarver needs completed pieces to advance. A wayfinder needs completed walks. Twelve trees open optional shared activities, including net mending and spinning circles. Next, let residents use these skills in projects they choose and remember who helped them.
3. [ ] **Let residents invent.** A hobbyist can propose a project related to their experience. More skilled makers can combine crafts or seek a collaborator. Let them choose a purpose, gather materials, try a design, revise it, set it aside or abandon it. Save unfinished work and account for what was used. Use supported materials and behaviours. Route unfamiliar effects or major permanent additions through admin review.
4. [ ] **Make progress visible.** Under way. Show recent interests, lasting skills, the evidence for a milestone and unfinished projects on the resident page. Show the reason for the current choice on Watching cards. Quiet practice can restore stamina, demanding work can tire someone, and setbacks, pride or appreciation can change morale. Avoid rewarding the same achievement twice. Show completed physical creations in Map and Walk with their makers credited.
5. [ ] **Pass skills on.** Let a learner ask and a willing teacher arrange lessons. The learner must practise independently. Record who taught whom, what they learned and where a tune, pattern or custom came from. Let newcomers and later generations carry it on or change it. Robin can report what he witnessed or learned from a source.
6. [ ] **Let the village choose a new skill.** Residents can propose a practice they want to bring to Dalecrest, drawing on an interest, a project or a need they have seen. Neighbours weigh its value, the time and materials it might take, and what else needs doing. A vote in favour records the village’s intention to pursue it. People can look for a teacher, offer help or lose interest. Each person still chooses whether to learn, and the vote alone gives nobody a skill.
7. [ ] **Test before expanding.** Under way. Compare matched 30–60 village-day runs with and without the pilot. Track voluntary returns, new actions offered and taken, projects finished or left idle, lessons, stamina, morale, missed meals and promises, decision waits and token use. Test interrupted work, duplicate decisions, save and reload, fading interest, a teacher leaving and a resident who never takes up a hobby. Check that a defeated motion creates no development task and a replayed vote creates no duplicate. Changing a review decision must leave residents’ knowledge, choices and the village record unchanged.

**Private developer review.** After the vote, the simulation checks whether it can support the agreed practice. If it can, residents can pursue it through ordinary actions. If a capability is missing, the admin panel flags the gap once for the developers, with the motion, its history, the arguments and the vote. Keep review decisions, reasons, tests and release links private. They never enter residents’ prompts, memories, dialogue, the Chronicle or Robin’s reporting. Once the capability is live, residents can discover it through an actual event, encounter or opportunity and decide whether to pursue it.

**A possible motion.** A piper asks, “Shall we take up pipe making in Dalecrest so the children can have pipes of their own?” A woodworker offers help. Another resident wants the wood for cottage repairs. If the motion carries, the village remembers agreeing to try. Months later, a visiting instrument maker might offer a lesson. The first pipe made in Dalecrest could be traced back to that evening.

**One possible invention.** Hugh combines fishing and whittling to make a wooden salmon that turns in the current beside the mill. He might ask a neighbour to help fit the wheel, or leave the carving half finished for a winter. Residents choose the project and its fate.

**Done when** a viewer can trace a new choice back to practice, see a resident’s original project used by someone else and follow a skill from teacher to independent pupil after the teacher has gone. Use controlled tests to prove these paths work. Record separately what residents chose freely in the trials.

##### 7E.1. Skill management

**Live · 18 December 2026.** Operators can create a custom practice or connect a tree to an existing pastime. The [Skills editor](skills.md) supports branching prerequisites, demonstrations, saved drafts, controlled rehearsals, eligibility previews, publication and whole-catalog restoration. Each village loads its own published revision. The piper remains the default.

##### 7E.2. Shared benefits from skills

**In local testing · 18 December 2026.** The [editor](skills.md#when-to-preserve-food) supports recipes, shared tools, workshop proposals, ingredient reserves and conditions for spoilage, firewood, surplus and weather. A [controlled trial](skill-benefits.md) takes peas from a drying shed to another villager’s meal. [Thirty winter simulations](skill-winter.md) found voluntary sharing and no survival difference. The [harvest follow-up](skill-harvest.md) compares seasonal drying and optional workshops with unrestricted drying and the current village.

The [poor-harvest study](skill-poor-harvest.md) traced lost peas to cottage larders. Operators can now [reserve storehouse space and briefly hold fresh crops at the hall](skills.md#seasonal-storage). All three villages using both settings dried peas voluntarily.

##### 7E.3. Voluntary agriculture

**In local testing · 18 December 2026.** The [Agriculture editor](agriculture.md) adds seasonal field forecasts, multiple growing beds, optional skill and tool requirements, crop rotation and winter reserves. The moot decides on land and residents choose the work. [Matched winter runs](agriculture-trials.csv) compare the earlier rules, field planning alone and the full set of opportunities.

##### 7E.4. Building progression

**Available in administration.** The [Buildings editor](building-upgrades.md) lets operators create and test branches for mills, ovens and the carpenter’s workshop. Residents raise proposals, vote and supply the labour and timber. The [study of 30 villages](building-study.md) covers adoption and survival.

#### 7F. Exploration

**Pilot · 30 December 2026 · M.** A resident can spend a free hour exploring the coppice, the riverbank or the Lower fell. The walk can become a favourite pastime even when the resident comes home empty-handed.

**[Paired trials](exploration-study.md).** In one winter simulation, a recent hunt gave Henry Greenway a choice between whittling and exploring. He walked to the Lower fell and found brine on day 52. His village finished a boiling house on day 86 and found rock salt on day 87. Track the live results separately.

**Live baseline.** In the 43 village days from 7 December 1312 to 19 January 1313, nobody searched the Lower fell. Across 24 of those days, 18 residents made 2,147 choices with salt scouting on the menu. They chose something else every time. In the seven village days ending on 24 January at 06:34, they passed on all 216 offers. The village still had zero searches. Foragers visit for bilberries only from July to September. The [earlier salt trials](salt-study.md) used local decision rules, so they tell us little about what the live residents will choose.

**Implementation plan**

1. [x] **Let curiosity take hold.** A restless disposition, a woodland ramble, a hunt or a story heard from a neighbour can suggest a first outing. Keep each resident’s four starting interests intact. Let them take up Exploration or pass it by. Record completed walks in the [seven-day interest history](../engine/interests.mjs). Voluntary returns on different days can strengthen the interest. It can also fade.
2. [x] **Offer a walk with a destination.** Use one of the two [pastime choices](../engine/pastimes.mjs). Suggest unfamiliar ground at the wood’s edge, riverbank or Lower fell, or a return to a remembered place. Give the Decisions API the resident’s own observations and interests, with no hint of undiscovered salt. Check needs, promises, weather, daylight and time to walk there and back. A winter walk can happen outside berry season.
3. [x] **Check for brine on the fell.** An explorer who reaches the Lower fell and spends the required time there can use the existing [Saltworks search](../engine/salt.mjs) once. Respect the scouting switch, food and crew limits, and published chance of finding brine (currently 12%). Exploration, scouting and foraging share the existing limit of one search per resident per day. Only a successful search reveals the spring to its witness. Residents still decide whether to propose a boiling house, prospect after boiling four measures and put a mine to the vote if they find a seam. See [Stage 8B.2](#8b2-salt-discovery-extraction-and-production).
4. [x] **Follow the explorer.** Show the destination on Watching cards and completed outings under the resident’s interests. Let a climb cost stamina and a good walk lift morale even without a find. Remember where each person went and what they saw. Neighbours and Robin can learn through a sourced account. Keep a report distinct from seeing the spring firsthand.
5. [x] **Test the journeys.** Run paired 30-day trials from the same winter and summer saves with Exploration off and on. Keep Saltworks settings fixed. Test a cancelled walk, a closed Saltworks plan, a failed search, a find, two simultaneous arrivals and a reload. Verify that only completed walks earn interest credit, that all discovery routes share the daily limit and that the village records the first find once.

**Live review.** Over 30 village days, count feasible outings, offers shown, choices, arrivals, completed searches and returns on later days. Link each attempt to the chosen activity and record its outcome, including misses. In Saltworks → Village records, show who first found brine, when and whether they were exploring, scouting or picking berries. If the spring was already known at the start, use a saved village from before the find to test discovery. Compare missed meals and promises, stamina, morale, decision waits and token use with the preceding 30 days.

**Done when** a controlled test traces an outing from its original spark to a remembered place and proves that a qualifying visit can reveal brine. Record the live results separately. If nobody goes or nobody finds salt, report that outcome. A discovery has no deadline.

**Later, if residents keep exploring.** Let willing companions plan expeditions and learn tracking, navigation and cartography. Residents might share fishing spots, medicinal plants, ore deposits, ruins or favourite views. Their accounts could become folklore, guide a moot proposal for a path or bridge, or lead to a neighbouring settlement and trade.

#### 7G. Personal Agency

**Pilot · 30 December 2026 · L.** A resident should wake up with something of their own to look forward to. They might want to know where a trail leads, make a better gift, mend a friendship or spend a quiet afternoon somewhere they love. They can pursue an idea for weeks, put it aside or be content with a single afternoon. [Exploration](#7f-exploration) is the first test. A walk has value even in a village that never finds salt.

**Why this matters.** Hugh Fen spent five sittings carving a boxwood comb and gave it to Mabel Ash. That evening he could whittle again. All three memories selected for that choice concerned flour. Two recorded the village’s millers asking each other to grind it a minute apart. Hugh checked the oven. Imagine if he could ask Mabel how the comb felt and use her answer to decide what to carve next.

##### What the pilot changes

1. [x] **Find out who has time of their own.** [Activity and decision records](decision-tracing.md) distinguish a feasible interest, an offer on a menu, a fresh choice and time actually spent. The choice establishes the purpose. Catching supper while fishing for pleasure still counts as a pastime. Leave the purpose unknown where the record is silent.
2. [x] **Let routine provisioning run quietly.** [Standing instructions](../engine/standing.mjs) let an ordinary meal repeat when it still fits. An urgent meal can interrupt the routine. In [requests](../engine/exchanges.mjs) and [reviews](../engine/request-review.mjs), another count of the same shortage can confirm what a resident knows. A miller can explain why the mill is idle without losing trust. New stock, conflicting evidence, deadlines and a household in need can bring the choice back.
3. [x] **Let residents choose a pursuit.** The existing [goal review](../goal-reviews.mjs) can add one optional [personal pursuit](../engine/pursuits.mjs) alongside ordinary goals. Store its origin, private purpose, last outcome and reasons to wait. Residents can pass, start, keep, revise, pause, resume, finish or abandon an idea. Changing direction leaves a versioned record. Old saves start with no invented ambition.
4. [x] **Recall the part of a life that matters now.** A resident’s own [archived observations](../knowledge.mjs) and [recent experiences](../engine/personal-recall.mjs) can replace one redundant memory with a relevant, equally short or shorter one. Keep the witness and date, protect urgent commitments and record the selection. The full archive stays out of the prompt.
5. [x] **Give the day some direction.** At the first suitable funded choice of a village day, the action model can weigh a plan against work, rest, company and other interests. Stamina informs effort and morale informs ambition. A resident can pass. A plan earns no progress until the resident actually follows it. The [goal model, action model and engine](knowledge-graph.md) retain their separate roles.
6. [x] **Let an explorer follow a question.** A hunt, a walk or a neighbour’s account can suggest a place to [revisit](../engine/exploration.mjs). Check the route home, daylight, reserves, weather, health and responsibilities. A resident can turn back and try another day. Record what actually happened. [Saltworks](saltworks.md) keeps its search limits and odds. No hidden brine guides a suggestion.
7. [x] **Give neighbours a reason to talk.** Residents can [share an outing](../engine/walk-stories.mjs), ask a witness about the route, answer, decline or go later. Heard accounts and personal visits are distinct. An interrupted walk, a completed outing or a shared experience can affect wellbeing or relationships once. Ordinary visits and chance encounters continue.
8. [x] **Make a life easy to follow.** Watching explains the connection between a walk and a chosen question. The resident pane and permanent record show dated visits, changes of mind and interruptions. Private reflections stay private. [Village Welfare](admin-control-panel.md#village-welfare) compares two weeks of opportunity, participation, practical decisions, wellbeing and food safety.
9. [ ] **Introduce the changes in stages.** Under way. The [offline study](personal-agency.md) covers recorded requests, matched winter and summer villages, a reviewer who always declines and villages where salt cannot be discovered. [Engine tests](../agency.test.mjs) and [database tests](../agency-db.test.mjs) cover interruptions, forgetting, reloads, stale choices, duplicate replies, scarce tokens and switching off. The hosted pilot uses VILLAGE_PERSONAL_AGENCY=1. New installations default to off. Review the first two full weeks of choices, pursuits and welfare before extending this to other interests.

##### How to judge the pilot

**Follow a life.** In the controlled story, a resident goes exploring, chooses to return, breaks off the trip when the children need food and gets another chance after a night and a reload. The original experience has left working memory. A neighbour learns nothing until told. In the [paired trials](personal-agency.md), compare who comes back on different days, who changes direction and who stops. A scripted reviewer can show that a path works. It cannot tell us how many live residents would choose it.

**Count where the time went.** Separate a choice with an interest available from time spent on that interest. Look at quiet company, play, other hobbies, rest and practical work too. Compare the distribution across households and check for people who never had a free afternoon. Track salt discoveries separately.

**Before expanding**, compare actual decisions, [tokens and waits](#cost-and-pacing), cold, rest, stamina, morale, hungry mornings, missed breakfasts, prolonged hunger and broken promises with the same village before the pilot. Investigate any deterioration. If nobody takes up a pursuit, look at the opportunities they saw. Extend what works to crafts, music, relationships and village projects.

**Done when** a returning viewer can explain what a resident wanted, why it mattered, how life intervened and what the resident chose next. Look for freely chosen stories across multiple residents while the village continues to meet everyday needs within its existing budgets.

#### 7H. Commitment

**Live pilot · 30 December 2026.** What happens when something a resident cares about needs other people? [Commitment](commitment.md) follows a discovery from a walk through conversation, a public decision and shared work. A resident can lose interest. A village can say no.

- [x] **Let people decide what to do with a discovery.** A witness can explain how brine could help preserve fish or keep the find private. A listener can check the report on a later walk. Only a witness can propose the boiling house. Salt work uses the village’s ready food, including household stores, adjusted for children and cold.
- [x] **Give a position consequences.** A resident may make the case for or against a motion in person, plan to attend one particular moot, cancel or change their mind. Health, food and existing obligations still matter. Show the resident what they said when they weigh a ballot or a building shift.
- [x] **Give absent adults a voice.** If too few reach the hall, preserve the questions and the evening votes. Up to two older children can collect answers at occupied homes and workplaces the following morning. At noon check each motion separately. Keep the usual retry for a short quorum.
- [x] **Follow the outcome.** Keep a short public record of what a resident chose and separate hall attendance from ballots returned by messenger. Compare the same winter and summer starts through discovery, debate, construction and use. Count time, food, promises and the cost of decisions too.

**Done when** a viewer can follow an idea through a change of mind, a setback or a completed project and see whose choices mattered. Judge the pilot by follow-through, freedom to disagree and the cost to ordinary life. A mine is one possible outcome.

#### 7I. Mind Rebuild

**Under way · 31 December 2026 · L.** Give residents a life they can shape over months and years. Keep this village, its 18 adults, eight children, households, work, memories, promises and history. Build on [Personal Agency](#7g-personal-agency) and [Commitment](#7h-commitment). The order here takes precedence over the original proposal *Keep the world, replace the mind*. Character and action come before dialogue.

[Work in order](#work-in-order) · [How choices change](#how-choices-change) · [Tests](#tests-and-release-decisions) · [Recovery](#reversing-a-pilot)

**Start with Agnes.** Martin Turner gave Agnes Reed knitted mittens. The 25 January 1313 save at 10:09 records the gift, her wish to thank Martin and ask how he is faring, and four of six sittings on a pair of her own. The engine picked what to stitch at random. We have no evidence she planned those mittens for Martin. The first test is whether she can make that connection for herself, choose a different gift, visit him empty-handed or keep knitting for pleasure.

**Why now.** That save held 45 open-ended goals among 53 active goals. In the [three paired firewood years](firewood.md), completed cuts fell from 1,108 to 527 a year while active interest time rose from 38.0 to 41.6 minutes per adult per day. The simulated residents tried to cut wood for a full pile much more often than the live villagers did. The runs tell us how the rules work. We need live choices to learn what people do with the time they gain.

##### Work in order

- [x] **Protect the original gift.** The [keepsake fix](../engine/pastimes.mjs) links an offer to the exact object from creation through delivery. [Regression tests](../interests.test.mjs) cover identical mittens, honey, reloads, old saves and a missing item. The repair is live independently of the pilot.
- [x] **7I.0 · Establish the baseline and rehearse recovery.** The [baseline and recovery notes](mind-baseline.md) cover 26 and 27 January 1313, the first two complete days after the winter changes. Keep those days as the control. The local rehearsal reproduced identical state and events across three engine versions. The live village uses the new rules for every adult. Use the [decision trace](decision-tracing.md), [own time](../engine/own-time.mjs) and [Village Welfare](#stage-6b-village-welfare) to separate what a resident could do, what they saw, what they chose and what they completed. Trace repeated appeals through withdrawal, review and re-asking. Keep the existing checks for grain before asking the miller or prioritising an oven visit. Reopen a settled question on new information, a real deadline or fresh hardship. Keep routine counts out of personal recall unless something changed. Test that switching the pilot off restores ordinary behaviour.
- [x] **7I.1 · Give each resident a history and a voice.** The [resident histories](mind-characters.md) store a versioned private character sheet as a `sheet` part in [resident storage](../resident-store.mjs). Seed all 18 adults from their own dated experiences, family, skills, gifts, setbacks and existing goals. Store preferences, habits, voice, concerns, opinions about particular neighbours and a few wants, with evidence IDs and confidence. Separate impressions from witnessed facts. Leave gaps in the past open. Keep children’s existing routines and build a new adult’s sheet from what they actually know. Running the backfill twice must leave the same history. Review the sheets privately before they can influence a choice.
- [x] **7I.2 · Turn a want into a project.** A resident can now choose a particular piece of [stitching or whittling](mind-projects.md) to work on for pleasure or for a neighbour. The [review](../goal-reviews.mjs) can connect it to an existing wish. The [project](../engine/craft-projects.mjs) records the goal version, intended recipient, progress, obstacles and next step. The resident can pass, start, pause, resume, change their mind or let go. A gift still belongs to its maker until the two actually meet. The [tests](../craft-projects.test.mjs) cover interruptions, changed recipients and a separate return to the fell.
- [x] **7I.3 · Five emotional drives.** Belonging, pride, curiosity, ease and mischief can pull in different directions. Company, work, a rift, a discovery or a joke can change what appeals to someone next. A personal opportunity can take an ordinary news slot. Meals, rest, ballots and promises keep their protections. Tests cover a discovery changing the next choice, the effect fading and an unchosen offer earning nothing. Stamina and morale keep their own roles. [Implementation and checks](mind-turns.md).
- [x] **7I.4 · The resident turn.** At each fresh choice the resident can draw on their voice, drives, goals, memories and unfinished plans. Luna or Terra returns an offered action, a private thought, a mood and optional words on a topic. Physical needs surface as practical warnings. The engine rechecks the choice and only delivers a line at a meeting with its intended listener. Tests cover missed visits, retries, privacy, token limits and rollback. [Implementation and checks](mind-turns.md).
  - [x] **Recall and consequential decisions.** Extend recall for reviewed adults, use Terra and Sonnet selectively, double both review limits and show separate provider forecasts in Reports. See the [matched daytime trials](mind-budget-trial.md). The listener and end-of-day reflection stages remain open.
- [ ] **7I.5 · Give conversations a reason and a consequence.** Build on the opening line. Give the listener their own turn and extend conversations to chance encounters. Recheck presence and willingness as the exchange unfolds. Let either resident decline, disagree, say little or act later. A scene worker modelled on [remarks](../remarks.mjs) with its own allowance can draft short exchanges using each speaker’s permitted context. Save one scene event per encounter with the speaker, listeners, time, place and exact words. Let each participant remember it differently. A remark can be mistaken, playful or gossip. A listener may form an opinion. Only witnessed events and validated actions can transfer goods, change a promise, settle a vote or establish a discovery.
- [ ] **7I.6 · Reflect and remember.** Extend the existing [goal review](../goal-reviews.mjs) at the first suitable rest after a consequential day. Recall a few memories relevant to the people present and unfinished work. Record what changed, a revised opinion or aim, and an optional intention for tomorrow. Preserve the old version and its sources. Distil repeated evidence into a few durable beliefs at a weekly review when useful. Keep the bounded working memory and the full archive separate. Publish only a short diary passage the resident elects to share. Keep private reflections out of the feed, other residents’ prompts and Robin’s reporting.
- [ ] **7I.7 · Let a visitor follow a life.** Index existing event IDs, participants and project versions by thread. Build on [ongoing matters](../engine/threads.mjs). Show what began it, the last meaningful step and what remains open on Watching cards, resident pages, Map, Walk and the Chronicle. Keep stamina and morale visible. Show only motives residents have shared. Let a quiet thread leave the front page and return months or years later. Close on a real outcome or a decision to stop. Let Robin quote lines he heard or can attribute and follow up on developments. Let meaningful gifts, jokes, setbacks and reconciliations outrank repeated requests. Preserve the full operational record in admin.
- [ ] **7I.8 · Open the door to visitors last.** Hand off to [Stage 9](#stage-9-taking-part-l) after residents sustain stories of their own. Pilot one moderated, rate-limited letter through the carrier or a question Robin may pursue. Treat visitor text as untrusted correspondence. Record delivery once. The recipient can ignore it, answer privately or share a reply. Visitors cannot set goals, give commands or confer skills.

##### How choices change

**Make room for a third sitting.** A resident may return to a piece they chose during [free time](../engine/pastimes.mjs). Travel, daylight, a break, stamina, morale, preference and available time matter. Each sitting needs a fresh choice and 45 minutes of work. A third sitting is optional. A missed breakfast, illness or a promise can take priority. Rest, solitude and an afternoon spent on nothing in particular remain good outcomes.

**Keep care in the background.** Hunger, fatigue, cold and loneliness still matter. Reuse valid [standing instructions](../engine/standing.mjs) for routine meals, sleep and work. Surface urgent needs, missed child meals, cold homes and promises at risk immediately. A shortfall must be real and known to the speaker before it can crowd out another subject. Retire the random shortage conversation in [chance meetings](../sim.mjs) during the pilot. Let belonging, pride, curiosity, ease and mischief influence what appeals to each person without creating five new chores. Retain Stamina for capacity and Morale for outlook. Leave the pace of family life and the clock alone. Add no scheduled famines or extra deliveries.

**Keep the [three roles](knowledge-graph.md) intact.** The reviewer shapes goals. The action model chooses among feasible options from [the menu](../engine/action-menu.mjs). The engine rechecks them at start and completion. Carry resident, goal version, project, object, choice and event IDs through interruptions and retries. Award skill, wellbeing and relationship changes once for the outcome. Keep countable goals separate from personal aims the resident judges. A practice the village cannot yet support follows [7E’s moot process](#7e-interests-skills-and-invention). Residents vote on bringing it to Dalecrest. Any development review stays private.

**Separate speech, belief and fact.** Give a shared scene only information the speakers may disclose. Keep a separate record of who heard a claim and from whom. A private belief can be wrong and later corrected. A promise needs the ordinary offer and acceptance. Screen for invented participants, private disclosures and unsupported physical changes. Use plain, readable speech. If a reply is late, repeated, invalid or over budget, the meeting can stay quiet. Never delay the clock or fabricate a result.

##### Tests and release decisions

| Test | Evidence required before expanding |
| --- | --- |
| Agnes and the mittens | In a controlled test, choose a recipient, interrupt work for a household need, reload, resume, finish and deliver the correct pair once. Repeat with a changed recipient, a missed visit and a decision to keep the piece. In an unprompted run leave both the motive and outcome open. |
| A life beyond errands | Compare the same saves, population, weather and choice seeds with the feature off and on for 30 village days in winter and summer. Trace at least one solitary pursuit and one involving a neighbour across different days. Compare feasible, offered, chosen, resumed, completed and abandoned steps per resident. Include people who had no chance to start. Test a voluntary third sitting, an urgent interruption and a resident who prefers rest. |
| A conversation with consequences | Trace a claim through a listener, a later choice and a correction. An absent neighbour learns nothing. A rumour about salt cannot open a mine. Inspect ten randomly chosen scenes for relevance and distinct voices with names hidden. Count changes in later choices separately from lines spoken. |
| An ordinary winter | Repeat a paired full year from a private copy before widening changes to work or free time. Compare the lowest food and wood reserves, hungry hours, missed breakfasts, cold homes, broken promises, rest, stamina and morale. Investigate deterioration before proceeding. Track household extremes as well as village averages. |
| A live pilot | Use the whole village. Compare complete days with the fixed two-day baseline as development proceeds. Residents share work, supplies and requests, so treat the comparison as observational. Ask a returning reader what someone wanted, what interrupted them and what they chose next. Check that the record supports the answer across several residents. No scene count, completed gift or salt discovery is required. |

**Cost and safety.** Reuse existing action calls and reviews first. Compare [actual token charges](#cost-and-pacing), peak rolling-hour demand, waits and latency by resident and worker. Reserve before calling. Keep scenes and optional diary work separately capped and first to pause. Detect a quiet resident losing all their turns. Halt expansion on leaked private knowledge, duplicate effects, sustained budget waits or worsening welfare. A scripted success proves the path works. A live resident must still choose it.

##### Reversing a pilot

The annotated tag [`pre-mind-rebuild-2026-12-31`](https://github.com/nam37/dalecrest/tree/pre-mind-rebuild-2026-12-31) marks [the firewood release](https://github.com/nam37/dalecrest/commit/9c18111f3ae1cf8ac79ccd114f12942d1878db5a) before the separate gift repair. A private database snapshot taken 31 December 2026 at 00:27 UTC accompanies it. The tag identifies code. The snapshot contains the village at that time. Take a fresh pair immediately before each rollout and record the effective settings and separately installed admin version.

1. Default every phase to off. Add versioned records alongside existing data. Test reading an old save and running the previous engine on a copy after the pilot has written new records. Check that switching off leaves the current clock, residents, promises, stock, earned progress and history intact.
2. Disable the affected phase and its dependants first. Stop reservations, reject stale replies and let verified actions finish safely. Resume ordinary menus and reviews. Preserve the records for diagnosis. Prefer a compatible release that keeps the gift repair.
3. If a code rollback is needed, reproduce the tagged release in an isolated checkout, check it against a copy of the current save, and use a reviewed revert through the normal deployment path. Keep the live branch history intact. Verify the clock advances, admin loads and a saved action completes once.
4. Restore a database only for damaged state. Stop writers, preserve a fresh copy, verify the selected backup and rehearse the restore in isolation. Compare village time, people, events, promises and stores. Get explicit approval for any lost history before replacing live data. Never repeat the food refund or grain delivery.

**Done when** a visitor can follow several residents pursuing different things they chose, including a project that survives a setback and someone who freely changes course. The village keeps meeting ordinary needs, private knowledge stays private and turning the pilot off preserves the lives already lived.

### Stage 8. The world comes to Dalecrest (A–C)

**Status.** The peddler and reeve visit the village. Operators can configure the Salmon Fair and Saltworks independently. Stages 8B.3–8B.6 propose a spring fishery, winter reserves and regional trade. Couriers and letters remain proposals.

#### 8A. Travelers, couriers and letters

- [ ] **Visitors.** Under way. The peddler and the reeve visit on the village clock. Other travellers and fully simulated journeys remain open.
- [ ] **Proposed.** An opt-in visitor can send a bounded letter through a courier to a named resident or the moot; delivery is an event, and the recipient may read, ignore, discuss or reply. Treat submitted text as untrusted claims, never engine instructions.
- [ ] **Proposed.** Record delivery, source, recipient, consent/moderation limits and subsequent choices so an observer can trace outside influence without inventing causality.

#### 8B. Salt, seasonal fishing and regional trade

Operators can configure each proposed stage through `/admin`. Residents choose whether to explore, learn a trade, work or barter. The moot decides on shared projects and reserves.

- [ ] **Barter.** Under way. The peddler exchanges linen for preserved food on the green. The Salmon Fair adds seasonal exchanges with visiting merchants.

##### 8B.1. The Dalecrest Salmon Fair

**Available in administration.** Residents can propose a communal stall, develop woodworking, basketry and cooperage, keep equipment for village use and barter their work with festival visitors. [Fair settings and rehearsal](salmon-fair.md) · [Adoption study](fair-study.md)

##### 8B.2. Salt discovery, extraction and production

- [x] **Available in administration.** Residents can discover brine on the lower fell, prospect uphill and propose a boiling house, timber-supported mine and better tools and carts. Completed walks wear footpaths into the grass. Salt reaches the storehouse by hand and can improve fish curing. [Settings and trials](saltworks.md) · [Adoption study](salt-study.md)

The [Exploration pilot](#7f-exploration) adds another way to find the spring. Residents still decide whether to pursue production and propose a mine.

##### 8B.3. Spring shad migration and seasonal preservation

- [ ] **Proposed.** Give twaite shad their own spring run, with April to June as the starting window. Residents can catch fish, eat them fresh or choose among barrel salting, smoking and sousing. Configure the run, catch limits, recipes, salt use, curing times, losses and shelf life. Keep existing fish curing available while villages develop a salt supply.

##### 8B.4. Communal winter reserves and barrel storage

- [ ] **Proposed.** The moot can reserve salt for curing and set aside sealed barrels of shad for late winter. Residents can expand storage through cooperage and a barrel cellar. Configure capacity, reserve targets, opening dates and emergency release thresholds. Track each batch through curing, storage, spoilage and release. Exclude sealed food from ordinary meals and trade until it opens.

##### 8B.5. Regional trade and neighbouring village economies

- [ ] **Proposed.** Give each neighbour its own products, stocks, needs and lean years. Residents can offer surplus salt, preserved fish and crafts for grain, iron, livestock or tools. Configure village specialities, demand, exchange rates and shortages. Either side can decline a bargain. Check available stock, protected reserves and storage space before transferring goods.

##### 8B.6. Merchant caravans and permanent trading posts

- [ ] **Proposed.** Merchants can return along established routes when demand warrants the journey. Residents can propose a permanent trading post to the moot. Configure routes, travel times, visit frequency, cargo limits and the cost of building and maintaining the post. Track goods from departure to delivery, including unsold cargo on the return journey.

#### 8C. Outside news and cultural effects

- [ ] **Proposed.** Travelers may bring goods, stories and unfamiliar practices; residents learn them through witnessed encounters or reported accounts, not instant omniscience.
- [ ] **Proposed.** Track whether external events change beliefs, customs or policy over time. Robin may report verified village encounters but should not convert a visitor's unsupported claims into facts.

**Done when:** A visitor’s letter reaches a resident without directing their actions. Salt trials reproduce finite yields and empty attempts. Residents can preserve a spring catch and release it in winter or during a shortage. A caravan can complete or decline a trade at a village post. Salt, barrels, reserves and cargo balance across restarts. Residents can accept, dispute or ignore outside accounts.

### Stage 9. Taking part (L)

Let visitors introduce circumstances. Residents keep the final say over their own actions.

**Marked off · 21 November 2026.**

- [ ] **React.** Not begun.
- [ ] **A petition, in a separate village.** Not begun.
- [ ] **The peddler's cart.** Not begun.
- [ ] **Letters.** Not begun.
- [ ] **Your own village.** Under way. The Sandbox already founds a village from `?seed=` in its address. Hosted villages are not begun.

1. **React.** Visitors mark events. This informs the director and changes nothing in the village.
2. **A petition, in a separate village.** A persistent pilot village with its own database and model allowance. A viewer posts a petition for a second well. One open petition per subject. Its origin is recorded, residents who encounter it may ignore, contest or support it, and the petitioner is shown what became of it.
3. **The peddler's cart.** Visitors choose what the peddler brings from a short list.
4. **Letters.** A short, screened, rate-limited letter to a resident, which enters the village only as an observation from far away. Visitor text is data to a model, never instruction.
5. **Your own village.** A shareable link to a Sandbox village first. Hosted villages later.

Done when: a repeat submission creates one petition; a petition can lapse unheard or lose a vote; every resident response links to a real choice; and the original village carried on independently throughout.

### Stage 10. A wider world (later)

**Marked off · 21 November 2026.**

- [ ] **More than one village.** Not begun.

More than one village with a road between them. This multiplies everything above, including the cost, and waits until one village holds an audience.

## Order and dependencies

- Stages 0 and 1 are the first milestone and are built together. The pilot is what tunes Stage 0's parameters.
- Stage 2 needs the observations and commitments the pilot introduces.
- Stage 3 is engine work and can begin once Stage 0 can count real tradeoffs. Its presentation counterpart, Stage 5, can run beside it.
- Stage 3a needs Stage 3's households and working day. Its floor under meals needs nothing and can go first. The allowance is a natural first bylaw for Stage 4's wider agenda.
- Stage 3b needs nothing beyond the stages already built. Measure its menus with `tools/menu-coverage.sql` and its activity starts with `readout.mjs` and `tools/standing-coverage.sql`. It comes before Stage 4, which adds positions and ballots to the menu.
- Stage 3c builds on the households and lives in Stage 3 and the Storehouse allowance in Stage 3a. Begin with family arrivals, then add children's routines and lessons before opening the live rollout.
- Stage 3d builds on the meals and larders from Stages 3 and 3a. Harvests, hay and lambing use Stage 3’s seasonal calendar.
- Stage 3e builds on Stage 3’s households and the larders of Stage 3a. Bringing pets and children into residents’ requests belongs with Stage 2’s goals and memories and should be measured against Stage 3b’s menu targets.
- Stage 4 needs Stage 2's goals and observations.
- Stage 4a builds on Stage 2’s goals and memories. Start with Robin’s solo songwriting project, then use its records for the Journal and Stage 6’s explanations. Later appointments can build on Stage 1’s promises, and the teacher pilot follows evidence from Stage 3c’s lessons.
- Stage 6 needs the records from Stages 1 and 2 and reads best after Stage 5's daily account.
- Stage 6a can start with Stage 0’s activity records and the clock helper from Stage 7A. Rehearse the panel in a preview before connecting it to the live village.
- Stage 6b uses Stage 6a’s sign-in, the food and wellbeing records from Stage 3 and the cottage decisions from Stage 4. See the [operator guide](admin-control-panel.md#village-welfare) for coverage and warning thresholds.
- Stage 7 measures how clock speed affects decision waits and costs in a single village.
- Stage 7D uses Stage 3h's personal scores, Stage 3i's fishing season, Stage 7B's shared experiences and the existing Daily. Keep winter provisioning available throughout.
- **Stage 7E begins with the piper.** Build on Stage 2’s goals and memories, Stage 3h’s stamina and morale and Stage 7B’s shared experiences. The library extends the pilot to 23 skills. Use Stage 3c’s lessons for teaching. Use Stage 4’s ballots to decide village priorities. Stage 6a’s admin panel privately identifies gaps for Stage 3b’s process for adding new activities.
- Stage 7F uses Stage 7E’s interests, Stage 2’s personal observations, Stage 3h’s stamina and morale and the existing Stage 8B.2 search rules. Start with individual walks on the current map. Group expeditions, new resources and new skills can wait for the results.
- **[Stage 7G. Personal Agency](#7g-personal-agency) is in a live pilot.** Use Stage 6b to compare ordinary days with the pilot before widening Exploration or adding more resource systems. A salt discovery is never a prerequisite.
- **[Stage 7H. Commitment](#7h-commitment) builds on 7G.** Check the full history of a motion, including failed attempts, before drawing conclusions about a village’s willingness to act.
- **[Stage 7I. Mind Rebuild](#7i-mind-rebuild) has begun.** Build on 7E’s skills, 7G’s pursuits, 7H’s commitments and 6b’s welfare checks. Prove a resident can pursue a personal aim across interruptions before giving conversations more space. Visitor letters follow only after the story pilot.
- Stage 8 pilots travelers, courier letters and trade within one village before broader visitor participation in Stage 9 and multiple villages in Stage 10.
- Stage 9 needs Stage 4's ballots and positions, which are what make a visitor's petition something residents can answer.

## Cost and pacing

**[Mind Rebuild](#7i-mind-rebuild) estimate.** The proposal allows roughly 4.4 million tokens per real day for choices, 0.3 million for scenes and 0.4 million for reflections. That adds up to 5.1 million, about 46% above its 3.5 million baseline. These are estimates. Goal reviews now have 240,000 tokens per rolling real hour and 1,440,000 per rolling 24 hours. OpenAI actions still share 480,000 tokens per rolling real hour. The [monthly forecast](admin-control-panel.md#monthly-ai-spending) uses a $50 target and $60 warning **per provider**, including the Daily, before credits. These indicators help with planning. The engine enforces the separate task token limits. Keep optional scenes and diary work off pending measurement.

**[Personal Agency](#7g-personal-agency) baseline · 23–29 December 2026, Eastern time.** The live village recorded 15,748 charged action requests using 23,181,635 tokens. Of 15,628 applied choices, 7,918 (50.7%) concerned oven checks, practical conversations or request reviews. These occupied about 7% of village time, including travel. The busiest rolling hour used 399,154 of 480,000 action tokens.

**Try better recall first.** In the 27–29 December sample, all three recalled memories mentioned flour in 1,617 of 6,750 applied choices. In 1,224 of those, an offline replay replaced a closed request already listed elsewhere with a recent pastime, gift or lesson involving that resident. The revised prompts fit within the original byte counts. This tests what fits. The effect on choices and billed tokens remains to be measured.

**Pilot budget.** Adding 500 tokens to each resident’s first action request per village day in the replay would add 297,000 tokens over the week (1.3%). Adding them to every request would push peak demand to 517,635 tokens in an hour. The pilot gives a resident at most one additional daily briefing on an existing funded choice between 06:00 and the next 06:00. Goal reviews keep their separate budget. Compare [offline estimates](personal-agency.md) with actual tokens by model, individual limits, peak demand and waits before expanding.

**Since this was written.** The hosted village now keeps at least ten residents, with 48,000 decision tokens per resident per rolling real hour and 60,000 for Robin under a village ceiling of 480,000 ([design decision 3](design.md)). The figures below are the original eight-resident estimate against 168,000 a real day and have not been reworked. One live reading exists: in the first 30 real minutes after the expansion the planner applied 17 decisions on 12,688 input tokens, about 750 a decision. [First village hour after the expansion](decision-tracing.md#first-village-hour-after-the-expansion)

**Pre-Stage 0 baseline.**

- A resident reaches about 23 activity boundaries per village day. Eight residents reach roughly 184.
- The historical production sample used 589 tokens per action request.
- The original pilot budget was about 168,000 tokens a real day, which funds about 285 requests of that size.
- Under the former one-request-per-boundary design, those assumptions imply about 108,000 tokens per village day for eight residents. Spending limited the pace to roughly 1.5 village days per real day.

**What can be avoided.** These follow from the measured mix, which is a local-rule mix and will differ in production.

- One night's sleep is 4.9 boundaries and one decision. That is about 4 avoidable requests per resident per village day.
- 55% of boundaries repeat the activity before, in the same place. If a repeat with nothing changed follows a standing instruction, about 12.8 of the 23 need no request.
- Meals are 1.4 a day and are routine unless they run into something.

**Assumptions.** None of these is measured.

| Quantity | Low | High | Why it is uncertain |
| --- | --- | --- | --- |
| Fresh choices per resident per village day | 5 | 10 | The high case avoids only repeats. The low case also treats most meals and the next shift at a trade as routine. More at stake means more real tradeoffs. |
| Tokens per action request, with goals, commitments, observations and place names added | 900 | 1,200 | Depends on how much recalled context is sent. |
| Goal reviews per resident per village day | 0.5 | 1.5 | Triggered by events, so quiet days need none. |
| Tokens per goal review | 1,500 | 2,500 | A different model with its own price and its own cap. |

**Estimate for eight residents, per village day.**

| | Pre-Stage 0 estimate | Pilot, low | Pilot, high |
| --- | --- | --- | --- |
| Action requests | 184 | 40 | 80 |
| Action tokens | 108,000 | 36,000 | 96,000 |
| Goal reviews (Stage 2 onward) | none | 4 | 12 |
| Goal-review tokens | none | 6,000 | 30,000 |

**What that means for the clock.** Real spending is tokens per village day multiplied by village days per real day. With the clock independent, the pace is a choice.

| Clock pace | Village days per real day | Action tokens per real day, low to high | Against 168,000 |
| --- | --- | --- | --- |
| 49 seconds (illustrative pace from one pre-Stage 0 tick) | 1.2 | 43,000 to 115,000 | Within |
| 30 seconds | 2 | 72,000 to 192,000 | Within, except near the high case |
| 20 seconds | 3 | 108,000 to 288,000 | Within only below the middle case |
| 8 seconds | 7.5 | 270,000 to 720,000 | Over in every case |

Thirty seconds per village minute is the deployed code's default in OpenAI mode. At that pace a village day lasts twelve real hours. Budget pressure increases the wait for a fresh choice while the clock keeps its pace.

**What the pilot measures.** The estimates above are replaced by these.

- Actual tokens charged per applied action and per goal review, as the provider reports them
- Spending per village day and per real day against each cap, including replies that were superseded and never applied
- Real time from an activity boundary to the next activity starting: median, 95th percentile and longest by resident, split into time queued for budget and time waiting on the API
- The share of activities that began as a fresh choice, on a standing instruction, or after a wait
- Fresh choices per resident per village day, and which condition called for each
- How long instructions stayed valid, and how often one went stale before it lapsed
- How late the clock ever ran
- Commitments per village day, how each ended, and the spending per completed commitment
- How long a new visitor waits to see someone act

## Acceptance tests for the first milestone

The central test: **can someone follow Mabel, return the next day, and tell whether Oswin kept his word, and can we trace the answer to choices the residents actually made?**

**How these are marked.** None of the ten is ticked, because the pilot has not run. Each carries a note saying whether an automated test exercises it today.

1. [ ] **Every ending is reachable.** Exercise kept, broken, declined, unanswered and released in a test village. Change the store between choice and execution in one run. Each ending must agree with the work and conversations that actually took place. *Has test cover: all five endings in `social-turns.test.mjs`, the changed store in `oven-observation.test.mjs`.*
2. [ ] **It survives a restart.** Restarting between a choice and its completion yields each outcome exactly once. Earlier history still opens. *Has test cover: the PostgreSQL tests, which need a database to run.*
3. [ ] **The promise reaches the model.** With the menu held fixed, changing an open promise or the standing between two residents changes the serialized action request. *Under way: the request now carries open requests and the standing between the two. No test yet holds the menu fixed and compares the bytes.*
4. [ ] **Knowledge stays local.** A resident who did not see or hear of the shortage receives no trace of it in their request. Mabel's request shows the wood she last observed and when, and a test makes that differ from the true store. *Has test cover: "unseen flour and wood cannot change the request", in `oven-observation.test.mjs`.*
5. [ ] **The chronicle claims only what it can verify.** Every statement about the promise links to a recorded event or outcome. A plain woodcutting shift is not credited to the promise. Wood supplied by someone else relieves the shortage and gives Oswin no credit. *Has test cover: "only a chosen shift for the promise earns credit", in `social-turns.test.mjs`.*
6. [ ] **The answer can be traced.** Starting from the outcome, one query returns the choice that produced it, whether that activity was a fresh choice or routine, the commitment and observations the model was given, and the exact exchange. *Under way: the trace records and worked queries are in [decision tracing](decision-tracing.md). Not yet checked as a single query from an outcome.*
7. [ ] **Time kept moving.** Through the pilot, including a deliberate provider outage, the clock was never more than one tick late and no resident followed a stale instruction. *Awaiting pilot: both rules have unit tests. The claim is about a live week.*
8. [ ] **A viewer can read it.** Four of five first-time viewers, on a mix of phones and desktops, can say who wanted what and what happened within 90 seconds. On a second visit a day later they can find the ending after it has left the latest 100 entries. *Awaiting pilot: the archive is available for the trial with first-time viewers.*
9. [ ] **It can happen unprompted.** With the one chosen pressure in place and no scripting, a morning with flour and no wood arises in seeded runs, and Mabel learns of it by going to look. *Has test cover: "a first winter under local rules brings a morning with flour and no firewood, unscripted", in `seasons.test.mjs`.*
10. [ ] **It was affordable.** Spending stayed inside both caps and every measurement in the list above was captured. *Awaiting pilot: `tools/pilot-report.mjs` and `readout.mjs` are ready to report it.*

## Decisions that remain open

1. **The pace of the clock and the other Stage 0 thresholds.** Thirty seconds per village minute is a starting value. The pilot sets them.
2. **A resident with no instruction and no reply.** This plan has them wait indefinitely. The alternative is a default the engine applies after a long wait, which would be an action no model chose. That changes the agreed roles and needs an explicit decision.
3. **Who issues standing instructions.** The action choice that is reused, the goal review that sets a routine, or both.
4. **How long a promise lasts in real viewing time.** The starting assumption is a visitor who watches for two minutes and checks back tomorrow.
5. **What the audience may see before residents learn it.** The starting assumption is a public record of observable events.
6. **How the action and goal budgets are divided**, and whether the daily account in Stage 5 has a third.
7. **When the pilot reaches the live village.** It is proved in a test village. Moving it to the live one changes what residents know about the stores. *Note, 21 November 2026: oven observations and requests for help are already on `main`, which the live village deploys, so this has in effect been settled by deployment. It should be recorded as decided or reopened.*
8. **Mortality and continuity.** The live village kept its existing save when Stage 3 launched on 22 November 2026. Mortality was initially disabled there. The live village now uses the same mortality rules as the Sandbox.
9. **How far visitors may reach.** Stage 9 can stop at any step. The courier trial in Stage 8 is the first to require moderation.
10. **How long a year is.** Stage 3 proposes a year of about 48 village days. The calendar and the weather now keep the real year of 365, which at two village days to a real day takes six real months. One of the two has to give. *Decided, 22 November 2026: the real year. Stage 3 was built on it.*
11. **Whether the wood store grows with the village.** *Decided, 30 December 2026.* [Firewood](firewood.md) now has covered space for at least 64 bundles, scaled with demand. Residents keep overflow. A seasonal target guides future work.
12. **What the common store's building is called.** It was proposed as a commissary. "Storehouse" is the working name here, because the word fits 1312 and the plan already speaks of the common store. *Decided, 22 November 2026: the Storehouse.*
13. **Whether households keep a larder and a woodpile.** Stage 3a keeps them as the place a day's allowance is carried to. A stricter commune would have everyone eat at a common table in the hall, and would undo part of Stage 3's households. *Decided, 22 November 2026: households keep both, and the allowance is carried to the larder.*
14. **Whether the oven's flour and firewood move to the storehouse.** The promise pilot rests on Mabel counting them at the oven, and acceptance tests 4 and 9 name that count. Stage 3a leaves both where they are, and leaves household firewood at the woodpile. *Decided, 22 November 2026: they stay at the oven.*
15. **Who keeps the storehouse, and who sets the allowance.** The keeper can be a second duty for a founding resident or the trade of the next arrival. The allowance can be an engine parameter or a bylaw the moot votes, which needs Stage 4. *Decided, 22 November 2026: a new resident arrives to keep the storehouse as a trade, and the allowance is an engine parameter from the start. The moot can now vote to raise the adult allowance to 1.5 loaves.*
16. **Whether the engine may leave a feasible option off the menu.** *Decided for Stage 3b, 22 November 2026.* The fresh-choice menu aims for 12 with overflow for protected choices. The trace records omissions and the engine checks replies and standing instructions against feasibility.
17. **How many people a menu offers, and who.** *Decided for Stage 3b, 22 November 2026.* Up to four named visits. Active relationships and responsibilities, proximity, warmth and time apart guide the shortlist.
18. **Whether company is offered by person or by place.** *Decided for Stage 3b, 22 November 2026.* Casual company at public places and targeted visits to named people both have a place on the menu.
19. **How operators reach the admin panel.** Choose whether to put it behind the existing private operator access or give it its own authenticated entry point. Both options need individually attributable changes and separate read and edit permissions.

## Future considerations

Questions the stages above do not answer. This section was added on 21 November 2026. Nothing here is scheduled or decided. Each is worth a deliberate answer before the point named under it.

1. **Keeping the two editions in step.** This document is the canonical plan and [roadmap.html](roadmap.html) is a hand-made rendering of it. Both now carry the marks, so every change of status has to be made twice. Generating the page from this file would remove that. *Before the next status changes.*
2. **Proving a model change is safe.** Every exchange is stored with the exact request that was sent. Replaying stored requests against a candidate model or a reworded request would show how choices shift before the village feels it. Stages 1 and 2 both change what the request contains, and design decision 6 expects providers to change. *Before the first change of model, or Stage 2's larger request.*
3. **Records that only grow.** Events, the activity log and decision traces gain rows with every tick, and each resident's record grows with what they hold. Stage 6 wants an archive of every day. What is kept whole, what is summarised and what may be dropped needs deciding while the tables are still small. *Before Stage 6, or the first slow query.* *Note, 27 November 2026: a nightly trim is proposed under 7C, and the health report now shows each table’s size and growth per day.*
4. **Many viewers at once.** The server reads and prepares each update once for all attached viewers. A connection that falls too far behind reconnects with a fresh snapshot. Measure bandwidth, memory and clock lateness with a hundred concurrent watchers before Stage 5's first public test.
5. **A village that can be read without the map.** Acceptance test 8 puts first-time viewers on phones. Both views are pictures: a visitor using a screen reader, or a small screen in the walking view, gets little of what is happening. A plain account of the current scene would serve them and would also feed Stage 5's director. *Before acceptance test 8 is run.* *Note, 21 November 2026: the director's caption is a first plain account. It is text, it is announced to a screen reader, and it covers the one scene in view, not the village.*
6. **Model-written prose in public.** Stage 2 publishes a resident's own sentence, Stage 4 an account of what was said, and Stage 5 a daily account. Each is text nobody reviewed, shown under the village's name. The plan labels these as accounts. It does not yet say how they are screened, how a wrong one is withdrawn, or how they keep a period voice. *Before Stage 2's first published sentence.*
7. **History beyond the parish.** Dalecrest was founded on 1 August 1312 and keeps the real Julian calendar. The Great Famine of 1315 to 1317 lies under three village years ahead, about a year and a half of real time at the present pace. Whether the outside world reaches the village at all is undecided, and a 48-day year would cut the calendar loose from history altogether. *With open decisions 8 and 10.*
8. **Knowing when the village is in trouble.** The caps bound what can be spent and the activity log records every wait. What tells an operator that the provider has been down for an hour, or that half the village has stood waiting since noon? The pilot's deliberate outage is the natural rehearsal, and open decision 2 depends on how long such waits really last. *Before the pilot week.*
9. **The tests that need a database.** Eight of the 59 tests require PostgreSQL. They include the ones that prove a restart yields each outcome exactly once, which is acceptance test 2. It is worth confirming that the deploy run includes them, so the promise is checked on every release and not only on a machine that happens to have a database. *Before acceptance test 2 is signed off.*
10. **Resident priorities in moot votes.** On 27 November 2026, replaying 32 live ballots in three option orders changed one granary vote from support to abstain. Mean support probability ranged from 78% to 92%, and all four motion outcomes held. The next question is whether voters have enough individual reasons to weigh a motion differently.

    Give each voter the goals, household obligations, commitments, and firsthand or relayed evidence relevant to this motion. Show what it will cost in labour and materials, who stands to benefit, what other work it would delay, and which claims are uncertain. A miller worried about grain spoilage and a lodger waiting for a cottage can weigh the same use of the building crew differently.

    Compare the existing and richer ballot requests offline with option order held fixed, then rotate the options as a separate check. Include shared benefits, competing projects, and cases where residents know different things. Judge votes by whether they follow the resident’s recorded priorities and evidence. Agreement is a valid result when those priorities align. Preserve the roll call and the evidence each voter received so a change can be traced to the record.
