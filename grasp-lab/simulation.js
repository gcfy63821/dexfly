import { unpack, originals, defaults } from './library.js'
import loadMuJoCo from './lib/mujoco.js'
import * as ort from './lib/ort.wasm.min.mjs'
import { Matrix4, Quaternion, Euler } from './lib/three/three.module.min.js'

const clamp = (v, lo = -1, hi = 1) => Math.max(lo, Math.min(hi, v))
const rad = Math.PI / 180
const f = Math.fround
const vector = (n) => new Float64Array(n)
const xyz = (a, id) => Array.from(a.subarray(id * 3, id * 3 + 3))

export async function createSimulation(
  legacy = new URLSearchParams(location.search).get('pose') === 'legacy',
  base = null,
) {
  ort.env.wasm.numThreads = 1
  const [mj, config, model, session] = await Promise.all([
    base?.mj ?? loadMuJoCo(),
    fetch('./data/config.json').then((x) => x.json()),
    base ? unpack('playground.gz') : fetch('./data/fr3.mjb').then((x) => x.arrayBuffer()),
    base?.session ?? ort.InferenceSession.create('./data/rl64.onnx', { executionProviders: ['wasm'] }),
  ])
  const fs = new mj.MjVFS()
  fs.addBuffer('fr3.mjb', new Uint8Array(model))
  const m = mj.MjModel.mj_loadModel('fr3.mjb', fs)
  fs.delete()
  const home = await (await fetch('./data/home.json')).json()
  config.openHand = home.neutral
  // All free object bodies follow the robot in both compiled scenes.
  for (let i = 0; i < m.ngeom; i++) {
    if (m.geom_bodyid[i] < config.objects.Can) continue
    for (let k = 0; k < 3; k++) m.geom_friction[3 * i + k] *= 1.25
  }
  // Resize the original box in both scenes, retaining its mass and friction.
  const block = config.objects.Block
  const geom = m.body_geomadr[block]
  const side = originals.Block.size[0]
  m.geom_size.fill(side / 2, geom * 3, geom * 3 + 3)
  m.geom_rbound[geom] = Math.sqrt(3) * side / 2
  m.body_inertia.fill(m.body_mass[block] * side ** 2 / 6, block * 3, block * 3 + 3)
  if (!legacy) {
    Object.assign(config, home)
    // Fuse the two URDF fixed joints without renumbering hand or sensor bodies.
    m.body_pos.set(home.elbow.pos, 3 * config.palm)
    m.body_quat.set(home.elbow.quat, 4 * config.palm)
    const scratch = new mj.MjData(m)
    mj.mj_setConst(m, scratch)
    scratch.delete()
    // Preserve the existing soft stops and finger contact settings on the stock model.
    for (let i = 7; i < 29; i++) {
      m.jnt_margin[i] = 0.006
      m.jnt_solref[2 * i] = 0.004
      m.jnt_solimp[5 * i] = 0.99
      m.jnt_solimp[5 * i + 1] = 0.999
    }
    for (let i = 0; i < m.ngeom; i++) {
      const body = m.geom_bodyid[i]
      // Use the existing collision hulls. Keep finger-to-finger pairs filtered.
      if (body >= config.palm && body < config.objects.Can) {
        m.geom_solref[i * 2] = 0.016
        m.geom_conaffinity[i] = 10
      } else if (body >= 3 && body < config.palm) {
        m.geom_contype[i] = 8
        m.geom_conaffinity[i] = 11
      } else if (body === 0 || body >= config.objects.Can) {
        m.geom_conaffinity[i] = 11
      }
      m.body_contype[body] = m.geom_contype[i]
      m.body_conaffinity[body] = m.geom_conaffinity[i]
    }
  }
  return new Simulation(mj, m, config, session)
}

// Solve (J Jᵀ + λI) x = error by elimination. The damping makes pivots positive.
function solve(J, error) {
  const a = J.map((row, i) => [
    ...J.map((r, j) => row.reduce((v, x, k) => v + x * r[k], i === j ? 0.0001 : 0)),
    error[i],
  ])
  for (let k = 0; k < 6; k++) {
    const pivot = a[k][k]
    for (let j = k; j <= 6; j++) a[k][j] /= pivot
    for (let i = 0; i < 6; i++)
      if (i !== k) {
        const scale = a[i][k]
        for (let j = k; j <= 6; j++) a[i][j] -= scale * a[k][j]
      }
  }
  return Array.from({ length: 7 }, (_, j) => J.reduce((sum, row, i) => sum + row[j] * a[i][6], 0))
}

export class Simulation {
  constructor(mj, m, c, session) {
    Object.assign(this, { mj, m, c, session })
    this.d = new mj.MjData(m)
    this.test = new mj.MjData(m)
    this.jp = new mj.DoubleBuffer(3 * m.nv)
    this.jr = new mj.DoubleBuffer(3 * m.nv)
    this.buf = new mj.DoubleBuffer(6)
    this.goals = new Map(c.goals.map((g) => [parseInt(g.grasp_id), g]))
    this.zero = new Quaternion().setFromEuler(new Euler(0, c.neutral ? Math.PI / 2 : 0, 0))
    this.options = {opening: 100, usePolicy: true}
    this.configure(defaults, {})
    this.reset()
  }
  configure(layout, extras) {
    const ids = { ...this.c.objects }
    for (const [name, item] of Object.entries(extras)) ids[name] = item.body
    const active = layout.filter(Boolean)
    if (
      layout.length !== 3 ||
      !active.length ||
      new Set(active).size !== active.length ||
      active.some((n) => !Object.hasOwn(ids, n))
    )
      throw Error('Invalid object layout')
    this.catalog = { ...originals, ...extras }
    this.layout = layout
    this.objects = Object.fromEntries(active.map((n) => [n, ids[n]]))
    this.parked = []
    for (const [name, id] of Object.entries(ids)) {
      const slot = layout.indexOf(name)
      const j = this.m.body_jntadr[id]
      const q = this.m.jnt_qposadr[j]
      const pos =
        slot < 0 ? [id, 0, -1] : [slot === 1 ? 0.5 : 0.45, (slot - 1) * 0.19, this.catalog[name].height]
      this.m.qpos0.set(pos, q)
      if (slot < 0) this.parked.push([q, this.m.jnt_dofadr[j]])
    }
  }
  reset(id = 13) {
    this.mj.mj_resetData(this.m, this.d)
    this.pose = [...this.c.start]
    this.arm = [...this.c.arm]
    this.d.qpos.set(this.arm)
    this.prepare(id)
    this.transition = null
    if (this.c.neutral) {
      this.mode = 'NEUTRAL'
      this.target = Float64Array.from(this.c.neutral)
    }
    this.d.qpos.set(this.target ?? this.pre, 7)
    this.mj.mj_forward(this.m, this.d)
  }
  prepare(id) {
    const goal = this.goals.get(id)
    if (!goal) throw Error('Invalid grasp')
    this.id = id
    const fraction = this.options.opening / 100
    this.pre = Float32Array.from(goal.alignment_pregrasp_q,
      (aligned, i) => aligned + fraction * (goal.pregrasp_q[i] - aligned))
    this.controller = null
    this.context = Float32Array.from(
      goal.desired_q,
      (x, i) => f(f(x) - this.c.offset[i]) / this.c.scale[i],
    )
    this.transition = this.c.neutral ? { q: this.d.qpos.slice(7, 29), frame: 0 } : null
    this.mode = 'PREGRASP'
    this.ticks = 0
    this.rows = []
    this.previous = new Float32Array(22)
    this.target = null
  }
  openHand() {
    this.prepare(this.id)
    this.mode = 'NEUTRAL'
    this.target = Float64Array.from(this.c.openHand)
    this.transition = { q: this.d.qpos.slice(7, 29), frame: 0 }
  }
  grasp() {
    if (this.transition || this.mode !== 'PREGRASP' || this.rows.length < 8)
      throw Object.assign(Error('Release first and wait for the ready signal'), { reason: 'PREGRASP_REQUIRED' })
    this.controller = this.options.usePolicy ? 'policy' : 'direct'
    if (this.options.usePolicy) {
      this.mode = 'POLICY'
    } else {
      this.mode = 'DIRECT'
      this.transition = {q: this.target.slice(), frame: 0}
    }
  }
  hold() {
    this.transition = null
    this.mode = 'IDLE'
    this.target = this.d.qpos.slice(7, 29)
    this.rows = []
    this.ticks = 0
    this.stopArm()
  }
  stopArm() {
    this.arm = Array.from(this.d.qpos.subarray(0, 7))
    const e = new Euler().setFromQuaternion(
      this.orientation(this.d).multiply(this.zero.clone().invert()),
      'ZYX',
    )
    const rpy = [e.x, e.y, e.z].map((x) => x / rad)
    // Retain the Euler branch used by the deployed 150° start pose.
    if (Math.cos(this.pose[4] * rad) < 0) {
      rpy[0] += 180
      rpy[1] = 180 - rpy[1]
      rpy[2] += 180
    }
    this.pose = [
      ...xyz(this.d.xpos, this.c.palm),
      ...rpy.map((v, i) => v + 360 * Math.round((this.pose[i + 3] - v) / 360)),
    ]
  }
  orientation(d) {
    const a = d.xmat,
      i = this.c.palm * 9
    const matrix = new Matrix4().set(
      ...a.subarray(i, i + 3),
      0,
      ...a.subarray(i + 3, i + 6),
      0,
      ...a.subarray(i + 6, i + 9),
      0,
      0,
      0,
      0,
      1,
    )
    return new Quaternion().setFromRotationMatrix(matrix)
  }
  move(pose) {
    if (pose.length !== 6 || !pose.every(Number.isFinite) || pose[2] < 0.08)
      throw Object.assign(Error('Keep the palm at least 80 mm above the table'), { reason: 'HEIGHT_LIMIT' })
    const { mj, m, test: d, jp, jr, c } = this
    const desired = new Quaternion().setFromEuler(
      new Euler(...pose.slice(3).map((x) => x * rad), 'ZYX'),
    )
    desired.multiply(this.zero)
    d.qpos.set(this.d.qpos)
    d.qpos.set(this.arm)
    for (let iter = 0; iter < 100; iter++) {
      mj.mj_kinematics(m, d)
      mj.mj_comPos(m, d)
      const q = desired.clone().multiply(this.orientation(d).invert())
      const s = Math.hypot(q.x, q.y, q.z)
      const factor = s < 1e-10 ? 2 : ((2 * Math.atan2(s, Math.abs(q.w))) / s) * (q.w < 0 ? -1 : 1)
      const error = [
        ...xyz(d.xpos, c.palm).map((v, i) => pose[i] - v),
        q.x * factor,
        q.y * factor,
        q.z * factor,
      ]
      if (Math.hypot(...error) < 1e-5) {
        if (this.c.neutral) {
          const end = d.qpos.slice(0, 7)
          const from = this.d.qpos
          const n = Math.max(1, Math.ceil(Math.max(...end.map((x, i) => Math.abs(x - from[i]))) / 0.04))
          for (let k = 1; k <= n; k++) {
            for (let i = 0; i < 7; i++) d.qpos[i] = from[i] + ((end[i] - from[i]) * k) / n
            mj.mj_forward(m, d)
            if (this.collision(d))
              throw Object.assign(Error('Arm collision or table contact risk'), { reason: 'COLLISION_RISK' })
          }
        }
        this.arm = Array.from(d.qpos.subarray(0, 7))
        this.pose = pose
        return
      }
      mj.mj_jacBody(m, d, jp, jr, c.palm)
      const J = [jp, jr].flatMap((buf) =>
        [0, 1, 2].map((i) => buf.GetView().subarray(i * m.nv, i * m.nv + 7)),
      )
      const delta = solve(J, error)
      const scale = Math.max(1, Math.hypot(...delta) / 0.2)
      delta.forEach(
        (v, i) =>
          (d.qpos[i] = clamp(
            d.qpos[i] + v / scale,
            m.jnt_range[2 * i] + 0.005,
            m.jnt_range[2 * i + 1] - 0.005,
          )),
      )
    }
    throw Object.assign(Error('Out of reach. Adjust the approach angle'), { reason: 'UNREACHABLE' })
  }
  collision(d) {
    const pairs = d.contact
    try {
      for (let i = 0; i < d.ncon; i++) {
        const pair = pairs.get(i)
        try {
          const [a, b] = Array.from(pair.geom, (g) => this.m.geom_bodyid[g]).sort((a, b) => a - b)
          if (b >= this.c.objects.Can) continue
          if (pair.dist < -0.0005) return true
        } finally {
          pair.delete()
        }
      }
    } finally {
      pairs.delete()
    }
    return false
  }
  get moving() {
    return this.arm.some((x, i) => Math.abs(x - this.d.qpos[i]) > 1e-5)
  }
  // Observations use simulation time. No asynchronous hand/arm sensor streams.
  observe() {
    const { d, m, mj, c, buf } = this
    const row = new Float32Array(129)
    row.set(d.qpos.subarray(7, 29))
    row.set(d.qvel.subarray(7, 29), 22)
    row.set(this.previous, 44)
    mj.mj_objectVelocity(m, d, c.xbody, c.palm, buf, 1)
    row.set(buf.GetView().subarray(3), 66)
    row.set(buf.GetView().subarray(0, 3), 69)
    const forces = vector(15),
      world = vector(3)
    const contacts = d.contact
    try {
      for (let i = 0; i < d.ncon; i++) {
        const contact = contacts.get(i)
        try {
          for (let side = 0; side < 2; side++) {
            const body = m.geom_bodyid[contact.geom[side]],
              finger = c.tips.indexOf(body)
            if (finger < 0) continue
            mj.mj_contactForce(m, d, i, buf)
            const w = buf.GetView(),
              a = contact.frame
            for (let k = 0; k < 3; k++)
              world[k] = (side ? 1 : -1) * (a[k] * w[0] + a[3 + k] * w[1] + a[6 + k] * w[2])
            const t = 9 * body
            for (let k = 0; k < 3; k++)
              for (let j = 0; j < 3; j++) forces[3 * finger + k] += world[j] * d.xmat[t + 3 * j + k]
          }
        } finally {
          contact.delete()
        }
      }
    } finally {
      contacts.delete()
    }
    // Data is already ordered thumb to pinky. The two SDK reversals cancel.
    for (let finger = 0; finger < 5; finger++) {
      const tip = c.tips[finger] * 9,
        palm = c.palm * 9
      for (let k = 0; k < 3; k++) {
        const i = finger * 3 + k
        row[72 + i] = clamp(f(forces[i]), -40, 40) / 10
        let sum = 0
        for (let j = 0; j < 3; j++) {
          let rot = 0
          for (let l = 0; l < 3; l++) rot += d.xmat[palm + 3 * l + k] * d.xmat[tip + 3 * l + j]
          sum += f(rot) * f(forces[3 * finger + j])
        }
        row[87 + i] = clamp(sum, -40, 40) / 10
      }
    }
    row.fill(1, 102, 107)
    row.set(this.context, 107)
    if (!row.every(Number.isFinite)) throw Error('Invalid sensor data')
    return row
  }
  async infer(input) {
    const result = await this.session.run({ history: new ort.Tensor('float32', input, [1, 8, 129]) })
    return result.action.data
  }
  async policy() {
    if (this.transition) {
      const { q } = this.transition
      const direct = this.mode === 'DIRECT'
      const u = ++this.transition.frame / (direct ? 30 : 18)
      const alpha = u * u * (3 - 2 * u)
      const goal = direct ? this.goals.get(this.id).desired_q :
        this.mode === 'NEUTRAL' ? this.target : this.pre
      const next = q.map((x, i) => x + (goal[i] - x) * alpha)
      if (direct) this.target = next
      if (u >= 1) {
        this.transition = null
        if (direct) this.mode = 'FROZEN'
      }
      return next
    }
    if (this.mode === 'IDLE' || this.mode === 'NEUTRAL') return this.target
    const { offset, scale, alpha, limits } = this.c
    const row = this.observe()
    this.rows.push(row)
    if (this.rows.length > 8) this.rows.shift()
    const running = this.mode === 'POLICY'
    const output = running
      ? await this.infer(Float32Array.from(this.rows.flatMap((x) => Array.from(x))))
      : null
    const target = new Float32Array(22)
    for (let i = 0; i < 22; i++) {
      const frozen = this.mode === 'FROZEN'
      const raw = clamp(
        running ? output[i] : f(f((frozen ? this.target[i] : this.pre[i]) - offset[i]) / scale[i]),
      )
      this.previous[i] = raw
      const nominal = f(offset[i] + f(scale[i] * raw))
      const prev = this.target ? this.target[i] : row[i]
      const smoothed = f(f(f(alpha) * nominal) + f(f(1 - alpha) * prev))
      target[i] = frozen ? prev : clamp(smoothed, ...limits[i])
      if (!Number.isFinite(target[i]) || Math.abs(target[i] - row[i]) > 1.5)
        throw Error('Joint deviation too large. Reset the scene')
    }
    if (running && ++this.ticks === 30) this.mode = 'FROZEN'
    this.target = target
    return target
  }
  async tick() {
    const { mj, m, d } = this
    const target = await this.policy()
    const q = d.qpos,
      v = d.qvel,
      force = d.qfrc_applied,
      bias = d.qfrc_bias
    const delta = this.arm.map((x, i) => x - q[i])
    // Limit joint speed for the extra lever arm of the elbow adapter.
    const speed = this.c.elbow ? 0.65 : 0.8
    const divisor = Math.max(20, ...delta.map((x) => Math.abs(x) / (speed / 600)))
    const step = delta.map((x) => x / divisor),
      next = vector(7)
    for (let n = 0; n < 20; n++) {
      for (let i = 0; i < 7; i++) {
        next[i] = q[i] + step[i]
        v[i] = step[i] * 600
        force[i] = bias[i]
      }
      for (let i = 7; i < 29; i++) force[i] = bias[i] + clamp(4 * (target[i - 7] - q[i]) - 0.045 * v[i])
      mj.mj_step(m, d)
      q.set(next)
    }
    // Inactive free bodies stay outside the workspace, with no accumulated fall velocity.
    for (const [qi, vi] of this.parked ?? []) {
      q.set(m.qpos0.subarray(qi, qi + 7), qi)
      v.fill(0, vi, vi + 6)
    }
    mj.mj_forward(m, d)
  }
  state() {
    const { d, c } = this
    return {
      mount: this.c.elbow ? 'elbow' : 'direct',
      home: this.c.neutral ? 'flat' : 'legacy',
      transitioning: !!this.transition,
      goal: this.goals.get(this.id).grasp_id,
      id: this.id,
      align: this.options.opening === 0,
      opening: this.options.opening,
      usePolicy: this.options.usePolicy,
      graspController: this.controller,
      pregrasp: Array.from(this.pre),
      mode: this.mode,
      ticks: this.ticks,
      history: this.rows.length,
      moving: this.moving,
      target: this.pose,
      palm: xyz(d.xpos, c.palm),
      palmQuaternion: this.orientation(d).toArray(),
      objects: Object.fromEntries(
        Object.entries(this.objects).map(([name, id]) => [name, xyz(d.xpos, id)]),
      ),
      layout: this.layout,
      objectFrames: Object.fromEntries(
        Object.entries(this.objects).map(([name, id]) => [
          name,
          {
            rotation: Array.from(d.xmat.slice(9 * id, 9 * id + 9)),
            size: this.catalog[name].size,
            grasps: this.catalog[name].grasps ?? [],
          },
        ]),
      ),
      transforms: Array.from({ length: this.m.body_geomadr[c.objects.Block] + 1 }, (_, i) => [
        ...xyz(d.geom_xpos, i),
        ...d.geom_xmat.subarray(9 * i, 9 * i + 9),
      ]),
    }
  }
}
