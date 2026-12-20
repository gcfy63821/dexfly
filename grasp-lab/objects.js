import { defaults, originals, unpack } from './library.js'
const $ = (id) => document.getElementById(id)
const slots = ['Left', 'Center', 'Right']
function button(parent, label, fn, active = false) {
  const b = document.createElement('button')
  b.textContent = label
  b.onclick = fn
  b.setAttribute('aria-pressed', active)
  $(parent).append(b)
  return b
}
// Orthographic previews use the same mesh and finish as the tabletop.
function thumbnail(item, name) {
  const c = document.createElement('canvas')
  c.width = 220
  c.height = 134
  const ctx = c.getContext('2d')
  ctx.translate(110, 67)
  ctx.fillStyle = item.color
  if (!item.vertices) {
    if (name === 'Ball') {
      ctx.beginPath()
      ctx.arc(0, 0, 48, 0, 7)
      ctx.fill()
    }
    if (name === 'Block') {
      ctx.fillRect(-42, -42, 84, 84)
    }
    if (name === 'Can') {
      ctx.fillRect(-27, -48, 54, 96)
      for (const y of [48, -48]) {
        ctx.beginPath()
        ctx.ellipse(0, y, 27, 8, 0, 0, 7)
        ctx.fill()
      }
    }
    return c
  }
  const p = []
  for (let i = 0; i < item.vertices.length; i += 3) {
    const [x, y, z] = item.vertices.slice(i, i + 3)
    p.push([0.8 * x + 0.6 * y, 0.28 * x - 0.37 * y - 0.89 * z, 0.53 * x - 0.71 * y + 0.46 * z])
  }
  const scale = Math.min(
    98 / Math.max(...p.map((a) => Math.abs(a[0]))),
    59 / Math.max(...p.map((a) => Math.abs(a[1]))),
  )
  ctx.scale(scale, scale)
  let fs = []
  for (let i = 0; i < item.faces.length; i += 3) fs.push(item.faces.slice(i, i + 3).map((j) => p[j]))
  const depth = (t) => t[0][2] + t[1][2] + t[2][2]
  const rgb = item.color
    .slice(1)
    .match(/../g)
    .map((h) => parseInt(h, 16))
  for (const [a, b, d] of fs.sort((a, b) => depth(a) - depth(b))) {
    const [x, y, z] = b.map((v, i) => v - a[i]),
      [u, v, w] = d.map((l, i) => l - a[i])
    const X = y * w - z * v,
      Y = z * u - x * w,
      Z = x * v - y * u
    const light =
      0.62 +
      0.56 * Math.max(0, (Math.sign(Z) * (-X * 0.4 - Y * 0.7 + Z * 0.58)) / (Math.hypot(X, Y, Z) || 1))
    ctx.strokeStyle = ctx.fillStyle = 'rgb(' + rgb.map((t) => Math.round(light * t)).join(',') + ')'
    ctx.lineWidth = 0.8 / scale
    ctx.beginPath()
    ctx.moveTo(a[0], a[1])
    ctx.lineTo(b[0], b[1])
    ctx.lineTo(d[0], d[1])
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }
  return c
}
export function objectLibrary({ worker, view, read, menu, send }) {
  const dialog = $('library')
  let catalog,
    loaded = false,
    loading = false,
    draft,
    slot = 1,
    category = 'All',
    applying = false
  const previews = new Map()
  function redraw() {
    $('places').replaceChildren()
    slots.forEach((s, i) => {
      const b = button(
        'places',
        s,
        () => {
          slot = i
          redraw()
        },
        slot === i,
      )
      const label = document.createElement('strong')
      label.textContent = draft[i] || 'Empty'
      b.append(label)
    })
    $('emptySlot').disabled = !draft[slot]
    $('applyLayout').disabled = !loaded || !draft.some(Boolean)
    if (!catalog) return
    $('categories').replaceChildren()
    for (const group of ['All', 'Everyday', 'Precision', 'Fun', 'Tools', 'Original']) {
      button(
        'categories',
        group,
        () => {
          category = group
          redraw()
          $('shelf').scrollTop = 0
        },
        group === category,
      )
    }
    const scroll = $('shelf').scrollTop
    $('shelf').replaceChildren()
    for (const [name, item] of Object.entries(catalog)) {
      if (category !== 'All' && (item.group ?? 'Original') !== category) continue
      const pos = draft.indexOf(name)
      const b = button(
        'shelf',
        name,
        () => {
          if (pos >= 0) draft[pos] = draft[slot]
          draft[slot] = name
          redraw()
        },
        pos === slot,
      )
      if (!previews.has(name)) previews.set(name, thumbnail(item, name))
      b.prepend(previews.get(name))
      if (pos >= 0) {
        const tag = document.createElement('span')
        tag.textContent = slots[pos]
        b.append(tag)
      }
    }
    $('shelf').scrollTop = scroll
    if (loaded) {
      const item = catalog[draft[slot]]
      $('selection').textContent = item
        ? item.size.map((x) => Math.round(x * 1000)).join(' × ') +
          ' mm' +
          (item.grasps?.length ? '　·　Source grips ' + item.grasps.join(', ') : '')
        : 'Select an object to fill this slot.'
    }
  }
  $('objects').onclick = async () => {
    menu()
    draft = read().layout.slice()
    slot = 1
    category = 'All'
    dialog.showModal()
    redraw()
    $('shelf').scrollTop = 0
    await ensure()
  }
  let pending, resolveReady
  async function ensure() {
    if (loaded) return true
    if (loading) return pending
    loading = true
    pending = new Promise(resolve => { resolveReady = resolve })
    $('selection').textContent = 'Loading local models…'
    try {
      const items = JSON.parse(new TextDecoder().decode(await unpack('objects.gz')))
      catalog = { ...items, ...originals }
      view().library(items)
      worker.postMessage({
        action: 'prepare_library',
        extras: Object.fromEntries(
          Object.entries(items).map(([k, { vertices, faces, ...meta }]) => [k, meta]),
        ),
      })
      if (dialog.open) redraw()
    } catch (e) {
      ready(false)
    }
    return pending
  }
  function ready(ok) {
    resolveReady(ok)
    loaded = ok
    loading = false
    if (!dialog.open) return
    if (ok) redraw()
    else $('selection').textContent = 'Load failed. Close and reopen to retry.'
  }
  $('original').onclick = () => {
    draft = defaults.slice()
    slot = 1
    category = 'All'
    redraw()
  }
  $('emptySlot').onclick = () => {
    draft[slot] = null
    redraw()
  }
  $('dismiss').onclick = () => dialog.close()
  dialog.onclick = (e) => {
    const box = dialog.getBoundingClientRect()
    if (
      e.target === dialog &&
      (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
    )
      dialog.close()
  }
  $('applyLayout').onclick = async () => {
    applying = true
    dialog.close()
    $('objects').disabled = true
    try {
      await send('layout', draft)
    } finally {
      applying = false
      refresh(false)
    }
  }
  function refresh(busy) {
    const s = read()
    $('objects').disabled = !!(
      applying ||
      busy ||
      s.stage ||
      s.moving ||
      s.suspended ||
      s.transitioning ||
      s.mode === 'POLICY'
    )
    if (s.custom) $('demo').disabled = true
    $('demo').title = s.custom ? 'Restore default objects for Demo Replay' : 'Demo Replay'
  }
  return { refresh, ready, ensure }
}
