# Stage 8B.2 · Saltworks

Open **Saltworks** at `/admin/#salt` as an operator. Existing villages start with the feature closed. Deploying the code alone leaves the village unchanged.

[Adoption study](salt-study.md) · [Exploration trials](exploration-study.md) · [Administration](admin-control-panel.md) · [Roadmap](roadmap.md) · [Settings and bounds](../engine/salt-plan.mjs)

## Trying a plan

1. Open **Village records** to check who found each site, the discovery method for the spring, project progress, salt on the road, remaining rock salt and the condition of each trail. The Exploration table covers the current residents’ last seven village days. Its counts include offers and choices, but only completed walks put someone on the list. The separate search totals cover the village’s full history. Earlier saves may lack a breakdown by activity.
2. **Sample plan** loads the study settings with exploration enabled. Edit any section. Numbers are whole units. The server checks ranges and storage constraints. **Save draft** keeps a private version for your operator account.
3. Choose **Test saltworks**. Two private copies of the village run for up to 21 days, one with the current plan and one with your changes. Both enable mortality and exclude immigration. Read the counts and dated decisions together. The trial counts new discoveries and work during the test. Closing stock includes stock already there.
4. Give a reason and publish the exact tested settings within 30 minutes. After an edit, another publication or a relevant change to skills, the catalog, agriculture, buildings or the fair, test again. Publication applies to the current village. Nothing from the trial is copied back.
5. To change course, load earlier settings from **Publication history**, test and publish again. Closing the plan pauses new salt work, construction and fell wear. Carriers can finish deliveries. Recorded discoveries, stock, depletion, voted costs, completed works and established paths persist.

There is no control to appoint a miner, direct a walk, place a building, grant salt or compel a vote. Weights influence which options residents consider alongside their other needs. A weight of 50 does not mean a 50% chance of choosing that job. Only fields labelled as chances govern the outcome of an attempt.

## How the sample works

| Stage | What residents can do | Settings worth watching |
| --- | --- | --- |
| Find the spring | Notice salt while picking bilberries or exploring the Lower fell, or go scouting. | The sample enables all three routes. Each search has a 12% chance. Each person has one search per day across both sites. |
| Boil brine | A witness may bring a boiling house to the moot. After approval, builders contribute 10 shifts and 7 wood. | Each 65-minute attempt costs 1 wood and has an 85% chance of producing up to 2 measures. |
| Find the seam | After 4 measures have been boiled, residents can walk uphill to test the rock. | Each 48-minute search has a 22% chance. A new seam holds 900 measures. Editing this amount cannot replenish an existing deposit. |
| Open the mine | A witness can propose timber supports. A vote and 20 shifts costing 14 wood precede extraction. | An 80-minute dig has an 80% chance of yielding up to 4 measures. Every eighth attempt costs 1 wood for supports, including empty digs. |
| Improve the mine | After 12 measures have been mined, someone with digging experience can propose better picks and carts. | The upgrade costs 9 wood and 12 shifts. It adds up to 2 measures per successful dig. |
| Deliver and preserve | Workers bring yields to the storehouse. Fish curers can use 1 stored measure for 1 extra preserved portion if it fits. | Stock target 48, capacity 80, curing reserve 0. Set the extra portions to zero to suspend this use. Ordinary curing stays available. |

The restrictions on separate outings include daylight, weather, hunger, fatigue, cold and illness. The sample allows starts from 07:00 with time for a return by 19:00, two simultaneous outings and two production attempts per day across both sites. Salt work requiring wood must leave ten wood for other uses. Building uses the village's ordinary civic work choices with up to three builders per project and 70 minutes per shift. Projects keep their agreed labor and timber bills when plans change.

**Ready food.** [Village Welfare](admin-control-panel.md#village-welfare) and Saltworks use the same ready food and daily demand for the current village. The count includes shared meals and household larders and adjusts for children and cold. Future catches, uncooked ingredients and a traveller’s food stay out of this calculation. Each unit of `minFood` means half a village day. The sample requires half a day. Zero disables the check. Saltworks shows the published minimum alongside the current reserve. The check applies to new motions, searches on walks, deliberate outings and production. A forager can still stumble across brine and a carrier can finish a delivery.

With [Commitment](commitment.md), a witness may tell a neighbour why the spring could matter, even while there is too little food to start work. Hearing the news can prompt an interest in exploring. A listener who actually completes a later visit to the Lower fell within the week can confirm an existing spring. The original finder and the number of searches stay the same.

With Happenings and Interests enabled, a resident may spend 40 minutes exploring a place for pleasure. The resident’s memories and available daylight determine the destination before any salt check. On the Lower fell, the outing can reserve a scouting place only if the resident could also start a scouting trip, the required search fits in those 40 minutes and there is time to get home before the cutoff. Turning off scouting or setting its duration above 40 minutes leaves these walks purely recreational. The foraging switch remains independent.

The engine checks the reservation, plan revision, food, daily allowance, actual position and time on site at completion. An interrupted walk earns no interest credit. A completed visit can lift morale and cost stamina even if the search turns up nothing. A neighbour may hear about the trip, but proposing a boiling house still requires firsthand knowledge.

Stock travelling home counts against the target. Only delivered loads can be spent. A lost load leaves the ground depleted. Capacity cannot be set below stored and carried salt combined. At the target, production pauses until stock falls. A reserve as high as the target can leave the salt untouched. To try prospecting without a boiling house, set the boiled milestone to zero. To rely on foragers alone, close separate scouting walks. Setting a chance to zero can deliberately block further progress.

## How the grass wears

The High Road already crosses the river. An unmarked walk connects it to the bilberries, then evidence opens possible walks to the spring and outcrop. Each stretch is independent. Travelling in either direction counts once on reaching the other end. Starting a trip or stopping halfway adds no wear. The hill can add fatigue even before a path forms.

Map and Walk show the grass thinning as crossings accumulate. Unfinished trails lose one crossing of wear each dawn in the sample. At 32 net crossings a fell stretch becomes a permanent path. The village's existing shortcuts use their own threshold of 12 and lose one crossing per dawn. The town settings apply while the plan is open. The fell wear switch can suspend changes on the hill independently.

The sample uses local salt with the existing fish catch. The proposed shad run, seasonal barrels and regional salt sales remain later stages.
