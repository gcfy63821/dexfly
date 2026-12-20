const byId = id => document.getElementById(id);
const video = byId('lift-video');
const objects = [...document.querySelectorAll('.lift-choices button')];
const angles = [...document.querySelectorAll('[data-view]')];
const timeline = byId('timeline');
const play = byId('play');
const rate = byId('rate');
const loop = byId('loop');
let fps = 15;
let last = Number(timeline.max);
const params = new URLSearchParams(location.search);
const nameOf = button => button.textContent.trim().toLowerCase();
let object = objects.find(b => nameOf(b) === params.get('object')) || objects[0];
let angle = angles.find(b => b.dataset.view === params.get('view')) || angles[0];
let frame = 0;
let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
let loading = false;
video.loop = true;

function display(index) {
  frame = Math.max(0, Math.min(last, index));
  timeline.value = frame;
  byId('counter').value = String(frame + 1).padStart(3, '0') + ' / ' + (last + 1);
  timeline.setAttribute('aria-valuetext', 'Frame ' + (frame + 1) + ' of ' + (last + 1));
}
function sync() {
  if (!loading && !video.seeking) display(Math.floor(video.currentTime * fps + .001));
}
function setPlaying(on) {
  playing = on;
  play.textContent = on ? 'Ⅱ' : '▶';
  play.setAttribute('aria-label', on ? 'Pause' : 'Play');
  if (loading) return;
  if (!on) video.pause();
  else {
    if (video.ended || frame === last) video.currentTime = 0;
    video.play().catch(error => {
      if (error.name !== 'AbortError') setPlaying(false);
    });
  }
}
function seek(index) {
  setPlaying(false);
  display(index);
  if (!loading) video.currentTime = (frame + .1) / fps;
}
function load(start) {
  loading = true;
  byId('error').hidden = true;
  fps = Number(object.dataset.fps || 15);
  const label = object.textContent.trim();
  const example = { Cube: 'Block', Ring: 'Donut' }[label] || label;
  byId('play-live').href = 'grasp-lab/index.html?example=' + example;
  display(start);
  byId('object-name').textContent = object.textContent.trim();
  objects.forEach(b => b.setAttribute('aria-pressed', b === object));
  angles.forEach(b => b.setAttribute('aria-pressed', b === angle));
  const file = nameOf(object) + '-' + angle.dataset.view;
  video.setAttribute('aria-label', object.textContent.trim() + ' lift, ' + angle.textContent + ' view');
  video.src = 'assets/lift/' + file + '.mp4';
  history.replaceState(null, '', '?object=' + nameOf(object) + '&view=' + angle.dataset.view);
}
video.addEventListener('loadedmetadata', () => {
  last = Math.round(video.duration * fps) - 1;
  timeline.max = last;
  display(frame);
  loading = false;
  video.playbackRate = Number(rate.value);
  video.currentTime = (frame + .1) / fps;
  setPlaying(playing);
});
video.addEventListener('error', () => {
  loading = false;
  setPlaying(false);
  byId('error').hidden = false;
});
video.addEventListener('ended', () => { setPlaying(false); display(last); });
video.addEventListener('seeked', sync);
video.addEventListener('timeupdate', sync);
video.addEventListener('playing', () => {
  function tick() {
    sync();
    if (!video.paused && !loading && !video.seeking) requestAnimationFrame(tick);
  }
  tick();
});
objects.forEach(b => b.onclick = () => {
  object = b;
  playing = true;
  load(0);
});
angles.forEach(b => b.onclick = () => {
  if (angle === b) return;
  sync();
  angle = b;
  load(frame);
});
play.onclick = video.onclick = () => setPlaying(!playing);
byId('prev').onclick = () => seek(frame - 1);
byId('next').onclick = () => seek(frame + 1);
timeline.oninput = () => seek(Number(timeline.value));
loop.onclick = () => {
  video.loop = !video.loop;
  loop.setAttribute('aria-pressed', video.loop);
};
rate.onchange = () => video.playbackRate = Number(rate.value);
document.addEventListener('keydown', event => {
  if (event.target.matches('select,input') || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key === 'ArrowLeft') seek(frame - 1);
  else if (event.key === 'ArrowRight') seek(frame + 1);
  else if (event.code === 'Space' && !event.target.matches('button,a')) setPlaying(!playing);
  else return;
  event.preventDefault();
});
load(0);
