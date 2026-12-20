import { originals, unpack } from './library.js'
const $ = (id) => document.getElementById(id)
const fps = 30
const time = (i) => (i / fps).toFixed(1) + 's'
async function asset(file) {
  return JSON.parse(new TextDecoder().decode(await unpack(file + '.gz')))
}
// Store only rendered poses, never tasks, camera data or model output.
async function storage(clip) {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('grasp-lab-replay', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('clips')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('clips', clip ? 'readwrite' : 'readonly')
      const store = tx.objectStore('clips')
      const req = clip ? store.put(clip, 'last-v1') : store.get('last-v1')
      tx.oncomplete = () => resolve(req.result)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}
export function recorder({ worker, view, read, agent, menu, refresh }) {
  const dialog = $('reels'),
    nav = $('replays'),
    seek = $('seek')
  let take,
    last,
    frames,
    timer,
    origin,
    loading = false,
    saving = false,
    local = false
  const active = () => !!frames
  function lastInfo() {
    $('lastClip').disabled = !last
    if (last)
      $('lastClip').querySelector('small').textContent =
        Object.keys(last[0].objects).join(' · ') +
        ' / ' +
        time(last.length) +
        ' · ' +
        (local ? 'This tab only' : 'Saved')
  }
  const restored = storage()
    .then((v) => {
      last = v
      lastInfo()
    })
    .catch(() => {
      local = true
    })
  function label(text, aria) {
    nav.querySelector('span').textContent = text
    nav.title = aria
    nav.setAttribute('aria-label', aria)
  }
  async function save() {
    const clip = take
    take = null
    refresh()
    nav.classList.remove('recording')
    if (clip.length > 1) {
      last = clip
      saving = nav.disabled = true
      label('Saving…', 'Saving')
      try {
        await storage(clip)
        local = false
      } catch {
        local = true
      }
      saving = nav.disabled = false
      lastInfo()
    }
    refresh()
    label('Replays', 'Replays')
    if (!agent.busy() && !read().stage) {
      $('reelNote').textContent =
        clip.length === 1
          ? 'No motion recorded. Previous take kept.'
          : local
            ? 'Storage unavailable. Replay available in this tab only.'
            : 'Saved locally. A new recording replaces this take.'
      dialog.showModal()
    }
  }
  function refreshNav(s) {
    nav.disabled =
      saving ||
      loading ||
      (!take &&
        !!(
          agent.busy() ||
          s.stage ||
          s.suspended ||
          s.moving ||
          s.transitioning ||
          s.mode === 'POLICY'
        ))
  }
  function capture(s) {
    if (!take) return
    $('objects').disabled = true
    if (take.at(-1)?.time === s.time) return
    const { id, mode, time: t, transforms, objects, objectFrames } = s
    take.push({ mount: s.mount, id, mode, time: t, transforms, objects, objectFrames })
    label('Stop · ' + time(take.length), 'Stop & save')
    if (take.length >= fps * 120) save()
  }
  nav.onclick = async () => {
    menu()
    if (take) return save()
    await restored
    $('reelNote').textContent = 'Record up to 120 simulation seconds. Only the latest take is saved locally.'
    dialog.showModal()
  }
  $('record').onclick = () => {
    dialog.close()
    nav.classList.add('recording')
    take = []
    capture(read())
  }
  $('closeReels').onclick = () => dialog.close()
  function pause() {
    cancelAnimationFrame(timer)
    timer = null
    $('playPause').textContent = seek.value === seek.max ? 'Replay' : 'Play'
  }
  function draw(i) {
    seek.value = i
    const f = frames[i]
    view().draw(f)
    $('phase').textContent = '#' + String(f.id).padStart(2, '0') + ' · ' + f.mode
    $('position').textContent = time(i) + ' / ' + time(frames.length - 1)
  }
  function tick(now) {
    const i = Math.min(frames.length - 1, Math.max(0, Math.floor(((now - origin) * fps) / 1000)))
    if (i !== +seek.value) draw(i)
    if (i === frames.length - 1) pause()
    else timer = requestAnimationFrame(tick)
  }
  function toggle() {
    if (timer != null) return pause()
    if (seek.value === seek.max) draw(0)
    origin = performance.now() - (Number(seek.value) * 1000) / fps
    $('playPause').textContent = 'Pause'
    timer = requestAnimationFrame(tick)
  }
  function exit() {
    pause()
    frames = null
    document.body.classList.remove('replaying')
    $('playback').hidden = true
    view().draw(read())
    worker.postMessage({ action: 'suspend', value: false })
  }
  async function play(name, title) {
    if (loading) return
    loading = true
    $('reelNote').textContent = 'Loading trajectory…'
    $('record').disabled = true
    try {
      const clip = name ? await asset(name.startsWith('lift-') ? name : name + '-replay') : last
      if (Object.keys(clip[0].objects).some((n) => !originals[n]))
        view().library(await asset('objects'))
      if (!dialog.open) return
      const s = read()
      if (agent.busy() || s.stage || s.suspended || s.moving || s.transitioning || s.mode === 'POLICY')
        throw Error('Busy')
      dialog.close()
      frames = clip
      worker.postMessage({ action: 'suspend', value: true })
      document.body.classList.add('replaying')
      $('playback').hidden = false
      $('reelName').textContent = 'REPLAY　' + title
      seek.max = frames.length - 1
      draw(0)
      toggle()
    } catch (e) {
      if (frames) exit()
      $('reelNote').textContent =
        e.message === 'Busy' ? 'Finish the current action first.' : 'Replay unavailable. Check the local assets.'
    } finally {
      loading = false
      $('record').disabled = false
      nav.disabled = false
    }
  }
  for (const button of dialog.querySelectorAll('[data-replay]')) {
    button.onclick = () => play(button.dataset.replay, button.dataset.title)
  }
  $('lastClip').onclick = () => play(null, 'My recording')
  $('playPause').onclick = toggle
  $('exitReplay').onclick = exit
  seek.oninput = () => {
    pause()
    draw(+seek.value)
  }
  return {
    active,
    recording: () => !!take,
    refreshNav,
    capture,
    key(e) {
      if (!frames) return dialog.open
      if (e.code === 'Escape') exit()
      else if (e.code === 'Space' && !e.target.closest?.('button')) {
        e.preventDefault()
        if (!e.repeat) toggle()
      }
      return true
    },
  }
}
