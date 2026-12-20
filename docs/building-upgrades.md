# Stage 7E.4 · Building progression

## Managing opportunities

In **/admin → Buildings**, open **Village buildings** for a list of working sites, current condition, installed levels and proposals. A workshop under construction also appears here. Use **Reload village** to refresh the list.

1. Start with the published settings, load a saved draft or choose the sample. A village without published settings starts with the sample and **Open upgrade proposals** unchecked.
2. Choose a level, add another branch from the original building or add a successor. Each branch has a stable ID. Set the previous level, optional village prerequisite and optional proposer trade and earned skill milestone. A blank trade allows any resident who meets the other conditions.
3. Set the minimum adult population, maximum site condition, local preference weight, timber, shifts, crew limit and finished properties. The initial workshop needs a new lot, so it has no existing condition to check. Levels can be switched off individually. Check **Open upgrade proposals** to allow new motions.
4. **Save draft** keeps an operator-specific version without changing village settings. **Test five days** compares the published plan and the current editor in private copies with the same starting state. Both use local decisions with mortality on and immigration closed. A level that needs wear or training may take longer than five days to appear.
5. Review the changes, counts and draft events. Give a reason and publish within 30 minutes. Editing a draft invalidates the displayed preview. The server checks the exact plan, operator, published revision, skill revision, food catalog revision and expiring test token.
6. To roll back, load the previous settings from publication history, test and publish again. A rollback only affects future motions. Keep the ID, type and parent of levels in use. If a former plan omits an installed level, retain that level and close it to new proposals. Existing work and buildings keep their agreed terms.

The sample offers the paths below. Batch counts are maximum loads per shift. A normal mill batch consumes two grain and yields three flour. A normal oven batch consumes two flour and yields five loaves. Each firing spends its wood once. Workers can process smaller loads when constrained by inputs or shelf space.

| Level | Timber | Construction shifts | Production at full condition | Minutes | Daily wear | Extra storage |
| --- | ---: | ---: | --- | ---: | ---: | --- |
| Improved millstones | 12 | 15 | 12 flour | 60 | 1.1 | 24 flour |
| Geared watermill | 24 | 30 | 18 flour | 50 | 0.8 | 48 flour |
| Brick bakehouse | 9 | 14 | 20 loaves per wood | 50 | 0.8 | 12 bread |
| Double-chamber oven | 16 | 22 | 30 loaves per wood | 44 | 0.6 | 24 bread |
| Carpenter’s workshop | 8 | 12 | 3 repair units | 70 | 0.8 | 6 repair |
| Master joinery | 14 | 22 | 4 repair units | 56 | 0.6 | 14 repair |

The sample uses the miller, baker and carpenter trades. It requires a completed carpenter’s workshop for the geared mill and double-chamber oven. No extra published skills are needed to try the sample. Additional levels can require milestones from **Skills**. The panel accepts up to 32 definitions across the three building types. New production mechanics or building types still require engine support.

## Village decisions and effects

Residents see opportunities based on the public population and condition of an eligible site. When multiple sites qualify for the same level the most worn is considered first. The local decision weight competes with other activities. A proposal goes through the usual conversations, endorsements, quorum, votes and construction queue. Neither testing nor publishing creates support, votes or labour. Local voters use the game's existing voting rules. The live planner can make different choices.

Once raised, a motion keeps its wording, costs and benefits. An outdated offer cannot be raised after a settings change. Approval rechecks the target so competing branches cannot both start on the same building. Builders supply timber as progress is made. Experienced carpenters contribute one and a half shifts, and the cumulative bill still charges the full agreed cost.

The first workshop is a new building. Later work modifies an existing site while leaving it in use. Completion restores its condition, applies the difference in storage and records the site, proposer, builders, level and time. Both maps show the chosen roof finish. Select a building to see the improvement, work in progress and output.

The workshop provides a place for carpenters to produce repair units. Under the original rules at most three available units each restore four condition points per dawn. The sample workshop allows six units at five points each. Master joinery allows ten at six each. Repairs still require available stock. If the workshop becomes unusable, carpenters can return to the hall and the village reverts to the ordinary repair budget.

## Matched simulation protocol

See the [results and interpretation](building-study.md), [individual records](building-trials.csv) and [population study](population-study.md) for the original comparison. The runner applies the sample with the global switch on and keeps the prior agricultural settings, weather, housing, residents, timing, mortality and shock method. The three histories at each size cover normal conditions, a poor harvest followed by a fishing failure, and the reverse order. The last two combine both shocks in year three if villagers remain.

The private starting save stays outside source control. Run these commands from the repository root in PowerShell 7 with an empty output directory. Use smaller groups of sizes to limit CPU use. Wait for the workers to finish before aggregating.

```powershell
node tools/upgrade-study.mjs .local/harvest-1313.json .local/upgrades 18 20 30 40 50
node tools/upgrade-study.mjs .local/harvest-1313.json .local/upgrades 15 16
node tools/upgrade-study.mjs .local/harvest-1313.json .local/upgrades 13 14
node tools/upgrade-study.mjs .local/harvest-1313.json .local/upgrades 12
node tools/population-results.mjs .local/upgrades > docs/building-trials.csv
```

The summary checks motion, approval, level order, timber bill and builder participation for each completion. Use the full rows for per-village totals. Winter rows are subsets, so a winter can include previously approved work. A proposal can be postponed and heard again. Builder and proposer counts are distinct within a row. Timber counts completed projects only. Equipment availability is sampled once per day. A run ends early only when no adults remain.
