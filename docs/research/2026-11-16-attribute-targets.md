# Optional Tree Attribute Targets

Attribute targets are advisory build settings, independent of routing preferences.
The Build goals panel has a collapsed, two-row STR/DEX/INT editor: Target and
Base/gear. Targets are optional positive whole-number minimums. Blank disables a field. Shortfalls remain
visible when the editor is collapsed; Totals exposes modeled current/target
values. Scope and modeling limits live in the adjacent tooltip and header help.

The check follows the current main allocation or pending preview, including
optimized candidates as they are cycled. It includes selected, allocated
ascendancy effects and checks main-plus-W1 and main-plus-W2 independently when
either weapon tree exists. Shared nodes and ascendancy nodes are deduplicated.
Target changes do not cancel workers, discard previews, change ranking or block
Apply. Warnings are visible for both Shortest and Build Focus.

Totals use the existing resolved travel choices and reviewed attribute parser:
flat values add, increased/reduced values combine additively, and more/less values
multiply. Allocated Hulking Form applies only to reviewed eligible small effects,
not attribute travel nodes. Final contributions are rounded down before comparing
with whole-point targets. Unassigned travel is tracked separately and never guessed
into a typed total. Conditional, minion-owned, inherent-benefit and unsupported
conversion wording is not modeled.

With Base/gear blank, these are supported passive-tree contributions. Optional
Base/gear inputs supply flat class-plus-gear values before tree modifiers, excluding
tree gains. They are shared across W1/W2 and added before tree increased/reduced
and more/less modifiers, with rounding only at the end. They are not character-sheet
totals. No class stats, equipment, weapon-specific gear or gear percentage modifiers
are inferred or imported from PoB. The UI calls combined totals estimates, NOT full
character attributes or proof that gear/gem requirements are met.
Negative flat tree penalties remain signed. Existing raw Build Summary
wording and the continuous preference score are not replaced by this check.

The optional SavedBuildState.attributeTargets and attributeBaseline fields are
normalized on save/load and backup import. Legacy builds remain disabled, with
no baseline. New/Delete clear both; Reset allocation, class changes and PoB imports
retain them. Targets stay outside optimizer settings, worker messages, validation
fingerprints and route costs. Base/gear remains separate saved state, but is now
also passed to Build Focus when Attributes is selected; see
[route interactions](2026-11-16-passive-route-interactions.md).

Base/gear edits now cancel an active attribute-scored search and roll back its
optimized preview. Committed allocation, goals and prior manual previews are
preserved. Shortest previews, non-attribute searches and target-only edits remain
unaffected. The existing two-row editor is unchanged; the tooltip explains the
scoring link. Neither gear percentage modifiers nor weapon-specific gear is inferred.

Tests cover arithmetic, rounding, explicit/unassigned travel, duplicate nodes,
ascendancy selection, Hulking Form, weapon-set separation, manual and optimized
previews, advisory-only Apply behavior, persistence and legacy backups.

Validation: 384 focused regression tests, production build/typecheck and graph
validation passed. A real-tree Edge smoke check verified target editing without
discarding candidates, route cycling, advisory Apply, separate W1/W2 checks,
save/load, Reset retaining targets, and clearing all warnings. Screenshots at
1440, 1100 and 760 pixels were checked without overflow or overlapping inputs.
No runtime/console errors were observed during that flow. The optimizer worker
bundle hash is unchanged from before this feature.

Follow-up base/gear regression fixtures cover combining flat sources before
percentages, rounding once, signed tree penalties, per-weapon multipliers,
Hulking Form exclusions, unassigned travel, malformed/legacy state, advisory
preview editing, unchanged raw Build Summary and saved-build round trips.

Base/gear validation: 393 focused regression tests, production build/typecheck
and graph validation passed. The Edge smoke check independently calculated a
Polymathy route: tree flat values 167/12/12 plus baseline 100/50/25, with 7%
increased Attributes, produce floored estimates 285/66/39. Baseline edits did not
change its 38-point route or raw Build Summary. Save/load and Reset passed.
The two-row editor was visually checked at 1440, 1100 and 360 pixels without
overlapping inputs or horizontal overflow. No runtime/console errors were seen.
