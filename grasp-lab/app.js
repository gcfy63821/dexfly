import { cubeGame } from './challenge.js?v=play3'
import { recorder } from './replay.js?v=play3'
import { objectLibrary } from './objects.js?v=play3'
import { controller } from './actions.js?v=play3'
import { activity } from './agent.js?v=play3'
import { stage } from './stage.js?v=play3'
const $ = (id) => document.getElementById(id)
const icons = {
  camera:
    'M4 6h3l2-3h6l2 3h3q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V8q0-2 2-2ZM8 13a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
  reset: 'M3 4v6h6M3.3 10a9 9 0 1 1 .8 6',
  tune: 'M3 7h4m6 0h8M3 17h9m6 0h3M7 7a3 3 0 1 0 6 0 3 3 0 1 0-6 0M12 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  close: 'M6 6l12 12M6 18 18 6',
  play: 'M6 4L20 12 6 20Z',
  stop: 'M5 5H19V19H5Z',
}
function icon(name) {
  return `<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="${['play', 'stop'].includes(name) ? 'currentColor' : 'none'}"><path d="${icons[name]}"/></svg>`
}
document
  .querySelectorAll('[data-icon]')
  .forEach((el) => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)))
const keyNames = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  ShiftLeft: 'Shift',
  Enter: 'Enter',
  Space: 'Space',
}
const cap = (k) => `<kbd data-key="${k}">${keyNames[k] || k.replace(/^Key|^Digit/, '')}</kbd>`
const guide = [
  ['KeyW KeyA KeyS KeyD', 'Move'],
  ['KeyQ KeyE', 'Lower / Lift'],
  ['ShiftLeft', 'Fine control'],
  ['ArrowUp ArrowDown', 'Pitch'],
  ['ArrowLeft ArrowRight', 'Yaw'],
  ['KeyZ KeyX', 'Roll'],
  ['Digit1 Digit2 Digit3 Digit4 Digit5', 'Grasp presets'],
  ['Space KeyG', 'Grasp / Release'],
  ['KeyR Enter', 'Reset / Agent'],
  ['', 'Drag to orbit · Scroll to zoom · Right-drag to pan'],
]
const favorites = [13, 6, 14, 3, 11],
  held = new Set()
let state,
  view,
  all = false,
  errorTimer,
  dirty = false
const worker = new Worker('./worker.js?v=play3&' + location.search.slice(1), { type: 'module' })
const agent = activity({
  ctrl: () => controls,
  read: () => state,
  worker,
  release,
  warning: error,
  refreshTools,
  camera: (id) => view.choose(id),
})
const reels = recorder({
  worker,
  view: () => view,
  read: () => state,
  agent,
  menu,
  refresh: refreshTools,
})
const controls = controller(
  worker,
  () => state,
  (source, action) => (reels.active() ? 'Exit replay first' : game.lock(source, action) || agent.authorize(source, action)),
  event => {
    game.input(event)
    agent.event(event)
  },
)
const game = cubeGame({
  controls, read: () => state, menu, warning: error, send, syncGrip,
  view: () => view, ensure: () => library.ensure(),
  busy: () => !view || reels.active() || reels.recording() || agent.busy() || state?.stage != null,
  camera: id => view.choose(id),
  leaveScreen: () => { if (agent.isScreen()) agent.escape() },
})
const library = objectLibrary({ worker, view: () => view, read: () => state, menu, send })
function send(action, value) {
  if (action === 'visibility') return worker.postMessage({ action, value })
  return controls.manual(action, value).then((result) => {
    if (!result.ok && result.status !== 'cancelled' && result.error.code !== 'CONTROL_LOCKED')
      error(result.error.message)
    return result
  })
}
function fail(e) {
  $('loading').hidden = false
  $('loading').textContent = 'Unable to load. Check WebGL 2, WASM and local assets, then refresh'
  console.error(e)
}
worker.onerror = fail
function error(message) {
  clearTimeout(errorTimer)
  $('toast').textContent = message
  $('toast').hidden = false
  $('mode').dataset.state = 'error'
  errorTimer = setTimeout(() => {
    $('toast').hidden = true
    $('mode').dataset.state = state.mode
  }, 3300)
}
function keys() {
  $('keys').innerHTML = guide
    .slice(0, all ? guide.length : 3)
    .map(
      ([codes, name]) =>
        `<div class="keyrow">${codes ? codes.split(' ').map(cap).join('') : ''}<span>${name}</span></div>`,
    )
    .join('')
  $('help').classList.toggle('full', all)
  $('toggle').setAttribute('aria-expanded', all)
  $('toggle').querySelector('span').textContent = all ? 'Fewer keys' : 'All keys'
  held.forEach((k) => highlight(k, true))
}
keys()
function highlight(k, on) {
  document
    .querySelectorAll('[data-key="' + k + '"]')
    .forEach((el) => el.classList.toggle('pressed', on))
}
const motion = new Set(guide.slice(0, 6).flatMap((row) => row[0].split(' ')))
const down = (k) => Number(held.has(k))
let driving = false
function drive(press = false) {
  const front = down('KeyW') - down('KeyS'),
    right = down('KeyD') - down('KeyA')
  const [x, y] = view.forward()
  const axes = [
    front * x + right * y,
    front * y - right * x,
    down('KeyE') - down('KeyQ'),
    down('KeyX') - down('KeyZ'),
    down('ArrowUp') - down('ArrowDown'),
    down('ArrowLeft') - down('ArrowRight'),
  ]
  const moving = axes.some(Boolean)
  if (moving || driving) send('drive', moving ? { axes, press, fine: !!down('ShiftLeft') } : null)
  driving = moving
}
function release() {
  held.forEach((k) => highlight(k, false))
  held.clear()
  $('gesture').classList.remove('flash')
  if (driving) drive()
}
const menuIds = ['panel', 'camMenu', 'handMenu']
function menu(id) {
  release()
  menuIds.forEach((i) => ($(i).hidden = i !== id || !$(i).hidden))
  $('gesture').setAttribute('aria-expanded', !$('handMenu').hidden)
  if (!$('handMenu').hidden)
    $('choices').querySelector('.selected')?.scrollIntoView({ block: 'center' })
  if ($('panel').hidden) dirty = false
  else fill()
}
function command(action, value) {
  if (action === 'agent') {
    menu()
    agent.enter()
    return
  }
  if (action === 'demo' || action === 'reset' || action === 'stop') {
    const key = action === 'demo' ? 'Enter' : 'KeyR'
    const pressed = held.has(key)
    release()
    if (pressed) {
      held.add(key)
      highlight(key, true)
    }
  }
  if (action === 'reset') {
    dirty = false
  }
  send(action, value)
}
const shortcuts = { Space: 'grasp', KeyG: 'open', KeyR: 'reset', Enter: 'agent' }
const code = (e) => (e.code === 'ShiftRight' ? 'ShiftLeft' : e.code)
window.addEventListener('keydown', (e) => {
  const k = code(e)
  if (
    $('scoreBook').open ||
    reels.key(e) ||
    $('library').open ||
    !state ||
    !view ||
    e.isComposing ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey
  )
    return
  if (game.previewing() && !e.target.closest?.('button, input, select, textarea')) {
    if (k === 'Escape') game.exit()
    else if (k === 'Space') { e.preventDefault(); if (!e.repeat) $('pauseLift').click() }
    return
  }
  if (k === 'Escape') {
    if (menuIds.some((id) => !$(id).hidden)) menu()
    else if (agent.escape()) return
    else if (state.stage) command('stop')
    else if (all) {
      all = false
      keys()
    }
    return
  }
  if (
    e.target.closest?.('input,select,textarea,[contenteditable]') ||
    (e.target.closest?.('button') &&
      e.target.matches(':focus-visible') &&
      ['Space', 'Enter'].includes(k))
  )
    return
  const num = favorites[Number(k.replace('Digit', '')) - 1]
  if (!(k in shortcuts || num || motion.has(k) || k === 'KeyH')) return
  if (k !== 'ShiftLeft') e.preventDefault()
  if (e.repeat || held.has(k)) return
  held.add(k)
  highlight(k, true)
  if (motion.has(k)) {
    if (!agent.discrete(k, e.shiftKey)) drive(k !== 'ShiftLeft')
  } else if (k === 'KeyH') {
    all = !all
    keys()
  } else if (num) {
    command('open', num)
    $('gesture').classList.add('flash')
  } else command(shortcuts[k])
})
window.addEventListener('keyup', (e) => {
  const k = code(e)
  if (k.startsWith('Digit')) $('gesture').classList.remove('flash')
  if (!held.delete(k)) return
  highlight(k, false)
  if (motion.has(k) && !agent.isScreen()) drive()
})
window.addEventListener('blur', release)
document.addEventListener('visibilitychange', () => {
  release()
  send('visibility', document.hidden)
})
document.addEventListener('focusin', (e) => {
  if (e.target.matches('input')) release()
})
document.addEventListener('pointerdown', (e) => {
  if (
    menuIds.some((id) => !$(id).hidden) &&
    !e.target.closest('.popover,#gesture,#camera,#settings,#keys')
  )
    menu()
})
document.addEventListener('click', (e) => {
  if (e.detail && e.target.closest('button')) e.target.closest('button').blur()
})
$('toggle').onclick = () => {
  all = !all
  keys()
}
$('settings').onclick = () => menu('panel')
$('camera').onclick = () => menu('camMenu')
$('close').onclick = () => menu()
$('gesture').onclick = () => menu('handMenu')
document.querySelectorAll('[data-view]').forEach(
  (b) =>
    (b.onclick = () => {
      view.choose(b.dataset.view)
      menu()
    }),
)
document.querySelectorAll('[data-z]').forEach((b) => (b.onclick = () => command('Z', +b.dataset.z)))
for (const action of ['reset', 'grasp', 'open', 'stop', 'demo'])
  $(action).onclick = () => command(action)
// The lift card, sandbox and Computer Use panel edit the same worker settings.
let gripPending = false
const gripGroups = [...document.querySelectorAll('.grip-options')].map(group => {
  const place = group.dataset.place
  group.innerHTML = `
    <label class="grip-label" for="${place}Opening">Pregrasp opening <output>100%</output></label>
    <input id="${place}Opening" type="range" min="0" max="100" step="1" value="100">
    <div class="grip-ends"><span>Aligned</span><span>Spread</span></div>
    <label class="grip-toggle"><input type="checkbox" checked> Use DexFly policy</label>
    <small class="grip-help"></small>`
  const slider = group.querySelector('[type=range]')
  const policy = group.querySelector('[type=checkbox]')
  const percent = group.querySelector('output')
  const hint = group.querySelector('small')
  let editing = false
  slider.oninput = () => {
    editing = true
    percent.textContent = slider.value + '%'
  }
  slider.onblur = () => { editing = false }
  slider.onchange = policy.onchange = async () => {
    editing = false
    percent.textContent = slider.value + '%'
    const args = {opening:slider.valueAsNumber, use_policy:policy.checked}
    gripPending = true
    syncGrip()
    const result = await controls.request({action:'set_grasp_options',args}, place === 'agent' ? 'screen' : 'manual')
    if (result.ok && place === 'panel' && state.mode === 'NEUTRAL')
      await controls.request({action:'pregrasp'},'manual')
    gripPending = false
    syncGrip()
    if (!result.ok && result.status !== 'cancelled') error(result.error.message)
  }
  return (s,locked) => {
    if (!editing && !gripPending) {
      slider.value = s.opening
      percent.textContent = s.opening + '%'
      policy.checked = s.usePolicy
    }
    policy.disabled = slider.disabled = locked
    const next = game.previewing() ? 'Next lift' : s.mode === 'FROZEN' ? 'Next grasp' : 'Grasp'
    const label = next + (policy.checked ? ' · One activation, then hold' : ' · Direct goal pose, no policy')
    if (hint.textContent !== label) hint.textContent = label
  }
})
function syncGrip() {
  if (!state) return
  const status = game.api.status()
  const locked = gripPending || state.moving || state.suspended || state.stage !== null ||
    ['POLICY','DIRECT'].includes(state.mode) || status.phase === 'preparing' ||
    (status.phase === 'playing' && status.bot)
  for (const sync of gripGroups) sync(state,locked)
}
$('auto').onchange = () => send('auto_pause', $('auto').checked)
const inputs = ['X', 'Y', 'Z', 'Roll', 'Pitch', 'Yaw'].map((name) => {
  const el = document.createElement('label')
  el.innerHTML = name + '<input type="number" step="any" required>'
  $('axes').append(el)
  return el.lastChild
})
$('pose').oninput = () => (dirty = true)
$('pose').onsubmit = (e) => {
  e.preventDefault()
  command(
    'pose',
    inputs.map((x) => x.valueAsNumber),
  )
  dirty = false
  document.activeElement.blur()
}
function fill() {
  if (!dirty && state)
    inputs.forEach((x, i) => (x.value = Number((state.target[i] * (i < 3 ? 1000 : 1)).toFixed(2))))
}
const number = (id) => String(id).padStart(2, '0')
function choices(goals, previews) {
  const poses = []
  const order = (id) => (favorites.indexOf(id) < 0 ? 100 + id : favorites.indexOf(id))
  goals.sort((a, b) => order(parseInt(a)) - order(parseInt(b)))
  for (const g of goals) {
    const id = parseInt(g),
      btn = document.createElement('button')
    const name = g.split('_').slice(1).join(' ')
    poses.push({ id, name, fingers: previews[id] })
    btn.dataset.id = id
    btn.title = name
    btn.setAttribute('aria-label',name)
    btn.style.setProperty('--pose-image', 'url("./data/prompts/'+id+'.png")')
    btn.innerHTML =
      '<small>' +
      number(id) +
      '</small>' +
      name +
      (favorites.includes(id) ? cap('Digit' + (favorites.indexOf(id) + 1)) : '')
    btn.onclick = () => {
      menu()
      command('open', id)
    }
    $('choices').append(btn)
  }
  agent.previews(poses)
}
function refreshTools() {
  library.refresh(agent.busy() || reels.recording())
  if (!state.custom && !agent.busy() && !agent.isScreen()) $('demo').disabled = false
  reels.refreshNav(state)
}
function display(next) {
  const prev = state
  state = next
  if (reels.active()) return
  game.frame(state)
  if (view && state.custom) state.eye = view.eye()
  if (!prev || prev.id !== state.id) {
    $('number').textContent = number(state.id)
    $('gesture').style.setProperty('--pose-image', 'url("./data/prompts/'+state.id+'.png")')
    $('gesture').title = 'Choose grasp · ' + state.goal.split('_').slice(1).join(' ')
    $('name').textContent = state.goal.split('_').slice(1).join(' ')
    for (const btn of $('choices').children)
      btn.classList.toggle('selected', +btn.dataset.id === state.id)
  }
  const running = state.stage !== null
  if (!prev || prev.stage !== state.stage) {
    $('demo').classList.toggle('running', running)
    $('demo').querySelector('span').textContent = running ? 'Stop demo' : 'Can demo'
    $('demo').querySelector('svg').outerHTML = icon(running ? 'stop' : 'play')
    $('progress').hidden = !running
    $('progress').textContent = `${number(state.step + 1)} / 07　${state.stage}`
  }
  const ready = state.mode === 'PREGRASP' && state.history === 8 && !state.transitioning
  $('grasp').disabled = !ready
  syncGrip()
  $('auto').checked = state.automatic
  const labels = {
    NEUTRAL: 'Open palm · Select a grasp',
    PREGRASP: ready ? (state.align ? 'Aligned' : 'Ready') : 'Preparing',
    POLICY: 'Grasping · ' + state.ticks + '/30',
    DIRECT: 'Closing · Direct goal pose',
    FROZEN: state.graspController === 'direct' ? 'Holding · Direct' : 'Holding · Policy off',
    IDLE: 'Stopped',
  }
  if ($('toast').hidden) $('mode').dataset.state = state.mode
  $('mode').textContent = labels[state.mode]
  $('height').textContent = running
    ? 'Can Z · ' + Math.round(state.objects.Can[2] * 1000) + ' mm'
    : 'Palm Z · ' + Math.round(state.palm[2] * 1000) + ' mm'
  if (!$('panel').hidden) fill()
  agent.observeFrame(state)
  refreshTools()
  if (view) {
    reels.capture(state)
    if (!game.preview()) view.draw(state)
    $('loading').hidden = true
    document.querySelector('main').hidden = false
  }
}
worker.onmessage = ({ data }) => {
  if (data.failure) fail(data.failure)
  if (data.libraryReady !== undefined) library.ready(data.libraryReady)
  if (data.goals) choices(data.goals, data.previews)
  if (data.state) display(data.state)
  data.results?.forEach(controls.finish)
  if (data.error) error(data.error)
}
stage($('world'), () => {
  if (view && state?.custom) state.eye = view.eye()
  if (driving) drive()
})
  .then((v) => {
    view = v
    if (state) display(state)
  })
  .catch(fail)

// The visible keycaps double as momentary controls on touch screens.
$('keys').addEventListener('pointerdown', (e) => {
  const key = e.target.dataset.key
  if (!key || !state || !view) return
  e.preventDefault()
  e.target.setPointerCapture(e.pointerId)
  window.dispatchEvent(new KeyboardEvent('keydown', { code: key }))
})
$('keys').addEventListener('lostpointercapture', (e) => {
  const key = e.target.dataset.key
  if (key) window.dispatchEvent(new KeyboardEvent('keyup', { code: key }))
})

// Browser automation controls this tab only. No dependency on the V1 server.
window.graspLab = Object.freeze({
  ...controls.api,
  game: game.api,
  state() {
    if (!state) return null
    const { transforms, ...snapshot } = state
    return structuredClone(snapshot)
  },
  action(action, value) {
    if (!state) throw Error('Simulation is loading')
    if (action === 'open' || action === 'align') {
      if (value !== undefined) {
        const option = Number.parseInt(value, 10)
        if (!document.querySelector('#choices [data-id="' + option + '"]')) throw Error('Unknown grasp')
        value = option
      }
    } else if (action === 'pose') {
      if (!Array.isArray(value) || value.length !== 6 || !value.every(Number.isFinite))
        throw Error('Expected XYZ mm and RPY degrees')
    } else if (['X', 'Y', 'Z', 'Roll', 'Pitch', 'Yaw'].includes(action)) {
      const index = ['X', 'Y', 'Z', 'Roll', 'Pitch', 'Yaw'].indexOf(action)
      if (!Number.isFinite(value) || Math.abs(value) > (index < 3 ? 80 : 15))
        throw Error('Invalid increment')
      const pose = state.target.map((v, i) => (i < 3 ? v * 1000 : v))
      pose[index] += value
      return command('pose', pose)
    } else if (action === 'auto_pause') {
      if (typeof value !== 'boolean') throw Error('Expected boolean')
    } else if (!['reset', 'grasp', 'stop', 'demo'].includes(action)) throw Error('Unknown action')
    command(action, value)
  },
})
