# Committed Tree Score Refresh

Build Focus has one compact, tooltip-described refresh icon and a `Tree score`
value. Refresh does not call the optimizer, change allocation plans/edges, alter
goals or budgets, or touch W1/W2 and ascendancy allocations. Save is still explicit;
refreshing does not silently overwrite a saved build. A successful refresh clears
the transient load hint and retires the historical incremental route badge.

## Score Meaning

Older route metadata lacks the original base allocation. Reconstructing that old
incremental score would be unreliable. Tree score instead evaluates all committed
main passives relative to the class start. External attributes and fixed ascendancy
attributes supply context, not direct reward; only their supported interactions
with main passives contribute. The existing whole-route scorer supplies numeric
matching, signed penalties, scope rules and Hulking Form. No scoring units or
optimizer algorithms changed, so the scoring revision remains 1.

Input validation rejects unavailable, disconnected, foreign, locked, reserved or
unsupported allocations. A pending preview or running optimizer blocks refresh;
Main mode is required by the control. The scorer evaluates selected main nodes
only, with duplicates counted once, and never searches for another path.

## Persistence

Optional `allocationScore` metadata contains the score, main point count, current
tree/scoring version and a canonical scoring-context key. That key covers committed
node/edge sets, root, preferences, skill/support/source selections, relevant external
attributes, ascendancy context and weapon reservations. Targets, goal lists, route
budgets and display-only order are not score inputs. Changed context hides the value;
an exact matching context can reuse it without automatic computation.

Storage and JSON transfer preserve finite signed scores and valid historical/future
versions without upgrading them. Legacy builds remain readable. An outdated tree
score gets the existing `Score needs refresh` load notification; a matching score
loads without a misleading warning. Reset/new/delete and later explicit saves
retain their existing semantics. These are change detectors, not security hashes.

## Verification

412 tests across ten targeted suites passed, including independent arithmetic,
ownership/ascendancy, stale-context, busy/preview, storage/backup and app workflows.
An independent fixture checks `(110 * 1.07 - 100) / 5 * 3 = 10.62`, and changing the
external Strength baseline to 200 yields 14.82 without moving a node. Full app tests
compare saved main nodes/edges, weapon sets/attachments, ascendancy IDs, goals and
optimizer settings before and after refresh/save/load, then reject and refresh an
outdated score. TypeScript and production build passed; optimizer worker hash is
unchanged. No browser automation or computer use was performed, as requested.
Logs: `var/tree-score-regressions-20261117.log` and `var/tree-score-build-20261117.log`.

## Discard Preview Follow-Up

An icon-only Discard preview control now shares Apply's existing row. Its action
stops active optimization, clears result/candidate metadata and all pending plan
fields, then clears selection/hover-preview interaction state. A pure helper keeps
committed nodes and edges by reference. It never restores the optimizer's saved
base, which may itself contain uncommitted manual nodes. Goals, priorities, budgets,
weapon/ascendancy allocations and valid committed-tree score remain intact.

The control is available for manual, running, finished, cancelled and zero-point
previews; without pending work it is disabled. Cancel retains its old keep-preview
behavior. Request identity prevents discarded workers' late results from drawing
another preview. Once discarded, committed-tree scoring is available again.

165 tests across six targeted suites and the production build passed. Coverage
includes every preview field, branching committed edges, late worker callbacks,
manual optimizer bases, zero-point previews, retained score, selection cleanup and
save-state comparisons. No browser automation/computer use was performed.
Logs: `var/discard-preview-regressions-20261117.log` and `var/discard-preview-build-20261117.log`.
