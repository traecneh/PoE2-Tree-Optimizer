# Reviewed Passive Route Interactions

This changes Build Focus only. Shortest, passive point costs, goals, manual
ascendancy selection and fixed weapon branches retain their existing behavior.

## Attributes

Recognizes full unconditional flat and increased/reduced/more/less Attribute,
Strength, Dexterity and Intelligence lines. Percentages are not flat attributes.
Candidate value is the modeled total for base plus candidate minus the modeled
total for the base, under the same allocated ascendancy context. Known fixed
ascendancy attributes and modifiers count once; their constant value is not
re-rewarded, but new percentages can improve those attributes too. Increases add;
more/less factors multiply.
Both candidate ranking and path/bundle gains use the combined route value.
Removal, corridor and junction proposals use current marginal values, but their
final acceptance always uses the whole candidate score.

Totals are continuous heuristic values, not rounded character stats. Optional
flat Base/gear inputs now join the existing allocation before tree multipliers;
the scorer subtracts this same baseline-plus-existing allocation from every
candidate. Baseline values are never a new-node reward. Gear and starting stats
are not inferred: only the explicit inputs are used, with no gear percentages,
inherent bonuses or effects on fixed weapon branches added. Unassigned travel attributes form a separate pool:
all-Attribute modifiers apply, but a Strength-only modifier does not silently
assign every travel node to Strength. Conditional and minion-owned lines remain
unsupported. Allocated Gemling attribute penalties count as raw-attribute
penalties; doubled inherent benefits do not double the raw-attribute preference.
Explicit travel defaults and per-node overrides resolve these values before
scoring; see [Travel Attributes](2026-11-16-travel-attributes.md).

The shared Base/gear inputs affect Build Focus only when Attributes is selected;
Shortest requests omit them. No new controls or changes to points, mandatory
goals, weapon allocation or budgets are introduced. Baseline edits clear stale
attribute-scored candidates and roll back their preview, leaving committed nodes
and any pre-existing manual preview intact. Targets remain advisory and do not
change scores. Candidate metadata records a validated baseline snapshot; mismatched
progress, results and alternatives are rejected at the worker boundary and Apply.

## Hulking Form

Requires allocated node 30115 in the selected, enabled Titan ascendancy, with the
reviewed 50% effect wording. Merely selecting Titan does not activate it. The
optimizer neither allocates nor spends points on an ascendancy. Attribute travel,
notable, keystone, socket, mastery, class-start and ascendancy nodes are excluded.

Only already recognized, single-numeric-value stat lines are scaled. Numeric
conditions, distances, durations, multi-value effects and unsupported lines are
not transformed. Each line is scaled before parsing/aggregation: integer values
truncate toward zero; fractional values use PoB's default one-decimal precision;
percentage regeneration retains two decimals and flat regeneration one. Penalties
scale too. Original node data, viewer tooltips and raw Build Summary text are not
rewritten. Jewel/radius effect modifiers are outside this first version.

## Sources And Checks

Checked 2026-11-16 against the existing isolated PoB source and public source:

- [PoB CalcSetup](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/dev/src/Modules/CalcSetup.lua): normal-node eligibility excludes attribute and ascendancy nodes.
- [PoB ModStore](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/dev/src/Classes/ModStore.lua): per-mod scaling, truncation and precision.
- [PoB Data](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/dev/src/Modules/Data.lua): default and regeneration precision.
- Current project graph: 0.5.5f, Hulking Form 30115, Polymathy 57047,
  Enhanced Effectiveness 58591. Public dev links are moving references.

Independent synthetic regression fixtures pin percentage math, base accounting,
ownership, unassigned travel, signed penalties, rounding, allocation context,
route changes at equal point cost and unchanged Shortest dispatch. Existing
weighted search and full release checks remain required. No Full DPS claims.

## Base/Gear Scoring Check

Independent fixtures now include an equal-cost choice between +5 Strength and
7% increased Strength: without a baseline the flat route wins; with 100 external
Strength the percentage route gains 7 Attributes and wins at the same cost.
At highest priority its score is 4.2, not a reward for the original 100 Strength.
Malformed baselines and mismatched per-candidate snapshots fail validation.

The real-tree Edge check used Polymathy and no existing main allocation. A
38-point candidate had flat tree attributes 167/12/12 and 7% increased Attributes.
With external values 100/50/25 its continuous attribute-gain score was 129.972;
with 200/50/25 it was 134.172. Both matched an independent calculation from raw
Build Summary lines, and the point cost was unchanged. Baseline edits cleared
stale weighted previews; Shortest previews were retained. The compact two-row
editor, save/load of baseline/allocation/stored score, desktop/windowed layout
and console health were checked without adding controls.

Saved-build loading now stages the applied-route metadata until visible-tree
cleanup completes. The badge is restored once per explicit load, only when the
saved allocation, start, visible nodes and edges survive intact. Later edits
cannot replay the restoration. Missing-node/edge and changed-allocation fixtures
keep stale scores hidden; legacy builds without metadata remain badge-free.
No scoring, worker, storage-schema or layout changes were needed.

The saved-score fix passed 302 focused app/workflow/persistence regressions,
typecheck, production build and graph validation. Edge smoke testing saved a
38-point Witch - Lich route with one ascendancy point and preference score
126.82, then restored the same badge after changing class, repeated loads and
a page refresh. Baseline edits, Reset, manual pruning and class changes cleared
the badge, without another optimizer worker on load. Desktop/windowed screenshots
and clean console results are under output/playwright/saved-score-20261116.

Final baseline-scoring release validation passed: 5,919 tests in 213 files,
typecheck, production build, graph validation and the coverage baseline. Existing
coverage remains 3,605/5,451 main-tree stat occurrences; this is not Full DPS or
overall project completion. The initial run exposed only the shortened tooltip
wording; explicit unassigned-type wording was retained and the full run repeated
successfully. Browser artifacts are under output/playwright/baseline-scoring-20261116.
