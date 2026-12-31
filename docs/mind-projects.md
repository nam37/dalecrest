# Mind Rebuild · Making something for a reason

[Roadmap](roadmap.md#7i-mind-rebuild) · [Resident histories](mind-characters.md) · [Projects](../engine/craft-projects.mjs) · [Tests](../craft-projects.test.mjs)

On 25 January 1313 Agnes owned mittens from Martin, wanted to thank him and had four sittings of her own knitting behind her. She might finish her pair for Martin, make a gift for someone else, keep them or put the work aside. Her history leaves that choice open.

## Three decisions

1. **What to make.** At an existing [goal review](../goal-reviews.mjs), a resident who likes or has tried stitching or whittling can choose a particular item. An introduction or unfinished piece also qualifies. The resident can work for pleasure or choose a neighbour, including someone outside their closest friendships. An unchanged personal aim can supply context. The resident supplies the private purpose. Passing leaves both the work and the intention as they were.
2. **When to do it.** The [action menu](../engine/pastimes.mjs) can offer a real 45-minute sitting alongside other choices. Existing work keeps its original item and progress. Starting a plan adds no stitches. An illness, a hungry child or the moot can interrupt a sitting. A paused piece waits. Letting go of a plan releases unfinished work for ordinary use. A return to the fell can coexist with a piece on the needles.
3. **What becomes of it.** The finished object gets an identity and stays with the maker. A piece made for oneself creates no gift offer. A gift needs a separate decision and a meeting with the intended recipient. If the visit fails the maker can try again. After five days the opportunity lapses and the object stays. The next review can reopen the offer, choose a different recipient or keep the piece. No one gets credit for giving something until it actually changes hands.

Only a resident who has just worked on their chosen piece can return sooner than the usual 150 minutes or sit a third time. The break starts at 45 minutes. Add 30 minutes after a second sitting, 30 if the work would run beyond sunset and 15 without evidence of a preference for that craft. The resident must have free time, adequate stamina and morale, no pressing need or outstanding accepted promise, and enough time to get home and finish by 21:30. Every sitting needs a new choice. Three is the daily limit. The ordinary limits still apply to other activities.

## Evidence and privacy

The latest project and up to eight earlier versions live alongside the resident's walking plans in private storage. The [goal history](../knowledge.mjs) links each version to its source review and any chosen goal version. The action record identifies the project and step. The engine checks current work, the chosen person's identity, the original aim and the selected piece again. A revised aim or a different resident with the same name cannot silently inherit a gift.

A resident sees their purpose when the corresponding choice is available. The public feed and resident Data tab omit the plan. The ordinary account of work, a missed meeting or a gift can be public. No extra model worker or calls are needed. A longer prompt still consumes tokens within the existing caps.

## Checks

A controlled rehearsal used the January save with an explicit test choice and two quiet opportunities. Agnes completed the last two sittings, then delivered the new pair to Martin in a separate action. The original pair remained hers. On another copy the preceding engine read the saved five-sitting project and advanced two minutes without altering it. A rehearsal with the switch off also gave identical events and state across the current engine, the preceding release and the rollback tag.

The [unit tests](../craft-projects.test.mjs) exercise a household interruption at four of six, a reload, changed recipients, an absent recipient, a decision to keep the piece, a whistle for oneself, the third sitting and a separate visit to the fell. The [PostgreSQL test](../craft-projects-db.test.mjs) covers the real review transaction, action reservation and trace, replay, expiry of the old offer after revision, a restart and switch-off. It uses offline replies.

## Matched trials

The [offline trial](../tools/mind-project-trial.mjs) holds population fixed and uses the recorded category rates in [agency-policy.json](../tools/agency-policy.json). Separate seeded draws pick among legal review choices every three days. The stand-in cannot read intentions. The trial can uncover broken paths, duplicate gifts and changes to welfare. It cannot establish what a resident would choose on the live site.

```sh
node tools/mind-project-trial.mjs path/to/save.json quiet 365 977 --raw
node tools/mind-project-trial.mjs path/to/save.json projects 365 977 --raw
```

Each run starts on 25 January with 18 adults and eight children. The quiet run also takes a copy in memory on 1 July for a fresh 30-day pair with the same summer stores, population and weather. The first 30 days of each year provide the winter pair. Results include all residents, even those never offered a project.

| Measure | Winter, histories | Winter, projects | Summer, histories | Summer, projects | Year, histories | Year, projects |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Minimum ready food in days | 21.93 | 21.93 | 20.25 | 20.26 | 17.18 | 17.91 |
| Minimum wood across cottages and common pile | 97 | 104 | 75 | 75 | 67 | 71 |
| Missed breakfasts | 0 | 0 | 0 | 0 | 0 | 0 |
| Cold homes at dawn | 0 | 0 | 0 | 0 | 0 | 0 |
| Adult-minutes at hunger 80 or above | 0 | 0 | 0 | 0 | 149 | 550 |
| Broken promises | 5 | 2 | 1 | 0 | 11 | 13 |
| Active interest minutes per adult per day | 40.4 | 42.0 | 40.4 | 40.3 | 42.3 | 41.8 |
| Rest minutes per adult per day | 1,004.1 | 1,021.6 | 994.2 | 1,000.9 | 998.9 | 1,002.1 |
| Daily mean stamina | 88.32 | 89.04 | 90.70 | 91.12 | 90.18 | 90.11 |
| Daily mean morale | 67.20 | 67.04 | 68.01 | 68.01 | 67.69 | 67.74 |

The first project year included 17,303 opportunities on menus and 931 chosen actions, including delivery attempts. All 18 adults had at least one opportunity. The stand-in finished 145 pieces, worked across days on 95 and delivered 97. It chose 28 third sittings. It started 397 projects, paused 175 times, resumed 160 times and let go 275 times. These choices came from the offline stand-in. Some projects were released before the first sitting. A resident could also release an intended gift after finishing the piece.

The winter comparison offered project actions to eight residents. The other ten received no such action on a menu in that window. There were seven finished pieces and four deliveries. In summer eight residents saw an action, three pieces were finished and two were delivered. The ordinary review and action budgets on live are unchanged.

### Interpreting hunger

An early warning is one adult at or above 80 for one village minute. A walk to the hall and the time spent eating can count toward this figure because relief is applied at the end of the meal. [Village Welfare](../engine/own-time.mjs) separately counts spells of at least 120 consecutive minutes at 85 or above. The [dawn check](../engine/nutrition.mjs) samples the meter at breakfast. The trial prints these measures separately. A shortage in the stores is a different question.

The [offline choice model](../tools/interest.mjs) uses the same hunger category from 50 onward. Actual menus still depend on need. In a small check against post-refund live choices through 28 January at 18:28, residents ate on 23 of 27 fresh decisions with food offered and a reading of at least 50. Seventeen menus had no historical matter that would need reconstructing. On those exact options the stand-in assigned 8.87 expected meals and the live residents chose 13. No reading in that live decision sample exceeded 57. Do not extrapolate the sample to a whole year.

### Hunger replay and sensitivity checks

The initial result covers 9,460,800 adult-minutes in each year. Five adults crossed 80 in the project run. The largest spell began at 05:29 on 20 March. Henry's stand-in was offered food at 71, 76, 81, 84, 87 and 89 and chose rest or an inspection. It chose food at 92. Henry accounted for 267 minutes at 80 or more, including 166 at 85 or more. Maud accounted for 228 minutes in two spells, one including a baking shift. The remaining 55 minutes were split among Hugh, Agnes and Robin. None of those six spells coincided with project work. Food remained on the menu.

The replay reproduced every original comparison measure including the individual resident totals. Two more pairs used separate choice seeds and mixed the review draws to reduce correlation between adjacent review windows. These are sensitivity checks. They do not establish a project effect.

| Choice seed | Minutes at 80+, histories | Minutes at 80+, projects | Minutes at 85+, histories | Minutes at 85+, projects |
| --- | ---: | ---: | ---: | ---: |
| 977, original draw | 149 | 550 | 0 | 230 |
| 1108 | 1,036 | 957 | 291 | 107 |
| 1239 | 779 | 292 | 240 | 0 |
| Three years | 1,964 | 1,799 | 531 | 337 |

There were 23 spells at 80 or above with histories alone and 30 with projects. The spells totalled less time with projects. Each set included one spell meeting the two-hour welfare threshold. All 114 sampled choices immediately before or during the 53 spells offered a meal. No project appeared in the five previous fresh choices of any affected resident. This points to a limitation of the offline meal choices. It does not rule out indirect effects through village work.

No child missed breakfast and no home was cold at dawn in either set. The lowest ready food readings were 16.25 days with histories and 17.22 with projects. Broken promises totalled 44 and 41. The common woodpile was briefly empty in two project years, for 1,050 and 1,274 minutes respectively, while cottage piles still held wood. None of the three comparison years had an empty shared pile. Check common fuel and cold homes separately when looking at live welfare.

Across the three project years the stand-in finished 626 pieces and delivered 426. Mean active interest time changed from 41.8 to 42.8 minutes per adult per day. This change chiefly gives residents a say in what they make, who it is for and what happens next.

To repeat the two sensitivity pairs, use the same commands with seeds 1108 and 1239, replacing `--raw` with `--no-summer`.

The paired years tested the project design before a final menu correction. A controlled test showed that an urgent need could stop a gift trip one minute after it began. The offer now waits until the same care check would allow the trip to continue. The regression test covers hunger at 70, 80, 85 and 92. This correction leaves the ordinary meal rules intact.

## Operations

Set `VILLAGE_MIND_REBUILD=projects` on this release to enable the option for everyone with a validated sheet. Full Personal Agency, Interests and Happenings must be running. The reviewer can offer handwork as each resident's review naturally falls due. Keep the ordinary time settings and budgets. A review that starts a project creates no public success event.

For a quick rollback set `VILLAGE_MIND_REBUILD=quiet` and recreate just the application. That keeps histories and skips new projects. Unfinished directed work stays protected. A disabled project cannot deliver its gift. Setting the switch to `0` also stops the other Mind Rebuild choices. Either setting preserves village time and history. Return to `projects` to resume eligible work. For a code rollback follow the [recovery plan](roadmap.md#reversing-a-pilot). Earlier releases lack the project filters on the Data tab. Keep those filters and the work protections in any compatible rollback build.
