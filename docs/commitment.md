# Stage 7H · Commitment

[Personal Agency](personal-agency.md) · [Roadmap](roadmap.md#7h-commitment) · [Saltworks](saltworks.md) · [Trial data](commitment-trials.csv) · [Trial runner](../tools/agency-trials.mjs)

## Six matched trials over 90 village days

The children restored quorum in **61 of 65** completed morning rounds and brought back 590 ballots. Residents kept **90 of 110** dated plans to attend. The biggest remaining obstacle was agreement. Of the 90 motions considered with all three changes, 73 lacked a majority, four lacked quorum, five passed and eight were rejected.

| Cumulative change | Motions reaching quorum | Approved or rejected | Searches on walks | Villages voting on the house | Houses built | Rock seams found | Mines built |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Earlier Personal Agency | 42/176 | 8 | 23 | 5/6 | 0 | 0 | 0 |
| New food rule | 41/164 | 10 | 33 | 4/6 | 0 | 0 | 0 |
| Add Commitment | 49/130 | 10 | 47 | 5/6 | 0 | 0 | 0 |
| Add morning collection | 86/90 | 13 | 40 | 6/6 | 1 | 1 | 0 |

All six villages found brine under every setting. With all changes, time on interests averaged 51.0 minutes per adult per day against 51.4 before. Prolonged hunger episodes fell from ten to one, broken promises rose from 138 to 151 and estimated action token reservations rose 2.7%. There were no simulated budget waits. These are small samples and the villages diverge after choices change.

The comparison uses variants 0–2 on each of two saves, 21 January and 1 July 1313, across four settings. These are the first six complete matched sets, 24 offline runs. Counts of motions include repeat hearings. Each run keeps Personal Agency on and uses recent action frequencies, excludes immigration and deliberate scouting, and preserves the 12% chance per search. The stand-in samples votes independently of earlier opinions and cannot read an argument. This tests the mechanics. It cannot predict live voting behaviour. Further exploratory runs were stopped and excluded from the comparison.

## Giles and the boiling house

On 15 March 1313 Giles Underhill spotted a white crust on the stones above the bilberries. Two days later he told Thomas Pike how boiling the spring water could help the village preserve fish. On 22 March he proposed a boiling house. It would take ten shifts and seven bundles of wood. The motion expired. Giles tried again.

Maud Barrow set time aside on 3 April and reached the hall at seven that evening. Only four adults came. On the morning of 4 April Beatrix and Hob Greenway collected four more ballots, just enough for a quorum. Five adults voted against the house, two voted for it and one abstained.

On 15 April Giles tried a third time. Seven came to the hall on 19 April. The children brought back another nine votes. This time the house won seven votes to five, with four abstentions. It needed nine in favour. The question remained open.

This was the January start with variant 0 and all three changes. The notices, visits and votes came from the simulation log. The offline voter picked independently on each ballot, so the story cannot tell us why anyone voted as they did.

## The morning the children made the difference

In July variant 1, Oswin Holt found brine while foraging on 3 July. Bartholomew Shepherd brought the proposal forward. Seven adults reached the hall on 9 July. The moot needed ten. The next morning Hob Greenway and Walter Barrow collected seven ballots. The house passed with eight in favour, five against and one abstention. The village finished building it that day.

Mélanie Carter found rock salt on 22 July. She told Agnes Reed on 27 July and called for a mine on 31 July. Ten adults turned out on 7 August. Two supported it, two opposed it and six abstained. That was a quorum, so there was no morning collection. Mélanie put the mine forward six more times in the study. Everyone heard about the renewed proposals, but none attracted enough backers for another hearing.

The village still boiled 68 measures of salt and used 20 to cure fish. **Finding rock salt, building a mine and getting useful salt into the larder are three distinct milestones.**

## How a commitment works

**See it, tell someone, check it.** A witness has up to a week to tell one neighbour about the spring or seam before a motion or work is underway. Speaking is optional, even if the village has ample food. A listener can take an interest in the report. A complete walk to the Lower fell within a week of hearing about the spring can confirm it. A personal plan to go elsewhere takes priority. A report never awards a discovery, another search or a vote. Only a witness can propose the house or mine.

**Make a case.** A resident who has taken a side can explain that position to a neighbour who has yet to decide. Each conversation takes ten minutes and requires meeting in person. A resident can try one such conversation per day and make their case to up to two listeners per position on a motion. The same rules cover opponents and supporters. Arguments carry the evidence behind the claim. A revived motion needs new supporters.

**Make a plan.** Someone with a position on eligible business can reserve time for a particular evening or cancel. When it is time to go, the decision can cover the walk to the hall if the same motion still qualifies and health, breakfast and existing obligations allow it. Actual attendance counts as keeping the plan. A missed meeting and a motion that fell off the agenda have different outcomes. A ballot always requires a separate choice. Someone considering the vote can recall their earlier position. A resident who backed a project can recognise a later chance to help build it.

**Follow the person.** The Watching card can explain a planned trip. The resident record shows up to five recent events from an eight-entry history. The decision maker can draw on relevant evidence including a previous motion within a fortnight. The public account omits internal references, private reflections and unused options.

### Food for salt work

Saltworks now asks how long the **current village** can eat from ready food. It uses the same calculation as Village Welfare, including food ready at the hall, shared stores and household larders. Daily need allows for children and cold. Uncooked ingredients, future catches and a hypothetical traveller's pack contribute nothing. The stricter arrival test still governs immigration.

Each existing unit of `minFood` is interpreted as half a village day. The default of 1 therefore means **half a day**. Zero disables the check. The old rule required one shared loaf or preserved portion per adult for each unit. In the January save it counted only four of the eighteen portions required. Welfare measured about 0.26 shared days and 0.21 days in larders. Even the new rule required a little more food that morning. In July the village had 6.33 days ready.

The check governs new salt proposals, deliberate scouting, qualifying searches during walks, prospecting, boiling and digging. Search and production check again on completion. A walk can still be worthwhile if food runs low during the trip. A bilberry picker can still chance on brine, a witness can talk about a find and a carrier can bring a load home. **Admin → Saltworks → Village records** shows the actual reserve, threshold and current backing for salt motions.

### The next morning

1. At the evening moot, freeze the agenda, eligible adults and quorum. Keep the hall votes. A salt motion generally needs a third of adults to back a hearing. Quorum is 40% rounded up. Both have a minimum of three. Reaching the first threshold never grants approval.
2. If turnout is short and at least one child is of messenger age, keep the sitting open. From 8 am or sunrise, whichever is later, up to two children aged 8–13 take turns as messengers. School, family food, illness, unsafe weather and duties can interrupt or prevent a trip.
3. They walk to occupied homes and workplaces in the village. They wait up to eight minutes at a stop. An eligible adult present there can support, oppose or abstain on each outstanding motion. The child carries the question and the adult gives the answer. Each adult has one ballot per motion. A visit, a missing response and an abstention are three different things.
4. Close at noon. Count each motion separately using hall attendance plus new respondents for that motion. An outstanding hall ballot keeps the question open. An ordinary motion needs a majority of all participants, including those who abstained. Housing for a named lodger keeps its usual presumption and majority veto. A withdrawn motion cannot pass its votes to a replacement.
5. If turnout is still short, use the existing evening retry where available. A quorate split cannot trigger collection. A village without children of messenger age uses the ordinary evening procedure.

The moot record separates hall attendance and replies by messenger. An adult's answer uses the existing decision queue without ending their work. A late reply is unusable once the visit ends. Saving and resuming the village preserves the original sitting and any replies already received.

### Activation

Commitment and morning rounds follow **full Personal Agency** with Happenings and Interests enabled. See [activation settings](personal-agency.md#turning-the-feature-on-or-off). An existing village needs no fabricated history or database migration. Turning Personal Agency off closes an outstanding collection on the next tick with the votes already returned. It leaves recorded outcomes intact. The food assessment applies independently whenever salt is enabled.

## Repeating the comparison

Use the [offline runner](../tools/agency-trials.mjs) with a private save. No provider credentials or live writes are needed. Use a fresh filename for each optional event log.

```sh
node tools/agency-trials.mjs save.json 3 90 full 0 ordinary --recent --paced --salt-path --civic-path --stage=food
node tools/agency-trials.mjs save.json 3 90 full 0 ordinary --recent --paced --salt-path --civic-path --stage=commitment
node tools/agency-trials.mjs save.json 3 90 full 0 ordinary --recent --paced --salt-path --civic-path --stage=rounds
node tools/agency-trials.mjs save.json 1 90 full 0 ordinary events.jsonl --recent --paced --salt-path --civic-path --stage=rounds
```

The earlier controls use the simulation at `04f1022` with matching measurement code. On the current engine `--stage=food` keeps the original agency pilot and uses the new food rule. `--stage=commitment` adds follow-through. `--stage=rounds` also lets children collect ballots. Omitting the stage uses the village defaults. The separate voter experiments use `--response=attendance`, `--response=ballots`, `--response=consistent` or `--response=recorded`.

### Reading the data

- One row per village and cumulative checkpoint. Match on season, variant, response and days. Day 30 is included in day 90. Blank milestone days indicate the village had yet to reach them. `prior` uses the earlier full pilot. The other three stages correspond to the commands above.
- `walkSearches` counts qualifying searches during exploration. `houseProposals` counts motions brought forward, including fresh attempts. `houseDecisions` includes every time the question reached a vote, including postponements. `houseDay` and `mineDay` mark completion. Salt quantities are measures. `used` counts delivered salt spent curing fish.
- `intentions` counts plans and `mootPlanners` counts distinct residents who made one. `keptIntentions` counts those who reached the hall for the relevant motion. `appeals` counts completed arguments. `toldFinds` and `verifiedFinds` distinguish reports from listeners confirming a spring on a completed walk.
- `moots` counts sittings with recorded outcomes. `rounds` counts adjournments. `closedRounds` excludes any still open at the checkpoint. `quorumRecovered` counts sittings where at least one motion reached quorum through collection. `rescuedMotions` counts the individual motions. `resolvedAfterRound` counts questions actually agreed, enacted or rejected at noon. `calls` counts adults visited. One contact can produce several ballots.
- `declaredVotes` counts ballots cast by adults who had taken a definite side. `consistentVotes` counts those that matched it. `changedAttendance` and `changedVotes` count changes the alternative offline voter made to its initial choices. They never affect the real village.
- Time measures are minutes per adult per day. Stamina and morale use hourly samples. `longHunger` counts spells of at least two hours at hunger 85 or above. `missedBreakfasts` counts missed child breakfasts. Token measures estimate reservations for action requests under the day/night clock. They exclude reviewer calls, provider latency and refunds. See [measurement details](personal-agency.md#how-to-interpret-the-numbers).
