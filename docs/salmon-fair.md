# Stage 8B.1 · The Dalecrest Salmon Fair

The [Salmon Festival](design.md#the-dalecrest-salmon-festival) still takes place on the first Sunday after November 12. Dancing, music, carvings for the green and reed garlands continue independently. The optional fair adds a stall, visitors and useful crafts. The regular peddler continues on the ordinary calendar. The [adoption study](fair-study.md) uses the sample fair with its opening switch on.

## Operating the fair

1. Sign in as an operator and choose **Salmon Fair** at `/admin/#fair`. The initial plan is closed. The ordinary festival and village happenings must also be active for the fair to run.
2. Review **Village records**. It shows recent results, the current stall and visitors, resident experience, remaining goods and the room available for each payment type. **Reload village** refreshes those records and reloads the published plan.
3. Select **Open the Salmon Fair**, then edit **Fair rules**, individual crafts and visitors. Add crafts, grades, merchants and offers from the editor. No code change or restart is needed for new combinations of supported materials and benefits.
4. **Save draft** stores the operator’s own copy. **Test fair** runs the published plan and the editor contents in separate copies of the same snapshot. The rehearsal schedules a fresh festival two weeks ahead on the current village clock, enables the festival and mortality and closes immigration. It keeps local weather, daily routines, stocks and seasonal fishing rules. A summer rehearsal tests participation and transactions but has no November salmon run. The rehearsal is illustrative and does not predict a specific November.
5. Review the two sets of totals, draft events and settings changes. Enter a reason to publish within 30 minutes. The server rejects a different draft or operator, a stale publication or changes to the skill, food, building or farming revisions since testing. A saved draft has a separate version to prevent overwrites between tabs.
6. Use **Load previous settings** in publication history to review, test and restore an earlier plan. History covers the last twelve releases. Reverting changes future rules. Completed trades, learned skills, installed equipment and finished goods persist.

When a fair opens it takes a copy of that year's terms. A publication during an existing fair applies to the next one. Closing the master switch pauses the current fair immediately, including unfinished actions. Reopening during that festival resumes its original terms while the calendar allows. An operator can enable a first fair during the planning window. If voting is required, the residents still need time to secure an agreement.

Remove a recipe only after work under the current terms has finished, all its stock has cleared and its offers have been removed. Closing new production keeps the recipe available for selling remaining stock.

## Rules and records

- **Communal authority.** The sample requires a fresh moot vote every year. Any eligible adult may raise a motion during the planning fortnight. The ordinary endorsement, attendance and ballot rules apply. Approval permits the sale of crafted goods on the green. It provides no materials, buyers or labour. Closing the voting requirement lets residents trade without that motion. No option sells the village's food.
- **Preparation.** The sample opens craft work ten days before the gathering, from 10 am to 7 pm until the festival starts. The minimum food setting checks shared bread plus preserved portions per adult. It measures current stock. Winter forecasts use different rules. Work also respects individual needs, health, distance, deadlines, available materials and each recipe's stock floor. A maker who needs willow can choose to gather it on the east bank in daylight and suitable weather.
- **Crafts.** Up to twelve named crafts can each use a material from wood, willow, linen, yarn, wax, fleece and clay. Costs, reserves, minutes, annual and on-hand limits, per-maker limits, local weights, preferred trade and pastime, optional published skill milestone and up to eight grades are editable. Preferences change appeal. A required milestone gates production. The village can also choose to put equipment to use. New kinds of effects or underlying resources require engine support.
- **Grades.** Only completing a piece advances that maker’s lifetime count for its craft ID. A grade starts on the specified piece, beginning at one. Names and price bonuses travel with each finished piece. The sample uses Plain from piece 1, Fine from piece 2 and Masterwork from piece 5. Production is capped at three pieces per resident per craft per year, so mastery requires returning to the craft in another year. Finished festival decorations do not award trade goods or count toward these grades.
- **Visitors.** Up to twelve visitors can have individual attendance chances, names, cargo types and quantities, and offers with their own demand, payment and minimum grade. The shared map seed, year and visitor name determine attendance without consuming the village's random stream. A season with at least one sale raises village reputation, and no sales lower it. Reputation adds percentage points up to a configured cap. Zero chance or a disabled visitor always prevents arrival.
- **Trade.** The stall operates during the existing festival from 2 to 8 pm. A resident can trade a fellow villager’s work. Each completed exchange consumes one numbered piece and transfers the full base price plus the piece's grade bonus from visitor cargo to village stores. Supported payments are barley, flour, wood, linen and leather. Capacity, visitor stock, demand, grade and permissions are checked before completion. A buyer can leave without finding a match. The village keeps unsold stock for later years. Close production on a craft to stop new work while allowing its remaining stock to sell.
- **What the simulation represents.** Visitors have individual offers and finite packs. They are seasonal visitors, with no simulation of their home villages, bargaining or travel economy. The local decision weights affect private trials and local play. A live resident using the decision service may choose differently.

## Sample goods

| Craft | Work | Materials | Village use |
| --- | ---: | --- | --- |
| Carved salmon | 42 min | 1 wood | Trade only |
| Willow salmon trap | 54 min | 1 willow | Keep one per salmon run for up to two extra portions on a successful net haul |
| Oak cask | 65 min | 2 wood | Keep up to three in total, each adding six preserved-food spaces |

Each craft has six slots and a six-piece annual maximum. Both wooden goods leave at least ten bundles of wood. The trap respects the fishing failure check, the existing daily net limit and room for the catch. A cask adds capacity without filling it. Keeping a piece removes it from trade.

| Visitor | Base chance | Cargo | Offers at plain grade |
| --- | ---: | --- | --- |
| Alice of Pendle | 85% | 36 barley | Up to 3 carvings at 4 each and 3 casks at 7 each |
| John of Marlow Cross | 80% | 24 flour | Up to 3 traps at 5 each and 2 carvings at 3 each |
| Edith of the Lower Ford | 70% | 32 barley | Up to 2 casks at 8 each and 2 traps at 6 each |

The three names and prices are sample game settings. The player sees the stall and visitors on the green, the disposition of the goods on the festival panel and the maker's latest grade on the resident record. Each completed action also leaves a memory and village event.
