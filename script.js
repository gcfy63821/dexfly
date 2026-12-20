const preview = document.querySelector('#hero-video');
const toggle = document.querySelector('#hero-video-toggle');
const dialog = document.querySelector('#film-dialog');
const film = dialog.querySelector('video');
const taskLabel = document.querySelector('#preview-task');
const track = document.querySelector('.chapters');
const counter = document.querySelector('#preview-number');
const backgroundButtons = [...document.querySelectorAll('.background-picker [aria-pressed]')];
const backgrounds = backgroundButtons.map(button => document.getElementById(button.getAttribute('aria-controls')));
const backgroundToggle = document.querySelector('#background-toggle');
const backgroundMotion = matchMedia('(prefers-reduced-motion: reduce)');
let backgroundEnabled = !backgroundMotion.matches;
let backgroundVisible = false;
let backgroundIndex = 0;

function updateBackgroundPlayback() {
  const current = backgrounds[backgroundIndex];
  if (backgroundVisible && backgroundEnabled && !document.hidden && !dialog.open) {
    current.play().catch(updateBackgroundLabel);
  } else current.pause();
}
function updateBackgroundLabel() {
  const paused = backgrounds[backgroundIndex].paused;
  backgroundToggle.textContent = paused ? '▶' : 'Ⅱ';
  backgroundToggle.setAttribute('aria-label', paused ? 'Play background' : 'Pause background');
}
function selectBackground(index) {
  backgrounds[backgroundIndex].pause();
  backgroundIndex = index;
  backgrounds.forEach((video,i) => {
    video.classList.toggle('is-current', i === index);
    video.setAttribute('aria-hidden', i !== index);
    backgroundButtons[i].setAttribute('aria-pressed', i === index);
  });
  backgrounds[index].currentTime = 0;
  updateBackgroundPlayback();
  updateBackgroundLabel();
}
backgrounds.forEach((video, i) => {
  video.addEventListener('play', updateBackgroundLabel);
  video.addEventListener('pause', updateBackgroundLabel);
  video.addEventListener('ended', () => {
    if (backgroundIndex === i) selectBackground((i + 1) % backgrounds.length);
  });
  backgroundButtons[i].addEventListener('click', () => {
    backgroundEnabled = true;
    selectBackground(i);
  });
});
backgroundToggle.addEventListener('click', () => {
  backgroundEnabled = backgrounds[backgroundIndex].paused;
  updateBackgroundPlayback();
});
backgroundMotion.addEventListener('change', () => {
  backgroundEnabled = !backgroundMotion.matches;
  updateBackgroundPlayback();
});
new IntersectionObserver(([entry]) => {
  backgroundVisible = entry.isIntersecting;
  updateBackgroundPlayback();
}).observe(document.querySelector('#writing-background'));
document.addEventListener('visibilitychange', updateBackgroundPlayback);
dialog.addEventListener('close', updateBackgroundPlayback);

const chapters = previewChapters.map(([start, title]) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.title = title;
  button.setAttribute('aria-label', title);
  button.addEventListener('click', () => {
    preview.currentTime = start;
    syncChapter();
    preview.play().catch(updatePreviewButton);
  });
  track.append(button);
  return button;
});
let currentChapter = -1;
function syncChapter() {
  const time = preview.currentTime;
  const index = previewChapters.findLastIndex(([start]) => start <= time);
  if (index === currentChapter) return;
  chapters[currentChapter]?.removeAttribute('aria-current');
  chapters[index].setAttribute('aria-current', 'true');
  counter.textContent = String(index + 1).padStart(2, '0') + ' / ' + chapters.length;
  taskLabel.textContent = chapters[index].title;
  taskLabel.classList.toggle('formation', chapters[index].title === 'Grasp formation');
  currentChapter = index;
}
preview.addEventListener('timeupdate', syncChapter);
preview.addEventListener('seeked', syncChapter);
syncChapter();
let resumePreview = false;

function updatePreviewButton() {
  toggle.textContent = preview.paused ? '▶' : 'Ⅱ';
  toggle.setAttribute('aria-label', preview.paused ? 'Play preview' : 'Pause preview');
}

preview.addEventListener('play', updatePreviewButton);
preview.addEventListener('pause', updatePreviewButton);
toggle.addEventListener('click', () => {
  if (preview.paused) preview.play().catch(updatePreviewButton);
  else preview.pause();
});

if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
  preview.autoplay = false;
  preview.pause();
}
updatePreviewButton();

document.querySelector('#watch-film').addEventListener('click', () => {
  resumePreview = !preview.paused;
  preview.pause();
  dialog.showModal();
  updateBackgroundPlayback();
  film.currentTime = 0;
  film.play().catch(() => film.focus());
});

dialog.querySelector('button').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => {
  film.pause();
  if (resumePreview) preview.play().catch(updatePreviewButton);
});

document.querySelectorAll('main section video[controls]').forEach(video => {
  video.addEventListener('play', () => {
    document.querySelectorAll('main section video[controls]').forEach(other => {
      if (other === video) return;
      const group = video.closest('.cut-clips, #demos, #egg-demo, .agent-films');
      if (group && group.contains(other) && video.muted && other.muted) return;
      other.pause();
    });
  });
});

document.querySelectorAll('[data-second]').forEach(button => {
  button.addEventListener('click', () => {
    const continuous = button.closest('figure').querySelector('video');
    continuous.currentTime = Number(button.dataset.second);
    continuous.play().catch(() => continuous.focus());
    continuous.scrollIntoView({ block: 'nearest' });
  });
});
const pickups = document.querySelector('.pickup-pair');
const clips = [...pickups.querySelectorAll('video')];
const pickupToggle = pickups.querySelector('button');
let autoPickup = !matchMedia('(prefers-reduced-motion: reduce)').matches;
function playPickups(play) {
  pickupToggle.textContent = play ? 'Ⅱ' : '▶';
  pickupToggle.setAttribute('aria-label', play ? 'Pause comparison' : 'Play comparison');
  if (!play) {
    clips.forEach(clip => clip.pause());
    return;
  }
  Promise.all(clips.map(clip => clip.play())).catch(() => playPickups(false));
}
pickupToggle.addEventListener('click', () => {
  autoPickup = clips[0].paused;
  playPickups(autoPickup);
});
new IntersectionObserver(([entry]) => {
  playPickups(entry.intersectionRatio >= 0.35 && autoPickup);
}, { threshold: 0.35 }).observe(pickups);

const tofuTrials = document.querySelector('#results .cut-clips');
new IntersectionObserver(([entry]) => {
  const visible = entry.intersectionRatio >= 0.35;
  const autoplay = !matchMedia('(prefers-reduced-motion: reduce)').matches && !document.querySelector('dialog[open]');
  tofuTrials.querySelectorAll('video').forEach(video => {
    if (!visible) video.pause();
    else if (autoplay) video.play().catch(() => {});
  });
}, { threshold: 0.35 }).observe(tofuTrials);
{
  const header = document.querySelector('.site-header');
  const menu = header.querySelector('[aria-controls="section-links"]');
  const links = [...header.querySelectorAll('.nav-links a[href^="#"]')];
  const sections = [...document.querySelectorAll('main > section[id]')];
  const sectionLinks = new Map(links.map(link => [link.hash.slice(1),link]));
  sectionLinks.set('continuous', sectionLinks.get('demos'));
  sectionLinks.set('teleop-details', sectionLinks.get('demos'));
  const closeMenu = () => menu.setAttribute('aria-expanded', 'false');
  menu.onclick = () => menu.setAttribute('aria-expanded', menu.getAttribute('aria-expanded') !== 'true');
  document.addEventListener('click', event => {
    if (!menu.contains(event.target)) closeMenu();
  });
  header.addEventListener('focusout', event => {
    if (!header.contains(event.relatedTarget)) closeMenu();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
      closeMenu();
      menu.focus();
    }
  });
  let previous;
  function markSection() {
    const section = sections.findLast(el => el.getBoundingClientRect().top <= innerHeight * .32);
    const active = sectionLinks.get(section?.id);
    if (previous === active) return;
    previous?.removeAttribute('aria-current');
    active?.setAttribute('aria-current', 'location');
    previous = active;
  }
  new ResizeObserver(markSection).observe(document.querySelector('main'));
  addEventListener('pageshow',markSection);
  addEventListener('scroll', markSection, {passive:true});
  addEventListener('resize', markSection);
  markSection();
}
