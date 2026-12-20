(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const visible = new Set();
  for (const deck of document.querySelectorAll('.deck')) {
    const rail = deck.querySelector('.rail');
    const pages = [...rail.querySelectorAll(':scope > .slide')];
    const tabs = [...deck.querySelectorAll('[data-slide]')];
    const cycle = deck.querySelector('.cycle');
    let current = 0, active = false, running = !reduced.matches, timer, start;
    const reel = deck.querySelector('.grasp-reel video');
    if (reel) {
      const picks = [...deck.querySelectorAll('[data-pick]')];
      let selected = 0;
      function updatePick(){
        const i = picks.findLastIndex(b => reel.currentTime >= Number(b.dataset.pick));
        if (i < 0 || i === selected) return;
        selected = i;
        picks.forEach((b,j)=>b.setAttribute('aria-pressed', i===j));
        reel.setAttribute('aria-label','Autonomous grasp: '+picks[i].textContent);
      }
      picks.forEach(b=>b.onclick=()=>{
        reel.currentTime = Number(b.dataset.pick);
        updatePick();
        reel.play().catch(()=>{});
      });
      reel.addEventListener('timeupdate',updatePick);
    }
    let exploring = false, deadline = 0, remaining = 10000;
    const explorer = reel && interfaceExplorer(rail, reduced, (value, reset) => {
      if (reset) { exploring = false; return; }
      if (value && !exploring && deadline) remaining = Math.max(0, deadline - performance.now());
      exploring = value;
      if (exploring) clearTimeout(timer);
      else if (active && running && sequenceAt(current)?.ended) show(current+1);
      else schedule(true);
    });
    const sequences = [...deck.querySelectorAll('.handover-cues, .grasp-reel video')];
    const sequenceAt = index => sequences.find(video=>pages[index].contains(video));
    for (const video of sequences) {
      video.addEventListener('timeupdate',()=>{
        if (video.duration && pages[current].contains(video)) {
          deck.style.setProperty('--sequence-progress',video.currentTime/video.duration);
        }
      });
      video.addEventListener('error',()=>{if(pages[current].contains(video)) schedule()});
      video.addEventListener('ended',()=>{
        if(exploring || !active || document.hidden || !pages[current].contains(video)) return;
        if(running) show(current+1);
        else if(!reduced.matches) video.play().catch(()=>{});
      });
    }
    const windows = [...deck.querySelectorAll('.case-window')];
    function syncWindows() {
      const play = active && !document.hidden && !reduced.matches && !document.querySelector('dialog[open]');
      windows.forEach((clip,i)=>{
        if (play && i !== current) clip.play().catch(()=>{});
        else clip.pause();
      });
    }
    if (windows.length) {
      const observer = new MutationObserver(syncWindows);
      document.querySelectorAll('dialog').forEach(dialog=>
        observer.observe(dialog, {attributes:true,attributeFilter:['open']}));
    }
    function schedule(resume = false) {
      syncWindows();
      clearTimeout(timer);
      cycle.textContent = running ? 'Ⅱ' : '▶';
      cycle.setAttribute('aria-label', (running ? 'Pause' : 'Start')+' automatic rotation');
      if (resume !== true) {
        remaining = 10000;
        deadline = 0;
        deck.classList.remove('counting');
      }
      if (exploring || !active || !running || document.hidden || document.querySelector('dialog[open]')) return;
      void deck.offsetWidth;
      deck.classList.add('counting');
      const sequence = sequenceAt(current);
      if (sequence && !sequence.error && !reduced.matches) return;
      deadline = performance.now()+remaining;
      timer = setTimeout(()=>show(current+1),remaining);
    }
    function show(index,manual=false) {
      const next = (index+pages.length)%pages.length;
      if (manual) running=false;
      if (next !== current) explorer?.reset();
      if (next!==current && pages[current].contains(document.activeElement)) rail.focus({preventScroll:true});
      if (next !== current && sequenceAt(next)) {
        sequenceAt(next).currentTime=0;
        deck.style.setProperty('--sequence-progress',0);
      }
      current=next;
      deck.dataset.current=current;
      pages.forEach((page,i)=>{
        const pos=(i-current+pages.length)%pages.length;
        page.dataset.side = ['front','right','left'][pos];
        page.inert = i!==current;
        tabs[i].setAttribute('aria-pressed',i===current);
        const movie=page.querySelector('video');
        if(!movie) return;
        if(i===current && active && !document.hidden){
          visible.add(movie);
          if(!reduced.matches && !document.querySelector('dialog[open]')) movie.play().catch(()=>{});
        } else {
          visible.delete(movie);
          movie.pause();
        }
      });
      schedule();
    }
    cycle.onclick=()=>{running=!running;schedule()};
    tabs.forEach((btn,i)=>btn.onclick=()=>show(i,true));
    deck.querySelectorAll('[data-step]').forEach(btn=>btn.onclick=()=>show(current+Number(btn.dataset.step),true));
    deck.addEventListener('keydown',e=>{
      if(e.target.closest('video,iframe,select')) return;
      if(['ArrowLeft','ArrowRight'].includes(e.key)){
        e.preventDefault();
        show(current+(e.key==='ArrowRight'?1:-1),true);
      }
    });
    rail.addEventListener('click',e=>{if(!e.target.closest('.io-info') && e.target.closest('video,button,a')){running=false;schedule()}});
    rail.addEventListener('focusin',e=>{if(e.target!==rail && !e.target.closest('.io-info')){running=false;schedule()}});
    rail.addEventListener('touchstart',e=>{start=e.touches[0]}, {passive:true});
    rail.addEventListener('touchend',e=>{
      if(!start) return;
      const dx=e.changedTouches[0].clientX-start.clientX;
      const dy=e.changedTouches[0].clientY-start.clientY;
      if(Math.abs(dx)>42 && Math.abs(dx)>Math.abs(dy)*1.4) show(current-Math.sign(dx),true);
      start=null;
    },{passive:true});
    let lastWheel=0;
    rail.addEventListener('wheel',e=>{
      if(Math.abs(e.deltaX)<=Math.abs(e.deltaY) || Math.abs(e.deltaX)<4) return;
      e.preventDefault();
      const now=performance.now();
      if(now-lastWheel>320) show(current+Math.sign(e.deltaX),true);
      lastWheel=now;
    },{passive:false});
    new IntersectionObserver(([entry])=>{
      active=entry.intersectionRatio>=.38;
      if (!entry.isIntersecting) explorer?.close();
      show(current);
    },{threshold:[0,.38]}).observe(rail);
    document.addEventListener('visibilitychange',()=>show(current));
    document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('close',schedule));
    reduced.addEventListener('change',()=>{running=!reduced.matches;show(current)});
    const lesson = new URLSearchParams(location.search).get('lesson');
    const requested = deck.classList.contains('training') ? ['sim','hands','contact'].indexOf(lesson) : -1;
    const initial = tabs.findIndex(tab => tab.getAttribute('aria-pressed') === 'true');
    show(requested >= 0 ? requested : Math.max(0, initial), requested >= 0);
  }
  const modal = document.querySelector('#pose-viewer');
  const status = modal.querySelector('p');
  const poster = modal.querySelector('img');
  const select = modal.querySelector('select');
  const canvas = modal.querySelector('canvas');
  const reset = modal.querySelector('#pose-reset');
  let viewer, loading, previous;
  modal.addEventListener('close', () => {
    if (previous && (visible.has(previous) || (previous.closest('#system, #teleop-details, .run-player') && previous.getBoundingClientRect().bottom>0 && previous.getBoundingClientRect().top<innerHeight))) previous.play().catch(()=>{});
  });
  for (const button of document.querySelectorAll('[data-pose]')) {
    button.addEventListener('click', async () => {
      previous = [button.closest('.reference-gesture') ? document.querySelector('#same-prompt') : document.querySelector('#hardware-demo'), ...visible, ...document.querySelectorAll('#system video, .run-player video')].find(v=>v && !v.paused);
      modal.classList.toggle('mirror-pose',button.dataset.side==='left');
      previous?.pause();
      const id = button.dataset.pose;
      poster.src = button.querySelector('img').src;
      status.textContent = 'Loading 3D hand…';
      modal.showModal();
      try {
        loading ??= import('./poses.js?v=show').then(m => m.createViewer(canvas,select));
        viewer = await loading;
        if (!modal.open) return;
        select.value = id;
        select.onchange = reset.onclick = () => viewer(select.value);
        poster.hidden = true;
        select.hidden = canvas.hidden = reset.hidden = false;
        viewer(id);
        status.textContent = 'Drag to rotate. Each pose is a reference for the fingers. Contact shapes the final grasp.';
      } catch (error) {
        loading = null;
        poster.hidden = false;
        canvas.hidden = reset.hidden = select.hidden = true;
        status.textContent = button.title || button.querySelector('span').lastChild.textContent;
        console.warn('Using the supplied static prompt image', error);
      }
    });
  }
})();

const picker = document.querySelector('.run-picker');
if (picker) {
  const choices = [...picker.querySelectorAll('button')];
  const reel = document.querySelector('#endurance-reel');
  const feature = reel.closest('figure');
  const chapters = [...feature.querySelectorAll('[data-second]')];
  let last = -1;
  function updateRun() {
    const index = chapters.findLastIndex(chapter=>reel.currentTime >= Number(chapter.dataset.second));
    const {name, note, rate} = chapters[index].dataset;
    let speed = rate;
    if (index === 0 && reel.currentTime >= 26.5) speed = reel.currentTime >= 37 ? '8' : '4';
    const badge = feature.querySelector('.run-speed');
    if (badge.textContent !== speed+'×') badge.textContent = speed+'×';
    if (index===last) return;
    last=index;
    feature.querySelector('h3').textContent=name;
    feature.querySelector('.run-source').textContent=note;
    chapters.forEach((chapter,i)=>chapter.setAttribute('aria-pressed',i===index));
  }
  reel.addEventListener('timeupdate',updateRun);
  reel.addEventListener('seeked',updateRun);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  new IntersectionObserver(([entry])=>{
    if (!entry.isIntersecting) reel.pause();
    else if (entry.intersectionRatio>=.65 && !reduceMotion.matches && !document.querySelector('dialog[open]')) {
      reel.play().catch(()=>{});
    }
  }, {threshold:[0,.65]}).observe(reel);
  function selectRun(index, play) {
    choices.forEach((button,i)=>{
      const panel = document.getElementById(button.getAttribute('aria-controls'));
      const video = panel.querySelector('video');
      const selected = i === index;
      button.setAttribute('aria-pressed',selected);
      panel.hidden = !selected;
      if (!selected) video.pause();
      else if (play) video.play().catch(()=>video.focus());
    });
  }
  choices.forEach((button,i)=>button.onclick=()=>selectRun(i,true));
  selectRun(0,false);
  picker.hidden=false;
}
const hardware = document.querySelector('#hardware-demo');
const sessions = [...document.querySelectorAll('[data-session]')];
const sessionNotes = document.querySelectorAll('#session-description p');
const jump = document.querySelector('.session-jump');
const rightPrompt = document.querySelector('.prompt-corners button');
const poseNames = {13:'Precision Sphere',15:'Fixed Hook',20:'Writing Tripod'};
const featuredPoses = [...document.querySelectorAll('.key-poses button')];
let session = 0;
let displayedPose;
let hardwareVisible = false;

function syncPose(){
  const t = hardware.currentTime;
  const pose = session===1 ? 15 : (t>=29 && t<43.5 ? 20 : 13);
  if (displayedPose===pose) return;
  displayedPose=pose;
  for (const button of featuredPoses) {
    const key=Number(button.dataset.pose);
    const inUse=hardwareVisible && (key===pose || key===13);
    button.classList.toggle('in-use',inUse);
    button.setAttribute('aria-label','View '+button.title+' in 3D'+(inUse?', in use':''));
  }
  rightPrompt.dataset.pose=pose;
  rightPrompt.querySelector('img').src='assets/prompts/metal/'+pose+'.png';
  rightPrompt.querySelector('span').lastChild.textContent=poseNames[pose];
  rightPrompt.classList.toggle('active-cue',pose!==13);
}
function playSession(index){
  if (session!==index) {
    session=index;
    const path='assets/system/'+sessions[index].dataset.session;
    hardware.poster=path+'.jpg';
    hardware.src=path+'.mp4';
    hardware.setAttribute('aria-label',index?'Pitcher lift by the handle':'Object transfer and bimanual rod handover');
    sessions.forEach((button,i)=>button.setAttribute('aria-pressed',i===index));
    sessionNotes.forEach((note,i)=>note.hidden=i!==index);
    jump.textContent=index?'0:08 · Grasp handle ↗':'0:31 · Rod handover ↗';
  }
  hardware.currentTime=0;
  syncPose();
  hardware.play().catch(()=>hardware.focus());
}
syncPose();
sessions.forEach((button,i)=>button.onclick=()=>playSession(i));
jump.onclick=()=>{
  hardware.currentTime=session ? 8 : 31;
  syncPose();
  hardware.play().catch(()=>hardware.focus());
};
hardware.addEventListener('timeupdate',syncPose);
hardware.addEventListener('seeked',syncPose);
const lowMotion=matchMedia('(prefers-reduced-motion: reduce)');
hardware.addEventListener('ended',()=>{
  if(hardwareVisible && !lowMotion.matches) playSession(1-session);
});
new IntersectionObserver(([entry])=>{
  hardwareVisible = entry.isIntersecting;
  displayedPose = null;
  syncPose();
  if (!hardwareVisible) hardware.pause();
  else if (entry.intersectionRatio>=.65 && !document.querySelector('dialog[open]') && !lowMotion.matches)
    hardware.play().catch(()=>{});
},{threshold:[0,.65]}).observe(hardware);

const highlights = document.querySelector('.practice-feature');
const featureVideos = [...highlights.querySelectorAll('video')];
const library = document.querySelector('#demo-library');
const cards = [...library.children];
const [autoScroll,back,forward] = document.querySelectorAll('.practice-nav button');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
function pauseClips(){
  featureVideos.forEach(video=>video.pause());
}
let started = false;
new IntersectionObserver(([entry])=>{
  if (!entry.isIntersecting) {
    pauseClips();
    started=false;
  } else if (!started && entry.intersectionRatio>=.4 && !motion.matches &&
             !document.querySelector('dialog[open]')){
    started=true;
    featureVideos.forEach(video=>video.play().catch(()=>{}));
  }
},{threshold:[0,.4]}).observe(highlights);

const visibleFilms = new Set();
const cardObserver = new IntersectionObserver(entries=>{
  for (const {target,intersectionRatio} of entries) {
    if (intersectionRatio >= .35) {
      visibleFilms.add(target);
      if (!motion.matches && !document.hidden && !document.querySelector('dialog[open]'))
        target.play().catch(()=>{});
    } else {
      visibleFilms.delete(target);
      target.pause();
    }
  }
}, {threshold:.35});
cards.forEach(c=>cardObserver.observe(c.querySelector('video')));

let scrolling = !motion.matches, libraryInView = false, scrollTimer, direction = 1;
function scheduleScroll(){
  clearInterval(scrollTimer);
  autoScroll.textContent = scrolling ? 'Ⅱ' : '▶';
  autoScroll.setAttribute('aria-label', (scrolling ? 'Pause' : 'Start')+' automatic scrolling');
  if (!scrolling || !libraryInView || document.hidden) return;
  scrollTimer = setInterval(()=>{
    if (document.querySelector('dialog[open]') || document.fullscreenElement) return;
    const {step,first,count} = libraryPosition();
    if (first + count >= Math.ceil(cards.length/2)) direction = -1;
    else if (first === 0) direction = 1;
    library.scrollTo({left:(first+direction)*step,behavior:motion.matches?'instant':'smooth'});
  },6000);
}
function stopScroll(){
  scrolling=false;
  scheduleScroll();
}
autoScroll.onclick=()=>{scrolling=!scrolling;scheduleScroll()};
new IntersectionObserver(([entry])=>{
  libraryInView=entry.intersectionRatio>=.35;
  scheduleScroll();
},{threshold:.35}).observe(library);
document.addEventListener('visibilitychange',()=>{
  scheduleScroll();
  if (!document.hidden && !motion.matches && !document.querySelector('dialog[open]'))
    visibleFilms.forEach(v=>v.play().catch(()=>{}));
});
motion.addEventListener('change',()=>{
  scrolling=!motion.matches;
  scheduleScroll();
  if (motion.matches) visibleFilms.forEach(v=>v.pause());
});
library.addEventListener('pointerdown',stopScroll);
library.addEventListener('focusin',stopScroll);
library.addEventListener('wheel',e=>{
  if (Math.abs(e.deltaX)>Math.abs(e.deltaY) || e.shiftKey) stopScroll();
},{passive:true});
function libraryPosition(){
  const step = cards[2].offsetLeft - cards[0].offsetLeft;
  const count = Math.round(library.clientWidth/step);
  const first = Math.max(0,Math.min(Math.ceil(cards.length/2)-count,Math.round(library.scrollLeft/step)));
  return {step,count,first};
}
function updateLibrary(){
  const {first,count}=libraryPosition();
  const num=n=>String(n).padStart(2,'0');
  const start = first*2+1;
  const end = Math.min((first+count)*2,cards.length);
  const label=num(start)+(end>start?'–'+num(end):'')+' / '+cards.length;
  const range=document.querySelector('.practice-nav span');
  if(range.textContent!==label) range.textContent=label;
  back.disabled=first===0;
  forward.disabled=end===cards.length;
}
function moveLibrary(direction){
  stopScroll();
  const {step,count,first}=libraryPosition();
  library.scrollTo({left:(first+count*direction)*step,behavior:motion.matches?'instant':'smooth'});
}
back.onclick=()=>moveLibrary(-1);
forward.onclick=()=>moveLibrary(1);
library.addEventListener('keydown',event=>{
  if(event.target!==library || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  moveLibrary(event.key==='ArrowRight'?1:-1);
});
library.addEventListener('scroll',updateLibrary,{passive:true});
new ResizeObserver(updateLibrary).observe(library);
updateLibrary();
highlights.querySelectorAll('.open-task').forEach(button=>button.onclick=()=>{
  const card=document.getElementById(button.getAttribute('aria-controls'));
  stopScroll();
  pauseClips();
  library.scrollLeft = card.offsetLeft - cards[0].offsetLeft;
  card.scrollIntoView({block:'center',inline:'nearest',behavior:motion.matches?'instant':'smooth'});
  const video=card.querySelector('video');
  video.focus({preventScroll:true});
  video.play().catch(()=>{});
});

const comparison = document.querySelector('#planner-comparison');
const trials = [...document.querySelectorAll('[data-comparison]')];
const recordings = document.querySelector('#policy-auto');
function currentTrial(){
  const current = trials.findLastIndex(b=>comparison.currentTime >= Number(b.dataset.comparison));
  trials.forEach((button,i)=>button.setAttribute('aria-pressed',i===current));
}
for(const button of trials){
  button.onclick=()=>{
    comparison.currentTime=Number(button.dataset.comparison);
    currentTrial();
    comparison.play().catch(()=>comparison.focus());
  };
}
comparison.addEventListener('timeupdate',currentTrial);
comparison.addEventListener('seeked',currentTrial);
recordings.addEventListener('toggle',()=>{
  if(recordings.open) comparison.pause();
  else recordings.querySelectorAll('video').forEach(v=>v.pause());
});
function revealRecordings(){
  if(location.hash==='#policy-auto') recordings.open=true;
}
window.addEventListener('hashchange',revealRecordings);
revealRecordings();
new IntersectionObserver(([entry])=>{
  if(!entry.isIntersecting) comparison.pause();
  else if(entry.intersectionRatio>=.6 && !motion.matches && !recordings.open &&
          !document.querySelector('dialog[open]')) comparison.play().catch(()=>{});
},{threshold:[0,.6]}).observe(comparison);

const graspFilms = document.querySelectorAll('#egg-demo video');
const graspObserver = new IntersectionObserver(entries => {
  for (const {target, intersectionRatio} of entries) {
    if (!intersectionRatio) target.pause();
    else if (intersectionRatio >= .65 && !motion.matches && !document.querySelector('dialog[open]')) {
      target.play().catch(() => {});
    }
  }
}, {threshold:[0,.65]});
graspFilms.forEach(video => graspObserver.observe(video));

const writingDemo = document.querySelector('#writing-demo video');
const pouringDemo = document.querySelector('#pouring-demo video');
new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting) pouringDemo.pause();
  else if (entry.intersectionRatio >= .6 && !motion.matches && !document.querySelector('dialog[open]')) {
    pouringDemo.play().catch(() => {});
  }
}, {threshold:[0,.6]}).observe(pouringDemo);
new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting) writingDemo.pause();
  else if (entry.intersectionRatio >= .6 && location.hash === '#writing-demo' &&
           !motion.matches && !document.querySelector('dialog[open]')) {
    writingDemo.play().catch(() => {});
  }
}, {threshold:[0,.6]}).observe(writingDemo);

const contactFilm = document.querySelector('#same-prompt');
const contactToggle = document.querySelector('.contact-toggle');
let contactStopped = false;
function syncContactControl(){
  contactToggle.textContent=contactFilm.paused?'▶':'Ⅱ';
  contactToggle.setAttribute('aria-label',(contactFilm.paused?'Play':'Pause')+' grasp examples');
}
contactFilm.addEventListener('play',syncContactControl);
contactFilm.addEventListener('pause',syncContactControl);
contactToggle.onclick=()=>{
  contactStopped=!contactFilm.paused;
  if(contactStopped) contactFilm.pause();
  else contactFilm.play().catch(syncContactControl);
};
new IntersectionObserver(([entry])=>{
  if(!entry.isIntersecting) contactFilm.pause();
  else if(!contactStopped && !motion.matches && !document.querySelector('dialog[open]'))
    contactFilm.play().catch(syncContactControl);
}).observe(contactFilm);

{
  const replay = document.getElementById('lift-video');
  const choices = [...document.querySelectorAll('.lift-choices button')];
  const secondsPerLift = 100 / 15;
  let activeLift = 0;
  function highlightLift(index) {
    if (index === activeLift) return;
    choices[activeLift].setAttribute('aria-pressed', 'false');
    choices[index].setAttribute('aria-pressed', 'true');
    activeLift = index;
    const label = choices[index].textContent.trim();
    const example = { Cube: 'Block', Ring: 'Donut' }[label] || label;
    document.querySelector('#launch-game').href = 'grasp-lab/index.html?example=' + example;
    document.querySelector('#open-replays').href = 'playground.html?object=' + label.toLowerCase();
  }
  function syncLift() {
    const index = Math.floor((replay.currentTime + .001) / secondsPerLift);
    highlightLift(Math.min(choices.length - 1, index));
  }
  replay.addEventListener('timeupdate', syncLift);
  replay.addEventListener('seeked', syncLift);
  choices.forEach((choice, index) => choice.addEventListener('click', () => {
    replay.currentTime = index * secondsPerLift;
    highlightLift(index);
    replay.play().catch(() => replay.focus());
  }));
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) replay.pause();
    else if (entry.intersectionRatio >= .45 && !motion.matches && !document.querySelector('dialog[open]')) {
      replay.play().catch(() => {});
    }
  }, {threshold:[0,.45]});
  observer.observe(replay);
}

function interfaceExplorer(rail, reduced, onExplore) {
  const help = rail.parentElement.querySelector('.explore-hint');
  const touch = matchMedia('(hover: none)');
  const setHint = () => {
    help.textContent = (touch.matches ? 'Tap' : 'Hover') + ' to explore the interface.';
  };
  setHint();
  touch.addEventListener('change', setHint);
  const controllers = [
    'The operator guides the wrists through an exoskeleton and selects a grasp with a button press.',
    'A grasp planner determines the wrist pose and provides a grasp prompt for DexFly to execute.',
    'An agent selects a grasp from the prompt library and generates wrist motions to perform the task.'
  ];
  let node, tip, leaveTimer, pinned;
  function position() {
    if (!tip) return;
    const box = node.getBoundingClientRect();
    const w = tip.offsetWidth, h = tip.offsetHeight;
    const pad = 12, top = document.querySelector('.site-header').getBoundingClientRect().bottom + 6;
    const center = rail.querySelector('.policy-io').getBoundingClientRect();
    let x = Math.max(pad, Math.min(box.left+(box.width-w)/2, innerWidth-w-pad));
    let y = box.top-h-8;
    if (pinned && node.dataset.module === 'wrist' && innerWidth <= 950 && box.bottom+h+pad+8 < innerHeight) {
      y = box.bottom+8;
    } else if (pinned && node.dataset.module === 'wrist' && box.right+w+pad+16 < innerWidth) {
      x = box.right+16;
      y = box.top+(box.height-h)/2;
    } else if (center.left > w+pad && node.closest('.policy-io')) {
      x = Math.max(pad, center.left-w-65);
      y = box.top+(box.height-h)/2;
    } else if (y < top) {
      if (innerHeight-box.bottom >= h+pad) y = box.bottom+8;
      else if (box.right+w+pad+60 < innerWidth || box.left > w+pad+60) {
        x = box.right+w+pad+60 < innerWidth ? box.right+60 : box.left-w-60;
        y = box.top+(box.height-h)/2;
      } else if (innerHeight-box.bottom > box.top-top) y = box.bottom+8;
    }
    tip.style.left = Math.round(x)+'px';
    tip.style.top = Math.round(Math.max(top,Math.min(y,innerHeight-h-pad)))+'px';
  }
  function dismiss() {
    clearTimeout(leaveTimer);
    if (!tip) return;
    tip.hidden = true;
    tip.classList.remove('pinned');
    tip.querySelector('video')?.pause();
    node.querySelector('.io-info').setAttribute('aria-expanded','false');
    node.classList.remove('info-pinned');
    delete rail.dataset.explore;
    node = tip = null;
    pinned = false;
  }
  function close() {
    if (!tip) return;
    dismiss();
    onExplore(false);
  }
  function leave() {
    clearTimeout(leaveTimer);
    if (!pinned) leaveTimer = setTimeout(close, 150);
  }
  function open(target) {
    clearTimeout(leaveTimer);
    if (node === target) return;
    dismiss();
    node = target;
    const kind = node.dataset.module;
    rail.dataset.explore = kind;
    tip = document.getElementById('info-'+kind);
    if (kind === 'wrist') {
      tip.querySelector('strong').textContent = node.querySelector('h3').textContent;
      tip.querySelector('p').textContent = controllers[rail.parentElement.dataset.current];
    }
    node.querySelector('.io-info').setAttribute('aria-expanded','true');
    tip.hidden = false;
    tip.scrollTop = 0;
    position();
    if (!reduced.matches) tip.querySelector('video')?.play().catch(()=>{});
    onExplore(true);
  }
  for (const panel of rail.parentElement.querySelectorAll('.io-tip')) {
    panel.addEventListener('pointerenter',()=>clearTimeout(leaveTimer));
    panel.addEventListener('pointerleave',leave);
  }
  for (const target of rail.querySelectorAll('[data-module]')) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'io-info';
    button.textContent = 'i';
    button.setAttribute('aria-label','About '+target.querySelector('small,h3').textContent.trim());
    button.setAttribute('aria-controls','info-'+target.dataset.module);
    button.setAttribute('aria-describedby','info-'+target.dataset.module);
    button.setAttribute('aria-expanded','false');
    (target.querySelector('.io-output') || target).append(button);
    target.addEventListener('pointerenter',e=>{
      if (!pinned && e.pointerType === 'mouse' && !touch.matches) open(target);
    });
    target.addEventListener('pointerleave',e=>{
      if (e.pointerType==='mouse' && node===target && !button.matches(':focus-visible')) {
        leave();
      }
    });
    button.addEventListener('focus',()=>{if (button.matches(':focus-visible')) open(target)});
    button.addEventListener('blur',()=>{if (node === target && !pinned) close()});
    target.addEventListener('click',e=>{
      if (e.target.closest('video,a,button:not(.io-info)')) { close(); return; }
      if (node === target && pinned) return close();
      open(target);
      pinned = true;
      tip.classList.add('pinned');
      target.classList.add('info-pinned');
      position();
    });
  }
  document.addEventListener('pointerdown',e=>{
    if (tip && !node.contains(e.target) && !tip.contains(e.target)) close();
  });
  document.addEventListener('focusin',e=>{
    if (tip && !node.contains(e.target) && !tip.contains(e.target)) close();
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape') close()});
  window.addEventListener('resize',position);
  window.addEventListener('scroll',()=>{
    if (!tip) return;
    const r = node.getBoundingClientRect();
    if (r.bottom < 60 || r.top > innerHeight) close();
    else position();
  },{passive:true});
  return {close, reset(){dismiss(); onExplore(false, true)}};
}
