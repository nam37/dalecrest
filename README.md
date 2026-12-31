# Dalecrest

Dalecrest is a medieval village you can watch in a browser. Its residents work, share food, form friendships, and remember encounters. Each has a persistent record in PostgreSQL. In the hosted village, gpt-6-luna chooses among feasible actions. Residents can repeat a routine under a still-valid choice the model made earlier. [Watch the live village](https://dalecrest.trinsicstudios.com/).

## Run a village

On Windows, install Node.js 22.14 or later and run this command from the repository in PowerShell.

```powershell
.\tools\start-village.ps1
```

The launcher installs the dependencies and prepares a dedicated local PostgreSQL cluster on first use. Open the [local observatory](http://127.0.0.1:4173/). Keep the server running for time to advance. Closing the browser or pausing its view leaves the simulation running. Keep the private `.env` and `.local/database` to resume the village after a restart.

To use an existing PostgreSQL server, set `DATABASE_URL` in the environment or a project-local `.env`. The database must exist, and the application role must be able to create and manage the `dalecrest` schema. Then run `npm ci` and `npm start`. A new database starts with eight founders. The hosted village welcomes newcomers into the two hall beds until it reaches ten residents. Existing households and their history carry forward.

## Search and optional visitor analytics

The public server renders the [resident directory](https://dalecrest.trinsicstudios.com/residents), [chronicle by day](https://dalecrest.trinsicstudios.com/chronicle), [newspaper archive](https://dalecrest.trinsicstudios.com/daily/archive) and individual records as HTML. The live tabs and follow controls enhance those records in the browser. Public canonical URLs use `https://dalecrest.trinsicstudios.com/`. Keep preview instances private.

The sitemap and search metadata work with no Google account configured. See [Google setup and verification](docs/search-and-analytics.md) for the optional public measurement ID and site verification token.

**Admin → Reports → Public page loads** shows daily totals and a breakdown by section. The [server counter](docs/search-and-analytics.md#public-page-loads) counts page loads independently of Google Analytics without tracking individual visitors.

## Resident lifetimes

The live village and Sandbox both allow residents to die from severe illness or old age. The daily risk from age begins at 60. Children join the adult simulation at 14. Deaths appear in the chronicle and former residents’ records.

An existing save without a mortality setting enables it on the next tick. Set `world.mortal = false` for a local comparison without deaths, or run `node tools/year.mjs 365 26111 --no-mortal`.

## Enable model planning

Local rules work as soon as the village starts. To enable the OpenAI planner, set `PLANNER_PROVIDER=openai` and `OPENAI_API_KEY` in the server environment and restart the server. Luna handles ordinary decisions. In resident turns, GPT-6.1 Terra can take a consequential choice within the [shared allowance](docs/mind-turns.md#recall-and-consequential-decisions). Standing instructions can still cover routines such as a night’s sleep. Residents can use up to 48,000 decision tokens per rolling real hour. Robin’s reporting allowance is 60,000, within the same village-wide ceiling of 480,000. Set `OPENAI_ACTION_TOKENS_PER_HOUR` to lower the shared allowance. At $0.10 per million uncached input tokens on the Decisions API, sustained use of the full allowance costs about $35.71 in 31 days. This example applies to menu-only calls. The optional resident turn uses the Responses API with generated output. Village time advances at `VILLAGE_SECONDS_PER_MINUTE` real seconds per village minute, 30 by default with Luna enabled, whether or not replies arrive. A resident whose choice has not arrived waits where they are. To use a local Ollama installation, set `PLANNER_PROVIDER=ollama`, `OLLAMA_MODEL`, and `OLLAMA_BASE_URL`.

## Read the Dalecrest Daily

Robin Marsh works as the village journalist. Follow him on the map or choose **Robin’s notebook** in the Chronicle to read his eyewitness notes. At 06:00 each village morning the press prepares an edition covering the preceding calendar day. Open **Dalecrest Daily** in the header to read the lead story, village briefs and **Since yesterday**. The dateline links to that edition, and the numbered references open its source records.

With both server keys configured, GPT-6.1 Terra (`OPENAI_API_KEY`) writes odd-numbered editions and Claude Sonnet 5.5 (`CLAUDE_KEY`) writes even-numbered editions. Both receive Robin’s editorial brief and use the same source checks. With one key, its editor takes new editions. A retry stays with the provider first assigned to that edition, including across restarts. `DALECREST_DAILY_MODEL` can still select another Claude model that supports structured output. An existing village starts with the latest eligible edition. Preview and stand-in villages leave the editor offline.

In the admin panel, **Daily edition costs** shows each edition’s input and output tokens and estimated US dollar cost, including metered retries. The estimate uses the model’s standard API prices at publication time. Historical records preserve the totals that were collected. [Edition cost accounting](docs/admin-control-panel.md#village-trends)

## Residents' goals

With `CLAUDE_KEY` set, Claude Haiku 5.5 or, on selected consequential turns, Sonnet 5.5 reviews a resident's goals when one is met or missed, when they learn something that matters, or after three quiet days. A review can keep, revise or retire a goal and set a new one, and the resident may say in a sentence what they now intend. The review worker has its own limits of 240,000 tokens per rolling hour and 1,440,000 per rolling 24 hours (`GOAL_REVIEW_TOKENS_PER_HOUR` and `GOAL_REVIEW_TOKENS_PER_DAY`). Both use real time. The whole request must fit both limits before it leaves the village. Set either to zero to pause reviews. Use `DALECREST_GOAL_MODEL` to pin the reviewer and bypass automatic selection. See the queue and both allowances in **Reports → Village health** in `/admin`. **Reports → Monthly AI spending** projects tokens and dollars for each provider. Without the key residents keep the goals they have. [Follow a goal](docs/decision-tracing.md#follow-a-goal)

## Watch it grow

When a moot settles a proposal on which at least two attendees voted, its Chronicle entry can carry a model-written **Account**. The editor reconstructs how two voters might have voiced the positions on their ballots, using the recorded outcome for context. With `CLAUDE_KEY` configured, civic accounts use Claude Haiku 5.5 by default and have their own allowance of 6,000 tokens per rolling hour. Set `CIVIC_ACCOUNT_TOKENS_PER_HOUR=0` to disable them or `DALECREST_CIVIC_MODEL` to choose another Claude model that supports structured output. A failed account can be tried again after ten minutes, up to three attempts in total.

The village map is generated from a seed and then belongs to the village. A lodger can ask for a cottage while the growers ask for another field. Residents who hear a motion can take a position. At the hall, each attendee can support it, oppose it or abstain. Open **Roll call** under village affairs to see how each person voted and which work or bylaw passed. Choose **Walk** above the map to follow a resident in 3D.

Open the village with no resident chosen and it is **Watching**: the view goes to whoever is in the middle of something, moves to a place when news arrives there, and says underneath what you are looking at and the recorded reason for it. Click a resident or move the map to take over, and press **Watch** to hand it back. **Show where** beside a chronicle entry turns the map or the walking view to the spot where it happened.

Adult residents have two scores from 0 to 100. **Stamina** measures the physical and mental strength they have left. **Morale** reflects how they feel about their prospects. Higher is better for both. Find them on the map cards, above the Resident tabs, in the residents list and on individual records. The Life tab shows the most recent change due to an event within the last village day.

These scores shape choices. A tired resident might rest or take up a quiet pastime. A discouraged resident with strength to spare might seek a friend or get on with work they enjoy. An earlier decision to keep working comes up for reconsideration when strength or spirits run low. Food, warmth, sleep and commitments still matter.

Before the first start with these scores, `node --env-file=.env tools/preview-wellbeing.mjs` gives a read-only preview on an existing database. Startup fills missing scores once, using up to two village days for stamina and seven for morale. Estimates depend on the records available. No earlier events are rewritten and the preview makes no model calls. [How the scores change](docs/design.md#resident-stamina-and-morale)

With Happenings on, the **18th Annual Dalecrest Salmon Festival** falls on Sunday, 19 November 1312. Plans open on 5 November. A week later, residents can carve wooden salmon, hang reed garlands or practise a reel. At the gathering from 2 to 8 pm they can dance, play music, visit quietly or spend the afternoon elsewhere. A dance can lift morale and leave someone tired. A quiet visit can restore both scores.

During the season, open **Village roll** below the map to see who contributed. **See the green** takes you there in either Map or Walk. The Resident pane shows personal plans and outcomes. **Chronicle → Happenings** follows activity in progress and **Feast days** keeps the record. [Calendar, effects and replay instructions](docs/design.md#the-dalecrest-salmon-festival)

Open the Sandbox at `/atlas.html` on a running server to found a village from any seed in the browser and advance it by days. Set `VILLAGE_SEED` before the first start to choose the seed of a new database.

Open the **Help request archive** from the chronicle, or **Request history** from a resident's panel. Each delivered request has a permanent link with its terms, deadline and recorded events. Follow it in your browser to see what changed on your next visit. [Live request archive](https://dalecrest.trinsicstudios.com/requests.html)

To try a change without touching your village, run a preview against a separate database on port 4174.

```powershell
node --env-file=.env tools/preview-village.mjs
```

Set `VILLAGE_SONGWRITING=1` and `PREVIEW_DATABASE=dalecrest_songwriting_preview` before running the preview, then open `/residents/robin` to follow his sessions in **Robin’s Journal**. This preview uses local choices and spends no model tokens. In a separate village configured with `CLAUDE_KEY`, completed sessions with source material can also yield verses. The drafting worker has its own allowance, set by `SONG_DRAFT_TOKENS_PER_HOUR` and defaulting to 6,000.

In a model-driven village with `VILLAGE_SONGWRITING=1`, set `VILLAGE_SONG_LEADS=1` to offer Robin notebook leads through the Decisions API. After a late round he can follow an observed change from the last three village days, meet the person involved, and use it for a song or put the idea aside. He can notice a neighbour doing different work than the day before, or a quiet worksite after seeing the same person there on two recent rounds. The lead competes with his other activities, and the Journal dates each step.

### The village hall and The Barley Mow

Select a roof or its name in **Map**, select the building in **Walk**, or use the links in **Village affairs**. The room shows who has arrived, what they are doing and who is still walking there. The empty hall keeps the time and names of its last occupants. Its practice board keeps the most recent pair’s writing. Each pupil’s own letters and last practice partner also appear in the resident panel.

On a fair afternoon without a lesson or a rest day, two pupils who attended a lesson within the past week can walk from the green to the hall. They need enough playtime for both walks and 30 minutes together. Each adds one letter of their first name. Chores, hunger, lessons and village business take precedence.

Pupils remember who shared the board. When both grow up, that shared practice gives them a head start as friends. A former pupil who finished their first name can sign the roll at their first moot. Partial names and the dates of real lessons and practice survive birthdays and restarts.

Residents looking for company get one suggestion shaped by the weather, the hour, their recent outings and who is already going. The green still hosts feasts. The alehouse becomes a possibility from 4 pm. A week after the last of three scheduled trial evenings, a gregarious visitor can volunteer again. A new trial needs fresh support and a successful vote. New moots avoid booked pub evenings.

With Happenings active, two people sharing a meal, a visit, a song, a tale or a game at the same venue on different days can start a custom. A return visit around the usual hour becomes more likely. A rift, a departure or a fortnight apart can end the custom. See **Village affairs** or select the room to see who comes back and when.

### Wool, honey and clay

**Village affairs** also shows orders, deliveries and their makers. The goods use real stores. A request needs a willing maker and a delivery to the right home or inn.

* A dry day in May, June or July lets the shepherd shear grown sheep once that year. Loose wool also accumulates through tending the flock. Two skeins of yarn make a blanket that helps a sleeping resident keep warm.
* Agnes can set two hives in the orchard. After 60 days they can yield honey and wax once each summer. Mabel can use the honey in a batch of bread before a feast. Wax makes candles for evening gatherings in the hall.
* Mabel gathers river clay and shares the oven with bread bakers. A larder jar keeps newly stored produce for an extra day and cracks after six fills. A serving jug at The Barley Mow lasts eight days of actual use. Households and the keeper can order replacements.

Attendance, writing practice, customs and craft outcomes run locally. Work, conversations, proposals and votes use the village’s existing decision process and budgets.

## Happenings

The live village and [production Compose file](deploy/compose.yaml) use `VILLAGE_HAPPENINGS=1` and `VILLAGE_INTERESTS=1` with no expiry. Open [Chronicle → Happenings](https://dalecrest.trinsicstudios.com/#chronicle/happenings) to follow encounters, school milestones, customs and crafts. The **Happening now** section distinguishes walkers from arrivals. Choose a name to follow that resident in Map or Walk. Generated remarks are off. Running the server directly keeps both features opt-in. Use the same two settings to enable them locally.

Residents carry feelings about what has happened to them and keepsakes of it. Meetings are no longer only an exchange of news: people joke, quarrel, confide, read the weather, lay wagers and agree to meet. Incidents can arise through the day, such as a ewe in the kitchen garden, a child not home at dusk, a chimney fire, a false tale going round, or a challenge to be met on the green tomorrow at five. Residents can take up pastimes once their work is done, and some set out to make the village a bench or a swing that is there afterwards.

Each of these is an option on a resident's menu, and the action model chooses whether to take it, exactly as it chooses their work. The engine decides what comes of it. A resident's panel shows what is on their mind and what they have kept. Their choices use the existing decision requests. Recent relevant reports and memories take priority when space is limited.

The live stack has its own installed Compose file and environment. Updating the app image alone leaves an old trial setting in place. On that host, run [dalecrest-set-happenings](deploy/dalecrest-set-happenings) as root with `check <deployed-sha>` to read the four effective settings. Use `enable <deployed-sha>` to back up the installed settings, enable both features, turn off both remark allowances and verify the restarted app. It checks the exact running release, leaves the database running and restores the backup if activation fails. The original pilot dates stay in the historical record.

For a seven-village-day trial on a separate instance, set `VILLAGE_HAPPENINGS=pilot`. The first startup saves the start minute and end minute in `world.happeningsPilot`. Restarts keep that deadline. At the deadline the clock retires pending matters and tedium. Completed events, memories and relationship changes remain in the record. Set the switch to `0` to stop early.

Finished projects stay in the village after a trial. Open **Village affairs → Made by residents** to find the maker and the original Chronicle entry. Choose **Show where** to see the project in Map or Walk. Visitors can share the oak bench or the stone seat, children take turns on the swing, and the first visitor to the well after dark lights the lantern until sunrise. These use visits residents have already chosen. No additional model calls are needed.

### Interests and habits

With Happenings on, the **Life** tab and resident pages show up to four recent pastimes under **Interests & habits**. Only completed sittings appear. Each resident keeps a private seven-day history of what was possible, what was offered, what they picked and what happened. A choice counts towards preference only when the resident picked one of two pastimes. A meal, work or a single available hobby tells us nothing about that comparison.

Set `VILLAGE_INTERESTS=1` alongside Happenings to let that history change the choices. Without it, the village observes the usual menus. The local Happenings preview (`node --env-file=.env tools/happenings-village.mjs`) enables both by default. Set `VILLAGE_INTERESTS=0` to compare. No extra model calls are made.

With both features on, the [Stage 7E piper pilot](docs/skills.md) lets residents play a tune for a friend after five completed practices and lead a dance after eleven. Guests choose whether to join. Resident pages show recent interest separately from lasting skills. Operators can [create and test skill trees](docs/skills.md) in **Admin → Skills**. Publishing applies a new catalog to the running village. Run `node tools/skill-replay.mjs - 30` for a local comparison.

* Once per resident per day at most, an unfinished project or an overlooked interest can replace one of two options. The resident keeps any projects already offered. An overlooked pastime must have appeared on fewer than a quarter of at least three eligible menus in the past week.
* A spare place can go to an existing interest such as Alice’s fishing or to a pastime encountered through a handmade gift, a jug of good ale or a story heard at the alehouse. The suggestion lasts a week and trying it can renew it.
* Residents keep their usual choices while they owe someone a promised shift. Both changes require hunger below 50, fatigue below 65 and cold below 45. The usual rules for work, time, weather, travel, illness and the two daily sittings still apply.

[Stage 7F · Exploration](docs/exploration-study.md) runs with Happenings and Interests. Restlessness, time in the woods, hunting or a neighbour’s account can put a walk on the menu. A resident can choose the coppice, riverbank or Lower fell when offered, or carry on with something else. Only a completed visit counts towards the interest. A qualifying fell outing can reveal brine under the current [Saltworks rules](docs/saltworks.md). The walk is available even when Saltworks is closed.

Run `node tools/exploration-trials.mjs path/to/snapshot.json 12 30 standin` for 12 paired 30-day comparisons from a private save taken before the spring was found. Use `local` for the ordinary local chooser. Both modes use disposable copies. The stand-in keeps separate scouting unchosen to isolate walks from deliberate salt work. Neither mode calls a model. See the [trial method and results](docs/exploration-study.md) for limitations.

[Stage 7G · Personal Agency](docs/personal-agency.md) is an opt-in pilot. Set `VILLAGE_PERSONAL_AGENCY=1` alongside Happenings and Interests, then restart the app. Residents can use a free morning, follow a question about a place they know, share a story or let an idea go. New plans require the existing goal reviewer (`CLAUDE_KEY`). Use `PLANNER_PROVIDER=openai` for the model-driven action choices. The pilot shares the existing budgets. The intermediate settings are `routines` for fewer repeated requests and `recall` for routines plus selective memory. Setting `0` (the default) and restarting restores ordinary menus and keeps the history.

Run `node tools/agency-trials.mjs --demo 1 30 off,full 0 ordinary --paced --recent` to compare a new village with and without Personal Agency using recent choice rates. Replace `--demo` with a private pre-discovery save to try an existing village. Omit `--recent` to use the earlier Exploration study’s rates. The offline trials make no model calls. [Village Welfare](docs/admin-control-panel.md#village-welfare) compares the last two finished weeks of measured choices. Coverage starts when the code records the menus, including when the pilot is off. The panel cannot turn the pilot on.

[Mind Rebuild stages 7I.3 and 7I.4](docs/mind-turns.md) build on reviewed character histories and handwork. With full Personal Agency, Interests and Happenings, set `VILLAGE_MIND_REBUILD=drives` for the five emotional drives, or `turns` to include a private thought, mood and optional opening line in each fresh Luna or Terra decision. Return to `projects` to switch both off. The server checks every action and only delivers speech at an actual meeting.

For short behavior tests, see [Codex decision trials](docs/codex-trials.md). Each fresh action or goal review gets its own context. The runner can replay its recorded answers and compare them with the same period in live play.

Run `node tools/pastime-replay.mjs` to compare the two settings for 14 days with three village seeds and two streams of stand-in decisions. Each line contains one run. Hobby counts cover the founders, while meals, work events, promises and high-hunger minutes cover all adults. `repeated` counts resident and pastime pairs with two completed sittings or more. `returned` requires sittings on different days. The stand-in chooses uniformly among the pastimes offered when it selects that category, so the replay tests opportunity and follow-through. It requires no database or API key.

Generated resident remarks are off by default (`REMARK_TOKENS_PER_HOUR=0`). For the seven-day trial, `PILOT_REMARK_TOKENS_PER_HOUR=2000` gives the worker an allowance per rolling real hour until the saved village deadline. This override applies only in pilot mode. Each speaker is asked to leave unexplained events unexplained. The worker and replay preview screen unfamiliar capitalized words within sentences against the event and its earlier turns. The admin token charts include the worker’s charges.

The public chronicle carries each wild patch’s first discovery and each forager’s first find. It also carries promises kept or broken and the first position on each side of a motion. Repeat discoveries and relays stay in the full record.

Review the trial by following a resident across days. Match an earlier event to a memory in a later applied decision's `menu_audit.happeningMemories`, inspect the alternatives in its stored request and link the selected action to a recorded outcome. A recalled memory alone proves exposure. A later choice specific to that matter gives stronger evidence of follow-through. The read-only query in `tools/happenings-pilot-review.sql` finds candidate chains at least a village day apart. Compare hunger, work, decision waits and token charges with the preceding seven village days.

To see how much more there is to watch, replay a saved village both ways and have a model compare the two chronicles blind:

```powershell
node tools/interest.mjs path/to/snapshot.json --days 6 --seeds 3 --both --feed feeds.json
```

```powershell
node --env-file=.env tools/voices-preview.mjs feeds.json voiced.json
```

```powershell
node --env-file=.env tools/judge-interest.mjs voiced.json --span 5
```

The second command adds the remarks the goal model would have made. `--span 5` has the judge read five days at a sitting, as a visitor who comes back each day would, and its output lists which entries it stopped on.

The replay answers residents' choices with a stand-in fitted to the live village's recorded decisions. `tools/calibrate-happenings.mjs` asks the real Decisions API about the new kinds of option and stores the rates the stand-in uses.

`node tools/simulate.mjs 60` runs sixty village days without a database and prints what was decided and built.

To watch the model-driven path without spending tokens, run a village whose decisions are answered by a script. It uses its own database and port 4175, and contacts no model.

```powershell
node --env-file=.env tools/standin-village.mjs
```

The village holds its goods in common. Loaves, linen, salt fish and leather are carried to the storehouse, where each household draws a daily allowance of bread and a storekeeper counts the shelves; nobody is offered a meal before they are hungry. See [design decision 15](docs/design.md).

The village keeps a calendar and has weather. [Winter firewood](docs/firewood.md) explains how residents stock their cottages, share fuel and keep time for their own interests. To see winter without waiting for it, run a preview village that wakes on 1 January. It uses its own database and port 4176.

```powershell
node --env-file=.env tools/winter-village.mjs
```

`node --env-file=.env tools/pilot-report.mjs` reports how activities began, how long residents waited and what was spent, for whichever village `DATABASE_URL` names.

The [admin control panel](docs/admin-control-panel.md) provides an authenticated health dashboard, audited clock controls, and a read-only agent URL.

`node --env-file=.env readout.mjs [hours]` reads each roadmap stage's "Done when" measures from the same records, over the last week of real time unless told otherwise, and marks each met, not met, or not yet measurable. Add `--json` for the figures alone. On the server it runs inside the app container: `docker exec dalecrest-app node readout.mjs`.

## Explore the project

- [Roadmap](docs/roadmap.md) is the canonical plan. It reviews the village as it runs today and sets out the stages ahead, beginning with the Mabel–Oswin promise pilot.
- [Resident knowledge graph](docs/knowledge-graph.md) is the accepted architecture for how residents form goals, choose actions, and learn from the results.
- [Give Dalecrest residents something worth following](docs/proposal-village-life.md) is design background: the proposal that argued for the promise pilot. Where it differs from the roadmap, the roadmap governs.
- [Design decisions](docs/design.md) explains the village clock, resident records, model-selected activities, the generated map, village growth, and deployment.
- [Trace a villager’s decision](docs/decision-tracing.md) shows how to read the exact OpenAI request, full reply, confidence, and subsequent actions in PostgreSQL.
- [Deployment files](deploy/) describe the private PostgreSQL service, HTTPS routing, backup, health check, and GitHub auto-deploy.

Run `npm test` for the simulation and planner tests. To include the PostgreSQL integration tests, set `DALECREST_TEST_ADMIN_URL` to a development PostgreSQL connection with permission to create databases. The test creates and drops its own uniquely named database and uses a recorded fixture for the model reply.
