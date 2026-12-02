# Saved Score Versions

Applied Build Focus route metadata now contains an optional `scoreVersion`:

- `treeVersion`: the loaded graph's game-version label.
- `treeFingerprint`: the existing deterministic optimizer fingerprint of the
  effective visible graph, including explicit travel-attribute selections.
- `scoringVersion`: `currentPassiveScoringVersion`, initially 1.

The existing fingerprint is reused, not recalculated for every render or save.
It catches same-patch stat/topology corrections and ignores extraction timestamps,
machine-specific source paths and icon files. It is a change detector, not a
security hash or a saved-build migration format.

## Loading And Persistence

All three values must match before a saved preference-score badge is restored.
The previous intact-allocation checks still apply. A rejected score hides the
whole applied-route badge, rather than relabeling a weighted route as Shortest.
Build allocations, goals, baselines, travel choices and optimizer settings still
load normally. Loading starts no optimization worker and performs no rescore.
The same compatibility check prevents exposing an in-session score after a tree
change. No new controls or layout changes were added.

Unversioned saves remain readable. Normalization retains finite historical scores
and valid old/future version metadata for storage and JSON backup, without stamping
them as current. Malformed version objects provide no compatibility evidence.
Saving an edited/current build follows existing behavior and replaces historical
applied-route metadata with that build's current state. The save schema remains 1.
Shortest-route metadata is unchanged and needs no preference-scoring revision.

## Revision Policy

Increment `currentPassiveScoringVersion` whenever changes to passive parsing,
normalization units, preference weights, skill/support scope or route-level effect
calculations can change an existing score. Tree-data changes use the fingerprint;
presentation-only changes need no scoring bump. Changing the fingerprint format
also invalidates older scores conservatively. These are preference scores, not
Full DPS or total build-power calculations.

## Checks

Independent compatibility fixtures cover exact matches, patch/fingerprint/revision
changes, missing/malformed provenance, future-version preservation and unchanged
Shortest metadata. App tests cover save/apply/load and same-patch stat corrections;
storage/backup regressions verify metadata is not lost or upgraded during transfer.

Validation passed: 339 tests across nine targeted suites, TypeScript, production
build and graph validation. The worker and CSS build hashes are unchanged.
The Edge smoke check used a 38-point Witch - Lich route, one ascendancy point,
Strength travel assignments and a 100 Strength external baseline. Its 126.82
score restored after refresh with matching provenance. Legacy, different-patch,
different-fingerprint, different-scorer and malformed-provenance copies retained
their build but showed no score badge. No worker started on loading, Reset still
cleared the badge, and desktop/windowed checks had no page or console errors.
Artifacts: `output/playwright/score-version-20261117/`.

## Load Feedback Follow-Up

The same three-second load notification now appends ` - Score needs refresh` when
an explicitly loaded preference score is rejected by version or intact-allocation
checks. It does not warn for Shortest metadata, absent scores or compatible scores.
The restoration's build ID scopes feedback to the selected build, and its existing
one-shot handling prevents later renders or edits from replaying the message.
Nothing new is persisted, no score is recalculated and no controls/styles were added.

The follow-up passed 109 app/workflow regressions and the production build. An Edge
check on a 38-point real-tree allocation verified one existing toast, long-name
wrapping, expiry, repeated loads, no replay on zoom, unchanged Shortest/score-free
messages and subsequent Save feedback. No optimizer workers or console errors
occurred. Artifacts: `output/playwright/score-hint-20261117/`.
