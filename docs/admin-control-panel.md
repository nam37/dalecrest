# Dalecrest admin control panel

The panel runs as a separate host service. It reads health from the running village and uses the installed helpers for clock, commodity and skill operations. The clock helper retains the deploy lock and verifies the running pace. The panel stays available while the village app restarts and records each clock request and outcome.

## Sign-in and access

The live panel is at [Dalecrest administration](https://dalecrest.trinsicstudios.com/admin). Route both `/admin` and `/admin/*` to the admin service’s private listener. Preserve the request’s host header and full path. The browser sign-in cookie is issued for `/admin/`. The panel shares the public village's browser origin, so scripts served by either app are trusted by the browser on both. Named operator accounts can change the clock. Monitors can see health and change history.

The host service uses Node.js 22 and runs as the unprivileged `dalecrest-admin` user and group. Install these files from the same release.

| Release files | Host location |
| --- | --- |
| `admin.mjs`, `admin-auth.mjs`, `admin-audit.mjs` and `admin-ui/` | `/opt/dalecrest-admin/` |
| ECharts browser build, license and notice from the deployed image's pinned npm dependency | `/opt/dalecrest-admin/node_modules/echarts/` |
| `deploy/dalecrest-set-clock` | `/usr/local/sbin/dalecrest-set-clock`, executable and owned by root |
| `deploy/dalecrest-catalog` | `/usr/local/sbin/dalecrest-catalog`, executable and owned by root |
| `deploy/dalecrest-admin.sudoers` | `/etc/sudoers.d/dalecrest-admin`, validated with `visudo` and mode `0440` |
| `deploy/dalecrest-admin.service` | `/etc/systemd/system/dalecrest-admin.service` |

The deployed village image must contain `admin-health.mjs`, `admin-metrics.mjs`, `admin-commodities.mjs`, `admin-catalog.mjs` and `admin-welfare.mjs`. The installed village Compose file must pass both clock settings. Use a root-owned working directory and keep credentials in `/etc/dalecrest-admin`, readable only by the service account and host administrators.

### Skills and progression

Open `/admin/#skills` as an operator. The [skill editor guide](skills.md) covers new practice routines, branching milestones, tests, resident impact, publication and recovery. Monitors and agent keys have no access to the editor or its API.

For the initial release, install the matching host panel files listed above and restart the admin service after the application image has initialized the database. The image includes `admin-skills.mjs`, `admin-skill-rules.mjs` and `admin-skill-trials.mjs`. The existing catalog helper runs these commands. No new host permission is needed. Later catalog changes take effect in the running application without a restart.

### Village Welfare

After sign-in, `/admin/` opens Village Welfare. Both monitors and operators can read it. The **Reports** tab at `/admin/#reports` contains the previous dashboard, clock, change history, interactions, commodities, costs and charts. Operator permissions there stay the same. Existing links to `#resident-follow-through` and `#activity-choices` open Reports directly.

The authenticated `GET /admin/api/welfare` runs through the catalog helper in a repeatable-read, read-only transaction. The panel shares a snapshot for up to 60 real seconds. There are no intervention endpoints or background decisions. The report uses the village date shown at the top, including a partial current day.

Open **Daily life → Time of their own** for a [Personal Agency](personal-agency.md) comparison of the last two seven-day periods, excluding today. “Choices measured” gives coverage among fresh decisions. Blank weeks predate measurement or lack data. The panel reads the offer and the activity actually chosen, so fishing for pleasure still counts as interest time if it brings home supper. “Excluding exploration” shows what happened to other interests.

Walks count on completion. The panel separately counts residents who explored on different days, revisited a particular place or followed the same version of a plan on different days within the week. Someone who returned to the river to ask a new question can count as a repeat visitor without repeating a plan. No private notes, goals, prompts or memory contents are returned.

Minutes and the rate of checks, requests and reports use resident-days with a recorded choice. An offer is a chance to spend time on an interest, estimated from the following activity up to 60 minutes. Time spent uses the recorded activity duration, including travel, up to three hours. The estimates overlap. Food and promise counts cover the week, and the dawn count shows how many mornings have food readings.

**Hunger lasting 2+ hours** catches shortages between dawns. One episode counts when a resident first reaches 120 consecutive village minutes at hunger 85 or above. It belongs to the day the two hours elapsed. Hunger must fall below 85 before another episode can count for that person. Only fully observed days contribute to the weekly count. Missing minutes break the streak. The private counter keeps today and the previous 14 days, works with Personal Agency off and cannot trigger a decision.

| Reading | How to interpret it |
|---|---|
| Ready food | Days for the current adults and eating children, including household larders. The unprepared estimate needs labour, fuel and time. Under two days raises a warning and under one day needs attention. |
| Hunger | Hunger of 85 or more now and consecutive hungry dawns are separate. Two such dawns raise a warning and four need attention. At five an adult without illness can leave. A missed child breakfast at the last recorded dawn, illness from hunger and unheated homes are flagged separately. |
| Food outlook | The cautious estimate credits half of recent deliveries (per working day for firewood) and follows current residents until 20 days after growth resumes, or 20 days in season. Once seven complete days are available, Recent firewood substitutes the observed bundles per working day for wood alone. It has no effect on admissions. Other comparisons halve catches, omit salmon, lower temperatures by 5°C or add one traveller. Each cottage burns its own wood first. Cooking and baking use the common pile. The first day below a day of ready food is a warning. Each estimate stops at zero. |
| Firewood | Compare shared and household piles, severe-weather cover, low homes, requests and cold hearths. The weekly estimate prices the next seven mornings at the expected temperatures and allows one cooking bundle per four residents per day. The details show cutting and delivery outcomes for the preceding 14 village days, flag missing dawns and compare recent and cautious workday rates. [How wood is counted](firewood.md) |
| Winter grain | Compare barley in the barn and capacity with the amount needed to supply half the November–March diet as bread. Flour is separate. After [food recovery](food-recovery.md), the read-only receipt shows how much of each refund has reached its normal store. The one-time barley delivery is listed separately. |
| Housing | Couples count once. The panel flags a lack of vacancy and active builds, blocked timber, waits over 30 days and unprotected single lodgers from day 50. After 60 days they can leave at dawn. Named proposals need two supporters to protect against leaving even though approval is presumed at the moot. The mean wait uses adults with recorded move-ins and known arrival times, excluding helpers. |
| Arrivals | The panel evaluates the ordinary 09:00 checks against current conditions without rolling for arrival. The displayed trade breaks ties deterministically. A specialist required for a safe forecast takes priority. Family and storekeeper arrivals use separate rules. |
| Daily life | The previous 29 village dates and today use recorded dawn counts, delivered ready portions, meals and spoilage. Full stock coverage is tracked for seven days. Other dates can have incomplete counts. Missing readings are left blank. A resident’s last fresh decision each day supplies stamina and morale. Low morale requires 50 or less now and in the three previous daily samples. |
| Time use | Estimates come from fresh and standing activity starts, clipped at midnight and at three hours per activity. Rest and known waits are excluded. Food, water and fuel include eating and provisioning. Company includes conversations and leisure. Other covers uncategorised activities including other work. |

After rollout, compare the next dawn with the recorded food count, then check an arrival decision and the next household move against the village record. Keep the read-only view available to both roles while monitoring warning frequency.

### Commodities

The Commodities section shows all common supplies, actual capacities, food in household larders, standard recipes and the current adult bread allowance. Linen and the repair reserve show a low-stock marker at the threshold residents use for shortages.

Bread activity counts flour and oven fuel at baking time, loaves when stocked, and meals when eaten. Leather activity counts inputs at tanning, leather stocked or used, and repairs and pickups. Wild food activity shows Hall deliveries, larder draws, meals, juniper used in cooking, and spoilage. Basketmaking activity counts willow stocked or used, baskets made or mended, and uses that yielded extra handfuls at the patch.

The worn-shoe list shows who is waiting, who has a repair underway, and whose pair is ready to collect. Waits run in village time from worn soles to a completed self-repair or bench repair. A saved pair that was already worn when tracking began shows a minimum wait. Daily medians use waits with an observed start and show their sample size.

The wild food table shows each patch’s season, discovery and regrowth status alongside its ripe handfuls. Basketmaking shows how many households qualify for a new basket or repair, how many orders are open, and how many distinct households asked on each covered day. Eligibility reflects the household’s need even while Oswin is working through an order.

Common supplies activity lets you select fish, prepared portions, preserved food, peas, apples, mutton, hay, linen or the repair reserve. Stock is credited when it reaches storage, including transfers from the one-time recovery reserve. Village Welfare shows the original credit and the balance waiting for room. These transfers never count as production. Work inputs and larder transfers are separate outflows. Other use includes meals from common stock, the sheep and oxen’s winter feed, rent, and daily linen and repair use. The meals column also counts portions eaten from larders and should be read separately from common stock outflows. Spoilage in common stock and larders and undelivered loads have their own columns.

Alehouse activity shows the current batch, any time still owed before it is ready, batches brewed, trial evenings held or missed, and cups served. Ale stays in the alehouse’s trial batch. Each activity report covers up to seven village dates and marks partial dates and gaps in its own coverage.

Common Supplies records actual opening and closing counts. An in-progress row shows the latest recorded count. The difference compares the opening count plus receipts minus work inputs, larder transfers, common use and spoilage with the actual closing count. Meals already included in those movements, larder spoilage, and undelivered loads stay out of the calculation. The difference is blank when a complete opening count or uninterrupted coverage is unavailable. **View records** opens the entries for the chosen item and date. The shortage list counts shifts actually blocked by insufficient common stock in the preceding village day.

### Catalog editor

Operators can add a seasonal food gathered at a finished source by a named resident. The form sets the harvest months, yield, regrowth, duration, Hall capacity, freshness period and hunger relief. It can add a preservation recipe that consumes two portions and one bundle of firewood. The finished crop uses the ordinary delivery, food reserve and meal rules. The common supply report picks up each new item from its publication date.

Preview shows the definition and work it adds. Publishing requires that preview and a reason. The village checks the revision and reachable site again, then saves the new stock definition and the operator’s audit record in one transaction at the simulation boundary. The ID remains reserved for the life of the village. Restoring a revision preserves stock, deliveries, and history. It makes another recorded revision and retires definitions added after the revision being restored. Retired food remains edible. Freshness dates affect storage priorities only.

The editor currently adds seasonal Hall foods. Other templates and edits to the built-in bread, leather, or other chains remain part of [Stage 3g](roadmap.md#stage-3g-commodity-catalog-and-bread-chain-l).

```dotenv
ADMIN_ORIGIN=https://dalecrest.trinsicstudios.com
ADMIN_BASE_PATH=/admin
ADMIN_LISTEN_HOST=127.0.0.1
ADMIN_PORT=4180
ADMIN_VILLAGE_NAME=Dalecrest
ADMIN_CREDENTIALS=/etc/dalecrest-admin/credentials.json
ADMIN_AUDIT_FILE=/var/lib/dalecrest-admin/clock-changes.ndjson
```

Set the origin and path in `/etc/dalecrest-admin/admin.env`. A standalone installation can omit `ADMIN_BASE_PATH` to serve the panel from the root of its own HTTPS host. For a proxy on a private Docker bridge, use the host’s address on that bridge as `ADMIN_LISTEN_HOST`. The service creates a private state directory for the audit journal. Load the unit with `systemctl daemon-reload`, then start it with `systemctl enable --now dalecrest-admin.service`.

## Provision credentials

Generate each account entry on a trusted computer. Pass the password on standard input with a hidden prompt.

```bash
read -rsp 'Account password: ' admin_password
printf '\n'
printf '%s\n' "$admin_password" | node tools/admin-credential.mjs account parish-operator operator
unset admin_password
```

Use the `monitor` role for a read-only browser account. Put the emitted entries in the `accounts` array of `credentials.json`. The `password` field contains a salted hash. The optional `agentKeys` array holds named key digests. The following command prints the key once on standard error and the entry for `agentKeys` on standard output.

```bash
node tools/admin-credential.mjs agent status-agent
```

Restart the admin service after adding or revoking credentials. The audit journal is kept on disk and browser sessions expire on restart.

## Update the panel

The automatic deploy rebuilds only the village app. Its admin health, metrics and catalog commands run inside the village container. After a release changes `admin.mjs`, `admin-auth.mjs`, `admin-audit.mjs` or `admin-ui/`, copy those files from the same release to `/opt/dalecrest-admin/` and restart the service. The clock and catalog controls also need their matching host helpers and sudoers entries. Wait for the new village release to be healthy before installing the panel. Installing these files leaves the current clock pace in place.

```bash
sudo visudo -cf deploy/dalecrest-admin.sudoers
sudo install -m 755 deploy/dalecrest-set-clock /usr/local/sbin/dalecrest-set-clock
sudo install -m 755 deploy/dalecrest-catalog /usr/local/sbin/dalecrest-catalog
sudo install -m 440 deploy/dalecrest-admin.sudoers /etc/sudoers.d/dalecrest-admin
sudo install -m 644 admin.mjs admin-auth.mjs admin-audit.mjs /opt/dalecrest-admin/
sudo cp -r admin-ui/. /opt/dalecrest-admin/admin-ui/
sudo systemctl restart dalecrest-admin.service
```

## Agent URL

Send `GET /admin/api/agent` with the issued key in the header `Authorization: Bearer <name>.<key>`. The response contains village health, the active change if any, and the last 30 clock changes. Agent keys are read-only.

Village health includes `ticks` and `storage`. `ticks.lastTwoHours` and `ticks.lastDay` give the number of ticks and the mean and worst milliseconds for the whole tick and its phases, including `read`, `step`, `events`, `knowledge`, `residents`, `map`, `presence`, `records`, `clock` and `commit`. `total` covers the tick up to the clock update. The next tick records the commit time. The storage sampler runs on its own schedule and database connection. `storage` reports the latest hourly sample of database size and each table’s size and estimated row count, along with daily growth based on the oldest sample in the last week. `logWrittenPerDay` is how much write-ahead log the database writes in a day. Growth reads `null` until two samples are an hour apart. Timings are kept 30 days and size samples 35. Both are missing from a release older than 27 November 2026. Operator sign-in is required for clock changes. [Live agent endpoint](https://dalecrest.trinsicstudios.com/admin/api/agent)

Send `GET /admin/api/agent/metrics` with the same header for the chart data described under [Village trends](#village-trends) and the decision reports below. The panel reads the village at most once a minute, so agents calling more often receive the same figures. Without a key the address answers 401 with `An agent key is required.`

## Decision reports

**Reports → Village health** shows the OpenAI action budget alongside the goal review queue and both Anthropic review allowances. The queue counts residents who still have a review due, including any being reviewed. The oldest wait is in village minutes. Token totals include outstanding reservations, use real time and exclude the Daily. The health response provides `goalReviews.due`, `oldestWaitMinutes`, `hourUsed`, `hourlyCap`, `dayUsed` and `dailyCap`. The 24-hour allowance rolls continuously. It never resets at village dawn or at midnight.

### Monthly AI spending

**Reports → Monthly AI spending** shows the current Eastern calendar month for OpenAI and Anthropic. Each provider has a $50 planning target and a $60 warning. Neither threshold pauses work. The cards show estimated dollars before credits, total tokens and the past week's use of Terra for resident turns or Sonnet for goal reviews. The Daily contributes to spend but stays outside those upgrade counts.

The [forecast](../ai-spending.mjs) adds this month's recorded usage to the trailing 168-hour average multiplied by the real time left in the month. The trailing window can cross a month boundary. It includes the Daily, actions, goal reviews, song drafts, remarks and civic accounts. This covers only the village's ledgers. Check provider billing for credits, account-wide use and actual charges.

The app saves estimated USD with new priced replies for actions, reviews and the Daily. [Rates](../model-usage.mjs) account for output and cache reads and writes. A known model with only a total token count uses a blended estimate, including outstanding reservations. An unknown price leaves the token count intact and marks the dollar figure partial. The `spending` field of the metrics response contains aggregate totals only.

### Village interactions

The signed-in panel opens **Village interactions** on **Resident follow-through**. Pick a resident and a village date to see their recorded experiences. Expand one to see later applied choices through the pilot cutoff. Each choice shows the actual alternatives, the selected action and any recorded outcome. A named teller comes from the handoff record. A memory counts as recalled when its audit entry and the text sent to the chooser match the event. An option on the same matter is shown separately. An experience can have no later linked choice.

**Activity choices** groups answered menus by village date. Each menu counts once per pastime or response to a particular matter. Chosen counts the returned selections, started counts those actually applied during the pilot, and residents counts distinct people who started. Recorded outcomes count starts with at least one linked result, including a missed meeting. Expand a row to inspect the individual selections. Known pastimes also appear when they received no offers. A partial date covers just the observed part of the pilot.

Both views read the saved pilot window on demand through the authenticated `GET /admin/api/interactions` route. Event and decision links open the underlying report record. The reports use the existing host bridge in a read-only database transaction. [Resident follow-through](https://dalecrest.trinsicstudios.com/admin/#resident-follow-through) · [Activity choices](https://dalecrest.trinsicstudios.com/admin/#activity-choices)

### Chooser metrics

The `decisions` section of the metrics covers the last 24 real hours. It holds totals only, never a request, reply or resident's memory.

| Field | What it counts |
| --- | --- |
| `freshReasons` | Why each resident needed a fresh choice instead of following a standing instruction. Reasons that name a promise are grouped as `would run into a promise`. |
| `repeats` | For each kind of finished activity, the fresh choices that followed it, and how many chose the same kind of activity with the same job or place again. A high share points to a standing-instruction rule that sends residents back for a choice they already made. |
| `closeCalls` | The gap between the model's two likeliest options in each stored reply, for all residents and for each one: how many fell within 0.1, 0.2 and 0.3, and the median gap. `withoutOdds` counts replies with no probabilities and `unreadable` counts records that could not be read. |
| `menuPosition` | For each place in the menu, how many menus offered an option there and how many times the option there was chosen. Tests of the decisions service showed option order can change its answer. |

`truncated` is true when the day held more than 8,000 decisions and only the most recent were read.

Option positions are not shuffled, so `menuPosition` also reflects how the menu is grouped: protected and work choices come first, and visits, news and leisure last. A low rate at a late position is evidence of order bias only when compared with requests whose order was varied.

## Village trends

- **Daily model tokens** uses real dates in America/New_York. The chart attributes Daily calls to the editor’s provider alongside OpenAI decisions and Anthropic goal reviews, song drafts, resident remarks and civic accounts. Below the chart, the 14-day resident remark totals show requests, published remarks and tokens used, including zeroes during quiet periods. Totals can include estimates where a call did not report usage.
- **Daily edition costs** lists editions newest first, with earlier pages available to monitors and operators. Input includes cache reads and writes. Output includes reported reasoning tokens. Each metered attempt contributes to the edition total, including a response rejected by the editor’s source checks. Partial figures cover the attempts with recorded values. A missing split or price is shown as unavailable. Price estimates are saved with each attempt using the standard rates for [Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra) and [Sonnet](https://platform.claude.com/docs/en/about-claude/pricing), including cache rates and Terra’s long-context pricing. A custom Claude model still reports tokens when its price is unknown.
- **Model tokens by resident** ranks the eight highest combined totals over the same 14 Eastern dates, including today. Each bar stacks OpenAI decisions with Anthropic goal reviews, song drafts and resident remarks. Civic accounts and Daily editor charges are village-wide.
- **Daily activities by resident** uses village dates and logged starts from fresh choices and standing instructions. Select a resident to see the last 14 village dates.
- **Daily decision waits** shows the median and 95th percentile in real seconds by the Eastern date the wait began. It opens on the last five days. Select **Last 14 days** for the full history available in the panel. Only waits with a recorded next activity are included.

The current dates are marked in progress. ECharts runs from the panel's own static assets. The chart legend toggles series and each chart has a table of exact values. The panel refreshes charts about once a minute through `GET /admin/api/metrics`, which requires a browser account. The host's `dalecrest-set-clock metrics` command reads the same aggregates from the deployed village container in a read-only transaction.

## Building progression

An operator can use [Buildings](building-upgrades.md) at `/admin/#buildings` to edit, test, publish and restore upgrade plans. After the initial app and panel release, plan changes take effect on publication. Earlier villages start with proposals closed. Approving the sample plan requires opening proposals, testing and publishing it in the panel.

## Salmon Fair

Operators can open [Salmon Fair](salmon-fair.md) at `/admin/#fair`. Edit the annual rules, craft recipes, grades, visiting merchants and barter terms. **Test fair** compares two private rehearsals. Publishing the tested draft changes which opportunities residents see. The fair begins closed and uses the existing Salmon Festival calendar. **Village records** lists makers, unsold goods and results by festival.

## Saltworks

Operators can open [Saltworks](saltworks.md) at `/admin/#salt` to edit discovery, prospecting, civic works, brine and mine yields, storage, fish curing and footpath wear. **Test saltworks** compares two private 21-day trials. The initial plan is closed. **Village records** shows discoveries, voted work, paths, remaining rock salt, production and use.

## Change or restore the pace

Sign in as an operator and choose a preset under **Change clock pace**. Dalecrest uses its original 30-second pace as the baseline for the multiplier labels. For one real minute per village minute, choose **Real time · 1:1**.

| Preset | Real seconds per village minute | Real hours per village day |
| --- | ---: | ---: |
| Real time (`real-time`) | 60 | 24 |
| 1× fixed (`1x`) | 30 | 12 |
| 2× fixed (`2x`) | 15 | 6 |
| Day/night (`day-night`) | 15 from 06:00 to 22:00, 7.5 overnight | 5 |

While the Salmon Festival is coming up, the panel shows its estimated hours in your browser's time zone at the current pace and at the pace you select. During the gathering it shows the estimated closing time. The estimates assume the pace stays in effect. Selecting a preset only previews the change.

Enter a reason and choose **Apply clock pace** to restart the village app at the new speed. The village keeps its current minute. The table records the operator, requested time, previous and requested paces, and effective pace when verified. A stale request is rejected if another operation changed the pace. The selected pace remains active until changed. To go back, use **Restore** beside the verified change, give a reason and apply.
