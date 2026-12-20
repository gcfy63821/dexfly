const paths = {
  icons:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  labels:'M3 5h12m-6 0v14m-4 0h8M15 11h7m-3.5 0v8m-2 0h4',
  history:'M3 4v6h6M3.5 10a9 9 0 1 1 1.8 8M12 7v5l3 2',
  center:'M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  random:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2M7 7h.5M16.5 7h.5M12 12h.5M7 17h.5M16.5 17h.5',
  agent:'M12 3v4M11 3h2M6 7h12q2 0 2 2v9q0 2-2 2H6q-2 0-2-2V9q0-2 2-2M2 12v3m20-3v3M9 12v2m6-2v2m-5 3h4',
  player:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a8 6 0 0 1 16 0v2Z',
  pause:'M8 5v14m8-14v14',
  play:'M6 4l14 8-14 8Z',
  retry:'M4 4v6h6M4 10a8.5 8.5 0 1 1 2 8',
  watch:'M4 5h16v14H4zM10 9l5 3-5 3z',
  sandbox:'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5',
  lower:'M12 3v13m-5-5 5 5 5-5M4 20h16',
  lift:'M12 17V4m-5 5 5-5 5 5M4 20h16',
  grasp:'M3 4h18M12 4v4M6 8h12l3 5-3 4M6 8l-3 5 3 4M9 14h6v7H9Z',
  release:'M5 12V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v9l2-2a1.6 1.6 0 0 1 2.3 2.2L16 21H9l-4-6Z',
}
function svg(name) {
  return '<svg class="controlIcon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(name==='pause'?3.5:1.8)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>'
}
export function setLabel(button, label, glyph) {
  const text = document.createElement('span')
  text.className = 'controlLabel'
  text.textContent = label
  button.replaceChildren(text)
  button.insertAdjacentHTML('afterbegin',svg(glyph))
  button.title = label
  button.setAttribute('aria-label',label)
}
export function installButtonMode() {
  const toggle = document.getElementById('buttonMode')
  const key = 'dexfly.playground.icons'
  for (const [id,glyph] of Object.entries({
    scores:'history', runCube:'agent',watchLift:'watch',lowerCube:'lower',grabCube:'grasp',liftCube:'lift',
    grasp:'grasp',open:'release',enterAgent:'agent',
  })) {
    const button = document.getElementById(id)
    const shortcut = button.querySelector('kbd')
    const label = button.firstChild.textContent.trim()
    setLabel(button,label,glyph)
    if (shortcut) {
      button.append(shortcut)
      button.title = label + ' · ' + shortcut.textContent
    }
  }
  for (const button of document.querySelectorAll('[data-spawn]'))
    setLabel(button,button.textContent,button.dataset.spawn)
  for (const button of document.querySelectorAll('[data-axis]'))
    button.title = 'Move ' + button.dataset.axis[1].toUpperCase() + ' by ' + button.dataset.mm + ' mm'
  function apply(icons) {
    document.body.classList.toggle('icon-mode',icons)
    toggle.innerHTML = svg(icons?'labels':'icons')
    toggle.title = icons?'Show text labels':'Show icons'
    toggle.setAttribute('aria-label',toggle.title)
  }
  let icons = false
  try { icons = localStorage.getItem(key)==='true' } catch {}
  apply(icons)
  toggle.onclick = () => {
    icons = !icons
    apply(icons)
    try { localStorage.setItem(key,String(icons)) } catch {}
  }
}
