// The worker is the sole owner of MuJoCo. A request resolves against the frame
// that ended the action, never against the old state at postMessage time.
const dimensions = {
  move: ['dx', 'dy', 'dz'],
  lower_to_object: ['dx', 'dy'],
  rotate: ['droll', 'dpitch', 'dyaw'],
  set_grasp_options: ['opening', 'use_policy'],
  select_grasp: ['id'],
  get_state: [],
  get_observation: [],
  open_hand: [],
  pregrasp: [],
  grasp: [],
  release: [],
  stop: [],
  reset: [],
}
const round = (x) => Math.round(x * 10) / 10
const mm = (a) => a.map((x) => round(x * 1000))
const units = { frame: 'world', position: 'mm', rotation: 'deg', orientation: 'fixed XYZ', force: 'N' }
export function observe(s) {
  if (!s) return null
  return {
    units: {
      ...units,
      orientation: s.home === 'flat' ? 'fixed XYZ relative to palm-down' : 'fixed XYZ',
    },
    mount: s.mount,
    challenge: s.challenge,
    ...(s.challenge ? { target_contacts: s.counts[s.challenge] } : {}),
    home: s.home,
    transitioning: s.transitioning,
    palm_mm: mm(s.palm),
    target_mm: mm(s.target.slice(0, 3)),
    target_rpy_deg: s.target.slice(3).map(round),
    objects_mm: Object.fromEntries(Object.entries(s.objects).map(([k, v]) => [k, mm(v)])),
    ...(s.custom
      ? {
          camera_mm: s.eye ? mm(s.eye) : null,
          object_details: Object.fromEntries(
            Object.entries(s.objectFrames).map(([name, o]) => [
              name,
              {
                size_mm: mm(o.size),
                rotation_world: o.rotation.map((v) => +v.toFixed(4)),
                grasp_ids: o.grasps,
                ...s.counts[name],
              },
            ]),
          ),
        }
      : {}),
    block_contacts: s.counts.Block ?? null,
    block_z_axis: s.objects.Block ? s.blockZ : null,
    can_table_contacts: s.tableContacts,
    can_hand_contacts: s.canContacts,
    can_upright_cos: s.objects.Can ? s.upright : null,
    tip_force_N: s.forces?.slice() ?? null,
    grasp_id: s.id,
    opening: s.opening,
    use_policy: s.usePolicy,
    grasp_controller: s.graspController,
    grasp_name: s.goal,
    mode: s.mode,
    policy_ticks: s.ticks,
    history: s.history,
    ready: !s.transitioning && s.mode === 'PREGRASP' && s.history === 8,
    moving: s.moving,
    paused: s.paused,
    sim_time_s: s.time,
  }
}
export function controller(worker, read, authorize, event) {
  let seq = 0
  const pending = new Map()
  function finish({ token, status, error }) {
    const req = pending.get(token)
    if (!req) return
    pending.delete(token)
    const result = {
      ...req.info,
      status,
      ok: status === 'completed',
      observation: observe(read()),
      elapsed_ms: Math.round(performance.now() - req.start),
      error: error || null,
    }
    if (req.info.action === 'get_state' && result.ok) {
      const { transforms, ...state } = read()
      result.state = structuredClone(state)
      result.state_units = 'm, deg, N, s'
    }
    event(result)
    req.resolve(result)
  }
  function submit(action, args = {}, source = 'api', id, internal = false) {
    const token = ++seq
    return new Promise((resolve) => {
      const info = { id: id ?? String(token), source, action, args }
      pending.set(token, { info, resolve, start: performance.now() })
      const reject = (code, message) => finish({ token, status: 'rejected', error: { code, message } })
      if (!read()) return reject('NOT_READY', 'Simulation loading')
      const fields = Object.hasOwn(dimensions, action) ? dimensions[action] : null
      if (!internal) {
        if (typeof action !== 'string' || !fields) return reject('INVALID_ACTION', 'Unknown action')
        if (
          !args ||
          typeof args !== 'object' ||
          Array.isArray(args) ||
          Object.keys(args).length !== fields.length ||
          fields.some((k) => k === 'use_policy' ? typeof args[k] !== 'boolean' : !Number.isFinite(args[k]))
        )
          return reject('BAD_ARGS', 'Invalid argument names, count or types')
        if (action === 'set_grasp_options' && (args.opening < 0 || args.opening > 100))
          return reject('OUT_OF_RANGE', 'Opening must be between 0 and 100')
        if (
          action === 'select_grasp' &&
          (!Number.isInteger(args.id) ||
            !document.querySelector('#choices [data-id="' + args.id + '"]'))
        )
          return reject('BAD_GRASP', 'Unknown grasp')
        if (
          ['move', 'lower_to_object', 'rotate'].includes(action) &&
          fields.some(
            (k) => Math.abs(args[k]) > (action !== 'rotate' ? 120 : source === 'screen' ? 90 : 30),
          )
        )
          return reject('OUT_OF_RANGE', 'Per-axis limit: 120 mm or 30°')
        if (action === 'get_state' || action === 'get_observation')
          return finish({ token, status: 'completed' })
      }
      if (source === 'agent' && action === 'move') {
        const s = observe(read())
        const bounds = [
          [230, 690],
          [-380, 380],
          [s.challenge || s.objects_mm.Block ? 140 : 160, 580],
        ]
        if (
          fields.some(
            (k, i) =>
              s.target_mm[i] + args[k] < bounds[i][0] || s.target_mm[i] + args[k] > bounds[i][1],
          )
        )
          return reject('WORKSPACE', 'Outside the agent wrist workspace')
      }
      const denied = authorize(source, action)
      if (denied) return reject('CONTROL_LOCKED', denied)
      if (
        !internal &&
        action !== 'stop' &&
        [...pending.values()].some((r) => r.info !== info && r.exclusive)
      )
        return reject('BUSY', 'Wait for the current action to finish')
      if (action === 'stop') for (const r of pending.values()) r.exclusive = false
      pending.get(token).exclusive = !internal && action !== 'stop'
      const value = fields ? fields.map((k) => args[k]) : args
      event({ ...info, status: 'executing' })
      worker.postMessage({ action, value, token })
    })
  }
  const request = (r, source = 'api') => submit(r?.action, r?.args ?? {}, source, r?.id)
  const api = { request: (r) => request(r) }
  for (const [action, fields] of Object.entries(dimensions)) {
    api[action] = (...values) =>
      submit(action, Object.fromEntries(values.map((v, i) => [fields[i] ?? 'extra', v])))
  }
  function manual(action, value) {
    if (action === 'open') {
      action = value == null ? 'release' : 'select_grasp'
      value = value == null ? {} : { id: value }
    } else if (action === 'Z') {
      action = 'move'
      value = { dx: 0, dy: 0, dz: value }
    }
    return submit(
      action,
      value ?? (Object.hasOwn(dimensions, action) ? {} : null),
      'manual',
      undefined,
      true,
    )
  }
  return { api, request, finish, manual }
}
