import { setLabel, installButtonMode } from './button-mode.js'
import { shapes } from './shapes.js?v=play3'
import { liftPreview } from './lift-preview.js?v=play3'
const $ = id => document.getElementById(id)
const key = 'dexfly.cube-lift.v1'
const seconds = t => (t / 1000).toFixed(1) + 's'
const points = (ms, inputs) => Math.round(10000 / (1 + ms / 10000 + inputs / 8))
const commands = new Set(['move','lower_to_object','rotate','pose','grasp','select_grasp','pregrasp','release','align','open_hand','stop'])

export function cubeGame({controls, syncGrip, read, menu, warning, busy, camera, send, leaveScreen, view, ensure}) {
  installButtonMode()
  let shape = 'Block', first = true
  const replay = liftPreview({
    view, ensure,
    select(name) {
      shape = name
      resetUI()
    },
    failed() { exit(); warning('Replay unavailable. You can still play.') },
  })
  function preview() {
    if (first && read().home === 'flat' && !read().custom) {
      first = false
      const requested = new URLSearchParams(location.search).get('example')
      if (Object.hasOwn(shapes,requested)) { camera('challenge'); replay.show(requested,true) }
      else watch()
    }
    return replay.active()
  }
  function watch() {
    if (busy()) return
    menu()
    leaveScreen()
    camera('challenge')
    replay.show(shape)
  }
  function exit() {
    replay.cancel()
    shape = 'Block'
    resetUI()
    camera('main')
    controls.manual('reset')
  }
  for (const [name, item] of Object.entries(shapes)) {
    const button = document.createElement('button')
    button.dataset.shape = name
    button.title = item.label
    button.setAttribute('aria-label',item.label)
    button.innerHTML = '<span class="controlLabel">'+item.label+'</span>'
    button.onclick = () => {
      if (!replay.active()) {
        if (busy()) return
        menu()
        leaveScreen()
        camera('challenge')
      }
      replay.show(name,true)
    }
    if (item.precision) {
      button.innerHTML = '<img src="./data/prompts/'+item.id+'.png" alt=""><span>'+item.label+'<small>'+item.id+' · '+item.grip+'</small></span>'
      button.setAttribute('aria-label',item.label+' · '+item.id+' '+item.grip)
    }
    $(item.precision ? 'precision' : 'shapeList').append(button)
  }
  let mode = 'center', round = null, stored = true, history = []
  try {
    const saved = JSON.parse(localStorage.getItem(key))
    if (Array.isArray(saved)) history = saved.map(r=>({shape:'Block',...r}))
  } catch { stored = false }

  function showHistory() {
    const rows = $('scoreBook').querySelector('tbody')
    rows.replaceChildren()
    $('storageNote').textContent = (history.length ? 'Recent wins · ' : 'No successful lifts yet. ') +
      (stored ? 'Saved in this browser.' : 'Storage unavailable. This session only.')
    for (const record of history) {
      const row = rows.insertRow()
      for (const value of [record.player,shapes[record.shape].label,seconds(record.ms),record.inputs,record.score])
        row.insertCell().textContent = value
      const spawn = document.createElement('small')
      spawn.textContent = record.mode
      row.cells[1].append(spawn)
      const date = document.createElement('small')
      date.textContent = new Date(record.date).toLocaleString()
      row.cells[0].append(date)
    }
    $('scoreBook').showModal()
  }
  $('scores').onclick = showHistory
  const active = () => round?.phase === 'playing'
  const preparing = () => round?.phase === 'preparing'
  const offset = s => s.objects[shape].slice(0,2).map((v,i) =>
    Math.round(1000 * (v - s.target[i]) - [shapes[shape].dx,shapes[shape].dy][i]))
  function refresh() {
    if (read()) syncGrip()
    const live = active() || preparing()
    $('gameTitle').textContent = replay.active() ? 'Examples' : round ? shapes[shape].label+' · '+shapes[shape].id : 'Object'
    for (const b of document.querySelectorAll('#challenge [data-shape]')) {
      b.setAttribute('aria-pressed', b.dataset.shape === shape)
      b.disabled = live
    }
    $('watchLift').hidden = live || replay.active()
    $('liftReplay').hidden = !replay.active()
    for (const b of document.querySelectorAll('[data-spawn]')) {
      b.setAttribute('aria-pressed', b.dataset.spawn === mode)
      b.disabled = live
    }
    $('adjust').hidden = mode !== 'random'
    $('gameMove').hidden = !active() || round.bot
    const won = round?.phase === 'won'
    setLabel($('playCube'), active() ? 'Retry' : won ? 'Play again' : 'Play yourself', active() || won ? 'retry' : 'player')
    $('playCube').disabled = preparing() || (active() && round.bot)
    $('runCube').disabled = live
    $('exitCube').hidden = !round && !replay.active()
    setLabel($('exitCube'), replay.active() ? 'Open sandbox' : 'Return to sandbox', 'sandbox')
    $('scores').disabled = live
    $('clock').textContent = seconds(round?.ms || 0)
    $('presses').textContent = round?.inputs || 0
    $('pointLabel').textContent = round?.score ? 'SCORE' : 'MY BEST'
    $('points').textContent = round?.score || Math.max(0,...history.filter(r=>r.shape===shape && r.mode===mode && r.player==='You').map(r=>r.score)) || '—'
    $('gameHint').textContent = !round ? 'Lift the ' + shapes[shape].label.toLowerCase() + ' 6 cm and hold for 0.3 s. Faster lifts with fewer inputs score higher.'
      : preparing() ? 'Moving into position…'
      : round.phase === 'won' ? round.player + ' · ' + shapes[shape].label + ' lifted! ' + round.score + ' points.'
      : round.phase === 'miss' ? 'No stable lift. Try again.'
      : round.bot ? 'Local agent · Approaching, grasping and lifting.'
      : mode === 'random' ? 'Bring ΔX and ΔY near zero in 10 mm steps. Lower, grasp and lift.'
      : 'Lower, grasp, then lift 6 cm. Hold for 0.3 s.'
  }
  function resetUI() {
    round = null
    refresh()
  }
  for (const b of document.querySelectorAll('[data-spawn]')) b.onclick = () => {
    replay.pin()
    mode = b.dataset.spawn
    resetUI()
  }
  function input(e) {
    if (e.status !== 'executing' || e.action === 'set_grasp_options') return
    if (replay.active()) {
      replay.cancel()
      resetUI()
    }
    if (['reset','demo','layout'].includes(e.action)) {
      if (round) resetUI()
      return
    }
    if (!active()) return
    if (e.action === 'grasp') round.grip = {opening:read().opening, use_policy:read().usePolicy}
    if (commands.has(e.action) || (e.action === 'drive' && e.args?.press)) {
      if (['api','agent','bot'].includes(e.source)) round.player = 'Agent'
      $('presses').textContent = ++round.inputs
    }
  }
  function lock(source, action) {
    if (['reset','stop','challenge'].includes(action)) return
    if (preparing() || (active() && round.bot && source !== 'bot')) return 'Wait for the agent or reset'
  }
  function win() {
    round.phase = 'won'
    round.ms = Math.round(performance.now() - round.started)
    round.score = points(round.ms, round.inputs)
    const {player,inputs,ms,score} = round
    history.unshift({date:Date.now(),shape,mode,player,inputs,ms,score,...round.grip})
    // Keep personal bests even when the recent history rolls over.
    const keep = history.slice(0,100)
    for (const name of Object.keys(shapes)) for (const spawn of ['center','random']) {
      const best = history.filter(r=>r.shape===name && r.mode===spawn && r.player==='You').sort((a,b)=>b.score-a.score)[0]
      if (best && !keep.includes(best)) keep.push(best)
    }
    history = keep
    try { localStorage.setItem(key,JSON.stringify(history)) } catch { stored = false }
    refresh()
  }
  function frame(s) {
    $('challenge').hidden = !s || !!s.stage || (s.custom && !s.challenge) || s.home !== 'flat'
    if (!active() || !s.objects[shape]) return
    const [dx,dy] = offset(s)
    const waiting = s.moving || s.transitioning || ['POLICY','DIRECT'].includes(s.mode)
    for (const b of $('gameMove').querySelectorAll('button')) b.disabled = waiting
    $('grabCube').disabled = waiting || s.mode !== 'PREGRASP' || s.history < 8
    $('lowerCube').disabled = waiting || s.mode !== 'PREGRASP' || s.target[2] < (shapes[shape].z+55)/1000
    $('offset').textContent = 'ΔX ' + dx + '   ΔY ' + dy + ' mm  ·  Lift ' +
      Math.max(0,Math.round(1000*(s.objects[shape][2]-round.base))) + '/60 mm'
    const held = s.mode === 'FROZEN' && s.counts[shape].hand > 0 &&
      s.counts[shape].table === 0 && s.objects[shape][2] - round.base >= .06
    if (!held) round.since = null
    else {
      round.since ??= s.time
      if (s.time - round.since >= .3) win()
    }
  }
  setInterval(()=>{
    if (active()) $('clock').textContent = seconds(performance.now() - round.started)
  },100)

  // The local agent has the same action limits and completion signals as browser clients.
  async function playAgent(game) {
    const [dx,dy] = mode === "center" && shapes[shape].precision ? [0,0] : offset(read())
    for (const [action,args] of [
      ['lower_to_object',{dx,dy}], ['grasp',{}], ['move',{dx:0,dy:0,dz:100}],
    ]) {
      if (round !== game || !active()) return
      const result = await controls.request({action,args},'bot')
      if (!result.ok) break
    }
    if (round === game && active()) {
      round.phase = 'miss'
      refresh()
    }
  }
  async function start(spawn = mode, bot = false, name = shape) {
    if (!Object.hasOwn(shapes,name)) throw Error('Unknown shape')
    if (!['center','random'].includes(spawn)) throw Error('Choose center or random')
    if (!read() || busy() || preparing() || (read().custom && !read().challenge) || read().home !== 'flat')
      throw Error('Return to the default scene and finish the current task first.')
    leaveScreen()
    menu()
    first = false
    replay.cancel()
    shape = name
    mode = spawn
    const game = round = {phase:'preparing',inputs:0,player:bot?'Agent':'You',bot}
    refresh()
    camera('challenge')
    if (shapes[shape].extra && !await ensure()) {
      resetUI()
      throw Error('Object library unavailable')
    }
    if (round !== game) return
    const result = await controls.manual('challenge', {mode,shape})
    if (round !== game) return
    if (!result.ok) {
      resetUI()
      throw Error(result.error?.message || 'Round interrupted')
    }
    Object.assign(game,{phase:'playing',base:read().objects[shape][2],started:performance.now()})
    refresh()
    frame(read())
    if (bot) await playAgent(game)
    return status()
  }
  function status() {
    return {shape,grasp_id:shapes[shape].id,mode,opening:read()?.opening,use_policy:read()?.usePolicy,phase:round?.phase || (replay.active()?'replay':'idle'),player:round?.player,bot:!!round?.bot,inputs:round?.inputs || 0,
      elapsed_ms:active()?Math.round(performance.now()-round.started):round?.ms || 0,
      score:round?.score || 0,offset_mm:active()?offset(read()):null}
  }
  $('playCube').onclick = () => start().catch(e=>warning(e.message))
  $('runCube').onclick = () => start(mode,true).catch(e=>warning(e.message))
  $('exitCube').onclick = exit
  $('watchLift').onclick = watch
  for (const button of $('adjust').children) button.onclick = () => {
    const args = {dx:0,dy:0,dz:0,[button.dataset.axis]:Number(button.dataset.mm)}
    send('move',args)
  }
  $('lowerCube').onclick = () => send('lower_to_object',{dx:0,dy:0})
  $('grabCube').onclick = () => send('grasp')
  $('liftCube').onclick = () => send('Z',100)
  refresh()
  return {frame,input,lock,preview,previewing:replay.active,exit,api:Object.freeze({
    start:(spawn,name='Block')=>start(spawn,false,name),
    runAgent:(spawn,name='Block')=>start(spawn,true,name),status,
    history:()=>structuredClone(history),
  })}
}
