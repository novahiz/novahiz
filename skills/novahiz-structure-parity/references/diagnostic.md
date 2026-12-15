# Diagnostic — symptom to cause

Built from gaps actually measured during interface ports. Each row gives a
**scored** symptom, the probable cause, the check, and the fix.

| Measured symptom | Probable cause | Check | Fix |
|---|---|---|---|
| Constant 4–8 px offset across a column | Navigation container margin | `margin-top` of the wrapper on both sides | Align the margin (`mt-3` → `mt-4`) |
| Offset that grows downwards (4, 10, 14 px) | Group spacing plus list gap | parent `gap`/`space-y`, group margin | Align both (`space-y-6` → `gap-1` + `mb-4`) |
| Block 8 px shorter | Block padding | computed `padding` | `p-2` → `p-3` |
| Block 40 px narrower, button stuck to the right | Sibling button inside a row `flex` | container `flex-direction` | Stack the rows (`flex-col items-stretch`) without `flex-1` |
| Entire bottom of the column jumps up 100 px after switching to column | `flex-1` kept in column direction | child `flex` | Remove `flex-1`, let natural height apply |
| Last row extends past the frame bottom | Reference scrolls, target contains | `overflow-y` plus presence of `min-h-0` | Explicit decision: reproduce the scroll or keep containment |
| Cards 27 px narrower | Horizontal padding of `main` | `padding` of `main`, `x` of sections | Align the main container padding |
| Cards 40 px shorter with a missing image | Image block absent or wrong height | height of the card's first child | Port the image block (`h-44 sm:h-52`) and its fallback |
| One inner block 16 px taller than expected | Margin carried by the child instead of the container | child margin (`mt-4` on the button) | Move the margin to the container (`form`) |
| Zone "looks the same" but shows 20 % diff | Capture zone wider than the element | measured frame vs assumed frame | Measure on the actual frame |
| High diff that does not drop despite style fixes | Different content (counters, badges, entries, long text) | compare labels and lists | Content decision, not style |
| One element 20 px lower on one side | Text line wrapping to two lines | number of text lines | Content, or `line-clamp` |

## The counter-example to remember

Three successive hypotheses can all be wrong while the zone stays at 20 %: vertical
positioning, then logo asset, then a button width — each tested and measured, each
with no effect. The real cause was a **flow** difference (panel that scrolls vs
panel that contains) and a **content** difference (label, badge, missing entry).

Practical consequence: before editing, measure the **frame** and the **flow**.
Inner styling comes after.

## Recommended check order

1. Frame: dimensions, padding, `position`, `overflow`.
2. Flow: `flex-direction`, `flex`, `min-h-0`, anchoring (`margin-top: auto`).
3. First-level child dimensions.
4. Spacing: `gap`, `space-y`, group margins.
5. Child order and count.
6. Typography: size, line height, letter spacing.
7. Content: labels, counters, images.

Stop at the first level that diverges: fixing styling while the flow is wrong only
moves the gap around.
