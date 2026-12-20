import { shapes } from './shapes.js?v=play3'
import { createSimulation } from './simulation.js?v=grip1'

// Commands and ticks are serialized, including the asynchronous GRU call.
import { defaults } from './library.js'
const stock = await createSimulation().catch((error) => {
  postMessage({ failure: String(error) })
  throw error
})
let challenge = null
let sim = stock,
  playground,
  extras
const queue = []
let suspended = false,
  active = null
const results = []
let direction = null,
  remaining = 0,
  automatic = true,
  hidden = false,
  program = null,
  approach = 0
const stages = ['Prepare', 'Lower', 'Grasp', 'Lift', 'Return', 'Release', 'Retract']
const stepZ = (dz) => {
  const pose = sim.pose.slice()
  pose[2] += dz
  sim.move(pose)
}
function endDemo() {
  if (program === null) return
  program = null
  stock.configure(defaults, {})
  reset()
}
function reset() {
  sim.reset(13)
  // Give the wider default posture clear space above the can.
  if (!sim.c.neutral) stepZ(0.075)
  sim.d.qpos.set(sim.arm)
  sim.mj.mj_forward(sim.m, sim.d)
  remaining = 60
}
function stage(n) {
  if (n === 0) {
    // The scripted approach and finger targets are calibrated for the tall can.
    sim.configure([null, 'Can', null], {})
    sim.reset(6)
    if (sim.c.neutral) {
      sim.prepare(6)
      approach = 0
    }
  }
  if (n === 1 || n === 4) stepZ(-0.08)
  if (n === 2) sim.grasp()
  if (n === 3 || n === 6) stepZ(0.08)
  if (n === 5) sim.prepare(6)
  remaining = 60
  program = n
}
function command({ action, value }) {
  if (action === 'visibility') {
    hidden = value
    return
  }
  if (action === 'drive') {
    if (!value) {
      if (direction) sim.stopArm()
      direction = null
    } else {
      endDemo()
      direction = value
    }
    return
  }
  if (action === 'auto_pause') {
    automatic = value
    return
  }
  if (action === 'set_grasp_options') {
    const [opening, usePolicy] = value
    if (!Number.isFinite(opening) || opening < 0 || opening > 100 || typeof usePolicy !== 'boolean')
      throw Error('Choose 0–100% opening and a boolean policy flag')
    if (program !== null || suspended || direction || sim.moving || ['DIRECT','POLICY'].includes(sim.mode))
      throw Error('Wait for the current motion to finish')
    const changed = sim.options.opening !== opening
    Object.assign(sim.options, {opening, usePolicy})
    // Never open a held grasp when changing the next grasp's settings.
    if (changed && sim.mode === 'PREGRASP') {
      sim.prepare(sim.id)
      remaining = 30
      return
    }
    return 'configured'
  }
  if (action === 'challenge') {
    if (program !== null || suspended) throw Error('Stop the current task first')
    const { shape, mode } = value
    const approach = shapes[shape]
    direction = null
    challenge = shape
    sim = approach.extra ? playground : stock
    sim.configure([null, shape, null], approach.extra ? extras : {})
    reset()
    const { m, d } = sim
    const q = m.jnt_qposadr[m.body_jntadr[sim.objects[shape]]]
    if (approach.crosswise) d.qpos.set([Math.SQRT1_2,0,0,Math.SQRT1_2], q+3)
    if (mode === 'random') {
      d.qpos[q] += (Math.random() - .5) * .09
      d.qpos[q + 1] += (Math.random() - .5) * .14
    }
    sim.prepare(approach.id)
    sim.move([(500-approach.dx)/1000, -approach.dy/1000, (approach.z+100)/1000, 0, approach.pitch, 0])
    return
  }
  if (challenge && ['reset', 'demo', 'layout'].includes(action)) {
    challenge = null
    sim = stock
    stock.configure(defaults, {})
  }
  if (action === 'layout') {
    if (program !== null || suspended) throw Error('Stop the current task first')
    const original = value.length === 3 && value.every((name, i) => name === defaults[i])
    if (!original) playground.configure(value, extras)
    sim = original ? stock : playground
    direction = null
    reset()
    return
  }
  if (action === 'demo') {
    if (sim !== stock) throw Error('Restore the default objects for Demo Replay')
    direction = null
    if (program === null) stage(0)
    else endDemo()
    return
  }
  endDemo()
  if (!['select_grasp', 'release', 'align', 'grasp'].includes(action)) direction = null
  switch (action) {
    case 'lower_to_object': {
      if (!challenge || sim.mode !== 'PREGRASP' || sim.transition || sim.moving)
        throw Error('Wait for the lift pregrasp')
      // A narrower pregrasp can extend farther down. Keep collision checks
      // for the whole path, trying less descent in 5 mm increments.
      const pose = sim.pose.slice()
      pose[0] += value[0] / 1000
      pose[1] += value[1] / 1000
      for (let mm = 100; mm >= 60; mm -= 5) {
        pose[2] = sim.pose[2] - mm / 1000
        try {
          sim.move(pose)
          break
        } catch (err) {
          if (err.reason !== 'COLLISION_RISK' || mm === 60) throw err
        }
      }
      break
    }
    case 'move':
    case 'rotate': {
      const pose = sim.pose.slice(),
        translation = action === 'move'
      value.forEach((x, i) => (pose[i + (translation ? 0 : 3)] += translation ? x / 1000 : x))
      sim.move(pose)
      break
    }
    case 'open_hand':
      sim.openHand()
      break
    case 'select_grasp':
      sim.prepare(value[0])
      break
    case 'release':
    case 'pregrasp':
      sim.prepare(sim.id)
      break
    case 'reset':
      reset()
      return
    case 'stop':
      sim.hold()
      automatic = true
      remaining = 0
      return
    case 'align':
      sim.options.opening = 0
      sim.prepare(value ?? sim.id)
      break
    case 'grasp':
      sim.grasp()
      break
    case 'pose':
      sim.move(value.map((x, i) => (i < 3 ? x / 1000 : x)))
      break
    default:
      throw Error('Unknown action')
  }
  remaining = 60
}
function drive() {
  const { axes, fine } = direction
  // Derive from the actual pose so a held input can never build up travel.
  if (sim.moving) sim.stopArm()
  const norm = Math.max(1, Math.hypot(...axes.slice(0, 3)))
  sim.move(sim.pose.map((x, i) => x + axes[i] * (i < 3 ? 0.004 / norm : 1.05) * (fine ? 0.2 : 1)))
  remaining = 60
}
// Read contact pairs directly, including non-tip finger links. No change to the policy observation.
function sensors() {
  const { d, m, c } = sim
  const counts = Object.fromEntries(Object.keys(sim.objects).map((n) => [n, { hand: 0, table: 0 }]))
  const byId = new Map(Object.entries(sim.objects).map(([n, id]) => [id, counts[n]]))
  const contacts = d.contact
  try {
    for (let i = 0; i < d.ncon; i++) {
      const pair = contacts.get(i)
      try {
        const ids = Array.from(pair.geom, (g) => m.geom_bodyid[g])
        for (const id of ids) {
          const count = byId.get(id)
          if (!count) continue
          if (ids.includes(0)) count.table++
          if (ids.some((other) => other >= c.palm && other < c.objects.Can)) count.hand++
        }
      } finally {
        pair.delete()
      }
    }
  } finally {
    contacts.delete()
  }
  const row = sim.rows.at(-1)
  const forces = row
    ? Array.from(
        { length: 5 },
        (_, i) => Math.round(Math.hypot(...row.slice(72 + i * 3, 75 + i * 3)) * 100) / 10,
      )
    : null
  return {
    counts,
    custom: sim !== stock,
    blockZ: Array.from(d.xmat.slice(c.objects.Block * 9 + 6, c.objects.Block * 9 + 9)),
    canContacts: counts.Can?.hand ?? 0,
    tableContacts: counts.Can?.table ?? 0,
    forces,
    upright: +d.xmat[c.objects.Can * 9 + 8].toFixed(3),
    time: +d.time.toFixed(3),
  }
}
function settle(status, error) {
  if (active) results.push({ token: active, status, error })
  active = null
}
function submit(msg) {
  const { action, token, value } = msg
  if (action === 'suspend') {
    suspended = value
    return
  }
  if (action === 'visibility') return command(msg)
  if (action === 'stop') suspended = false
  try {
    if (command(msg) === 'configured') {
      results.push({token, status:'completed'})
      return
    }
    settle('cancelled', { code: 'INTERRUPTED', message: 'Action interrupted' })
    active = token
    if (['drive', 'auto_pause', 'stop'].includes(action)) settle('completed')
  } catch (e) {
    results.push({
      token,
      status: 'rejected',
      error: { code: 'INVALID_STATE', message: e.message, reason: e.reason },
    })
  }
}
function send() {
  postMessage({
    results: results.splice(0),
    state: {
      ...sensors(),
      challenge,
      suspended,
      ...sim.state(),
      automatic,
      paused: suspended || (remaining === 0 && automatic),
      stage: program === null ? null : stages[program],
      step: program,
    },
  })
}
function issue(error) {
  postMessage({ error: error.message || String(error) })
}
let busy = false,
  timer
async function pump() {
  if (busy) return
  busy = true
  const start = performance.now()
  try {
    while (queue.length) {
      try {
        submit(queue.shift())
      } catch (e) {
        issue(e)
      }
    }
    if (!hidden && !suspended) {
      if (direction)
        try {
          drive()
        } catch (e) {
          direction = null
          sim.stopArm()
          issue(e)
        }
      if (remaining || !automatic) {
        await sim.tick()
        remaining = Math.max(0, remaining - 1)
        if (!remaining && sim.moving) remaining = 1
        if (!remaining && program !== null) {
          if (program === 0 && sim.c.neutral && approach < 3) {
            // Start from the flat hand and rotate above the table before descending.
            const [z, pitch] = [
              [0.375, 30],
              [0.375, 60],
              [0.3, 60],
            ][approach++]
            sim.move([0.47, -0.02, z, 0, pitch, 0])
            remaining = 60
          } else if (program === stages.length - 1) endDemo()
          else stage(program + 1)
        }
      }
    }
  } catch (e) {
    endDemo()
    direction = null
    sim.hold()
    automatic = true
    remaining = 0
    settle('failed', { code: 'SIMULATION_ERROR', message: e.message })
    issue(e)
  } finally {
    if (!remaining && program === null) settle('completed')
    send()
    busy = false
    if (queue.length || (!suspended && !hidden && (remaining || !automatic || direction)))
      timer = setTimeout(pump, Math.max(0, 1000 / 30 - (performance.now() - start)))
    else timer = null
  }
}
onmessage = async (e) => {
  if (e.data.action === 'prepare_library') {
    try {
      extras = e.data.extras
      playground ??= await createSimulation(undefined, stock)
      playground.options = stock.options
      // Thin objects need firmer contact than the default soft finger pads.
      const {m} = playground
      for (const [name, item] of Object.entries(shapes)) {
        if (!item.precision) continue
        const b = extras[name].body
        const first = m.body_geomadr[b]
        for (let g = first; g < first + m.body_geomnum[b]; g++) {
          m.geom_priority[g] = 1
          m.geom_solref[2*g] = .005
          m.geom_solimp[5*g] = .96
          m.geom_solimp[5*g+1] = .995
          m.geom_margin[g] = .0007
        }
      }
      postMessage({ libraryReady: true })
    } catch (err) {
      postMessage({ libraryReady: false, error: String(err) })
    }
    return
  }
  queue.push(e.data)
  if (timer == null && !busy) pump()
}
// Project the desired finger joints into the palm frame using the scratch IK data.
// No changes to the live simulation or to the user's camera.
function thumbnail(goal) {
  const { test: d, mj, m, c } = sim
  d.qpos.set(goal.desired_q, 7)
  mj.mj_kinematics(m, d)
  const base = c.palm * 3,
    matrix = c.palm * 9
  function point(body) {
    const axis = (i) =>
      1000 *
      [0, 1, 2].reduce(
        (a, k) => a + (d.xpos[body * 3 + k] - d.xpos[base + k]) * d.xmat[matrix + 3 * k + i],
        0,
      )
    return [Math.round(0.65 * axis(0) - 0.76 * axis(1)), Math.round(-axis(2) + 0.2 * axis(0))]
  }
  return c.tips.map((tip, i) => [tip - (i ? 3 : 4), tip - 2, tip - 1, tip + 1].map(point))
}
postMessage({
  goals: sim.c.goals.map((g) => g.grasp_id),
  previews: Object.fromEntries(sim.c.goals.map((g) => [parseInt(g.grasp_id), thumbnail(g)])),
})
reset()
pump()
