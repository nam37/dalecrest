# Mind Rebuild · Resident histories

[Roadmap](roadmap.md#7i-mind-rebuild) · [Two-day reference](mind-baseline.md) · [Character sheet](../engine/character-sheet.mjs) · [Archive and review](../character-sheets.mjs)

**What Agnes knows.** In the 25 January save, Martin had given Agnes mittens. Agnes wanted to thank him. She had made four of six sittings on a pair of her own. Those three details can sit side by side without deciding who should get the mittens. That decision belongs to Agnes.

## What goes on the sheet

Every adult receives a versioned `sheet` in [resident storage](../resident-store.mjs). The first pass uses the village's own records. It takes no extra model calls. The sheet contains a dated set of facts, references to personal aims and a separate set of impressions.

| Evidence | Interpretation and limits |
| --- | --- |
| Identity, family, gifts, skills | Use the resident's own current household, parent links, received keepsakes and recorded practice. A child in the same home is only listed when this resident is a parent. |
| Observations | Keep the owner's dated key, the kind of memory and how it reached them. A second-hand report remains second-hand. |
| Completed sessions | Match trace IDs with completed events and merge overlapping recent sessions by time and activity. Keep up to eight sittings for each of five interests. An unselected option gives no evidence of preference. |
| Habits and preferences | Look for repeated choices across days, a choice between genuine alternatives, and a time of day that recurs. Confidence reflects the number of different days. A sparse record may have no preference. |
| Voice | Use the resident's traits and the typical length of their own recent published statements. A suggestion for how to speak is tentative. No dialogue is prewritten. |
| Opinions and concerns | Keep recent changes in warmth and trust as evidence for a person's impression of a neighbour. Preserve mixed evidence and recent missed personal aims. No sheet establishes what somebody else meant. |
| Wants | Link active personal goals by ID and version. Retired or revised goals stop contributing automatically. A wish cannot assign a task or transfer an item. |

The [backfill](../character-sheets.mjs) runs when the existing Mind Rebuild switch is on. Rerunning it skips existing sheets. It checks identity and arrival time before using archived material. New adults begin with their own experience. Children stay on their usual routines.

## Using a sheet

The first release stores sheets before using them. All 18 adults passed the in-place check at village minute 260229 on 28 January 1313. Their histories began at minute 260227 and were enabled together at 260231. All 18 had an interest, a voice cue and a current personal aim. Seven had enough evidence of a recurring time of day. The first completed live goal review included its owner's cues. The village-wide review applies to this version only. Later adults use that version after their own checks pass.

On an eligible morning or afternoon choice the resident can see a short voice cue, an interest, the usual time for that interest if supported, an active personal aim and a relevant impression. The same cues may appear during the existing goal review. The action request uses the once-a-day outlook allowance. Short cues count against the existing reservations. An unsupported sheet contributes nothing. The engine still checks the actual menu, presence, stock, promises, object identity and action completion.

Full sheets stay out of the public feed, the Data tab and other residents' prompts. No extra storyteller, model worker, token allowance or clock setting is needed. The action trace records the sheet revision and source keys for the cues. A late action or goal reply cannot apply across a change in the active review revision.

## Verification and recovery

On the private January save all 18 adults passed source checks. Giles had one recent session in this copy, with no comparison, so his preference remained open. A recorded habit for one resident did not become a rule for others.

Run the [local tests](../character-sheets.test.mjs) and [PostgreSQL integration test](../character-sheets-db.test.mjs) with a disposable test server. They cover old saves, mixed evidence, duplicate events, former residents, children, new adults, public output, stale goals, restart and switch-off. The database test checks that repeating the backfill leaves the stored rows untouched.

Inside the running application the operator can use `node tools/mind-sheets.mjs check` for counts and validation results without printing personal text. After reviewing a clean result, `node tools/mind-sheets.mjs enable <minute> all` uses the inspected village minute. The corresponding `pause <minute> all` preserves the underlying sheets. For full rollback, set `VILLAGE_MIND_REBUILD=0` and restart only the application. Keep the village clock and history. The [7I.0 release](https://github.com/nam37/dalecrest/commit/865878abe4a11ed31245c3a94d09c7df2c7329b2) already recognises the private part and filters the Data tab. Test a copy before using any earlier engine.
