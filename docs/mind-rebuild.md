# Keep the world, replace the mind

A plan for making Dalecrest read as a living village. Written 30 December 2026 from a review of the
code, the design docs, the live database (village date 24 January 1313) and a session in Pino's world.
Section 5 was rewritten later the same day from a trace of the barley record (village date 25 January
1313). Nothing in the new mind is built yet. Another session has built the food refund and the removal
of spoilage locally; neither was live when this was written.

## 1. What this plan changes, in one paragraph

The map, clock, roads, buildings, records, families, incidents and the Daily stay. Three things are
replaced: **how a resident decides** (a menu ID becomes a turn with a thought and words), **what a
resident is** (two adjectives become a character with wants, opinions and a voice) and **what the
village is about** (food becomes background, and people become the subject). The engine still decides
what is physically true. It stops deciding what people are allowed to say.

## 2. What was observed

| Observation (live, last 7 or 30 village days) | Cause in the code |
|---|---|
| 484 oven checks and about 530 flour asks, re-asks and withdrawals in 7 days, with 0 grain in store | The menu keeps offering requests nobody can fulfil; `engine/action-menu.mjs` protects requests, reviews and the baker's check above everything else |
| 68% of social events, 78% of stated intentions and 84% of goal outcomes mention supplies | Conversation options are logistics only (`engine/exchanges.mjs`), so residents have few ways to act on anything else |
| 45 of the 54 active goals are open-ended personal aims, 33 of them naming another resident, and a reader sees almost none of it | These are "evidence" goals with no condition (`engine/goals.mjs`). The engine never settles them, so no event is published; a review every three days keeps, revises or retires them (`goal-reviews.mjs`). The menu rarely offers a way to act on one |
| Of the goals the engine settled in the last 30 village days, 232 were missed, 34 met and 26 overtaken | Only goals with a countable condition are settled this way. They are 9 of the 54 active goals, 5 about food and 4 about work shifts, so the public goal record is a list of food targets failing |
| 16 of the 43 personal aims about other people are still worded around supplies | The aims grow out of recalled memories, and the memories are of asks and refusals: "win back Maud's trust, which has slipped since she declined to bake" |
| Nobody is heard speaking | The action call returns one choice and no prose (`decisions.mjs`); meetings are sentence templates (`sim.mjs:1509-1588`, `engine/encounters.mjs`) |
| Only 27 spoken remarks have ever been published | `REMARK_TOKENS_PER_HOUR=0` in production |
| Jokes, grumbles, confidences and thanks are hidden | They score 2 against a public threshold of 3; asks and promises score 6 to 7 (`engine/chronicle.mjs`) |
| Residents are interchangeable | Two traits from a list of six, a two-sentence backstory, numeric warmth and trust (`sim.mjs:84-93`, `engine/people.mjs`) |
| A third of chance meetings in a shortage become "discussed the dwindling X" | `shortTalk` in `sim.mjs:877` and the 35% rule at `sim.mjs:1536` |
| Hunger read 11 to 48 out of 100 on 24 January while all talk was of flour | Stock counts shown to the model drive the talk even when nobody is hungry. Hunger is real on other days: another session counted 29 of the last 30 village days starting with under one day of ready food, and 7 starting with none (not re-checked here) |
| Bread stopped on about 23 November and no barley can be milled before spring | Two to three fields for up to 22 mouths, a village that began on 1 August, and a 151-day winter against a barn that holds 73 days (section 5) |

An earlier 60-day engine run under local rules grew food reserves from 7 days to over 140. It covered
autumn only and does not match the live village, where stock peaked at about 40 days. The difference
is unexplained, so that run is no reassurance. The live trace in section 5 shows the shortage is
built into the present balance of fields, mouths, storage and winter length.

## 3. Principles

1. **The engine owns the physical world.** Stock, positions, births, deaths, weather, who was where.
   No spoken line changes any of that.
2. **Residents own their words.** They may joke, guess, exaggerate, misremember, gossip and hold
   opinions. What is said is stored as *said by X to Y*, never as fact.
3. **People are the subject.** Food, wood and water are the setting. A reader should be able to follow
   Dalecrest for a week without learning the flour count.
4. **Every resident wants something that is not a supply.**
5. **Stories have a beginning, steps and an end**, and the front page shows which are open.
6. **Measure the live village.** Offline replays stay useful for safety checks, not for judging
   whether the village is interesting.

Principle 2 reverses the current rule that model text may add no new facts. That rule is the single
largest reason the writing is flat, so it needs your explicit agreement (see section 10).

## 4. The new mind

### 4.1 Character sheet

One document per resident, written once by a strong model from what the record already holds (176
village days of work, gifts, marriages, quarrels, keepsakes) and then revised slowly by the resident's
own reflections. Stored as a new `sheet` part in `dalecrest.resident_parts`.

```json
{
  "voice": "Short sentences. Dry. Counts things aloud when uneasy.",
  "wants": ["To be thought fair by the village again", "A child who takes to the mill"],
  "fear": "That Mabel thinks less of him since the vote",
  "secret": "He moved the boundary stone himself, years ago, and half believes he was right",
  "habits": ["Checks the mill race before bed", "Never sits with his back to a door"],
  "likes": ["pike fishing", "Edith's blue cloth"],
  "dislikes": ["being hurried", "Martin Turner's whistling"],
  "opinions": { "martin": "Took my strip and smiled while he did it", "agnes": "Fair, even when it costs her" },
  "project": { "what": "A cradle, though he has told nobody", "stage": "choosing the wood" }
}
```

Secrets, fears and projects are inventions consistent with the record. They are the resident's inner
life, not world facts, and the engine does not act on them unless the resident does.

### 4.2 Drives in place of needs

Hunger, fatigue and cold stay in the engine as quiet body states that trigger routines. They leave the
prompt unless urgent. What the model sees instead:

| Drive | Rises when | Eased by |
|---|---|---|
| Belonging | Days without warm company, a rift, being left out | Good talk, being asked, shared meals |
| Pride | Work unnoticed, a public loss | Praise, finishing something, being consulted |
| Curiosity | Sameness (the present tedium need) | News, a walk somewhere new, a question answered |
| Ease | Worry, a quarrel open, a secret at risk | Peace made, rest, a quiet pastime |
| Mischief | Long good order, high spirits | A prank, a wager, a dare |

This reuses `engine/wellbeing.mjs` and the tedium code in `engine/happenings.mjs` and gives moods a
home.

### 4.3 The resident turn

Replaces the menu-only call in `decisions.mjs` and `action-turns.mjs`. The engine still builds the
feasible set with `availableActions`, and still validates and applies the choice with `startChosen`.

**In:** the character sheet (stable, so it can be cached by the provider), drives, where they are and
who is near, the time and weather, three to five memories chosen for the people present, open threads
they are part of, and a menu of about eight options.

**Out (structured):**

```json
{ "action": "social:mabel:cottage-3",
  "thought": "She has not said a word about the vote. That is worse than if she had.",
  "say": "Mabel. Sit a minute. I would sooner hear it from you than guess.",
  "topic": "the vote over the long furlong",
  "mood": "uneasy" }
```

- `thought` is private and feeds the resident's page and diary.
- `say` and `topic` open a scene (4.4) when someone is there to hear it.
- Body states only appear when urgent, with one line such as "You have not eaten since yesterday."

**Menu changes** in `engine/action-menu.mjs`:

- Add person-centred options built from the sheet and open threads: talk to X about a topic, work on
  the personal project, go and see how X is doing, make a gift for X, put a matter right with X.
- Stop offering a request when the helper lacks the input (reuse `stockObstacle` in `sim.mjs:270`).
- Find where repeated asks get past the guard that already exists. `engine/exchanges.mjs:279-282`
  blocks a second ask for the same item from the same person. The live flood comes from elsewhere:
  the request review offers "keep asking" every time it comes round (`engine/exchanges.mjs:306`,
  223 such choices in one week), residents withdraw a request and ask again, and many residents
  each ask the same two millers. Fix those three paths; do not add a second limit on top.
- The oven check is offered only when the resident has heard something new about flour.
- Supply reports ("tell X what Y witnessed") leave the menu. Residents mention such things in scenes
  when relevant.

Standing instructions (`engine/standing.mjs`) keep handling sleep, meals and repeated shifts so the
model is only asked about real choices.

### 4.4 Scenes: real conversations

The existing proximity check at `sim.mjs:1509-1588` already decides who meets whom and when. Instead
of writing a template, it queues a **scene**: two or three residents, a place, what each was doing,
and what is on each mind.

A scene worker (modelled on `remarks.mjs`, with its own hourly budget) makes one call with the
participants' sheets, their opinions of each other, the relevant memories and any `say` line that
opened it. It returns:

```json
{ "lines": [ { "who": "hugh", "text": "..." }, { "who": "mabel", "text": "..." } ],
  "takeaways": { "hugh": "Mabel thinks I should have spoken up sooner.", "mabel": "He is ashamed, not angry." },
  "shifts": { "hugh->mabel": 3, "mabel->hugh": 1 },
  "proposals": [ { "kind": "meet", "who": ["hugh","mabel"], "what": "walk to the mill pool on Sunday" } ],
  "heard": [ { "who": "mabel", "claim": "Martin moved the stone himself", "from": "hugh", "sure": false } ] }
```

The engine then:

- stores the lines as one `scene` event, shown as dialogue;
- writes each takeaway as that resident's memory, in their own words;
- applies the warmth shifts within a small cap, so no single talk makes or ends a friendship;
- passes proposals through the existing machinery (`engine/commitments.mjs`, `engine/visits.mjs`,
  `engine/exchanges.mjs`), which accepts or drops them on the usual rules;
- records `heard` items as hearsay, which is how gossip and wrong beliefs travel.

One call writing both sides is the cheap starting point. Alternating calls, one per speaker, is truer
to separate minds and costs four to eight times as much; it is worth trying later for important
scenes only (proposals, quarrels, confessions).

**Screens** (extending `screenRemark`): length, no modern words, no speech put in the mouth of
someone absent, no claims of physical events the engine can contradict within the scene's own place
and time (for example "the mill burned down").

### 4.5 Reflection and diary

When a resident goes to bed, one call replaces the present goal review (`goal-reviews.mjs`):

- a short diary entry in their voice about the day;
- revised opinions of anyone they dealt with;
- wants kept, dropped or added, and the project's next step;
- one intention for tomorrow.

Residents already hold open-ended aims. The goal book has two kinds: condition goals the engine can
count (a store level, a place, a shift count, a commitment) and evidence goals with no condition,
which only a review can keep, revise or retire. On 25 January 1313 the live village held 45 evidence
goals against 9 condition goals. So the kind of goal is not what is missing. Three things are:

- **A way to act.** The menu offers options built from the aim (4.3): seek the person out, raise the
  matter, make the gift, put it right.
- **A way to be seen.** The aim appears on the resident's page, and each step toward it is an event
  a reader can follow as part of a thread (4.7).
- **A judgment in the resident's words.** The nightly reflection says how the aim stands, in place
  of a review every three days that publishes nothing.

Condition goals stay for what the engine can count. They stop being the only goals the public record
shows.

### 4.6 Memory

Keep the sixty-entry store in `engine/memory.mjs`. Change what goes in and what comes out:

- Routine stock and work observations stop being personal memories unless something was unusual.
- Takeaways from scenes and diary entries enter at higher importance.
- Recall is keyed to the people present and the open threads, so a talk with Mabel brings up Mabel.
- A weekly reflection folds old memories into two or three lasting beliefs on the sheet.

### 4.7 Story threads

A new table `dalecrest.threads`: title, kind, participants, status, and the ordered event ids that
are its steps. Threads open from an engine matter (a lost child, a boundary dispute), from a scene
proposal, or from a reflection ("I mean to make a cradle"). They close when resolved, with a closing line. A
thread nobody has touched goes quiet instead of closing: it leaves the front page, stays on its
participants' pages, and returns when one of them acts on it. A slow reconciliation may take a season. `engine/threads.mjs`, `engine/arcs.mjs` and
`engine/storylines.mjs` already hold staged matters and can write into it.

## 5. The world: food as background

Residents cannot have lives of their own while the village is hours from hunger. The food fixes come
first, before any of section 4.

### 5.1 What the barley record shows

The barn was never stocked for winter. Nothing leaked in any quantity that matters. The fields were
too few for the mouths, and the village began too late in the year.

| Date | Village day | What the record shows |
|---|---|---|
| 1 August 1312 | 0 | The village begins with two fields and three months of growing season left |
| 20 September | 51 | The fourth granary is finished; the barn can hold 640 measures |
| 25 September | 55 | Stock peaks at about 270 measures of barley and flour together, 42% of capacity |
| 27 September | 56 | A third field is cut, in time for five weeks of weak autumn growth |
| 31 October | 91 | Last harvest, with about 170 measures in store |
| 14 November | 105 | Last milling |
| 23 November | 114 | The dawn count shows nothing left to mill or bake; bread stops within a day or two |

- **Gathered:** 294 loads of three, so 882 measures. By the growth table in `engine/stores.mjs` and
  the live map seed, the fields could have ripened about 920 at most. Labour was not the limit.
- **Milled:** 413 batches of two, so 826 measures, baked into about 3,100 loaves by day 113.
- **Need, if all of it were bread:** 4.3 measures a day in August, 7.6 by the end of October and 8.8
  in late January, as the village grew to 18 adults and 8 children.
- **Ripening across all fields:** about 15 measures a day in August, 9.5 in September and 4 in
  October. From October the village ate more than the fields gave.
- **Mice and damp:** never logged. From the rate in the code, roughly 50 to 70 measures all season.

Two gaps in the trace. The dawn counts show 100 to 150 more measures at the peak than harvest minus
milling explains; starting stock or helpers' loads are the likely source. Losses to heavy rain and to
the 30-measure limit on ripe barley in a field are not recorded, so 920 is an upper bound.

### 5.2 Why it happened

1. **Too few fields.** Two fields, then three, for a village that grew to 22 mouths. The code's own
   comment says one field feeds six or seven people over a full year.
2. **A late start.** A village founded on 1 August misses April to July, about 45% of a field's year.
3. **Winter is longer than the barn.** Nothing grows from November to March, 151 days. Carrying that
   on bread needs 1,150 to 1,300 measures on 1 November. The barn holds 640, about 73 days, and held
   170.
4. **Storage was built before fields.** Four granaries went up on days 28 to 51. The rule at
   `engine/civic.mjs:113` proposes a granary whenever the barn is half full, which a 160-measure barn
   reaches at 80 measures. That the rule drove the building is an inference; the votes were not
   traced.
5. **Ready food has almost no shelf room.** Bread (52), preserved food (72) and cooked portions (16)
   hold under four days at about 36 portions a day, however well the village works.
6. **Spoilage took the rest.** Another session counted 625 cooked portions, 122 fish and 118 portions
   of raw meat lost to spoilage over the village's life.

### 5.3 What lies ahead under the present rules

- No barley grows until 1 April, village day 243. From 25 January that is about 67 village days, or
  14 real days.
- Five fields ripen about 4.7 measures a day in April against a need of 8.8. They break even in May.
- Five fields ripen about 3,150 measures in a full year against a need of about 3,200. There is no
  surplus to carry into the next winter, so the same shortage returns every January.

### 5.4 The food changes

| Change | What it does | Size |
|---|---|---|
| **Refund the spoiled food and end spoilage** | Covers meals for about one real week while the rest lands | As counted from the record; built locally by another session as a held balance that tops shelves up to half full |
| **One delivery of barley** | Restarts bread, which the refund cannot | A full barn, 640 measures. Reaching May on bread alone needs about 700 after April's growth, and the refund's meals cover the difference. Staged as a grain merchant; the existing seasonal peddler is untouched |
| **More productive fields** | The lasting fix | Half as much again gives about 4,700 measures a year, a surplus near 1,500. The 30-measure limit on a field must rise with it or the extra is lost in August |
| **A mixed winter diet** | Stops the yearly January shortage without a barn twice the size | Bread is planned as about half the winter diet, with fish, game and preserved food as the rest. The 640-measure barn then covers the winter's bread. Storage grows only when a harvest has filled what exists |
| **Bigger shelves for ready food** | Lets a reserve of a week or more exist at all | Scale bread, preserved and cooked limits with the number of mouths |
| **Fields before granaries** | Keeps the village from building storage it cannot fill | Change the rule at `engine/civic.mjs:113` so a granary is proposed only when a harvest has filled the storage that exists |
| **Bigger loads per shift** | Adds no food, since the fields were the limit, but frees residents' time and cuts the number of food events in the feed | Harvest, milling and baking |
| **No asks for what cannot be made** | Ends the flour loop | With no barley, stop offering "ask the miller to grind" and stop protecting the oven check. In one recent week there were about 500 such asks and 484 oven checks with an empty barn |

The allowance may also be short: 1.25 loaves against a cold-weather need of roughly 1.47, by one
reading of `engine/nutrition.mjs`. That reading is unconfirmed.

### 5.5 The check before any of it goes live

Every size above is arithmetic from the growth table, not a run. Before release, run one simulated
year at the live population from the current save and report the lowest food reserve reached and the
barn level on 1 November. The target is a reserve that never falls under seven days in an ordinary
year.

### 5.6 The rest of the world

1. **Scarcity as an event.** A bad harvest, a flooded mill or a hard frost becomes a storyline with a
   start and an end, a few times a year, not the standing condition.
2. **Quiet the reporting.** Remove the 35% shortage-talk rule, drop the dawn food count from public
   view, and make dawn a line about the morning.
3. **Speed up lives.** Shorten the proposal wait and pregnancy so a watcher sees a courtship or a
   birth within weeks, and raise the chance that warm pairs can spark.

The moot, skills, salt works, exploration and the promise ledger stay. They become things residents
sometimes care about, and no longer hold protected places on every menu.

## 6. What a visitor sees

- **Speech on the map:** a bubble with the current line over anyone in a scene, and a thought bubble
  on the resident being followed.
- **Front page:** "What is going on" with three open threads, then the latest scenes as dialogue.
  The stock list moves to a "Stores" page.
- **Resident page:** diary, what they want, what they think of their neighbours in words, their
  project, their open threads. Raw scores and JSON move to the admin panel.
- **Plain words:** no "Fresh choice", "Routine", "Pressing now: hunger 72" or "warmth 62 · trust 40".
- **Indoors is visible:** a scene inside a cottage shows as a lit window with the dialogue readable.
- **The Daily** leads with threads and quotes real lines, which it can now source.
- **Salience** in `engine/chronicle.mjs`: scenes, thread openings and closings, gifts and quarrels
  are public; asks, declines and stock reports drop below the threshold.

## 7. Visitors take part

Pino's strongest hook is that viewers matter to him. Start small and moderated:

- **A letter to a resident**, screened, delivered by the carrier on the next village morning. The
  resident may answer in their diary.
- **A question for the village**, which Robin may put to people on his rounds.
- Later: a gift from a short list, or a vote on which thread the Daily follows.

This is Stage 9 of the roadmap in a much simpler form and can wait until the village is worth
writing to.

## 8. Phases

Each phase ships behind an environment flag, as the repository already does, and can be turned off
without a deploy.

| Phase | What ships | Main files | Done when (live) |
|---|---|---|---|
| **F. Feed the village** | The food changes in 5.4: refund and no spoilage, one barley delivery, field yield, winter storage, shelf limits, fields before granaries, bigger loads | `engine/fresh-food.mjs`, `engine/stores.mjs`, `engine/commodities.mjs`, `engine/civic.mjs`, `food-recovery.mjs` | The simulated year in 5.5 never falls under seven days of food; live, the barn on 1 November holds the winter's planned bread |
| **0. Stop the loop** | Remarks on; no impossible asks; request reviews that settle instead of repeating; oven check only on news; salience flipped; shortage talk removed | `action-menu.mjs`, `chronicle.mjs`, `sim.mjs`, compose env | Supply share of public events under 35%; flour asks under 20 a day |
| **1. Voice** | Scene worker for chance meetings and visits; dialogue in the chronicle and on the map | new `scenes.mjs`, `sim.mjs:1509-1588`, `db.mjs`, `public/` | No daily target for scenes; a reader shown ten at random finds most worth reading; no screen trips on more than 5% |
| **2. People** | Character sheets from the record; worded opinions; drives; new resident page | new `engine/sheet.mjs`, `resident-store.mjs`, `wellbeing.mjs`, `record-pages.mjs` | A reader can tell residents apart from their lines alone (blind test with five people) |
| **3. Mind** | Resident turn with thought and speech; person-centred menu; nightly reflection and diary; personal aims shown and acted on | `decisions.mjs`, `action-turns.mjs`, `action-menu.mjs`, `goal-reviews.mjs`, `goals.mjs` | Supply share under 20%; for most personal aims the record shows a chance to act, a choice, the other person's response and what followed; repeat-choice rate under 25% |
| **4. Stories** | Threads table; front page of open threads; Daily led by threads; faster lives | new `threads` store, `arcs.mjs`, `storylines.mjs`, `daily.mjs`, `public/app.js` | Three or more open threads at any time; each shows its latest step and how long it has been quiet; none is closed by a timer |
| **5. Visitors** | Letters and questions | new, plus `admin` moderation | Residents answer most delivered letters |

Phase F comes first and is the only phase with a deadline: the refund lasts about one real week.
Phases 0 and 1 are independent of each other and can run in parallel. Phase 2 must land before 3.

**Retired along the way:** the "tell X what Y witnessed" options, the four-way priority call in
`planner.mjs`, the present goal review prompt, the no-new-facts rule in remarks and reviews, and the
public warmth and trust numbers.

## 9. Cost

Present use is about 2,070 action calls and 3.0 million action tokens a real day, plus 0.5 million
for goal reviews. A rough estimate for the new mind, to be replaced by measurement in each phase:

| Call | Per real day | Tokens each | Tokens a day |
|---|---|---|---|
| Resident turns | about 2,000 | about 2,200 | about 4.4M |
| Scenes (a guess for budgeting, not a target) | 60 to 100 | about 3,500 | about 0.3M |
| Nightly reflections | about 90 | about 4,500 | about 0.4M |
| **Total** | | | **about 5M** |

So roughly one and a half times today's tokens. Turns and scenes suit a small fast model. Character
sheets and weekly reflections are rare and worth a stronger one. Prices were not checked for this
plan; confirm them before setting budgets.

## 10. Decisions needed from you

1. **May residents invent?** The plan depends on letting them voice opinions, guesses and gossip that
   no record supports. Recommended: yes, with speech stored as speech.
2. **Keep this village or start a new one?** Recommended: keep it. The 176 days of marriages, gifts
   and quarrels are the raw material for the character sheets.
3. **Cast size.** Eighteen thin residents or fewer deep ones. Recommended: keep all eighteen, and
   give scenes and reflection budget first to whoever is in an open thread.
4. **How much hardship.** Recommended: plenty by default, with two or three scarcity storylines a
   year. **Decided for winter (5.4):** a mixed winter diet, with storage expanded only when the
   harvest warrants it.
5. **Period voice.** Recommended: keep the present rule of plain modern-readable English with no
   archaisms.
6. **Budget ceiling** for the roughly 5 million tokens a day above.

## 11. Risks

- **Sameness of voice.** One model writing every resident drifts to one tone. Mitigation: distinct
  voice notes on each sheet, the blind test in phase 2, and alternating-call scenes for big moments.
- **Runaway invention.** A resident announces a death or a fire. Mitigation: the scene screens, and
  the rule that speech never changes the world.
- **Cost creep.** Mitigation: hourly budgets per worker, as the remark and review workers already
  have, and scene selection by importance.
- **Losing what works.** The incident library produced the best lines in the present record (a lost
  child asleep against a ewe, a riddle about the mill race). It stays and becomes scene material.
- **Two agents in one checkout.** Another session edits `docs/roadmap.md`. This plan is a separate
  file for that reason and the roadmap is untouched.
