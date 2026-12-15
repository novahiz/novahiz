# Parity method — details

## Why the global diff fails

A whole-page pixel diff produces an unusable percentage:

- it adds up zones that contain **data** (counters, prices, dates, names) with
  zones that contain none;
- it does not say **where** the gap is;
- it cannot distinguish "same design, different data" from "different design";
- it is highly sensitive to anti-aliasing, images and text density.

Measured on a real admin-interface port: 23.9 % of pixels differed globally, while
the data-free zone (header) sat at 0.5 % and a fully rendered panel at 0.4 %. The
global figure described no defect at all.

## What to measure instead

1. **Named regions** aligned with real components (header, sidebar, tab bar, detail
   panel, grid).
2. **Data-free zones first**: there, a pixel difference can only come from design.
   This is the only genuinely conclusive style measurement.
3. **50 px bands** inside a wide region, to locate the peak.
4. **Geometry probes** on the same nodes of both sides, replacing pixels with
   numbers when the region is dominated by data.

## Reading thresholds

| Region delta | Reading |
|---|---|
| < 1 % | identical to the eye; counts as design proof |
| 1 – 5 % | residual to explain (text, icon, 1 px offset) |
| 5 – 15 % | likely structural gap: measure the nodes |
| > 15 % | either a large offset or different data: reclassify |

These thresholds decide **what to do next**, not whether to declare success.

## Component matrix

A component enters the matrix with:

```text
name · source file:line · target file:line · states · measure · verdict
```

Without states the matrix lies: a product card has an image state, a no-image
state, a published state, a draft state, a hover state. Each one is measured.

## Correction cycle and log

Every iteration records four lines:

```text
Hypothesis : <what is believed to be the cause>
Edit       : <one property, file:line>
Measure    : <before> -> <after> on <node or region>
Decision   : kept | reverted (restored)
```

The log is what prevents retrying an already eliminated hypothesis. A counter-
example ("tried, worse, reverted") is first-class information.

## Interactions

Interaction parity is verified by a real action: click, keyboard, form submission.
Then observe the state **after** the action on both sides (`aria-pressed`,
`display`, dimensions, content).

State injection is a partial test: it proves the render can display the state, not
that a user can reach it. Mark it provisional.

## Content decisions

These gaps are not fixed with styling. They are raised as decisions:

- a counter badge present in the target and absent in the reference;
- an extra navigation entry in the reference (page missing in the target);
- a different role label;
- longer text wrapping to two lines and changing block height.

Ask in product terms: "do we align the target on the reference, or remove the
element from the reference?" Both are legitimate; neither is a design defect.
