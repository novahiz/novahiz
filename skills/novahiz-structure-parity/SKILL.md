---
name: novahiz-structure-parity
description: |
  Verifies that a component occupies the same slot in two applications: same
  nodes, same rectangles, same order, same anchoring, same overflow. Provides the
  geometry probe run on both sides, band bisection to localise a vertical offset,
  and a symptom-to-cause diagnostic table. Use when a screen looks right but a
  component is shifted, taller, narrower, below the fold, when a sidebar, header,
  card or detail panel sits in the wrong place, or to prove that structure is
  respected after a port ("bonne place", "mal positionné", "structure", "décalé").
  Not to be confused with novahiz-port-parity, which owns the full parity verdict:
  this skill measures structure and placement, not the final render.
license: Apache-2.0
compatibility: opencode
metadata:
  author: novahiz
  version: "1.1.0"
---

# novahiz-structure-parity

Identical design is not only colours and typography: it is **the slot each
component occupies**. An account block 8 px too high, a card 40 px too narrow, a
panel anchored instead of scrolling — the render "looks the same" and the
structure is wrong. This skill measures structure, not impressions.

## When to use

- A component exists but is not in its slot (shifted, stuck, out of frame).
- A container is narrower or wider than the reference.
- Two renders look alike but one band of pixels differs with no explanation.
- After a port, to prove that structure is respected.

## The principle: same nodes, same measurements

Comparing one component to another component means nothing. Comparing a block to
the text line it contains invents a gap. The rule:

> Identify a node by a **stable structural criterion** (known dimension, role,
> label), then measure the **same criterion** on both sides.

Correct: "the 40×40 element in the sidebar, then its parent" — on both sides.
Wrong: "the largest div at the bottom" on one side, "the text span" on the other.

## The geometry probe

Run in each application, same code, same viewport. Return compact JSON, not a
screenshot.

```js
() => {
  const aside = [...document.querySelectorAll('aside')]
    .find((a) => a.getBoundingClientRect().width > 100)
  if (!aside) return 'no aside'
  const base = aside.getBoundingClientRect()
  const at = (el) => {
    const r = el.getBoundingClientRect()
    return { y: Math.round(r.top - base.top), x: Math.round(r.left - base.left),
             w: Math.round(r.width), h: Math.round(r.height) }
  }
  const cs = getComputedStyle(aside)
  return JSON.stringify({
    frame: { w: Math.round(base.width), h: Math.round(base.height), pad: cs.padding,
             pos: cs.position, overflow: cs.overflowY },
    children: [...aside.children].map((el) => ({ tag: el.tagName, ...at(el) })),
  })
}
```

Useful extensions:

| Need | Add to the probe |
|---|---|
| Node order | `[...parent.children].map(e => e.tagName + ':' + e.textContent.trim().slice(0, 12))` |
| Computed spacing | `getComputedStyle(el).gap`, `.padding`, `.marginTop` |
| Typography | `getComputedStyle(el).fontSize`, `.letterSpacing`, `.lineHeight` |
| Grid | `getComputedStyle(ul).gridTemplateColumns.split(' ').length` |
| Overflow | compare the last child's bottom against the frame bottom |
| Anchoring | `position`, `top`, `transform` on the container |

## Procedure

1. **Fix the frame**: same viewport, same language, same session.
2. **Measure the frame** (zone background): width, height, `padding`, `position`,
   `overflow`. If frames differ, everything downstream differs.
3. **Measure first-level children**, in DOM order. Order is part of structure.
4. **Go one level down** into the component in gap, and only that one.
5. **Compare numbers, not classes.** An identical class inside a different
   container renders differently.
6. **Record the delta**: `y`, `w`, `h`, with sign and unit.

## Locating a vertical gap: band bisection

When a zone is wide and the diff is diffuse, cut it into bands and measure each
one. The peak points at the line to fix.

```js
const bands = []
for (let y = 0; y < H; y += 50) {
  let diff = 0, n = 0
  // compare pixels of the band y..y+49
  bands.push(`${y}:${Math.round((diff / n) * 100)}%`)
}
```

A peak at `800:41%` in a sidebar points at the bottom-column block, not at the
navigation. Without bisection you fix at random — and make it worse.

## The eight families of structural gap

| Family | Measurable symptom | What to check |
|---|---|---|
| Anchoring | Block pinned at bottom on one side, in flow on the other | `position`, `flex`, `margin-top: auto`, `flex-1` |
| Scrolling | Content overflows the frame on one side only | `overflow-y` on the container and `min-h-0` |
| Container width | Cards 271 against 298 | horizontal `padding` of the parent, parent width |
| Paddings | Block 59 against 67 px | `p-2` against `p-3`, computed `padding` |
| Gaps | Cumulative drift downwards | parent `gap`, `space-y`, group margin |
| Node order | Right element, wrong slot | index in `children`, order in the source array |
| Missing entries | One link fewer, one badge more | entry list on both sides |
| Variable content | Delta does not move when styling is fixed | text length, lines, counters, images |

The last three families are **content**: they are settled by a decision, not by a
style fix.

## Verified traps

- **`flex-1` in a column stretches vertically.** Adding `flex-col` without removing
  `flex-1` on the child grows the block and pushes everything else up.
- **`min-h-0` + `overflow-y-auto` on a child** turns a panel scroll into a content
  scroll: anchoring changes, positions change.
- **A capture zone is not a measurement zone.** A frame wider than the element
  includes neighbouring content and inflates the diff.
- **A constant offset is not a size gap.** 4 px everywhere = container margin; a
  growing drift = group or list spacing.
- **Template caches lie.** On a cached template engine, measuring without clearing
  the cache measures the previous state.

## Correction loop

```text
measure -> change ONE property -> rebuild -> recapture -> re-measure the same nodes
   -> if the delta drops: keep and record
   -> if the delta rises: REVERT immediately and record the counter-example
```

A documented counter-example is worth as much as a fix: it removes a hypothesis and
stops a successor from retrying it.

## Output format

```markdown
## Structure — <component>
| Node | Reference (y/x/w/h) | Target (y/x/w/h) | Delta | Verdict |
|---|---|---|---|---|

Frame: <w/h/pad/position/overflow on both sides>
Gap families: <list with family and evidence>
Counter-examples: <edits tried and reverted, with numbers>
NOT VERIFIED: <what could not be measured, and why>
Next step: <one measurement or edit, with numbers>
```

## References

- `references/probe.md` — full probes per component type (sidebar, header, grid
  card, table, off-canvas panel, modal).
- `references/diagnostic.md` — symptom-to-cause table with fixes.
- `novahiz-port-parity` — parity verdict and component matrix.
- `novahiz-stitch-fidelity` — when the reference is an image, not an application.
