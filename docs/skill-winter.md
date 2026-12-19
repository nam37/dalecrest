# Testing winter skill adoption

The experiment uses the full 27 November 1312 village at minute 170391. The starting population is 18 adults and eight children. The village has 62 preserved portions, no peas, no grain or flour, and seven loaves in household larders. Seven residents already meet the rack threshold through earlier whittling. Nobody starts with preservation practice, a rack or a shed.

## Results from 30 local runs

All 18 original adults and eight original children remained in every village through 5 April. No deaths or departures occurred, including in the controls. This comparison cannot establish a survival gain. The new practice attracted volunteers and the rack was widely shared. More drying coincided with lower reserves.

Each row covers five runs through 5 April. Practice, cooks, hungry dawns, low reserve days and ready food are means per run. Sheds and batches are totals across five runs. The last two rows use the reduced outing scenario.

| Setup | Tried preserving | Made a batch | Sheds | Batches | Hungry adult dawns | Low reserve days | Ready food in days |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Current village | — | — | — | — | 7.6 | 0.8 | 2.11 |
| Peas | 15.8 | 0 | 3 | 0 | 7.0 | 0.6 | 2.13 |
| Fish with shed | 15.8 | 8.2 | 3 | 608 | 5.6 | 1.2 | 2.08 |
| Rack alone allowed | 15.0 | 12.6 | 4 | 1,641 | 7.0 | 2.4 | 2.04 |
| Fewer outings, current village | — | — | — | — | 6.8 | 25.2 | 1.63 |
| Fewer outings, rack alone allowed | 16.0 | 13.0 | 5 | 1,311 | 7.2 | 36.8 | 1.41 |

**What happened by 1 March?** In ordinary conditions, 12.2 residents per village returned to preservation practice on another day when the rack was sufficient. All five villages made dried fish, with 975 of 1,021 batches using a different resident’s rack. Requiring a shed delayed first production until 2 January, 26 January and 21 February in the three villages where construction succeeded. No village had peas to process. The spring crop takes 56 days from sowing, so a later harvest test is needed.

**How robust was the difference?** By 5 April, villages requiring the shed averaged two fewer hungry adult dawns than controls. One pair went the other way. Two villages in that group produced no dried fish. In the reduced outing scenario, all five villages allowing the rack alone had more low reserve days than their paired controls. Four child breakfasts were missed in a single stressed village using racks. No other village missed one.

**Follow-up.** Ordinary curing yields more food when a fire and shelf space are available. The [harvest trial](skill-harvest.md) tests a reserve for ordinary cooking, conditional drying based on expiry, firewood and seasonal surplus, and a shed that speeds up work.

## Design

Each comparison starts with a fresh copy of the same snapshot, including household stocks, jobs, plans and memories. Mortality, Happenings, Interests and the piper remain enabled throughout. The local experiment uses the standard action menu, ordinary work completion and civic rules. It never awards skill evidence or gives out materials. The simulated clock runs for 129 days. Day 94 is 1 March 1313 and day 129 is 5 April.

| Setup | Work made possible |
| --- | --- |
| Current village | The live 7E.1 catalog with the piper. Existing cooking and curing remain available in every setup. |
| Peas | Three completed whittling sessions unlock rack making. Six unlock a proposal for a drying shed. Two sessions of the new Food preservation practice unlock a pea recipe requiring both. |
| Fish with shed | The pea setup plus a fish recipe with the same requirements. |
| Rack alone allowed | Both recipes require a rack. The shed can still be proposed and built, but either recipe can run at the hall without it. |

A rack takes one wood bundle, one willow bundle and 30 minutes. It lasts for six batches and can be used by someone else. A shed costs seven bundles and six construction shifts after approval. Each batch takes 30 minutes, costs two items of the same kind and yields two preserved portions. The village’s existing curing job produces four portions from two fish and needs a fire. The drying recipe has lower food yield and no direct fuel charge. It still uses resources for racks and any shed.

### How to replay

Use a full, private simulation snapshot with world, map and actors. The public feed omits resident state. Run from the project root with the saved snapshot kept outside version control. Each command emits one line of cumulative JSON per day. Use seed indices 0 through 4 with each setup.

```sh
node tools/skill-winter.mjs .local/winter-7e2-start.json control 0 normal 129
node tools/skill-winter.mjs .local/winter-7e2-start.json peas 0 normal 129
node tools/skill-winter.mjs .local/winter-7e2-start.json fish 0 normal 129
node tools/skill-winter.mjs .local/winter-7e2-start.json open 0 normal 129
node tools/skill-winter.mjs .local/winter-7e2-start.json control 0 scarce 129
node tools/skill-winter.mjs .local/winter-7e2-start.json open 0 scarce 129
```

The stress test redirects half of selected fishing or hunting outings to a different available action, using a separate random stream. This tests reliance on those outings. It does not halve every catch. The ordinary and stressed conditions use the same starting seeds. Choices can diverge after the first different menu or outcome.

### Reading the results

- **Adoption** counts residents who actually completed practice, returned on a separate day, qualified for a recipe or produced a batch. A shared batch uses a rack made by a different resident. Production goes into common preserved stock. The simulation tracks ingredients but cannot distinguish dried fish from conventionally cured fish in a later meal.
- **Survival** separates death events, departures and retention of the original adults and children. The starting cohort and death events matter because newcomers can mask a loss.
- **Hungry dawns** count individual adults at 85 or more hunger at dawn. Several adults can count on the same day. Missed child breakfasts and cold hearths are tracked separately. A low reserve day has less than one day of ready meals at dawn, including household larders. Raw ingredients are excluded.
- **Choice model** uses the [offline stand-in](../tools/interest.mjs) fitted to historical decisions. The new skill work category has no historical pick rate, so it receives the default relative weight of 0.2. This is not a 20% chance. The stand-in also chooses among offered ballot positions without weighing the case for a particular building. Rehearsals can reveal mechanical obstacles and tradeoffs. They cannot predict how often the live planner will choose the work or approve proposals.
- **Units of comparison** are paired village runs. Each setup shares the same weather calendar. Five variants give a useful range of outcomes for this save, with limited evidence about rare deaths. Repeated days, residents and identical paths across setups are dependent observations.
