import { shapes } from './grasp-lab/shapes.js';

const lab = document.querySelector('#lab');
const tabs = [...lab.querySelectorAll('[role="tab"]')];
const video = lab.querySelector('#lift-video');
const choices = [...lab.querySelectorAll('.lift-choices button')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const names = {6:'Prismatic 4 Finger', 13:'Precision Sphere', 15:'Fixed Hook', 20:'Writing Tripod'};
const examples = choices.map(button => {
  const key = button.dataset.shape;
  return {key, ...shapes[key]};
});
let current = 0;
let visible = false;
let pinned = false;
let auto = true;

function activate(toolkit) {
  tabs.forEach((tab, index) => {
    const active = index === Number(toolkit);
    tab.setAttribute('aria-selected', active);
    tab.tabIndex = active ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !active;
  });
  video.loop = toolkit || pinned;
}

function followAnchor() {
  if (location.hash === '#agent-toolkit' || location.hash === '#lab') {
    activate(location.hash === '#agent-toolkit');
    lab.scrollIntoView({block:'start', behavior:'instant'});
  }
}
tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => {
    activate(index === 1);
    const hash = index ? '#agent-toolkit' : '#lab';
    if (location.hash !== hash) history.pushState(null, '', hash);
  });
  tab.addEventListener('keydown', event => {
    const target = {ArrowRight:1-index, ArrowLeft:1-index, Home:0, End:1}[event.key];
    if (target === undefined) return;
    event.preventDefault();
    tabs[target].focus();
    tabs[target].click();
  });
});
window.addEventListener('hashchange', followAnchor);
activate(location.hash === '#agent-toolkit');

function play() {
  video.play().catch(() => {});
}
function select(index, start) {
  current = index;
  const {id,label,key} = examples[index];
  const shared = examples.filter(item => item.id === id).map(item => item.label);
  choices.forEach((button, i) => {
    button.setAttribute('aria-pressed', i === index);
    button.classList.toggle('same-grasp', examples[i].id === id && shared.length > 1);
  });
  lab.querySelector('#lift-prompt').src = 'assets/prompts/metal/' + id + '.png';
  lab.querySelector('#lift-grasp').textContent = names[id];
  lab.querySelector('#lift-sharing').textContent = (shared.length > 1 ? 'Shared by ' : 'Used by ') +
    new Intl.ListFormat('en').format(shared.map(name => 'the ' + name.toLowerCase())) + '.';
  lab.querySelector('#grasp-value').textContent = id;
  lab.querySelector('#launch-game').href = 'grasp-lab/index.html?example=' + key;
  lab.querySelector('#open-replays').href = 'playground.html?object=' + label.toLowerCase();
  video.setAttribute('aria-label', label + ' lift using ' + names[id] + ' in simulation');
  video.src = 'assets/lift/' + label.toLowerCase() + '-close.mp4';
  if (start) play();
}
choices.forEach((button, index) => button.addEventListener('click', () => {
  pinned = video.loop = true;
  auto = true;
  select(index, true);
}));
video.addEventListener('ended', () => {
  if (!video.loop && visible) select((current + 1) % examples.length, !reduced.matches);
});
video.addEventListener('pause', () => {
  if (visible && !video.ended && video.readyState >= 2) auto = false;
});
video.addEventListener('play', () => { auto = true; });
select(0, false);
new IntersectionObserver(([entry]) => {
  visible = entry.intersectionRatio >= .4;
  if (!visible) video.pause();
  else if (auto && !reduced.matches && !document.querySelector('dialog[open]')) play();
}, {threshold:[0,.4]}).observe(video);

const closure = lab.querySelector('#closure');
function updateClosure() {
  lab.querySelector('#closure-value').textContent = closure.value;
  lab.querySelector('output').value = closure.value + '%';
}
closure.addEventListener('input', updateClosure);
updateClosure();

const copy = lab.querySelector('#copy-python');
let reset;
copy.addEventListener('click', async () => {
  const code = lab.querySelector('#python-example');
  try {
    await navigator.clipboard.writeText(code.textContent);
    copy.textContent = 'Copied';
  } catch {
    const selection = window.getSelection();
    selection.selectAllChildren(code);
    copy.textContent = document.execCommand('copy') ? 'Copied' : 'Select and copy';
  }
  clearTimeout(reset);
  reset = setTimeout(() => { copy.textContent = 'Copy'; }, 2000);
});
