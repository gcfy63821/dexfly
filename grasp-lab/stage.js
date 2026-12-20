
import { unpack } from './library.js'
import * as T from 'three'
import { OrbitControls } from './lib/three/OrbitControls.js'

async function geometry() {
  return JSON.parse(new TextDecoder().decode(await unpack('geometry.gz')))
}
function metricGrid() {
  const pts = []
  for (let i = -14; i <= 14; i++) {
    for (let j = -12; j <= 12; j++) {
      const x = 0.45 + i * 0.05,
        y = j * 0.05
      pts.push(x - 0.002, y, 0, x + 0.002, y, 0, x, y - 0.002, 0, x, y + 0.002, 0)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
  return new T.LineSegments(
    g,
    new T.LineBasicMaterial({ color: 0x55564c, transparent: true, opacity: 0.32 }),
  )
}
function shade() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d'),
    g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(39,32,22,.73)')
  g.addColorStop(0.48, 'rgba(39,32,22,.26)')
  g.addColorStop(1, 'rgba(39,32,22,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(c)
}
export async function stage(host, onMove) {
  const loaded = geometry()
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.VSMShadowMap
  host.appendChild(renderer.domElement)
  const scene = new T.Scene()
  scene.background = new T.Color(0xefefeb)
  scene.fog = new T.Fog(0xefefeb, 1.65, 3.35)
  const camera = new T.PerspectiveCamera(34, 1, 0.015, 50)
  camera.up.set(0, 0, 1)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.minDistance = 0.18
  controls.maxDistance = 2.48
  controls.maxPolarAngle = Math.PI * 0.49
  const sky = new T.HemisphereLight(0xfffdfa, 0xd1d7e1, 1.77)
  sky.position.set(0, 0, 1)
  const light = new T.DirectionalLight(0xfffcf4, 1.83)
  light.position.set(0.72, -1.55, 2.34)
  light.target.position.set(0.31, 0, 0.14)
  light.castShadow = true
  light.shadow.mapSize.set(1024, 1024)
  light.shadow.radius = 14
  light.shadow.blurSamples = 12
  light.shadow.bias = -0.00014
  light.shadow.normalBias = 0.0007
  Object.assign(light.shadow.camera, { left: -1, right: 1, bottom: -1, top: 1, near: 0.1, far: 5 })
  const edge = new T.DirectionalLight(0xe6efff, 1.4)
  edge.position.set(-1, 1.5, 0.55)
  scene.add(sky, light, light.target, edge)
  const floor = new T.Mesh(new T.PlaneGeometry(25, 25), new T.MeshStandardMaterial({ color: 0xe0e1de }))
  floor.receiveShadow = true
  floor.position.z = -0.0003
  scene.add(floor, metricGrid())
  const texture = shade()
  function shadow(width, height) {
    const obj = new T.Mesh(
      new T.PlaneGeometry(width, height),
      new T.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
      }),
    )
    obj.position.z = 0.0001
    scene.add(obj)
    return obj
  }
  shadow(0.48, 0.365).position.x = -0.036
  const palette = { Can: 0xfa671e, Ball: 0x709789, Block: 0x54678d }
  const sizes = { Ball: 0.036, Can: 0.07, Block: 0.04 }
  const metal = new T.MeshStandardMaterial({ color: 0xd4d4cf, metalness: 0.28, roughness: 0.33 })
  const extras = new Map()
  const { elbow } = await fetch('./data/home.json').then(r => r.json())
  const bracket = new T.Group()
  bracket.matrixAutoUpdate = false
  for (const part of elbow.parts) {
    const shape = part.length
      ? new T.CylinderGeometry(part.radius, part.radius, part.length, 48).rotateX(Math.PI / 2)
      : new T.SphereGeometry(part.radius, 48, 32)
    shape.applyMatrix4(new T.Matrix4().set(...part.matrix))
    const mesh = new T.Mesh(shape, new T.MeshStandardMaterial({
      color: part.material === 'collar' ? 0x929da9 : 0x37404a,
      roughness: 0.42, metalness: 0.2,
    }))
    mesh.castShadow = mesh.receiveShadow = true
    bracket.add(mesh)
  }
  scene.add(bracket)
  const parts = (await loaded)
    .filter((x) => x.name !== 'table')
    .map(({ name, index, color, vertices, faces }) => {
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
      geo.setIndex(faces)
      geo.computeVertexNormals()
      const hand = name.startsWith('right_')
      const tint =
        palette[name] ??
        (hand
          ? name.includes('elastomer')
            ? 0x939b99
            : 0x373c40
          : new T.Color('rgb(' + color.join(',') + ')'))
      const mesh = new T.Mesh(
        geo,
        new T.MeshStandardMaterial({
          color: tint,
          side: T.DoubleSide,
          flatShading: name === 'Block',
          roughness: hand ? 0.45 : 0.56,
          metalness: hand ? 0.15 : 0.05,
        }),
      )
      mesh.matrixAutoUpdate = false
      mesh.castShadow = mesh.receiveShadow = true
      if (name === 'Can') {
        const lid = new T.Mesh(new T.CircleGeometry(0.031, 64), metal)
        lid.position.z = 0.0701
        mesh.add(lid)
        for (const s of [-1, 1]) {
          const rim = new T.Mesh(new T.TorusGeometry(0.031, 0.001, 10, 64), metal)
          rim.position.z = s * 0.0695
          mesh.add(rim)
        }
        const tab = new T.Mesh(new T.TorusGeometry(0.007, 0.0016, 12, 32), metal)
        tab.position.set(0.004, 0, 0.071)
        tab.scale.x = 1.5
        tab.castShadow = true
        mesh.add(tab)
      }
      scene.add(mesh)
      return { mesh, index, name, contact: palette[name] ? shadow(0.14, 0.13) : null }
    })
  let requested = false
  function repaint() {
    if (requested) return
    requested = true
    requestAnimationFrame(() => {
      const distance = camera.position.distanceTo(controls.target)
      scene.fog.near = distance + 0.13
      scene.fog.far = distance + 1.6
      renderer.render(scene, camera)
      requested = false
    })
  }
  const cameraButtons = document.querySelectorAll('[data-camera]')
  controls.addEventListener('change', () => {
    cameraButtons.forEach((b) => b.setAttribute('aria-pressed', false))
    repaint()
    onMove()
  })
  function resize() {
    camera.aspect = host.clientWidth / host.clientHeight
    camera.fov = 34 * Math.max(1, Math.min(2.05, 0.79 / camera.aspect))
    camera.updateProjectionMatrix()
    renderer.setSize(host.clientWidth, host.clientHeight)
    repaint()
  }
  new ResizeObserver(resize).observe(host)
  resize()
  const presets = {

    main: [
      [1.56, -1.16, 0.85],
      [0.275, 0, 0.264],
    ],
    side: [
      [2.06, 0, 0.515],
      [0.32, 0, 0.285],
    ],
    challenge: [
      [1.12, .36, .42],
      [.48, 0, .11],
    ],
    close: [
      [1.02, 0.28, 0.344],
      [0.46, 0, 0.164],
    ],
    top: [
      [0.34, -0.001, 1.5],
      [0.34, 0, 0],
    ],
  }
  function choose(id) {
    const [pos, focus] = presets[id]
    camera.position.set(...pos)
    controls.target.set(...focus)
    controls.update()
    cameraButtons.forEach((b) => b.setAttribute('aria-pressed', b.dataset.camera === id))
    document
      .querySelectorAll('[data-view]')
      .forEach((btn) => btn.classList.toggle('selected', btn.dataset.view === id))
  }
  choose('main')
  return {
    choose,
    eye: () => camera.position.toArray(),

    forward() {
      const dir = camera.getWorldDirection(new T.Vector3())
      dir.z = 0
      dir.normalize()
      return [dir.x, dir.y]
    },
    library(items) {
      for (const [name, item] of Object.entries(items)) {
        if (extras.has(name)) continue
        const geo = new T.BufferGeometry()
        geo.setAttribute('position', new T.Float32BufferAttribute(item.vertices, 3))
        geo.setIndex(item.faces)
        geo.computeVertexNormals()
        const mesh = new T.Mesh(
          geo,
          new T.MeshStandardMaterial({ color: item.color, roughness: 0.55, side: T.DoubleSide }),
        )
        mesh.castShadow = mesh.receiveShadow = true
        mesh.visible = false
        mesh.matrixAutoUpdate = false
        scene.add(mesh)
        extras.set(name, mesh)
      }
    },
    draw(frame) {
      const {transforms,objects,objectFrames,mount}=frame
      // Original direct-mount recordings have no mount field.
      bracket.visible = mount === 'elbow'
      if (bracket.visible) {
        const [x, y, z, ...r] = transforms[elbow.geom]
        bracket.matrix.set(r[0], r[1], r[2], x, r[3], r[4], r[5], y, r[6], r[7], r[8], z, 0, 0, 0, 1)
        bracket.matrixWorldNeedsUpdate = true
      }
      for (const [name, mesh] of extras) {
        mesh.visible = !!objects[name]
        if (!mesh.visible) continue
        const [x, y, z] = objects[name],
          r = objectFrames[name].rotation
        mesh.matrix.set(r[0], r[1], r[2], x, r[3], r[4], r[5], y, r[6], r[7], r[8], z, 0, 0, 0, 1)
        mesh.matrixWorldNeedsUpdate = true
      }
      for (const { mesh, index, name, contact } of parts) {
        if (contact) mesh.visible = contact.visible = !!objects[name]
        const [x, y, z, ...r] = transforms[index]
        mesh.matrix.set(r[0], r[1], r[2], x, r[3], r[4], r[5], y, r[6], r[7], r[8], z, 0, 0, 0, 1)
        mesh.matrixWorldNeedsUpdate = true
        if (name === 'Block' && mesh.visible) {
          // Old recordings retain the original 60 × 60 × 80 mm box.
          const [w, h, depth] = objectFrames.Block.size
          mesh.matrix.scale(new T.Vector3(w / 0.06, h / 0.06, depth / 0.08))
          sizes.Block = depth / 2
        }
        if (contact) {
          contact.position.set(x, y, 0.0001)
          contact.material.opacity = Math.min(1, Math.exp((sizes[name] - z) * 36))
        }
      }
      repaint()
    },
  }
}
