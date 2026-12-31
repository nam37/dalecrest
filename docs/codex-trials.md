# Short Codex trials

Use a short trial to ask what a resident can see, which option they take and what the game lets them do next. The [long trials](mind-projects.md#checks) still cover stocks, seasons and rare engine failures. A comparison against recorded play tells us which individual decisions were genuinely comparable.

The [runner](../tools/codex-run.mjs) is a local development tool. No part of the game imports it. An explicit `--codex` run uses the installed Codex CLI signed in with ChatGPT. Keep usage limits in mind. A replay without that flag never launches Codex.

## Who decides

| When | Decision maker | What reaches the decision maker |
| --- | --- | --- |
| A routine applies | Dalecrest | The resident’s existing standing instruction, its limits and current circumstances |
| A fresh action is due | GPT-6 Luna, or GPT-6.1 Terra for a selected consequential turn | The production instructions, personal observation and final list of choices |
| A goal review is due and funded | GPT-6.1 Terra through Codex | The goal reviewer's instructions, individual evidence, optional interests and structured response schema |

The [engine](../tools/codex-trial.mjs) uses the game's action reservation, review and settlement functions. It supplies an in-memory record of recent charges, personal observations, evidence and turns. Captures include the last real hour of action spending and 24 real hours of review spending. The trial ages out both review windows at the saved clock pace. Older captures lacking a daily review limit retain their original hourly rule. New trial reservations stay at the conservative estimate because the Codex session token count includes its own overhead. It advances one village minute at a time. A fresh action is rechecked against the actual menu before it starts. An ungrounded revision can be rejected by the game even if it is well-formed JSON. An unanswered turn stops the run. There is no random substitute for a missing answer.

Codex starts a separate ephemeral, read-only session at medium effort for every fresh turn. The game sends the question by standard input in an empty working directory with an output schema. Shell tools, web search, apps, plugins and subagents are disabled. The CLI receives a small allowlist of environment variables and must report a ChatGPT login. The worker has no game database URL or API keys. Other residents' records and the answer journal stay outside its prompt. The game can still tell a resident what they witnessed, what they heard and what they remember about other people.

## Run a new trial

Use Node 22, the project dependencies, and a Codex CLI supporting `--ephemeral`, `--no-subagents`, `--output-schema`, `--web-search disabled` and the requested models. On Windows the runner uses `codex.exe`. The development run used the desktop CLI. The shell command `codex` can resolve to a different npm installation.

**Keep the save and run directory private.** They can contain fictional residents' memories, unannounced plans and answers. The raw save stays on the game host when using the separate engine below. The local run directory contains an opening summary, model answers, prompt fingerprints and a result. Store it under the ignored `.local/` directory.

1. Capture the opening state under a read-only, repeatable-read transaction on a trusted game host with the matching release. The [capture command](../tools/codex-capture.mjs) reads the live process's database and clock settings. Run it with those settings already available. On a POSIX host with a private checkout, one example is

   ```sh
   umask 077
   mkdir -p .local/evening
   node tools/codex-capture.mjs --private-snapshot > .local/evening/start.json
   ```

   It writes only counts and settings to stderr. If the snapshot reports a request in progress, recapture between replies. Keep the original date and minute. Do not move just the clock ahead to get a morning scene.

2. For a local test save, use a fresh directory. The run below defaults to 180 village minutes, up to 72 model turns, and a usage check of 900,000 Codex input plus output tokens before each new request. A single request can cross that threshold. The two caps are independent of the game's own rolling budgets.

   ```sh
   node tools/codex-run.mjs --dir .local/evening/test --save .local/evening/start.json --codex
   ```

   `--minutes` accepts 1 through 360. `--max-turns` accepts 1 through 180. `--max-tokens` sets the usage check. The allowances cover archived and new responses together. CLI context overhead is included in its reported usage. Review charges shown in the game are separate estimates.

3. Repeat the same command without `--codex` to replay all decisions and check the final state and report. For an interrupted run keep the same flags, snapshot, engine and directory. The runner verifies each answer against the original question, owner, time and position in the sequence. It refuses to reuse an answer on a different branch. With `--codex` it can continue at the first missing answer.

   ```sh
   node tools/codex-run.mjs --dir .local/evening/test --save .local/evening/start.json
   node tools/codex-report.mjs .local/evening/test/report.json > .local/evening/summary.md
   ```

## Comparing the two review budgets

Use the same private capture, two separate journal directories and `--mind turns` for both runs. Captures now include the last real day's Terra spending alongside the ordinary hour of actions, 24 hours of reviews, and both personal recall windows. A capture with 24-hour review history is required to override the policy. Without an override a new capture uses its configured limits and expanded recall. Archived captures retain their recorded settings.

| Rule | `--policy control` | `--policy expanded` |
| --- | --- | --- |
| Goal review hour / day | 120,000 / 720,000 | Configured defaults of 240,000 / 1,440,000 |
| Action / review memories | Up to 4 / 10 | Up to 8 / 16 |
| Model upgrades | Off | [Selective](mind-turns.md#recall-and-consequential-decisions) |

With a separate engine, pass the policy as its fifth argument, for example `node /app/tools/codex-trial.mjs - 180 175 turns expanded`. Use the same turn limit in the controller. Replay without `--codex` to check the journal. The report distinguishes the Codex role from the model the production request would use. A short sample can exceed the steady upgrade share when it inherits a backlog or an hour of base-model calls. The report groups newly due reviews by the event that triggered them, even when someone is still waiting at the end.

To estimate live API use, run `node tools/codex-forecast.mjs report.json calibration.json 31`. Use an instrumented report with at least one ordinary call of each kind. The calibration file needs an `action` and a `review` object. Each holds aggregate `inBytes` for serialized requests, `outBytes` for compact JSON answers, provider-reported `input`, `output`, `reads` and `writes` for that sample, trailing `callsPerDay`, and the provider's `otherTokensPerDay` and `otherUsdPerDay` for work outside those calls. The [afternoon study](mind-budget-trial.md) includes sample inputs. Use a fresh calibration when pricing a different workload. Keep the private turn journals out of source control.

## Testing a later Mind Rebuild stage

Use the original save and start time. The runner can set `--mind drives` or `--mind turns` on the private copy. With [resident turns](mind-turns.md), the choice must be in the offered list and the rest of the reply must match the resident schema. The journal retains the private answer to reproduce the run. A replay with changed rules must stop when the observations or menus diverge. Verify the original branch with the same code before comparing a change. The report counts private thoughts and new prompts that received them, and omits their text. A delivered line is a recorded encounter. A separate check counts visits where the speaker and listener were within range but the ordinary gap between conversations never cleared. The report also tracks salt searches and delivered supply reports so that selecting a task cannot stand in for completing it.

```sh
node tools/codex-run.mjs --dir .local/morning/turns --save .local/morning/start.json --mind turns --minutes 180 --max-turns 110 --max-tokens 1250000 --codex
```

Remove `--codex` to check the run without generating new answers. Keep the remaining flags unchanged. A new experiment needs its own directory. For the right starting state, check sunrise, sunset, the number of adults with reviewed sheets and whether any calls are in flight. Avoid advancing through the night with substitute choices to create a daytime save.

## Separate game host

The capture and comparison commands are the only parts that use PostgreSQL. Run the simulation in a separate read-only container built from the same release, with networking disabled, no database configuration and no game secrets. Provide the trial module at `/app/tools/codex-trial.mjs`. The CLI stays on the developer's computer. Never place a Codex login on the game server.

The runner accepts an explicit engine command after `--`. It spawns that command directly. The engine expects the first line on stdin to be the local snapshot when its path argument is `-`. Subsequent lines carry individual turn answers. Each engine message on stdout is one JSON line. Keep any diagnostic text on stderr.

For example, a private host-side launcher can stream the single-line snapshot into the disposable engine as follows. The save file created by the capture command has no trailing newline.

```sh
{ cat "$SAVE"; printf '\n'; cat; } |
  docker run --rm -i --network none --read-only --user node --pull never \
  --cap-drop ALL --security-opt no-new-privileges --pids-limit 48 --log-driver none \
  --mount "type=bind,src=$TRIAL_MODULE,dst=/app/tools/codex-trial.mjs,readonly" \
  "$MATCHING_IMAGE" node /app/tools/codex-trial.mjs - 180 72
```

Pass the path to the private launcher using `node tools/codex-run.mjs --dir .local/evening/test --codex -- ssh -T game-host /path/to/launcher`. Set the remote minutes and cap on the engine command itself. The local controller still enforces its own turn and usage limits. To test the new stages on a host still running the previous release, bundle the trial entry point and its local engine dependencies with esbuild for Node, check it against a deterministic run of the source and verify its checksum before use. Mount only that file in the isolated container. Set the fourth engine argument to the test mode, for example `node /app/tools/codex-trial.mjs - 180 110 turns`. Clean up the temporary snapshot and bundle after verifying the replay.

## Compare with the live window

Freeze the trial answers first. Once live play has reached the closing minute, run the [read-only check](../tools/codex-observe.mjs) on the game host. Supply the start minute, exclusive end minute, and UTC capture timestamp from `opening.json`. The fourth argument optionally checks how many people recorded an important observation at a particular earlier minute. For example, these arguments match the January 28 trial.

```sh
node tools/codex-observe.mjs 260478 260658 2026-12-31T15:10:30.359Z 260285 > live.json
```

The comparison checks that the original save mode matches the live mode, even when testing a different mode in isolation. A switch from menu-only decisions to structured replies changes the request. Compare what people did during the matched hours and keep the identical-request count separate.

The report counts an interest minute when an adult is on site for a pastime, skill, composition or song lead. It includes the tick on which they arrive and the one on which the activity finishes. Resident histories supply a separate tally of recorded pastime sessions.

The result contains identifiers, timing, counters and fingerprints. It omits prompts, narratives and raw replies. Keep it private. Pass the result to the [report command](../tools/codex-report.mjs) as the second argument.

```sh
node tools/codex-report.mjs .local/evening/test/report.json .local/evening/live.json > .local/evening/comparison.md
```

Match only applied actions where the person, minute, model and complete request body are identical. Each live answer can match once. Two choices can be plausible even if only one was recorded. When an earlier choice changes where someone goes or whom they meet, later decisions can become incomparable. Report that loss of coverage alongside exact matches.

Separately, the report checks whether the simulated resident had the live option available when a request differed at the same minute. It compares the exact option ID against fingerprints of the menu. This can distinguish a missing choice from a different decision. Even with the same option ID the resident can have different memories and alternatives.

## Limits

- Each short run uses the original population and clock pace. It retains the game's day and night routines. It simulates immediate action replies, processes reviews serially and excludes immigration. It does not run the newspaper, public remarks, song drafting or other publication workers.
- The game reserves the estimated maximum cost before calling a model. The trial retains that estimate for new calls because the production provider's actual charge is unknown. The live worker replaces its reservation with the actual charge. Counts can diverge near a budget boundary.
- Both action models get the same in-game material through a different interface. Terra stands in for Haiku and Sonnet on goal reviews. Replaying the same answers can reproduce a branch. New model choices can differ.
- Choose a period that fits the question. Starting a directed handwork session takes travel plus 45 minutes before 21:30. The projects mode normally sends character cues on the first eligible outlook between 06:00 and 21:00. The turns mode can include them at each fresh choice. Goal reviews have their own schedule.
- A single branch gives no estimate of what enabling Mind Rebuild caused. For that question, hold the starting state fixed, compare the released rules with a specified alternative and re-evaluate new prompts after the branches diverge.

## Tests

Run `node --test tools/codex-trial.test.mjs tools/codex-trial-db.test.mjs`. Tests never launch Codex. Setting `DALECREST_TEST_ADMIN_URL` to a disposable PostgreSQL server also runs the capture, review, live-style action and comparison test.
