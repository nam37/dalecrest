# Stage 7E.1 · Managing skills

Sign in as an operator at **Admin → Skills** (`/admin/#skills`). The running village reads its published catalog from its own save. The [original catalog](../engine/skill-catalog.mjs) supplies the starting piper tree until the first publication. Editing and testing a draft leaves the village clock, resident records and active rules alone.

## Create and edit

1. Choose **New custom practice** or an unused pastime such as **Whittling by the fire**, then **Create tree**. To change a published skill, select it under **Skill tree**. A saved draft takes priority in the editor. Expand **Published tree** to compare it with the active version.
2. Name the skill. For custom practice choose a location, pose, duration, opening and closing hours, and weather. Residents can discover a new routine in their ordinary leisure choices. Nobody is assigned to it. A custom session uses time and creates no inventory.
3. Select a milestone and set its rank and requirements. Use **Add branch here** twice on the same parent to create siblings. Check multiple earlier milestones to bring branches back together. Use **Earlier** and **Later** to adjust the order. Remove references before deleting a milestone.
4. Set thresholds for total completed practice, finished pieces for whittling or stitching, or meetings hosted with guests. Each checked requirement must be met. Ranks are optional. An unlocked invitation can be for a friend or a nearby audience. Choose guest and host poses, duration and labels. The optional announcement describes a milestone earned through practice.
5. **Save draft** keeps the tree in PostgreSQL for later. An existing skill keeps its practice source. Moving or renaming a milestone keeps its ID and evidence. Deleting and recreating a milestone gives it a new ID. The editor supports up to 32 active skills and 24 milestones per tree.

## Test, publish and restore

**Save & test** rehearses the tree with controlled evidence and a willing guest. It exercises the practice menu for custom routines, evaluates the thresholds in order, and checks that each social activity can be offered, joined and credited. This is a mechanics check. It does not forecast voluntary attendance or run the AI planner. Testing an unchanged published tree requires no draft.

Review the named residents who would gain or lose ranks or milestones. A higher threshold can change eligibility immediately. Enter a reason and choose **Publish skill**. The latest successful change test for your account is valid for 30 minutes. Retest after changing the draft, a conflicting publication, or a change to the reported resident impact. An affected performance or custom practice already in progress must finish before an incompatible update.

Publication and its history entry share one transaction. The next decision uses the new revision without restarting the app. Under **Version history & rollback**, preview and publish an earlier catalog. This restores all trees together as a new revision. It preserves evidence, memories, material stocks and elapsed time. Version 0 is the initial catalog.

## Worked example for developers

This example gives whittling two branches. Completing a first piece and returning for a sixth sitting can happen in either order. The final milestone requires both. This example is illustrative and is not enabled in the game.

```js
{
  id: 'carving', name: 'Wood carving', pastime: 'whittle',
  nodes: [
    { id: 'start', name: 'Try the knife', needs: { practice: 1 } },
    { id: 'piece', name: 'Finish a carving', after: ['start'], needs: { finished: 1 }, rank: 'Hobbyist' },
    { id: 'steady', name: 'Steady hands', after: ['start'], needs: { practice: 6 } },
    { id: 'show', name: 'Demonstrate carving', after: ['piece', 'steady'], needs: { finished: 2 }, rank: 'Skilled',
      activity: {
        audience: 'friend', warmth: 35, label: 'Show a carving', doing: 'Showing a carving to',
        join: 'Watching', pose: 'carve', guestPose: 'watch',
        minutes: 30, round: 8, hours: [9, 18], evidence: ['demonstration', 'demonstrations'],
      } },
  ],
}
```

- Keep skill and node IDs stable. Saved counts use these keys. Put parents before children. The compiler rejects cycles, missing parents, duplicate IDs, invalid thresholds and unknown evidence types. The practice source is an existing pastime or a custom routine with its own ID.
- All requirements in `needs` must hold. `practice` counts completed sittings. `finished` counts pieces completed by the existing making system. A previous activity node's ID counts completed performances with at least one guest. Multiple guests and repeat rounds still give the host one credit.
- Use `after` to require earlier nodes. The last earned ranked node in catalog order supplies the displayed rank, so list ranks in ascending order. Nodes without ranks can unlock choices independently.
- An optional `activity` offers a social demonstration. Choose `friend` with a minimum relationship warmth, or `nearby` with a place ID and a hearing radius in map units. The host spends `minutes`, guests opt in for one `round` at a time, and `hours` includes travel and completion. Set `fair` for dry weather. Poses use the existing Map and Walk gestures. Optional `evidence` provides singular and plural labels.
- An optional `achievement` narrates a practice milestone. Its `text` follows the resident's name and can include `{practice}` or `{tune}`. Give it a reason for `pride`, a duration in `hours`, optional news and a salience value in `notable`.
- New physical mechanics, inventory transfers and teaching need engine support. A demonstration consumes time and creates no goods. The piper uses the instrument already established by pipe practice.

## Saves and choices

The durable record on each resident holds per-skill counters and the last credited minute. The rank and available actions are derived, so changing thresholds also changes eligibility on old saves. Set `legacyCounter` only when a key in `pastimes.n` counts completed practice. The initial count takes the larger of that lifetime count and retained sessions to avoid double counting. Achievements are never replayed on load.

Curiosity comes from an introduction or recent practice. Practice on two different days within a week shows interest. Both can fade while the resident retains the skill. A public profile shows the evidence without exposing private decision history.

The pilot uses Happenings and Interests. Set `world.skillsEnabled = false` on a simulation copy for comparison. Practice still records evidence. The extra goals, choices and skill display are disabled.

## Verification

Run `node --test admin-skills.test.mjs admin-panel.test.mjs skill-runtime.test.mjs skills.test.mjs skill-ui.test.mjs interests.test.mjs`. The integration cases use the same disposable PostgreSQL setup as the rest of the suite.

Run `node tools/skill-replay.mjs path/to/snapshot.json 30 977` with a local simulation snapshot containing world, actors and map, or replace the path with `-` for the founding village. The tool runs both configurations with the same initial state and random seed. Offers count individual menu entries. Attendance requires at least one voluntary guest round. Stand-in decisions cannot estimate live model costs, latency or preferences.

### First winter comparison, 18 December 2026

A 30-day replay of the saved November village used seed 977 for stand-in decisions. It covered 18 adults and eight children at the start.

| Measure | Pilot off | Pilot on |
| --- | ---: | ---: |
| Pipe practice sessions | 102 | 97 |
| Residents practising on multiple days | 5 | 9 |
| Performance options offered | 0 | 763 |
| Performances started / completed | 0 / 0 | 145 / 136 |
| Completed performances with guests | 0 | 25 |
| Guest joins / requests to repeat | 0 / 0 | 29 / 6 |
| Missed child breakfasts | 0 | 0 |
| Hungry adults summed across dawns | 2 | 1 |
| Promises kept / broken | 5 / 24 | 7 / 13 |
| Departures and deaths | 0 | 0 |
| Final mean stamina / morale | 78 / 67 | 73 / 68 |

Most completed performances were solo. Check invitation timing and audience reach before adding more crafts. A single pair of runs cannot establish the effect on promises or welfare.
