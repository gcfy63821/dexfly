import { setLabel } from './button-mode.js'
import { unpack } from './library.js'
import { shapes } from './shapes.js?v=play3'

// Recorded frames never enter the live physics or the scorekeeper.
export function liftPreview({view, ensure, select, failed}) {
  const names = Object.keys(shapes)
  const seek = document.getElementById('taskSeek')
  const cache = new Map()
  const pause = document.getElementById('pauseLift')
  const caption = document.getElementById('liftName')
  let token = 0, raf, current, playing, index, startTime, pausedAt, pinned
  async function load(name) {
    if (shapes[name]?.extra && !await ensure()) throw Error('Object library unavailable')
    const bytes = await unpack('lift-' + name + '.gz')
    return JSON.parse(new TextDecoder().decode(bytes))
  }
  function cancel() {
    ++token
    cancelAnimationFrame(raf)
    current = null
    document.body.classList.remove('lift-preview')
  }
  async function show(name, pin = false) {
    const fps = shapes[name].precision ? 30 : 15
    seek.hidden = false
    seek.disabled = true
    const request = ++token
    cancelAnimationFrame(raf)
    current = name
    pinned = pin
    document.body.classList.add('lift-preview')
    select(name)
    caption.textContent = shapes[name].label + ' · ' + shapes[name].id
    seek.value = 0
    pause.disabled = true
    setLabel(pause,'Pause','pause')
    try {
      if (!cache.has(name)) cache.set(name, load(name))
      const frames = await cache.get(name)
      if (request !== token) return
      pause.disabled = false
      playing = true
      startTime = performance.now()
      index = -1
      seek.max = frames.length - 1
      seek.disabled = false
      function draw(i) {
        index=i
        seek.value=i
        view().draw(frames[i])
      }
      seek.oninput = () => {
        if (playing) pause.click()
        draw(Number(seek.value))
        startTime=pausedAt-index*1000/fps
      }
      function tick(now) {
        const frame = Math.floor((now-startTime)*fps/1000)
        if (frame >= frames.length) {
          if (!pinned) return show(names[(names.indexOf(name)+1)%names.length])
          startTime = now
        } else if (frame >= 0 && index !== frame) {
          draw(frame)
        }
        raf = requestAnimationFrame(tick)
      }
      pause.onclick = () => {
        playing = !playing
        setLabel(pause, playing ? 'Pause' : 'Resume', playing ? 'pause' : 'play')
        if (playing) {
          startTime += performance.now() - pausedAt
          raf = requestAnimationFrame(tick)
        } else {
          pausedAt = performance.now()
          cancelAnimationFrame(raf)
        }
      }
      tick(startTime)
      // Prepare the extra meshes and their physics model while the first clip runs.
      if (!pinned && name === names[0]) ensure()
    } catch (error) {
      cache.delete(name)
      if (request !== token) return
      cancel()
      failed(error)
    }
  }
  return { show, cancel, active:()=>!!current, pin:()=>{pinned=true} }
}
