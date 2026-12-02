# Explicit Travel Attributes

Travel assignments are optional build state, not extracted game data. Older
builds stay unassigned. A build-wide default applies to travel nodes without a
per-node override, including future allocations. An explicit Unassigned override
opts one node out of the default; Use default removes that override.

The controls live in the node inspector. Right-click a travel node, or focus it
and press Shift+F10, to inspect/edit it without allocation or pruning. Normal
left-click and Ctrl-click retain their existing behavior. Source nodes are never
mutated: a memoized overlay resolves their names and stat text before the viewer,
search, summary and optimizer consume them. Edges, layout, flags and point costs
are shared unchanged. Assigned travel nodes still do not receive Hulking Form.

Changing choices cancels and rolls back an active optimized preview before the
new context is used. The existing tree fingerprint includes resolved stat text,
so results from a different assignment snapshot are rejected. The Shortest
algorithm and the worker request/result format are unchanged.

Choices are stored in the optional `SavedBuildState.travelAttributes` field and
included in normal build backups. Loading sanitizes overrides against the current
tree and drops unknown/non-travel IDs. New build and Delete clear working choices;
Reset allocation keeps them, just as it keeps other build settings.

Choices can be set manually or [imported explicitly from PoB](2026-11-16-pob-travel-attributes.md),
not inferred from gem requirements or automatic stat balancing. Inherent Life/Mana/Accuracy conversions
and equipment requirements are not added by this feature. The existing continuous
tree-only preference model remains unchanged; type-specific percentages can now
act on explicitly assigned travel values.

Regression coverage includes immutable overlays, inheritance, deliberate
Unassigned overrides, malformed/obsolete state, weighted route selection,
unchanged Shortest cost, snapshot rejection, summary text, save/load/New build,
preview rollback and right-click/keyboard inspection without pruning.
