const $ = (id) => document.getElementById(id)
const paths = {
  screen: 'M3 4h18v13H3zM8 21h8m-4 0v-4',
  external: 'M8 6l-6 6 6 6m8-12 6 6-6 6M14 3l-4 18',
  screenStop: 'M5 5h14v14H5z',
  screenReset: 'M3 4v6h6M3 10a9 9 0 1 1 1 6',
  screenPause: 'M8 5v14m8-14v14',
  resume: 'M6 4l14 8-14 8z',
  screenExit: 'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5',
  Left: 'M21 12H3m7-7-7 7 7 7',
  Right: 'M3 12h18m-7-7 7 7-7 7',
  Forward: 'M12 21V3m-7 7 7-7 7 7',
  Backward: 'M12 3v18m-7-7 7 7 7-7',
  Lift: 'M12 18V4m-6 6 6-6 6 6M4 21h16',
  Lower: 'M12 6v14m-6-6 6 6 6-6M4 3h16',
  minus: 'M3 4v6h6M3 10a9 9 0 1 1 1 6',
  plus: 'M21 4v6h-6m6 0a9 9 0 1 0-1 6',
  main: 'M12 2 2 7v10l10 5 10-5V7zM2 7l10 5 10-5m-10 5v10',
  top: 'M4 4h16v16H4zM9 12h6m-3-3v6',
  side: 'M3 19h18M6 16V8h12v8z',
  open_hand:
    'M6 13V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v6-4a1.5 1.5 0 0 1 3 0v9a6 6 0 0 1-10 4l-5-6q-1-3 3-1Z',
  pregrasp: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5M9 12h6m-3-3v6',
  grasp: 'M2 5v10l5 5M22 5v10l-5 5M7 12a5 5 0 1 1 10 0 5 5 0 0 1-10 0',
  release: 'M9 8l-5 4 5 4m6-8 5 4-5 4M4 12h16',
  expand: 'M6 9l6 6 6-6',
}
function icon(id) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="${id === 'screenStop' ? 'currentColor' : 'none'}" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.8"><path d="${paths[id]}"/></svg>`
}
function button(parent, label, click, glyph) {
  const b = document.createElement('button')
  b.textContent = label
  if (glyph) b.insertAdjacentHTML('afterbegin', icon(glyph))
  b.onclick = click
  $(parent).append(b)
  return b
}
const axes = [
  ['dx', 'KeyA', 'KeyD', 'Left', 'Right'],
  ['dy', 'KeyS', 'KeyW', 'Backward', 'Forward'],
  ['dz', 'KeyQ', 'KeyE', 'Lower', 'Lift'],
  ['droll', 'KeyZ', 'KeyX', 'Roll −', 'Roll +'],
  ['dpitch', 'ArrowDown', 'ArrowUp', 'Pitch −', 'Pitch +'],
  ['dyaw', 'ArrowRight', 'ArrowLeft', 'Yaw −', 'Yaw +'],
]
const labels = {
  layout: 'Objects',
  open_hand: 'Open Hand',
  pregrasp: 'Pregrasp',
  grasp: 'Grasp',
  release: 'Release',
  reset: 'Reset',
  stop: 'Stop',
  align: 'Align',
  pose: 'Pose',
  select_grasp: 'Select',
}
const phases = {
  NEUTRAL: 'Neutral',
  PREGRASP: 'Pregrasp',
  POLICY: 'RL64 active',
  DIRECT: 'Direct grasp',
  FROZEN: 'Holding pose',
  IDLE: 'Stopped',
}
function describe({ action, args }) {
  if (action === 'select_grasp') return 'Select #' + args.id
  if (labels[action]) return labels[action]
  const axis = axes.find(([field]) => args[field])
  if (!axis) return action
  const value = args[axis[0]]
  return axis[value > 0 ? 4 : 3] + ' ' + Math.abs(value) + (action === 'move' ? ' mm' : '°')
}
function outcome(e, before, s) {
  if (!e.ok) {
    const reasons = {
      PREGRASP_REQUIRED: 'Use Pregrasp first',
      COLLISION_RISK: 'Collision risk',
      HEIGHT_LIMIT: 'Below height limit',
      UNREACHABLE: 'Out of reach',
    }
    if (reasons[e.error.reason]) return reasons[e.error.reason]
    if (e.error.code === 'BUSY') return 'Busy'
    return e.status === 'cancelled' ? 'Interrupted' : 'Failed · reset scene'
  }
  if (e.action === 'move' && before) {
    const i = ['dx', 'dy', 'dz'].findIndex((k) => e.args[k])
    return 'Actual ' + ((s.palm[i] - before.palm[i]) * 1000).toFixed(1) + ' mm ' + 'XYZ'[i]
  }
  if (e.action === 'rotate' && before) {
    const dot = s.palmQuaternion.reduce((v, q, i) => v + q * before.palmQuaternion[i], 0)
    return 'Actual ' + ((360 * Math.acos(Math.min(1, Math.abs(dot)))) / Math.PI).toFixed(1) + '°'
  }
  if (e.action === 'grasp')
    return (
      (s.graspController === 'direct' ? 'Direct · Policy off · ' : 'RL64 · ') +
      s.ticks +
      ' ticks · ' +
      Object.values(s.counts).reduce((a, x) => a + x.hand, 0) +
      ' contacts'
    )
  return 'Done · ' + phases[s.mode]
}
export function computerPanel({ ctrl, read, camera, worker, takeOver }) {
  let pending = null,
    paused = false,
    failed = false,
    selected
  const steps = [10, 5],
    bindings = new Map(),
    poses = new Map()
  const motion = []
  const locked = () =>
    !!(
      pending ||
      paused ||
      read()?.stage ||
      read()?.moving ||
      read()?.transitioning ||
      read()?.mode === 'POLICY'
    )
  const request = (action, args = {}) => ctrl().request({ action, args }, 'screen')
  for (const id of ['screen', 'external', 'screenStop', 'screenReset', 'screenPause', 'screenExit'])
    $(id).insertAdjacentHTML('afterbegin', icon(id))
  $('closePicker').insertAdjacentHTML('afterbegin', icon('Left'))
  ;[
    [5, 10, 20, 50],
    [5, 15, 30, 90],
  ].forEach((values, i) => {
    const row = i ? 'stepDeg' : 'stepMM'
    for (const value of values) {
      const b = button(row, value + (i ? '°' : ' mm'), () => {
        steps[i] = value
        for (const btn of $(row).children) btn.setAttribute('aria-pressed', btn === b)
      })
      b.setAttribute('aria-pressed', value === steps[i])
    }
  })
  for (const [i, axis] of axes.entries()) {
    for (const sign of [-1, 1]) {
      const rotation = i >= 3
      const step = (fine = false) => {
        const fields = rotation ? axes.slice(3) : axes.slice(0, 3)
        const amount = sign * (fine ? 1 : steps[+rotation])
        request(
          rotation ? 'rotate' : 'move',
          Object.fromEntries(fields.map(([k]) => [k, axis[0] === k ? amount : 0])),
        )
      }
      const label = axis[sign > 0 ? 4 : 3]
      bindings.set(axis[sign > 0 ? 2 : 1], step)
      const b = button(
        rotation ? 'rotations' : 'directions',
        label,
        () => step(),
        rotation ? (sign > 0 ? 'plus' : 'minus') : label,
      )
      b.dataset.keyCode = axis[sign > 0 ? 2 : 1]
      b.style.gridArea = rotation ? (sign > 0 ? 2 : 1) + ' / ' + (i - 2) : label
      motion.push(b)
    }
  }
  for (const action of ['open_hand', 'pregrasp', 'grasp', 'release']) {
    const b = button('handActions', labels[action], () => request(action), action)
    b.dataset.action = action
    motion.push(b)
  }
  for (const [id, label] of Object.entries({ main: 'Perspective', top: 'Top', side: 'Side' })) {
    button('cameraActions', label, () => camera(id), id).dataset.camera = id
  }
  function picker(show) {
    $('posePicker').setAttribute('aria-expanded', show)
    $('poseBrowser').hidden = !show
    $('pad').inert = show
    if (show) poses.get(selected)?.scrollIntoView({ block: 'center' })
  }
  function previews(data) {
    for (const { id, name, fingers } of data) {
      const b = button('poseList', '', () => {
        picker(false)
        request('select_grasp', { id })
      })
      const lines = fingers.map((points) => '<polyline points="' + points.flat().join(' ') + '"/>')
      b.innerHTML = `<svg class="preview" aria-hidden="true" viewBox="-60 -205 205 230" stroke-linecap="round" stroke-linejoin="round" fill="none" stroke="currentColor" stroke-width="14"><path d="M-22 -88 L24 -84 18 -20 -15 -20Z" fill="currentColor"/>${lines.reverse().join('')}</svg>`
      const number = document.createElement('small')
      number.textContent = String(id).padStart(2, '0')
      b.append(number, name)
      b.dataset.pose = id
      poses.set(id, b)
      motion.push(b)
    }
  }
  $('posePicker').onclick = () => picker(true)
  $('closePicker').onclick = () => picker(false)
  $('screenReset').onclick = () => request('reset')
  $('screenStop').onclick = () => request('stop')
  $('screenExit').onclick = takeOver
  motion.push($('screenReset'), $('posePicker'))
  function setPaused(value, notify = true) {
    paused = value
    $('screenPause').innerHTML = value ? icon('resume') + 'Resume' : icon('screenPause') + 'Pause'
    // Stop already clears suspension atomically inside the worker.
    if (notify) worker.postMessage({ action: 'suspend', value })
    frame(read())
  }
  $('screenPause').onclick = () => setPaused(!paused)
  function frame(s) {
    if (!s) return
    const busy = locked()
    const status = paused ? 'Paused' : busy ? 'Executing' : failed ? 'Error' : 'Ready'
    if ($('cuStatus').textContent !== status || !$('feedback').dataset.state) {
      $('feedback').dataset.state = status
      $('cuStatus').textContent = status
      for (const b of motion) b.disabled = busy
    }
    const phase = '#' + s.id + ' · ' + (s.transitioning ? 'Transition' : phases[s.mode])
    if ($('cuPhase').textContent !== phase) $('cuPhase').textContent = phase
    if (selected !== s.id) {
      selected = s.id
      for (const [id, b] of poses) b.setAttribute('aria-pressed', id === s.id)
      $('posePicker').innerHTML = poses.get(s.id).innerHTML + icon('expand')
    }
  }
  function event(e) {
    if (!labels[e.action] && !['move', 'rotate'].includes(e.action)) return
    if (e.error?.code === 'CONTROL_LOCKED') return
    if (e.status !== 'executing' && !pending && e.status !== 'rejected') return
    if (e.status === 'executing') {
      if (e.action === 'stop' && paused) setPaused(false, false)
      picker(false)
      failed = false
      pending = { id: e.id, before: read() }
      $('cuResult').textContent = describe(e) + ' …'
    } else {
      if (pending && pending.id !== e.id) return
      failed = !e.ok
      $('cuResult').textContent = describe(e) + ' · ' + outcome(e, pending?.before, read())
      pending = null
    }
    frame(read())
  }
  return {
    frame,
    event,
    previews,
    locked,
    discrete(key, fine) {
      if (!locked()) bindings.get(key)?.(fine)
    },
    enter() {
      failed = false
      $('cuResult').textContent = 'One click per step · World coordinates'
      if (read()?.stage) request('stop')
    },
    leave() {
      picker(false)
      if (pending || paused) ctrl().request({ action: 'stop' }, 'system')
      if (paused) setPaused(false, false)
      pending = null
    },
  }
}
