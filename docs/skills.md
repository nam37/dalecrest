# Stage 7E.1 · Managing skills

Sign in as an operator at **Admin → Skills** (`/admin/#skills`). The running village reads its published catalog from its own save. The [original catalog](../engine/skill-catalog.mjs) supplies the starting piper tree until the first publication. Editing and testing a draft leaves the village clock, resident records and active rules alone.

## Browse and publish the skill library

**Skill library** groups the 22 options in [skill-library.mjs](../skill-library.mjs) alongside active trees. Open **Resident progress** on a card to see recorded sessions, finished pieces, current ranks and the next rank where applicable. The weekly count measures recent activity. Earned ranks can last much longer.

| Group | Skills drawn from existing pastimes | New leisure routines |
| --- | --- | --- |
| Wood, wool & willow | Woodcarving, needlework | Drop-spindle spinning, tablet weaving, willow basketry |
| Hearth & workshop | Small-ale brewing | Clay modelling, net making, tally cutting |
| River, wood & sky | Wayfinding, woodland lore, angling, bird lore, hedgerow lore, star lore | |
| Games & field sports | Archery, green games, bowls, hound training | [Merrills](https://www.english-heritage.org.uk/learn/histories/board-games/), a board game played with counters |
| Song & story | Storytelling, singing, plus the original pipe tree | |

Choose across groups or use **Select all**, then **Review selection**. One rehearsal checks the selection together and shows which residents would gain credit. Give a publication reason to publish the set as a single revision. To change one preset first, use **Customise** and save a draft. A conflicting draft, previously assigned practice ID or published tree prevents replacement. **Version history & rollback** can restore the preceding catalog in one publication.

Each new tree allows a resident to reach **Mastered** through their own practice. Woodcarving and needlework also require completed pieces. For instance, a woodcarver needs five sittings and a finished piece to become Skilled, then sixteen sittings and three completed pieces in total for mastery. Twelve trees offer a separate milestone for sharing a skill twice. Each occasion needs a guest who completes a round. Watching can introduce a pastime to a neighbour. The neighbour earns practice by trying it themselves.

Publication copies any retained practice and finished pieces into the resident's persistent counters once. It leaves existing counters in place. Sessions that already fell out of the history cannot be reconstructed. No one receives a retrospective mood boost, an invented discovery or new stock. New leisure routines use the usual discovery rotation. Net making is practice with knots, for example, and does not raise salmon catches.

## Create and edit

1. Choose **New custom practice** or an unused pastime, then **Create tree**. To change a published skill, select **View tree** or use **Skill tree**. A saved draft takes priority in the editor. Expand **Published tree** to compare it with the active version.
2. Name the skill. For custom practice choose a location, pose, duration, opening and closing hours, and weather. Residents can discover a new routine in their ordinary leisure choices. Nobody is assigned to it. A custom session uses time and creates no inventory.
3. Select a milestone and set its rank and requirements. Use **Add branch here** twice on the same parent to create siblings. Check multiple earlier milestones to bring branches back together. Use **Earlier** and **Later** to adjust the order. Remove references before deleting a milestone.
4. Set thresholds for total completed practice, finished pieces for whittling or stitching, or meetings hosted with guests. Each checked requirement must be met. Ranks are optional. An unlocked invitation can be for a friend or a nearby audience. Choose guest and host poses, duration and labels. The optional announcement describes a milestone earned through practice.
5. **Save draft** keeps the tree in PostgreSQL for later. An existing skill keeps its practice source. Moving or renaming a milestone keeps its ID and evidence. Deleting and recreating a milestone gives it a new ID. The editor supports up to 32 active skills and 24 milestones per tree.

## Shared benefits in Stage 7E.2

**Local testing only.** Open **Shared benefit** on a milestone and choose **Recipe**, **Tool** or **Building proposal**. The benefit can coexist with a social activity. A milestone gives its holder an opportunity to do the work. People still choose how to spend their time.

| Choice | What the operator sets | What happens in the village |
| --- | --- | --- |
| Tool | Name, site, 5–120 minutes, one to three materials and 1–50 uses | A maker spends the materials to create one shared tool. The hall lists the maker and uses left. A worn tool can be replaced. |
| Building proposal | Name, 1–12 bundles of wood and 2–40 shifts | A resident can raise a motion. Approval opens a construction project if a crew and a site are available. Existing village rules handle repairs. |
| Recipe | Name, 5–120 minutes, site, one to three foods, output and quantity | A worker converts food into prepared portions at the hall or preserved food in the storehouse. Optional tool and workshop requirements apply to every batch. |

Use **Add input** to combine materials. Toolmakers use wood, willow, leather or linen. Recipes accept peas, apples, fish, game meat, mutton, bilberries and hazelnuts. Each input is limited to eight units or its storage capacity, whichever is lower. Yield is bounded by total inputs and storage capacity. Keep an eye on opportunity costs, since other village jobs may make more portions from the same ingredients.

**Required tool** and **Required building** list milestones in the current tree and other published trees. Publish a separate maker tree first. A required workshop replaces the ordinary work site. A required tool is shared across the village and costs one use per successful batch. The cook needs the recipe milestone and access to the equipment. Someone else can make the tool or propose the workshop.

### When to preserve food

Turn on **Smart preservation** for an individual recipe. Set **Keep per ingredient** from 0 to 7. The cook must leave at least that much of every input after accounting for other jobs and meals. Select one or more conditions. Any one can offer the work, subject to the reserve.

| Setting | When the recipe is offered |
| --- | --- |
| Use older ingredients | An ingredient is within the chosen 1–72 hours of its freshness date or has passed it. These recipes appear first among skill jobs. Older ingredients remain usable indefinitely. |
| Save firewood | Common wood is at or below the chosen threshold of 0–32 bundles. Zero works for a recipe that should only use this trigger when wood is gone. |
| Preserve surplus | Every ingredient has at least the selected amount available before the shift, from 1 to 22 units subject to storage capacity. Choose the months when this condition applies. Age and firewood conditions remain active all year. |

Leave **Smart preservation** off to allow any otherwise feasible batch. Existing recipes keep this behaviour. The food, tool and space checks apply at both offer and completion. A cook can choose another job.

### Seasonal storage

Under **Admin → Skills → Shared benefit**, select a recipe that makes preserved food. Open **Seasonal storage** and enable **Reserve storehouse space**. Select one or more months and reserve enough slots for at least one batch. The editor checks the whole draft and other published trees against the base capacity of 20 portions in any month. A larger village can use the extra shelves as common space. The reservation calendar is independent of the surplus calendar.

Other jobs leave room for that recipe while the reservation is active. It can also use any unreserved space. Its finished portions and pending batches count toward its allocation. A withdrawal opens that slot again. A new reservation never discards food or diverts a delivery already on the road. If the store is full, the next withdrawals gradually free the reserved space. Outside the selected months the space returns to general use.

For peas, apples, bilberries or hazelnuts, optionally select **Hold fresh crops at the hall**. Choose one ingredient, how many units to hold and a delay of 1–360 minutes. Each fresh delivery keeps its own timer. Routine cottage draws can take any excess immediately. Direct meals at the hall remain available. If the household lacks breakfast for a child and cannot draw bread, it can take what is needed from the hold. Multiple holds on one crop protect the largest applicable amount. Freshness still runs down during the hold. The cook must choose the recipe and meet its requirements as usual.

For the [poor-harvest trial](skill-poor-harvest.md), the pea recipe reserved four storehouse slots from August through October. A separate comparison also held four fresh portions at the hall for 240 minutes. Both options are off for existing recipes. **Save & test** checks the calendar against the other recipes and rehearses the hold and production rules. The normal publish and rollback controls apply.

### Work sites and workshops

Check **Fair weather only at the work site** to exclude rain and snow when starting and completing an exposed shift. Choose a building and check **Use building as an optional workshop** to let a cook make one batch at the usual site before the workshop opens or while it needs major repairs. A usable workshop allows work in any weather. Set **Workshop minutes** from 5 up to the ordinary time and **Maximum batches per shift** from 1 to 4. Each batch spends the full ingredients and one use of any required tool. Space, ingredients and remaining uses can reduce the batch count before work starts. The shift keeps its original location and batch count. If it can no longer finish on those terms, nothing is spent.

Test the [drying shed example](skill-benefits.md) with **Save & test**. The rehearsal supplies inputs and prerequisites, runs work through the normal completion rules and checks the terms of a proposed building. It tries both sites for an optional workshop and leaves the vote and construction to residents. Confirm costs in the preview. Removing or changing the type of a referenced milestone requires updating dependent recipes first.

## Test, publish and restore

**Save & test** rehearses the tree with controlled evidence and a willing guest. It exercises the practice menu for custom routines, evaluates the thresholds in order, and checks that each social activity can be offered, joined and credited. This is a mechanics check. It does not forecast voluntary attendance or run the AI planner. Testing an unchanged published tree requires no draft.

Review the named residents who would gain or lose ranks or milestones. A higher threshold can change eligibility immediately. Enter a reason and choose **Publish skill**. The latest successful change test for your account is valid for 30 minutes. Retest after changing the draft, a conflicting publication, or a change to the reported resident impact. An affected performance, custom practice or skill job already in progress must finish before an incompatible update.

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

Run `node --test admin-skills.test.mjs admin-panel.test.mjs skill-runtime.test.mjs skills.test.mjs skill-ui.test.mjs interests.test.mjs skill-work.test.mjs skill-building.test.mjs`. The integration cases use the same disposable PostgreSQL setup as the rest of the suite.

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
