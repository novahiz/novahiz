# Geometry probes per component

Every probe runs identically in both applications, at the same viewport. It returns
JSON, never a screenshot.

## 1. Zone frame (sidebar, panel, column)

```js
() => {
  const el = [...document.querySelectorAll('aside, nav, div')].find((e) => {
    const r = e.getBoundingClientRect()
    const cs = getComputedStyle(e)
    return r.width > 180 && r.width < 320 && r.height > 500 && r.left < 60 &&
      (cs.position === 'sticky' || cs.position === 'fixed' || cs.overflowY === 'auto')
  })
  if (!el) return 'not found'
  const r = el.getBoundingClientRect(), cs = getComputedStyle(el)
  return JSON.stringify({
    x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
    pad: cs.padding, pos: cs.position, overflow: cs.overflowY, radius: cs.borderRadius,
  })
}
```

## 2. First-level children, in order

```js
() => {
  const root = /* result of probe 1 */
  const base = root.getBoundingClientRect()
  return JSON.stringify([...root.children].map((e) => {
    const r = e.getBoundingClientRect()
    return { tag: e.tagName, y: Math.round(r.top - base.top), h: Math.round(r.height), w: Math.round(r.width) }
  }))
}
```

## 3. Bottom-of-column block (account, sign-out)

```js
() => {
  const aside = [...document.querySelectorAll('aside')].find((a) => a.getBoundingClientRect().width > 100)
  const base = aside.getBoundingClientRect()
  // locate the avatar by its dimension, not by its position
  const av = [...aside.querySelectorAll('span, img')]
    .filter((s) => { const r = s.getBoundingClientRect(); return Math.abs(r.width - 40) < 2.5 && Math.abs(r.height - 40) < 2.5 })
    .pop()
  const card = av && av.parentElement
  const cr = card && card.getBoundingClientRect()
  return JSON.stringify({
    card: cr && { y: Math.round(cr.top - base.top), h: Math.round(cr.height),
                  w: Math.round(cr.width), pad: getComputedStyle(card).padding },
    rows: [...aside.querySelectorAll('a, button')]
      .filter((e) => e.getBoundingClientRect().top - base.top > 690)
      .map((e) => { const r = e.getBoundingClientRect()
        return { tx: e.textContent.trim().slice(0, 14), y: Math.round(r.top - base.top),
                 h: Math.round(r.height), w: Math.round(r.width) } }),
  })
}
```

Watch points: locate the avatar by **its dimension** (40 px), not by "the last
span"; check whether the last row extends past the frame bottom — that is the
signature of a panel that scrolls instead of containing.

## 4. Grid card

```js
() => {
  const ul = [...document.querySelectorAll('ul')].find((u) => String(u.className).includes('grid-cols-2'))
  const li = ul && ul.querySelector('li')
  const r = li.getBoundingClientRect()
  const img = li.querySelector('img')
  return JSON.stringify({
    grid: { cols: getComputedStyle(ul).gridTemplateColumns.split(' ').length,
            gap: getComputedStyle(ul).gap, pad: getComputedStyle(ul).padding },
    card: { w: Math.round(r.width), h: Math.round(r.height),
            pad: getComputedStyle(li).padding, radius: getComputedStyle(li).borderRadius },
    img: img ? { w: Math.round(img.getBoundingClientRect().width),
                 h: Math.round(img.getBoundingClientRect().height) } : null,
    blocks: [...li.lastElementChild.children].map((k) => k.tagName + ':' + Math.round(k.getBoundingClientRect().height)),
  })
}
```

## 5. Page header and toolbar

```js
() => {
  const head = document.querySelector('main header') || document.querySelector('header')
  const r = head.getBoundingClientRect()
  return JSON.stringify({
    h: Math.round(r.height), pad: getComputedStyle(head).padding,
    items: [...head.querySelectorAll('a, button, input')].map((e) => {
      const b = e.getBoundingClientRect()
      return { t: (e.getAttribute('aria-label') || e.textContent.trim()).slice(0, 16),
               x: Math.round(b.x), w: Math.round(b.width) }
    }),
  })
}
```

## 6. Overlay panel (off-canvas, modal)

```js
() => {
  const d = document.querySelector('[role=dialog]')
  if (!d) return 'closed'
  const r = d.getBoundingClientRect()
  return JSON.stringify({ x: Math.round(r.x), y: Math.round(r.y),
    w: Math.round(r.width), h: Math.round(r.height),
    radius: getComputedStyle(d).borderRadius, shadow: getComputedStyle(d).boxShadow })
}
```

A closed panel is measured **after opening it with a real action**: identical
rectangle on both sides is placement proof.

## Good practice

- Round to whole pixels: sub-pixel decimals are not defects.
- Always subtract the frame origin (`r.top - base.top`) so you compare relative
  positions, not screen positions.
- Filter empty nodes (empty `textContent`, zero dimensions) or the lists stop
  being comparable.
- De-duplicate by label when the DOM nests the text inside several spans.
