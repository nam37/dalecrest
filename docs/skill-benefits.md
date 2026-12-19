# Stage 7E.2 · Shared benefits from skills

**Local implementation · 18 December 2026.** The [Skills editor](skills.md) can attach a tool, recipe or workshop proposal to any milestone. These are reusable choices. No example tree is added to the village automatically. See the [30 winter simulations](skill-winter.md) for adoption and food security results.

## Try a drying shed

In **Admin → Skills**, create a tree or edit an existing one. Select each milestone and configure its **Shared benefit**. These are example settings.

| Milestone | Benefit | Settings |
| --- | --- | --- |
| Weave a rack | Tool · Drying rack | At the green, spend 30 minutes, one bundle of wood and one bundle of willow for six uses. |
| Plan a shed | Building proposal · Drying shed | Ask the moot for seven bundles of wood and six shifts. |
| Save the harvest | Recipe · Dried peas | Spend 30 minutes and two portions of peas for two portions of preserved food. Select the rack and shed as requirements. |

The third milestone could belong to a different tree. The recipe becomes available to a trained cook once someone makes the rack and the village finishes the shed. Toolmakers can cut missing willow on a suitable day at the east bank if the village has a willow stand. A recipe can also run without a tool, a workshop or both if configured that way.

The [controlled village test](../skill-building.test.mjs) covers the vote, construction, making the rack, using it, and feeding a third resident. The meal retained its pea origin and relieved 48 points of hunger. Other [work tests](../skill-work.test.mjs) cover contention, interruption, expiry of tool uses, repairs and restarting midway through a job. These tests use directed choices. How often residents will want to do the work remains open.

## What persists

- Tools and workshops use the skill and milestone IDs as their identity. Keep the same milestone when renaming a design. Use a fresh milestone for a distinct building or tool. A tree revision leaves the current tool’s name and remaining uses intact. A motion already raised keeps its original terms.
- A tool or recipe in progress claims inputs against other skill jobs. Stores and tool uses change together at completion. Meals, spoilage and other work can still reduce stock. If the final check fails, the job produces nothing and spends no additional resources. A partially built workshop retains timber already spent.
- There is one shared tool per design and one workshop per proposal. A workshop uses the standard 3.2 × 2.2 footprint and a crew of up to three. Recipes can require a completed workshop in usable condition. A tool can travel with its user.
- Recipe names appear in work records. Output joins the existing prepared or preserved food supply, using its storage and spoilage rules. Food batches retain their ingredient origins. Distinct expiry policies, a permanent link from every meal to a particular maker, and new artwork remain future work.

## Seasonal drying

For the [harvest trial](skill-harvest.md), select the green as the normal work site. Require fair weather there. Mark the shed as optional and set a 20-minute shift for up to two batches inside. Keep the rack requirement. The first cook can work before the village votes on the shed. A working shed lets the cook process more food in less time and keep working in rain and snow.

In **Smart preservation**, keep one unit of peas for meals, use peas within 12 hours of expiry or offer drying when four are available from July through November. For fish, keep two, use a six-hour expiry window, set the firewood threshold to two bundles and use a surplus threshold of ten in the same months. Each recipe uses two ingredients of one kind and produces two preserved portions. These are experimental settings and can be changed independently in the [editor](skills.md).

Peas make a good first trial because their current [shelf life](../engine/commodities.mjs) is three village days. Apples keep for 45 days, so drying apples may offer less immediate benefit. The existing [basket orders](../engine/basketry.mjs) already connect real willow, a named maker, a recipient and a limited number of uses. The [food routines](../engine/fresh-food.mjs) already track freshness.

## Other possible unlocks

| Skill | What a resident could do | Shared benefit | Cost or limit |
| --- | --- | --- | --- |
| Fishing and basketry | Weave and tend a fish trap | Another way to land fresh fish | Willow, repair time, finite catch and river rules |
| Woodworking | Make a handcart that another worker can borrow | Fewer trips to deliver bulky supplies | Timber, wear and one user at a time |
| Orchard care | Graft a second variety | A later harvest, spreading the work and spoilage risk | Saplings, pruning time and a delay before fruit |
| Pipe playing | Organise a regular dance or offer lessons | More company and a skill that can survive the piper | Voluntary attendance, time and stamina |

## How to decide whether to keep it

Compare the same starting village and decision streams through the pea harvest and the first lean weeks, with no rack, an exposed rack and a shed. Count fresh food lost, dried portions actually eaten by other households, hungry dawns, missed breakfasts, cold hearths, neglected promises and housing delays. Include an empty harvest, a departing maker, concurrent batches, a rejected shed and a save midway through drying. Check whether food gained justifies the work and timber before widening the feature.
