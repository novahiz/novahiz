# Sources consulted

Consulted on 2026-12-14 to ground the parity rules. Each source is cited with what
it contributed, not as general endorsement.

| Source | Contribution retained |
|---|---|
| Frontend Framework Migration Readiness Checklist (vibgrate.com) | Component-to-replacement parity matrix as the real backlog; visual regression baseline taken **before** any change; incremental strategy over big bang. |
| Marionette — "Migrate from another UI framework" (marionettejs.com) | Separate architecture review from behaviour review; record decisions, exact evidence and open failures at each checkpoint; a green suite does not prove replacement. |
| "Design System Across Multiple Frameworks That Scales" (uxmagic.ai) | Parity priority order: behaviour, accessibility, semantics, visual presentation. "Pixel similarity can hide meaningful fragmentation." |
| "How to Migrate a Production Frontend Without Losing What Users Actually Rely On" (dev.to) | Naive pixel diff produces enormous noise; compare **region by region** (sidebar, nav, table header) with a per-region report. Parity is also interactive: same click, same resulting state. |
| "How to Verify UI Parity After a Major Legacy-to-React Migration" (replay.build) | DOM structural parity, state parity, functional parity; per-component visual tolerance; explicit critique of "pixel perfect" in favour of visual integrity. |
| Thoughtworks — "Farewell, AngularJS" | Explicit choice between incremental migration and rewrite; the decision depends on code size and user expectations, not aesthetics. |

## Rejected

- Pixel-perfect as an objective: sources agree it is unreachable in responsive
  design and hides more serious gaps (states, accessibility).
- Global diff as proof: rejected by the dev.to source and confirmed by measurement
  (23.9 % global against 0.5 % on a data-free zone).
- Big-bang rewrite as a method: acceptable only as an explicit product decision,
  never as an implicit default.

## Limits of this research

These are engineering articles and published checklists, not standards. They
converge on the method (regions, matrix, states, interactions), which is enough for
a measurement protocol. None provides a universal threshold: the thresholds in
`parity-method.md` are internal readings, to be adjusted per project.
