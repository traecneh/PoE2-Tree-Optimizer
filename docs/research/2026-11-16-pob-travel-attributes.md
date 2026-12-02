# PoB Travel Attribute Import

PoB's [PassiveSpec Save/Load implementation](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/dev/src/Classes/PassiveSpec.lua)
stores choices inside the active tree spec as
`Overrides > AttributeOverride`, with comma-separated `strNodes`, `dexNodes`
and `intNodes` attributes. This was checked against the current upstream source
and the existing isolated installed-PoB source on November 16, 2026. The frozen
Warbringer corpus export also contains this format.

The existing import now reads these explicit choices as per-node overrides.
It does not infer a build-wide default, assign unspecified travel nodes, select
extra goals, allocate extra main passives or alter point costs. Only eligible
travel nodes in the current graph are accepted. Weapon-set and saved unallocated
choices are retained because PoB serializes overrides separately from allocation.
Stale IDs, non-travel IDs and malformed ID tokens are ignored. If duplicate or
conflicting records are present, the order matches PoB: Strength, Dexterity,
Intelligence within each record, then subsequent records.

Import merges into current travel settings: explicit imported nodes take
precedence, while the build-wide default and unrelated individual overrides
(including explicit Unassigned choices) remain unchanged. Missing or empty
override lists leave settings untouched. Invalid build codes do not change
assignments. No choices are copied from inactive tree specs. The browser parser
and existing offline fallback both handle the same fixture.

The collapsed Import details includes the accepted Strength/Dexterity/Intelligence
counts. The PoB field tooltip explains merge behavior. Resolved descriptions,
search, Build Summary and Build Focus scoring use the existing immutable overlay;
the existing saved-build and backup field persists imported choices. No worker,
Shortest algorithm, allocation-cost or storage-format changes are required.

Regression checks cover the frozen mixed-spec fixture, missing/empty lists,
invalid references, duplicate/conflicting choices, merge precedence, failed
imports, W1/W2 ownership, optimization/apply, and saved-build round trips.

Validation: 344 focused regression tests, production build/typecheck and graph
validation passed. The Edge browser smoke test imported the frozen Warbringer
corpus build and independently matched 34 explicit choices (14 Strength,
9 Dexterity, 11 Intelligence), preserved its manual default, optimized/applied
the route and saved/reloaded the choices. Desktop/windowed screenshots were
checked; no runtime or console errors were observed during the smoke flow.
