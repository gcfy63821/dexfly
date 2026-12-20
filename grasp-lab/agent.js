import { computerPanel } from './computer.js?v=grip1'
import { observe } from './actions.js?v=grip1'
const $ = (id) => document.getElementById(id)
const say = (id, text) => {
  $(id).textContent = text
}
const names = {
  verified: 'Verified',
  reported: 'Reported by model · Unverified',
  incomplete: 'Incomplete',
  error: 'Failed',
  test: 'Test complete',
}
const units = { move: 'mm', rotate: '°' }
const triplet = (v) => v.map((x) => Math.round(x)).join(' / ')
function log(text) {
  const entry = document.createElement('li'),
    time = document.createElement('time')
  time.textContent = new Date().toTimeString().slice(0, 8)
  entry.append(time, document.createTextNode(text))
  $('recent').prepend(entry)
  while ($('recent').childElementCount > 25) $('recent').lastElementChild.remove()
}
function describe({ action, args }) {
  if (units[action]) {
    const keys = action === 'move' ? ['dx', 'dy', 'dz'] : ['droll', 'dpitch', 'dyaw']
    return action + '(' + keys.map((k) => args?.[k] ?? '?').join(', ') + ') ' + units[action]
  }
  if (action === 'set_grasp_options') return 'Opening ' + args.opening + '% · ' + (args.use_policy ? 'Policy' : 'Direct')
  if (action === 'drive') return args ? 'Manual move' : 'End move'
  if (action === 'select_grasp') return 'select_grasp(' + args.id + ')'
  const params = Array.isArray(args) ? args.join(', ') : typeof args === 'object' ? '' : args
  return action + '(' + params + ')'
}

export function activity({ ctrl, read, worker, release, warning, camera, refreshTools }) {
  let socket,
    identity,
    run = null,
    screen = true,
    paused = false,
    expanded = false,
    originZ = null
  let plan = [],
    position = 0,
    serial = 0,
    queued = [],
    lastAction = '',
    lastDenied = 0
  const isScreen = () => screen && !$('activity').hidden
  const computer = computerPanel({ ctrl, read, camera, worker, takeOver })
  const online = () => !!identity && socket?.readyState === WebSocket.OPEN
  const transmit = (packet) => {
    if (online()) socket.send(JSON.stringify({ run, ...packet }))
  }
  function status(text) {
    say('agentStatus', text)
  }
  function showTool(name, active = false) {
    say('toolName', name)
    $('currentBox').classList.toggle('active', active)
  }
  function canStart(s) {
    return (
      !run &&
      !screen &&
      online() &&
      !!$('task').value.trim() &&
      !!s &&
      !s.stage &&
      !s.moving &&
      s.mode !== 'POLICY' &&
      !s.suspended
    )
  }
  function refresh() {
    $('start').disabled = !canStart(read())
    $('pause').disabled = $('halt').disabled = !run
    $('task').readOnly = !!run
    $('screen').disabled = $('external').disabled = !!run
    $('screen').setAttribute('aria-pressed', screen)
    $('external').setAttribute('aria-pressed', !screen)
    $('apiBody').hidden = screen
    $('computer').hidden = $('screenStop').hidden = !screen
    document.body.classList.toggle('computer-use', isScreen())
    if (isScreen()) computer.frame(read())
    $('retry').hidden = screen || online()
    $('demo').disabled = !!run || isScreen() || !!read()?.custom
    if (read()) refreshTools()
    $('enterAgent').title = run ? 'Agent active · Esc to take over' : 'Agent Mode'
    $('identity').dataset.link = online() ? 'online' : 'off'
    say('pause', paused ? 'Resume' : 'Pause')
    say('agentName', online() ? identity.name : 'Waiting for Agent')
  }
  function progress(done = false) {
    const list = $('milestones')
    list.replaceChildren()
    const count = plan.length
    say('stepCount', count ? Math.min(position, count) + ' / ' + count : '')
    for (const [index, text] of (count ? plan : ['Waiting for a plan']).entries()) {
      const li = document.createElement('li')
      li.textContent = text
      li.className = !count
        ? 'empty'
        : done || index + 1 < position
          ? 'done'
          : index + 1 === position
            ? 'now'
            : ''
      list.append(li)
    }
  }
  function clear() {
    plan = []
    position = 0
    originZ = null
    lastAction = ''
    $('recent').replaceChildren()
    say('latency', '')
    say('summary', '')
    progress()
    showTool('—')
  }
  function open(value) {
    expanded = value
    $('activity').hidden = false
    $('activity').classList.toggle('collapsed', !value)
    $('activityBody').hidden = !value
    $('enterAgent').setAttribute('aria-expanded', value)
    document.body.classList.toggle('agent-open', value)
    $('fold').setAttribute('aria-label', value ? 'Collapse panel' : 'Expand panel')
    $('fold').title = $('fold').getAttribute('aria-label')
    say('fold', value ? '−' : '+')
    if (!screen && !socket && value) connect()
    refresh()
    if (read()) observeFrame(read())
  }
  function enter() {
    release()
    if ($('activity').hidden) {
      screen = true
      computer.enter()
    }
    open(!expanded)
  }
  function finish(sendStop) {
    if (run) {
      transmit({ type: 'stop' })
      run = null
      paused = false
      queued = []
      if (sendStop) ctrl().request({ action: 'stop' }, 'system')
    }
    refresh()
  }
  function takeOver() {
    release()
    if (isScreen()) computer.leave()
    finish(true)
    socket?.close()
    socket = identity = null
    open(false)
    $('activity').hidden = true
    refresh()
    status('Manual control')
    $('enterAgent').focus({ preventScroll: true })
    $('enterAgent').blur()
  }
  function connect() {
    socket?.close()
    identity = null
    status('Checking local adapter…')
    const url = new URL('./agent', location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = (socket = new WebSocket(url))
    ws.onmessage = ({ data }) => {
      if (socket !== ws) return
      const packet = JSON.parse(data)
      if (packet.type === 'hello') {
        identity = packet
        status(packet.test ? 'Test connection · No AI decisions' : 'Connected · Ready')
        log('Connected to ' + packet.name)
        refresh()
      } else if (run && packet.run === run) {
        if (paused) queued.push(packet)
        else handle(packet)
      }
    }
    ws.onclose = () => {
      if (socket !== ws) return
      identity = socket = null
      finish(true)
      status('Offline · Start the local adapter and reconnect')
      showTool('—')
      log('Agent unavailable')
    }
    refresh()
  }
  async function handle(p) {
    if (!run || run !== p.run || screen) return
    if (p.type === 'native') {
      if (!plan.length)
        $('milestones').firstElementChild.textContent = 'Following tool calls · See activity below'
      const method = 'robot.' + p.method + '()'
      say('summary', method)
      showTool(method, true)
      log(method)
    }
    if (p.type === 'thinking') {
      status('Planning…')
      showTool('Waiting for next action', true)
      if (lastAction) showTool(lastAction + ' · Planning', true)
    }
    if (p.type === 'invalid') {
      say('latency', p.latency_ms + ' ms')
      log('Invalid tool call · Skipped')
    }
    if (p.type === 'decision') {
      if (p.plan?.length) plan = p.plan
      position = p.step
      progress()
      say('latency', p.latency_ms + ' ms')
      say('summary', p.summary)
      log('Model response · ' + p.latency_ms + ' ms')
    }
    if (p.type === 'verification') {
      const detail = 'Below target · Measured ' + p.measured_rise_mm + ' / ' + p.required_minimum_mm + ' mm'
      say('summary', detail)
      log(detail)
    }
    if (p.type === 'action') {
      const result = await ctrl().request(p.request, 'agent')
      if (run === p.run) transmit({ type: 'result', result })
    }
    if (p.type === 'end') {
      finish(false)
      status(names[p.status] || 'Finished')
      showTool(names[p.status] || 'Finished')
      say('summary', p.summary)
      log(names[p.status] + ' · ' + p.summary)
      progress(['verified', 'reported'].includes(p.status))
    }
  }
  const focusName = (s) => s.layout[1] ?? s.layout.find(Boolean)
  function start() {
    if (!canStart(read())) return
    clear()
    release()
    run = String(++serial)
    originZ = observe(read()).objects_mm[focusName(read())][2]
    status('Waiting for model')
    transmit({ type: 'start', task: $('task').value.trim(), observation: observe(read()) })
    log('Task and observation sent')
    refresh()
  }
  function togglePause() {
    if (!run) return
    paused = !paused
    release()
    worker.postMessage({ action: 'suspend', value: paused })
    transmit({ type: paused ? 'pause' : 'resume' })
    status(paused ? 'Paused · Simulation frozen' : 'Resuming')
    log(paused ? 'Paused' : 'Resuming')
    refresh()
    if (!paused) for (const packet of queued.splice(0)) handle(packet)
  }
  function authorize(source, action) {
    if (source === 'system') return null
    if (source === 'agent' && (!run || screen || paused)) return 'Agent does not have control'
    if (isScreen()) {
      if (!['manual', 'screen'].includes(source) || action === 'demo') return 'Computer Use in control'
      if (action !== 'stop' && computer.locked()) return 'Wait for the current action to finish'
    }
    if (run && (paused || source !== 'agent')) {
      if (Date.now() - lastDenied > 1600) {
        warning('Click Take Over or press Esc')
        lastDenied = Date.now()
      }
      return 'Controls locked'
    }
    return null
  }
  function event(e) {
    if (isScreen() && ['manual', 'screen'].includes(e.source)) computer.event(e)
    if (e.action === 'layout') {
      originZ = null
      refresh()
    } else if (isScreen() && e.status !== 'executing') refresh()
    if (!run || e.source === 'system' || e.source === 'api' || e.error?.code === 'CONTROL_LOCKED')
      return
    const label = describe(e)
    if (e.status === 'executing') {
      lastAction = label
      showTool(label, true)
      status('Running tool')
    } else {
      const outcome = e.ok ? 'Executed' : e.error.message
      log(label + ' · ' + outcome)
      if (e.ok && e.action === 'grasp')
        log(
          (e.observation.grasp_controller === 'direct' ? 'Direct · Policy off · ' : 'RL64 · ') +
            e.observation.policy_ticks +
            ' frames · Contacts: ' +
            Object.values(read().counts).reduce((total, obj) => total + obj.hand, 0),
        )
      if (lastAction === label || !e.ok) showTool(label + ' · ' + outcome)
      if (!paused) status(e.ok ? 'Observation received' : 'Action rejected')
    }
  }
  function observeFrame(s) {
    if (isScreen()) return computer.frame(s)
    if (!expanded) return
    const o = observe(s)
    say('palmXYZ', triplet(o.palm_mm))
    const name = focusName(s)
    say('observedName', (name === 'Can' ? 'Can' : name) + ' XYZ')
    say('canXYZ', triplet(o.objects_mm[name]))
    say(
      'delta',
      (originZ === null ? '—' : (o.objects_mm[name][2] - originZ).toFixed(1) + ' mm') +
        ' / ' +
        s.counts[name].hand,
    )
    $('start').disabled = !canStart(s)
  }
  function chooseScreen(value) {
    if (screen === value || run) return
    release()
    if (screen) computer.leave()
    screen = value
    socket?.close()
    socket = identity = null
    clear()
    if (screen) computer.enter()
    else connect()
    refresh()
  }
  $('enterAgent').onclick = enter
  $('fold').onclick = enter
  $('retry').onclick = connect
  $('start').onclick = start
  $('pause').onclick = togglePause
  $('halt').onclick = () => {
    finish(true)
    status('Stopped')
    showTool('Stop and hold')
    log('Stopped by user')
  }
  $('takeover').onclick = takeOver
  $('screen').onclick = () => chooseScreen(true)
  $('external').onclick = () => chooseScreen(false)
  $('task').oninput = refresh
  clear()
  return {
    enter,
    authorize,
    event,
    observeFrame,
    escape() {
      if (!run && !expanded && $('activity').hidden) return false
      takeOver()
      return true
    },
    busy: () => !!run || (isScreen() && computer.locked()),
    previews: computer.previews,
    discrete(key, fine) {
      if (!isScreen()) return false
      computer.discrete(key, fine)
      return true
    },
    isScreen,
  }
}
