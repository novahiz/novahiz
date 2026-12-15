---
name: novahiz-port-parity
description: |
  Ports an existing project into another stack or language while proving that
  design, structure and component placement stay identical. Builds a component
  parity matrix, measures both applications side by side, diffs by region and
  returns a scored PASS/DIVERGE verdict per screen. Use when rewriting an
  interface in another framework (Next to Laravel, React to Vue, Blade to React),
  when the user asks for "the same design", "pixel identical", "parity",
  "refonte", "réécriture", "identique au Next", or when auditing a port already
  started. Not to be confused with novahiz-stitch-fidelity, which compares a
  screen to a Stitch mockup, or novahiz-site-rebuild, which rebuilds a site whose
  ownership is proven: this skill compares TWO real applications and requires
  measured proof.
license: Apache-2.0
compatibility: opencode
metadata:
  author: novahiz
  version: "1.1.0"
---

# novahiz-port-parity

Porting is not copying CSS classes. It means reproducing **structure** (position,
order, size, anchoring) and **behaviour**, then proving it by measurement. This
skill provides the protocol. It does not replace judgement: the decision "should
we copy a defect from the reference?" stays human and explicit.

## When to use

- Rewriting an interface into another framework or language.
- Requests for "identical design", "parity with application X", "same as the Next one".
- Resuming a port already started, to establish what is truly aligned.
- Final review before deleting the original application.

## When not to use

- Comparing against a Stitch mockup or a reference image: `novahiz-stitch-fidelity`.
- Rebuilding a site from the web: `novahiz-site-rebuild`.
- A plain visual critique of a single application: `impeccable`.

## The parity contract

Priority order is **enforced**: an interface that looks right but reacts
differently has failed.

1. **Behaviour** — the same interactions produce the same outcome.
2. **Accessibility** — same accessible names, same states, same focus.
3. **Semantics** — same elements and same heading order.
4. **Visual presentation** — same dimensions, positions and tokens.

"Identical" is defined per screen, with a number. Without a number it is an
impression, not a verdict.

## Phase 0 — Name the reference

Write this before any edit:

```text
Reference (does not change) : <app, URL, commit>
Target (changes)            : <app, URL, commit>
Screens in scope            : <list>
Out of scope                : <explicit list>
Data: different / identical / fixture to install
Viewports                   : 390, 768, 1280 (at minimum those in use)
```

Close two traps immediately: both applications must serve the same language
(compare FR to FR), and both must have the same session open. A capture of a login
page compared to a dashboard invalidates every number that follows.

## Phase 1 — Inventory and parity matrix

Produce one matrix row per screen. It is the only real backlog: a component absent
from the matrix does not exist.

| Component | Source (file:line) | Target (file:line) | Critical states | Status |
|---|---|---|---|---|
| Product card | `components/AdminProductCard.tsx:39` | `admin/products/index.blade.php:97` | image, published/draft, hover | to measure |

States matter as much as geometry: empty, loading, error, hover, active, disabled,
focus. An unlisted state is an unmeasured gap.

## Phase 2 — Measurement harness

```text
Source : <start command>   -> port A
Target : <start command>   -> port B
External browser: one tab per application; never two sessions in the same tab
After each edit: rebuild + clear template cache + restart when required
```

On Laravel/Blade: `php artisan view:clear` **and** rebuild assets after adding a
class, otherwise the measurement describes a stale render. On Next: verify the
server serves the current build.

## Phase 3 — Structure measurement

Delegate to `novahiz-structure-parity`: it owns the geometry probe, band bisection
and the placement diagnostic table. Do not duplicate its content here.

## Phase 4 — Captures and region diff

The most expensive lesson: **a global pixel diff proves nothing**. It mixes data
with design and its percentage does not say what to fix.

1. Capture both applications at the same viewport, same language, same session.
2. Split into named regions that map to real components.
3. Measure each region independently, with per-band detail.
4. Handle **data-free** regions first (header, toolbar, panel): those are the only
   places where a pixel difference can only come from design.

```text
Screen    Region                   Delta    Verdict
/admin    header (no data)         0.5 %    PASS
/admin    sidebar (actual frame)  10.9 %    DIVERGE
/admin    content                31.5 %    NOT ACTIONABLE (data)
```

A region dominated by data must be **reclassified**: you do not style it, you
measure it another way (structure, expected content).

## Phase 5 — Interaction parity

A toggle, a tab, a drawer, a modal is validated by a **real action**, then by the
state observed after it. Injecting application state bypasses exactly what the
test must cover.

```text
Real action -> observed state (attribute, display, dimensions) -> compare both sides
```

If the real action fails because of tooling limits (timeout), say so and find a
path that exercises the real handler (keyboard activation, form submission, direct
HTTP request). Validation by injected state is provisional at best and must be
labelled as such.

## Phase 6 — Verdict loop

Every gap follows this cycle, with no shortcut:

```text
1. Measure (numbers before)
2. Change one thing
3. Rebuild + recapture
4. Re-measure the same nodes and the same regions
5. Keep if the delta drops, REVERT and restore if it rises
6. Record: hypothesis, before/after measurement, decision
```

An unmeasured edit is not a correction. An edit that makes things worse must be
reverted, not left "for later".

## Hard rules

- **Never** claim parity from class strings. An identical class inside a different
  container renders differently (parent, order, `flex-1` in a column).
- **Always** compare the **same nodes**: the same structural selector on both
  sides. Comparing a block against the text line it contains invents a fake 28 px
  offset.
- **A content gap is not a design gap**: counters, badges, extra navigation
  entries, localized labels. Name them and ask for the decision: align the target,
  or remove from the reference.
- **Never copy a defect silently**: if the reference overflows its frame, scrolls
  instead of containing, or breaks a state, reproducing it at pixel level is an
  explicit user decision, never a reflex.
- **End with what was not verified.** A verdict without a `NOT VERIFIED` list is
  incomplete.

## Output format

```markdown
## Parity — <screen>
| Component | Source | Target | Measure | Verdict |
|---|---|---|---|---|
| ... | file:line | file:line | 208 px = 208 px | PASS |

Regions: <scored table>
Interactions: <real action + observed state>
Content gaps (decision required): <list>
NOT VERIFIED: <list>
Next step: <one measurable action>
```

## References

- `references/parity-method.md` — thresholds, why the global diff fails, correction log.
- `references/sources.md` — external sources behind the rules.
- `novahiz-structure-parity` — structure and placement measurement.
- `novahiz-converge` — closing the gap between intent and code.
