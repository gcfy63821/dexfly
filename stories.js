(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const visible = new Set();
  for (const deck of document.querySelectorAll('.deck')) {
    const rail = deck.querySelector('.rail');
    const pages = [...rail.children];
    const tabs = [...deck.querySelectorAll('[data-slide]')];
    const cycle = deck.querySelector('.cycle');
    let current = 0, active = false, running = !reduced.matches, timer, start;
    const reel = deck.querySelector('.grasp-reel video');
    if (reel) {
      const picks = [...deck.querySelectorAll('[data-pick]')];
      const copy = reel.closest('.slide').querySelector('.source-copy');
      const egg = [copy.querySelector('h3').textContent, copy.querySelector('p').textContent];
      const examples = [
        egg,
        ['Lift a carton.', 'The planner guides the wrist toward the box. DexFly closes the fingers around its flat sides.'],
        ['Lift a tube.', 'The fingers wrap around a curved surface as the wrist lifts the tube from the table.']
      ];
      let selected = 0;
      function updatePick(){
        const i = picks.findLastIndex(b => reel.currentTime >= Number(b.dataset.pick));
        if (i < 0 || i === selected) return;
        selected = i;
        picks.forEach((b,j)=>b.setAttribute('aria-pressed', i===j));
        reel.setAttribute('aria-label',examples[i][0]);
        copy.querySelector('p').textContent = examples[i][1];
        const link = copy.querySelector('a');
        link.href = i ? '#policy-auto' : '#egg-demo';
        link.textContent = i ? 'Watch the full run · 2:49 ↓' : 'Watch the full grasp ↓';
      }
      picks.forEach(b=>b.onclick=()=>{
        reel.currentTime = Number(b.dataset.pick);
        updatePick();
        reel.play().catch(()=>{});
      });
      reel.addEventListener('timeupdate',updatePick);
    }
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
        if(!active || document.hidden || !pages[current].contains(video)) return;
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
    function schedule() {
      syncWindows();
      clearTimeout(timer);
      cycle.textContent = running ? 'Ⅱ' : '▶';
      cycle.setAttribute('aria-label', (running ? 'Pause' : 'Start')+' automatic rotation');
      deck.classList.remove('counting');
      if (!active || !running || document.hidden || document.querySelector('dialog[open]')) return;
      void deck.offsetWidth;
      deck.classList.add('counting');
      const sequence = sequenceAt(current);
      if (sequence && !sequence.error && !reduced.matches) return;
      timer = setTimeout(()=>show(current+1),10000);
    }
    function show(index,manual=false) {
      const next = (index+pages.length)%pages.length;
      if (manual) running=false;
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
    rail.addEventListener('click',e=>{if(e.target.closest('video,button,a')){running=false;schedule()}});
    rail.addEventListener('focusin',e=>{if(e.target!==rail){running=false;schedule()}});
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
      show(current);
    },{threshold:.38}).observe(rail);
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
    if (previous && (visible.has(previous) || (previous.closest('#system, .run-player') && previous.getBoundingClientRect().bottom>0 && previous.getBoundingClientRect().top<innerHeight))) previous.play().catch(()=>{});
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
document.querySelector('.grasp-reel').closest('article').querySelector('a').addEventListener('click',event=>{
  if(event.currentTarget.hash==='#policy-auto') recordings.open=true;
});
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
const pouringDemo = document.querySelector('#pouring-demo');
pouringDemo.addEventListener('toggle', () => {
  if (!pouringDemo.open) pouringDemo.querySelector('video').pause();
});
for (const link of document.querySelectorAll('a[href="#writing-demo"]')) {
  link.addEventListener('click', () => { pouringDemo.open = false; });
}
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
    document.querySelector("#open-replays").href = "playground.html?object=" + choices[index].textContent.trim().toLowerCase();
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
