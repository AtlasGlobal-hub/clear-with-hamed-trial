'use strict';
(() => {
  // A browser can reuse an old saved page, which asks for old styles. Without the matching styles the
  // questions cover the video, so check the version and replace the old file. Keep in step with styles.css.
  const BUILD = '12';
  if (getComputedStyle(document.documentElement).getPropertyValue('--build').trim() !== BUILD) {
    const old = [...document.querySelectorAll('link[rel="stylesheet"]')], fresh = document.createElement('link');
    fresh.rel = 'stylesheet'; fresh.href = 'styles.css?v=' + BUILD; fresh.onload = () => old.forEach(l => l.remove());
    document.head.append(fresh);
  }
  const host = document.getElementById('video-course');
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const time = (n) => `${Math.floor(n/60)}:${String(Math.floor(n%60)).padStart(2,'0')}`;
  let lesson, adapter, tick, active = -1, reviewing = false, results = [], first = [], wrong = new Set(), memory = [], picked = [], matched = new Set(), course = 'general', loadVersion = 0, pendingPlayer = null;
  let answers = [], segment = null, quiz = {rounds:{}}, finishArrived = false, finishSince = 0; // course page only
  // Watched progress stays in memory only, so a restart in the same visit does not lock the lesson again.
  let barTick, watched = 0, guardAt = 0, wasPlaying = false, heldAt = -1e9, over = false, dragging = false; const progress = new Map();
  function stop() { loadVersion++; clearInterval(tick); clearInterval(barTick); adapter?.destroy(); if(pendingPlayer)pendingPlayer.destroy(); pendingPlayer=null; adapter = null; }
  // The course page takes the whole window; every other view shows the normal page around it.
  function plainPage(){host.classList.remove('course-page','asking','pane-closed','no-contents','no-side');delete host.dataset.mode;document.body.classList.remove('course-open');}
  function showSeries(type) {
    stop(); course = type; host.hidden = false; plainPage();
    host.innerHTML = `<h3>${type === 'general' ? 'General English' : 'Academic English'}</h3><p>${type === 'general' ? 'Learning route: connect ideas → place adjectives before nouns → contrast adjectives and adverbs → apply good and well → distinguish links and actions → apply with you and they → apply with I. This is a proposed order, not a verified curriculum; Hamed has yet to confirm it.' : 'Proposed learning route: understand a question → build a supported claim → connect and review ideas. No Academic English videos or authored lessons are supplied yet.'}</p><ol class="series-list">${type === 'general' ? [...window.videoLessons.filter(l=>l.cues.length),...window.videoLessons.filter(l=>!l.cues.length)].map((l,i)=>`<li><button data-lesson="${window.videoLessons.indexOf(l)}">${esc(l.title)}</button><p>${esc(l.goal)}</p><small>${esc(l.status)}</small></li>`).join('') : ['Understand an academic question','Support a claim with evidence','Connect ideas and revise'].map(t=>`<li>${t}<p>Proposed lesson · content pending</p></li>`).join('')}</ol><p><button id="demo-start">Try the player mechanics demo</button></p><p class="sample-disclaimer">The demo uses a synthetic local test video, not an English lesson or Hamed’s content. Scores stay in memory and reset when you leave the lesson.</p><button id="course-back">Back to learning paths</button>`;
    host.querySelectorAll('[data-lesson]').forEach(b=>b.onclick=()=>openLesson(window.videoLessons[Number(b.dataset.lesson)]));
    host.querySelector('#demo-start').onclick=()=>openLesson(window.playerDemo);
    host.querySelector('#course-back').onclick=closeCourse;
    host.focus();
  }
  // Up one level at a time: another lesson -> the General English course page -> the learning paths.
  function closeCourse(){
    stop();plainPage();host.hidden=true;
    const path=document.querySelector(`[data-course="${course}"]`), back=path.offsetParent?path:document.querySelector('[aria-controls="learner-sample"]');
    back.scrollIntoView({block:'center'});back.focus({preventScroll:true});
  }
  // General English opens its first lesson. The course page's Contents list leads to the others.
  function openGeneral(returning){
    const home=window.videoLessons[0];
    // Already open: just show it, so that answers are not lost.
    if(returning!==true&&!host.hidden&&host.classList.contains('course-page')&&lesson===home){host.scrollIntoView({block:'start'});host.focus({preventScroll:true});return;}
    course='general';host.hidden=false;openLesson(home);
    if(returning===true){if(mode==='wide')hidden.contents=false;else{hidden.side=false;showPane('contents');}showHidden();}
    host.scrollIntoView({block:'start'});
  }
  const goBack=()=>course==='general'?openGeneral(true):showSeries(course);
  document.querySelectorAll('[data-course]').forEach(b=>b.onclick=()=>b.dataset.course==='general'?openGeneral():showSeries(b.dataset.course));
  function questionDemo(l) {
    const scale=9/l.quizAt;
    return {...l,demoSourceId:l.id,youtube:null,title:l.title+' — question demo',src:window.playerDemo.src,duration:12,status:'Synthetic test video with a shortened test timeline — NOT the source lesson. Source times in feedback refer to the original video.',quizAt:9,cues:l.cues.map(c=>({...c,start:c.start*scale,end:c.end*scale,advice:'Source-video review advice: '+c.advice}))};
  }
  function openLesson(l) {
    stop(); lesson=l; active=-1; reviewing=false; finishing=false; results=[];first=[];wrong=new Set();answers=[];segment=null;quiz={rounds:{}};line=null;watched=progress.get(l.id)??0;wasPlaying=false;heldAt=-1e9;over=false;dragging=false;
    plainPage();if(l.split){host.classList.add('course-page');document.body.classList.add('course-open');}
    host.innerHTML=l.split?coursePage(l):`<button id="series-back">← Back to ${course==='general'?'General':'Academic'} English</button><h3>${esc(l.title)}</h3><p>${esc(l.status)}</p>${l.youtube ? '<p>Loading the video contacts YouTube. Watch the whole lesson first. Questions come at the end.</p>' : '<p>Synthetic local test video. This demonstrates player mechanics only.</p>'}<div class="video-frame"><div id="media-mount"></div><div id="activity" class="video-overlay" hidden></div></div><p id="player-status" role="status">${l.youtube?'Select Load YouTube video to contact YouTube.':'Loading…'}</p><div class="player-actions"><button id="load-video">${l.youtube?'Load YouTube video':'Start demo'}</button><button id="play-video" hidden>Play / pause</button></div>${l.youtube?`<p><a href="https://www.youtube.com/watch?v=${esc(l.youtube)}" target="_blank" rel="noopener noreferrer">Open original on YouTube</a> · <a href="https://www.youtube.com/@clearwithhamed/shorts" target="_blank" rel="noopener noreferrer">Channel</a></p>`:''}<p>${l.quizAt?'Just before the closing words, the video pauses and ten questions appear on it. A wrong answer offers a replay of the relevant part and a retry. Your score counts first answers only. After your results, finish the video.':l.cues.length?'Playback pauses for activities inside the frame. Incorrect answers offer a segment replay and retry. Scores count the first submitted answer per scored activity.':'Interactions pending: this video has no authored checkpoints or score yet.'}</p><div id="lesson-next"></div>`;
    host.querySelector('#series-back').onclick=l.split?closeCourse:goBack;
    host.querySelector('#load-video').onclick=load;
    if(l.youtube && l.cues.length && !l.split){
      const demoButton=document.createElement('button');demoButton.id='demo-questions';demoButton.textContent='Try these questions with test video';
      demoButton.onclick=()=>{
        openLesson(questionDemo(l));
      };
      host.querySelector('.player-actions').append(demoButton);
    }

    const route = window.videoLessons.filter(item=>item.cues.length); const idx=route.findIndex(item=>item.id===l.id), next=route[idx+1];
    if(idx>=0&&next&&!l.split){host.querySelector('#lesson-next').innerHTML=`<button id="next-lesson">Next in series: ${esc(next.title)}</button><p>This order is proposed; Hamed has yet to confirm it.</p>`;host.querySelector('#next-lesson').onclick=()=>openLesson(l.demoSourceId?questionDemo(next):next);}
    host.focus();
    if(l.split){wireCoursePage();load();}
  }
  const status = (s) => {const el=host.querySelector('#player-status');if(el)el.textContent=s;};
  async function load() {
    const current=lesson; stop(); const request=loadVersion;
    host.querySelector('#media-mount').replaceChildren();
    const loadButton=host.querySelector('#load-video'), offerRetry=()=>{loadButton.disabled=false;loadButton.hidden=false;};
    if(lesson.split)loadButton.hidden=true;else host.querySelector('#play-video').hidden=true;
    loadButton.disabled=true;
    if(!lesson.youtube){
      const v=document.createElement('video');v.src=lesson.src;v.playsInline=true;v.preload='auto';v.setAttribute('aria-label','Synthetic player demonstration');host.querySelector('#media-mount').append(v);
      adapter={paused:()=>v.paused,play:()=>v.play().catch(()=>status('Press Play to start playback.')),pause:()=>v.pause(),seek:t=>{v.currentTime=t;},now:()=>v.currentTime,ended:()=>v.ended,duration:()=>v.duration,destroy:()=>{v.pause();v.removeAttribute('src');v.load();}};
      v.onerror=()=>status('The local demo video could not load.');v.onloadedmetadata=()=>ready();
    }else{
      status('Connecting to the YouTube embedded player…');
      try{
        const frame=document.createElement('iframe');frame.id='youtube-mount';frame.title=lesson.title+' — YouTube video';frame.referrerPolicy='strict-origin-when-cross-origin';frame.allow='autoplay; encrypted-media; picture-in-picture';frame.src='https://www.youtube.com/embed/'+lesson.youtube+'?enablejsapi=1&playsinline=1&fs=0'+(lesson.split?'&controls=0&disablekb=1&rel=0':'')+'&origin='+encodeURIComponent(location.origin);host.querySelector('#media-mount').append(frame);
        await youtubeAPI();if(lesson!==current||request!==loadVersion)return;
        const p=new YT.Player('youtube-mount',{videoId:lesson.youtube,playerVars:{origin:location.origin,playsinline:1,rel:0,fs:0},events:{onReady:()=>{if(lesson!==current||request!==loadVersion){p.destroy();return;}pendingPlayer=null;adapter={paused:()=>p.getPlayerState()!==1,play:()=>p.playVideo(),pause:()=>p.pauseVideo(),seek:t=>p.seekTo(t,true),now:()=>p.getCurrentTime(),ended:()=>p.getPlayerState()===0,duration:()=>p.getDuration(),rate:()=>p.getPlaybackRate?.()||1,player:p,destroy:()=>p.destroy()};ready();},onError:e=>{if(request!==loadVersion)return;status(`YouTube playback unavailable (error ${e.data}). Playback is unverified. Retry loading or return to the series.`);offerRetry();}}});
        pendingPlayer=p;
        setTimeout(()=>{if(lesson===current&&request===loadVersion&&!adapter){status('YouTube did not become ready. Network policy, embedding permissions or the browser may block it. Playback is unverified.');offerRetry();}},12000);
      }catch{if(lesson===current&&request===loadVersion){status('YouTube could not load here. Playback is unverified; the network may block YouTube. Use the original link or return to the series.');offerRetry();}}
    }
  }
  let apiPromise;
  function youtubeAPI(){
    if(window.YT?.Player)return Promise.resolve();
    if(apiPromise)return apiPromise;
    apiPromise=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://www.youtube.com/iframe_api';window.onYouTubeIframeAPIReady=resolve;script.onerror=reject;document.head.append(script);setTimeout(()=>{if(!window.YT?.Player)reject(Error('YouTube timeout'));},12000);}).catch(e=>{apiPromise=null;throw e;});return apiPromise;
  }
  function ready(){
    playing=false;tick=setInterval(update,120);
    if(lesson.split){host.querySelector('#load-video').hidden=true;startBar();status('Press play. The questions come near the end.');return;}
    status('Ready. Press Play.');host.querySelector('#play-video').hidden=false;host.querySelector('#play-video').onclick=()=>{if(active>=0&&!reviewing)return;const finish=host.querySelector('#finish-video');if(finish&&!host.querySelector('#activity').hidden){finish.click();return;}if(adapter){if(!adapter.paused()){adapter.pause();playing=false;}else{adapter.play();playing=true;status(lesson.quizAt&&!results.length?'Playing. Questions appear near the end.':'Playing.');}}};}
  let playing=false, reviewArrived=false, reviewSince=0, finishing=false, closingSeen=false;
  function update(){
    if(!adapter)return;
    if(guard())return;
    if(segment){
      const {c}=segment;
      if(!segment.arrived){segment.arrived=(!adapter.ended()&&adapter.now()<c.end)||performance.now()-segment.since>1500;return;}
      if(adapter.ended()||adapter.now()>=c.end){
        stopReplay();status('Replay finished. Answer the extra question beside the video.');
      }
      return;
    }
    if(reviewing){const c=lesson.cues[active];
      // YouTube briefly reports the old position after a seek; wait to be inside the segment (or 1.5s) before ending it.
      if(!reviewArrived){reviewArrived=(!adapter.ended()&&adapter.now()<(c.end??c.at))||performance.now()-reviewSince>1500;if(!reviewArrived)return;}
      if(adapter.ended()||adapter.now()>=(c.end??c.at)){
        adapter.pause();playing=false;reviewing=false;
        // Split layout: the question never left the screen, so keep whatever the student has chosen.
        if(lesson.split){host.querySelector('#media-mount').inert=true;status('Replay finished. Answer the question beside the video.');}else renderActivity();
      }return;}
    if(active>=0){
      adapter.pause();
      // At a higher speed YouTube can run on a little before it pauses: return to the frame before the closing words.
      if(lesson.split&&adapter.now()>lesson.quizAt+0.15&&performance.now()-settledAt>600){settledAt=performance.now();adapter.seek(lesson.quizAt);}
      return;
    }
    if(finishing){
      // YouTube loops Shorts: stop on the last frame, or go back to it if the video has already restarted.
      const now=adapter.now(), end=adapter.duration()-0.3;
      // After a seek YouTube can still report the old position near the end.
      if(!finishArrived){finishArrived=now<end-1||performance.now()-finishSince>1500;if(!finishArrived)return;}
      if(now>=lesson.quizAt-0.5)closingSeen=true;
      const looped=closingSeen&&now<(lesson.split?3:lesson.quizAt-1);
      if(looped)adapter.seek(end);
      if(looped||adapter.ended()||(end>lesson.quizAt&&now>=end)){adapter.pause();finished();}
      return;
    }
    if(lesson.quizAt){if(adapter.ended()||adapter.now()>=lesson.quizAt-0.12*(lesson.split?Math.min(2,Math.max(1,adapter.rate())):1)){adapter.pause();playing=false;nextQuestion();}return;}
    const i=lesson.cues.findIndex((c,i)=>!results[i]&&(adapter.ended()||adapter.now()>=Math.min(c.at,lesson.duration??c.at)-0.12));
    if(i>=0){active=i;adapter.pause();playing=false;renderActivity();return;}
    if(lesson.cues.length&&(adapter.ended()||(lesson.duration&&adapter.now()>=lesson.duration-0.12)))summary();
  }
  // End-of-lesson questions run one after another on the frame just before the closing words.
  let settledAt=0;
  function toQuizFrame(){if(Math.abs(adapter.now()-lesson.quizAt)>0.3)adapter.seek(lesson.quizAt);}
  function nextQuestion(){
    if(lesson.split)watched=Math.max(watched,lesson.quizAt);
    adapter.pause();toQuizFrame();active=lesson.cues.findIndex((c,i)=>!results[i]);
    if(active>=0)renderActivity();else summary();
  }
  function finishVideo(){
    closePanel();clearInterval(tick);segment=null;toQuizFrame();finishing=true;closingSeen=false;finishArrived=false;finishSince=performance.now();adapter.play();playing=true;status('Playing the end of the lesson…');tick=setInterval(update,120);
  }
  function finished(){
    if(lesson.split){watched=adapter.duration();over=true;}
    clearInterval(tick);finishing=false;playing=false;status('Lesson finished. Results are only for this session.');
    if(host.querySelector('#show-results'))return;
    const again=document.createElement('button');again.id='show-results';again.textContent=lesson.split?'Show my report':'Show my results';again.onclick=summary;host.querySelector('.player-actions').append(again);
  }
  // Activities are a card over the paused video: the layer is transparent and only stops clicks reaching the player.
  function panel(html,kind='question'){
    const el=host.querySelector('#activity'), frame=host.querySelector('.video-frame');
    frame.classList.toggle('split',!!lesson.split);if(lesson.split)host.classList.add('asking');
    el.hidden=false;host.querySelector('#media-mount').inert=true;
    el.innerHTML=`<div class="activity-card" data-kind="${kind}" role="group" aria-labelledby="activity-title" tabindex="-1">${lesson.split?'':`<button type="button" class="card-toggle" aria-expanded="true" aria-controls="activity-body">Hide ${kind}</button>`}<div id="activity-body">${html}</div></div>`;
    el.querySelector('h4').id='activity-title';
    const card=el.firstElementChild, toggle=el.querySelector('.card-toggle'), body=el.querySelector('#activity-body');
    if(toggle)toggle.onclick=()=>{const show=body.hidden;body.hidden=!show;toggle.setAttribute('aria-expanded',String(show));toggle.textContent=(show?'Hide ':'Show ')+kind;card.classList.toggle('collapsed',!show);};
    card.onkeydown=e=>{
      if(e.key==='Escape'&&toggle){e.preventDefault();toggle.click();toggle.focus({preventScroll:true});}
      if(e.key==='Enter'&&e.target.matches('input')){e.preventDefault();card.querySelector('#submit-activity,#quiz-submit')?.click();}
    };
    if(lesson.split)showPlayer();else frame.scrollIntoView({block:'nearest'});card.focus({preventScroll:true});return el;
  }
  // Back to the video. Keyboard focus moves to Play / pause so it is not lost with the card.
  function closePanel(){
    const el=host.querySelector('#activity'), hadFocus=el.contains(document.activeElement);
    el.hidden=true;host.querySelector('#media-mount').inert=false;
    host.querySelector('.video-frame').classList.remove('split');host.classList.remove('asking');
    if(hadFocus)host.querySelector(lesson.split?'#bar-play':'#play-video').focus({preventScroll:true});
  }
  function renderActivity(){
    const c=lesson.cues[active];picked=[];matched=new Set();status(lesson.split?'The video is paused. Answer the question beside it.':'Paused for an activity. Answer on the video.');
    const el=panel(`<p class="sample-label">${lesson.quizAt?(c.type==='reflection'?'Your turn':`Question ${active+1} of ${lesson.cues.filter(x=>x.type!=='reflection').length}`):`${active+1} of ${lesson.cues.length}`} · ${esc(c.type==='reflection'?'optional':lesson.split?{choice:'multiple choice',blank:'fill in the blanks'}[c.type]??c.type:c.type)}${c.from?(c.from==='video'?' · from the video':' · practice on this lesson'):''}</p><h4>${esc(c.title).replace(/ · (.*)$/,'<span class="title-note"> · $1</span>')}</h4><p>${esc(c.prompt)}</p><div id="activity-input"></div><p id="activity-feedback" role="status"></p><div id="activity-actions"></div>`);
    const input=el.querySelector('#activity-input'), actions=el.querySelector('#activity-actions');
    input.innerHTML=inputHtml(c,'video-answer');
    if(c.type==='reflection')input.innerHTML='<label>Your response (optional)<textarea maxlength="300" rows="2"></textarea></label><p>This response is ungraded and is not stored.</p><p>'+esc(c.advice)+'</p>';
    if(c.type==='memory'){
      memory=c.pairs.flatMap((p,i)=>p.map(text=>({text,pair:i}))).sort(()=>Math.random()-.5);
      input.innerHTML=`<div class="memory-grid">${memory.map((_,i)=>`<button type="button" data-memory="${i}" aria-label="Reveal card ${i+1}">Card ${i+1}</button>`).join('')}</div>`;
      input.querySelectorAll('button').forEach(b=>b.onclick=()=>flip(b));return;
    }
    actions.innerHTML=`<button id="submit-activity">${c.type==='reflection'?(lesson.split?'See my report':'Continue (ungraded)'):'Check answer'}</button>`;
    actions.querySelector('button').onclick=()=>{
      if(c.type==='reflection'){results[active]=true;resume();return;}
      const a=readAnswer(c,input);if(a.error){el.querySelector('#activity-feedback').textContent=a.error;return;}
      if(first[active]===undefined)answers[active]=a.text;
      if(reviewing){reviewing=false;adapter.pause();playing=false;host.querySelector('#media-mount').inert=true;}
      assess(a.correct);
    };
  }
  function inputHtml(c,name){
    if(c.type==='choice')return `<fieldset><legend>Choose one answer</legend>${c.options.map((o,i)=>`<label><input type="radio" name="${name}" value="${i}"> ${esc(o)}</label>`).join('')}</fieldset>`;
    if(c.type==='matching')return c.pairs.map(([left],i)=>`<label>${esc(left)}<select data-match="${i}"><option value="">Choose…</option>${[...c.pairs].reverse().map((p)=>`<option value="${esc(p[1])}">${esc(p[1])}</option>`).join('')}</select></label>`).join('');
    if(c.type==='blank')return c.items.map(([before,,after],i)=>`<p class="blank-line">${esc(before)}<input type="text" data-blank="${i}" aria-label="Blank ${i+1}: ${esc(before)}blank${esc(after)}" maxlength="30" autocomplete="off" autocapitalize="none" spellcheck="false">${esc(after)}</p>`).join('');
    return '';
  }
  function readAnswer(c,input){
    if(c.type==='choice'){const x=input.querySelector(':checked');return x?{correct:Number(x.value)===c.answer,text:c.options[x.value]}:{error:'Choose an answer first.'};}
    if(c.type==='matching'){const v=[...input.querySelectorAll('select')].map(s=>s.value);return v.some(x=>!x)?{error:'Choose a match for each sentence first.'}:{correct:v.every((x,i)=>x===c.pairs[i][1]),text:paired(c,v)};}
    const v=[...input.querySelectorAll('[data-blank]')].map(b=>b.value.trim().replace(/[.!?]+$/,'').trim());
    return v.some(x=>!x)?{error:'Fill in every blank first.'}:{correct:v.every((x,i)=>x.toLowerCase()===c.items[i][1]),text:filled(c,v)};
  }
  const filled=(c,values)=>c.items.map(([before,,after],i)=>before+values[i]+after).join(' / ');
  const paired=(c,values)=>c.pairs.map(([left],i)=>`${left} → ${values[i]}`).join(' / ');
  const rightAnswer=c=>c.type==='choice'?c.options[c.answer]:c.type==='blank'?filled(c,c.items.map(x=>x[1])):paired(c,c.pairs.map(x=>x[1]));
  function flip(b){
    const i=Number(b.dataset.memory);if(matched.has(i)||picked.includes(i)||picked.length===2)return;
    picked.push(i);b.textContent=memory[i].text;b.setAttribute('aria-label',memory[i].text);b.setAttribute('aria-pressed','true');
    if(picked.length!==2)return;
    if(memory[picked[0]].pair===memory[picked[1]].pair){picked.forEach(n=>{matched.add(n);host.querySelector(`[data-memory="${n}"]`).disabled=true;});picked=[];if(matched.size===memory.length)assess(true);else host.querySelector('#activity-feedback').textContent='A pair found. Find the remaining pair.';}
    else assess(false);
  }
  function assess(correct){
    const c=lesson.cues[active];if(first[active]===undefined)first[active]=correct;
    if(!correct)wrong.add(active);
    host.querySelector('#activity-feedback').textContent=(correct?'Correct. ':'Not quite. ')+c.advice;
    host.querySelector('#activity-input').querySelectorAll('input,select,button').forEach(e=>e.disabled=true);
    const actions=host.querySelector('#activity-actions');const last=lesson.cues.every((x,i)=>i===active||results[i]);actions.innerHTML=correct?`<button id="continue-video">${!lesson.quizAt?'Continue video':last?(lesson.split?'See my report':'See my results'):'Next question'}</button>`:'<button id="review-segment">Replay relevant segment and retry</button><button id="retry-activity">Retry now</button>'+(lesson.split?`<button id="skip-question">${last?'See my report':'Next question'}</button>`:'');
    actions.firstElementChild.focus();
    // The buttons stay at the bottom of the question half: keep the feedback above them.
    if(lesson.split)showNote(host.querySelector('#activity-feedback'),actions);
    if(correct){results[active]=true;actions.firstElementChild.onclick=resume;}
    else{const skip=actions.querySelector('#skip-question');if(skip)skip.onclick=()=>{results[active]=true;resume();};actions.querySelector('#review-segment').onclick=review;actions.querySelector('#retry-activity').onclick=()=>{if(c.type!=='memory'){renderActivity();return;}picked.forEach(n=>{const b=host.querySelector(`[data-memory="${n}"]`);b.textContent='Card '+(n+1);b.setAttribute('aria-label','Reveal card '+(n+1));b.removeAttribute('aria-pressed');});picked=[];host.querySelectorAll('[data-memory]').forEach(b=>{b.disabled=matched.has(Number(b.dataset.memory));});host.querySelector('#activity-feedback').textContent='Try another pair.';actions.innerHTML='';};}
  }
  function showNote(note,actions){note.style.scrollMarginBottom=actions.offsetHeight+'px';note.scrollIntoView({block:'nearest'});}
  function review(){const c=lesson.cues[active];
    if(lesson.split){
      // The video replays in its half while the same question stays open and can be answered in the other half.
      renderActivity();host.querySelector('#media-mount').inert=false;
      host.querySelector('#activity-feedback').textContent=`Watch ${time(c.start)}–${time(c.end)} in the video, then try again. You can answer at any time.`;
    }else closePanel();
    reviewing=true;reviewArrived=false;reviewSince=performance.now();adapter.seek(c.start);adapter.play();playing=true;status(`Reviewing from ${time(c.start)} to ${time(c.end??c.at)}. ${lesson.split?'The question stays open beside the video.':'The question returns after this segment.'}`);}
  function resume(){if(lesson.quizAt){reviewing=false;nextQuestion();return;}closePanel();const c=lesson.cues[active];if(c&&c.start>c.at&&adapter.now()>=c.start)adapter.seek(c.at);active=-1;reviewing=false;update();if(host.querySelector('#activity').hidden){adapter.play();playing=true;status('Continuing video…');}}
  function report(){
    const rows=lesson.cues.map((c,i)=>({c,i})).filter(({c})=>c.type!=='reflection'), points=rows.filter(({i})=>first[i]===true).length;
    segment=null;
    const el=panel(`<h4>Your lesson report</h4><p><strong>${points} / ${rows.length} correct on the first try</strong></p><div class="report-actions"><button id="start-challenge" class="primary">Challenge yourself</button><button id="finish-video">Finish the video</button><button id="restart-video">Restart lesson</button></div>${reportList(rows.map(({c,i})=>({c,ok:first[i],answer:answers[i],again:`<button data-review-result="${i}">Replay ${time(c.start)}–${time(c.end)} and try again</button>`})))}<p>Trying again helps you learn, but this report keeps your first answers. It is not saved when you leave the lesson.</p>`,'results');
    el.querySelectorAll('[data-review-result]').forEach(b=>b.onclick=()=>{active=Number(b.dataset.reviewResult);review();tick=setInterval(update,120);});
    el.querySelector('#finish-video').onclick=finishVideo;
    el.querySelector('#restart-video').onclick=()=>openLesson(lesson);
    el.querySelector('#start-challenge').onclick=quizMenu;
    status('Here is your report. Next, challenge yourself, or finish the video.');
  }
  const reportList=rows=>`<ol class="report">${rows.map(({c,ok,answer,again})=>`<li class="${ok?'right':'missed'}"><strong>${ok?'✓ Correct':'✗ Not quite'}</strong> · ${esc(c.prompt)}<br>Your first answer: ${esc(answer)}${ok?'':`<br>Correct answer: ${esc(rightAnswer(c))}<br>${again}`}</li>`).join('')}</ol>`;

  // Extra quizzes ("Challenge yourself") follow the report in the same half, beside the video. They have their own scores.
  const QUIZZES=[['matching','Matching'],['choice','Multiple choice'],['blank','Fill in the blanks']];
  const quizCues=type=>lesson.challenge.filter(c=>c.type===type);
  const quizRound=type=>quiz.rounds[type]??={first:[],answers:[],done:[]};
  const quizPoints=type=>quizRound(type).first.filter(Boolean).length;
  const quizDone=type=>quizCues(type).every((c,i)=>quizRound(type).done[i]);
  function standBy(){if(over)status('Watching again. Your results are kept for this session.');over=false;clearInterval(tick);finishing=true;closingSeen=false;finishArrived=false;finishSince=performance.now();tick=setInterval(update,120);}
  function stopReplay(){if(!segment)return;segment=null;clearInterval(tick);adapter.pause();host.querySelector('#media-mount').inert=true;}
  const quizName=type=>QUIZZES.find(q=>q[0]===type)[1];
  const quizEnd='<button id="quiz-report">My lesson report</button><button id="quiz-finish">Finish the video</button>';
  function wireQuizEnd(el){el.querySelector('#quiz-report').onclick=summary;el.querySelector('#quiz-finish').onclick=finishVideo;}
  function quizMenu(){
    stopReplay();
    const finished=QUIZZES.filter(([t])=>quizDone(t)), total=finished.reduce((n,[t])=>n+quizCues(t).length,0);
    const el=panel(`<h4>Challenge yourself</h4><p>Extra quizzes on this lesson. Choose one.</p><div class="quiz-list">${QUIZZES.map(([t,name])=>`<button data-quiz="${t}"><strong>${name}</strong><span>${quizDone(t)?`${quizPoints(t)} / ${quizCues(t).length} · see results`:`${quizCues(t).length} questions`}</span></button>`).join('')}</div>${finished.length?`<p id="quiz-total"><strong>Challenge score: ${finished.reduce((n,[t])=>n+quizPoints(t),0)} / ${total}</strong>${finished.length<QUIZZES.length?' so far':''}</p>`:''}<div id="quiz-actions">${quizEnd}</div>`,'quiz');
    el.querySelectorAll('[data-quiz]').forEach(b=>b.onclick=()=>{quiz.type=b.dataset.quiz;if(quizDone(quiz.type))quizResults();else quizNext();});
    wireQuizEnd(el);status('Extra quizzes are open beside the video. You can finish the video at any time.');
  }
  function quizNext(){const round=quizRound(quiz.type);quiz.i=quizCues(quiz.type).findIndex((c,i)=>!round.done[i]);if(quiz.i<0)quizResults();else quizQuestion();}
  function quizQuestion(note=''){
    const type=quiz.type, i=quiz.i, cues=quizCues(type), c=cues[i], round=quizRound(type);
    const el=panel(`<p class="sample-label">Challenge yourself · ${quizName(type).toLowerCase()} · ${i+1} of ${cues.length}</p><h4>${esc(c.title)}</h4><p>${esc(c.prompt)}</p><div id="quiz-input">${inputHtml(c,'quiz-answer')}</div><p id="quiz-feedback" role="status">${esc(note)}</p><div id="quiz-actions"><button id="quiz-submit" class="primary">Check answer</button><button id="quiz-menu">All quizzes</button></div>`,'quiz');
    const input=el.querySelector('#quiz-input'), feedback=el.querySelector('#quiz-feedback'), actions=el.querySelector('#quiz-actions');
    el.querySelector('#quiz-menu').onclick=quizMenu;
    el.querySelector('#quiz-submit').onclick=()=>{
      const a=readAnswer(c,input);if(a.error){feedback.textContent=a.error;showNote(feedback,actions);return;}
      stopReplay();if(round.first[i]===undefined){round.first[i]=a.correct;round.answers[i]=a.text;}
      feedback.textContent=(a.correct?'Correct. ':'Not quite. ')+c.advice;
      input.querySelectorAll('input,select').forEach(e=>e.disabled=true);
      const next=cues.every((x,n)=>n===i||round.done[n])?'See my results':'Next question';
      actions.innerHTML=a.correct?`<button id="quiz-next" class="primary">${next}</button>`:`<button id="quiz-replay">Replay ${time(c.start)}–${time(c.end)} and retry</button><button id="quiz-retry">Retry now</button><button id="quiz-next">${next}</button>`;
      actions.firstElementChild.focus();showNote(feedback,actions);
      actions.querySelector('#quiz-next').onclick=()=>{round.done[i]=true;quizNext();};
      if(!a.correct){actions.querySelector('#quiz-retry').onclick=()=>quizQuestion();actions.querySelector('#quiz-replay').onclick=()=>quizReplay(c);}
    };
  }
  // The replay runs in the video's half while the extra question stays open beside it.
  function quizReplay(c){
    quizQuestion(`Watch ${time(c.start)}–${time(c.end)} in the video, then try again. You can answer at any time.`);
    host.querySelector('#media-mount').inert=false;over=false;
    clearInterval(tick);tick=setInterval(update,120);segment={c,arrived:false,since:performance.now()};adapter.seek(c.start);adapter.play();
    status(`Replaying ${time(c.start)} to ${time(c.end)} for your extra quiz.`);
  }
  function quizResults(){
    const type=quiz.type, round=quizRound(type), cues=quizCues(type), next=QUIZZES.find(([t])=>!quizDone(t));
    const el=panel(`<p class="sample-label">Challenge yourself</p><h4>${quizName(type)} results</h4><p><strong id="quiz-score">${quizPoints(type)} / ${cues.length} correct on the first try</strong></p><div class="report-actions">${next?`<button id="quiz-other" class="primary">Next quiz: ${next[1]}</button>`:''}<button id="quiz-menu">All quizzes</button>${quizEnd}</div>${reportList(cues.map((c,i)=>({c,ok:round.first[i],answer:round.answers[i],again:`<button data-quiz-again="${i}">Replay ${time(c.start)}–${time(c.end)} and try again</button>`})))}`,'results');
    if(next)el.querySelector('#quiz-other').onclick=()=>{quiz.type=next[0];quizNext();};
    el.querySelector('#quiz-menu').onclick=quizMenu;
    el.querySelectorAll('[data-quiz-again]').forEach(b=>b.onclick=()=>{quiz.i=Number(b.dataset.quizAgain);quizReplay(cues[quiz.i]);});
    wireQuizEnd(el);status('Here are your extra quiz results.');
  }

  // Course page: everything fits one window; layout() below places the parts to suit its size.
  function coursePage(l){
    return `<div class="course-top"><button id="series-back" aria-label="Back to learning paths">← Back<span class="back-to"> to learning paths</span></button><button id="hide-contents"></button><div class="course-title"><h3>${esc(l.title)}</h3><p class="course-version">${esc(l.status)}</p></div><button id="hide-side"></button><span class="course-brand">Clear with Hamed<span class="brand-dot" aria-hidden="true">.</span></span></div><div class="course-layout"><nav class="course-contents" id="panel-contents" aria-label="Contents"><h4>Contents</h4><button id="contents-toggle" aria-expanded="true" aria-controls="contents-list"><span>General English</span><small>${window.videoLessons.length} lessons</small></button><div id="contents-list"><ol>${window.videoLessons.map((x,i)=>`<li><button data-contents="${i}"${x===l?' aria-current="true"':''}>${esc(x.title)}</button></li>`).join('')}</ol><p>Proposed order; Hamed has yet to confirm it.</p><button id="series-about">About this series</button></div></nav><div class="course-main"><div class="player"><div class="video-frame"><div id="media-mount"></div><div id="activity" class="video-overlay" hidden></div></div>${controlBar(l)}</div><div class="course-foot"><p id="player-status" role="status">Loading…</p><div class="player-actions"><button id="load-video" hidden>Try loading the video again</button></div><p class="course-links"><a href="https://www.youtube.com/watch?v=${esc(l.youtube)}" target="_blank" rel="noopener noreferrer">Open original on YouTube</a> · <a href="https://www.youtube.com/@clearwithhamed/shorts" target="_blank" rel="noopener noreferrer">Channel</a></p></div></div><div class="course-tabs" role="tablist" aria-label="About this lesson"><button role="tab" data-pane="contents" id="tab-contents" aria-controls="panel-contents">Contents</button><button role="tab" data-pane="overview" id="tab-overview" aria-controls="panel-overview">Overview</button><button role="tab" data-pane="transcript" id="tab-transcript" aria-controls="panel-transcript">Transcript</button></div><div class="course-panels"><div role="tabpanel" id="panel-overview" aria-labelledby="tab-overview" tabindex="0"><p>${esc(l.goal)}</p><h4>In this lesson</h4><ul>${l.overview.map(x=>`<li>${esc(x)}</li>`).join('')}</ul><h4>How it works</h4><p>Watch the lesson. Just before the closing words, the screen splits in two: the video on one side and one question at a time on the other. After a wrong answer you can replay that part and try again. Your report counts first answers only. Then choose “Challenge yourself” for three extra quizzes in the same place.</p></div><div role="tabpanel" id="panel-transcript" aria-labelledby="tab-transcript" hidden><div class="transcript" tabindex="0" role="group" aria-label="Transcript"><p class="transcript-note">From the video’s automatic YouTube captions. The names Sara and Hamed are corrected to match the screen. Choose a time you have already watched to play from there.</p>${l.transcript.map(([t,x])=>`<p data-line="${t}"><button data-time="${t}" aria-label="Play from ${time(t)}">${time(t)}</button><span>${esc(x)}</span></p>`).join('')}</div></div></div></div>`;
  }
  // The window size decides the arrangement. Contents and Quizzes become tabs where there is no room beside the video.
  let mode='', pane='overview';
  function layout(){
    if(!host.classList.contains('course-page'))return;
    const w=innerWidth, h=innerHeight;
    const next=(h<=500&&w>=560)||(w>=700&&w<1100&&h<=700)?'short':w>=1100?'wide':w>=700?'medium':'narrow';
    if(next!==mode){mode=host.dataset.mode=next;showPane(next==='narrow'&&hidden.side?null:pane);showHidden();}
  }
  // Students can hide the panels to enlarge the video. The choice lasts until the page is reloaded.
  const hidden={contents:false,side:false};
  function showHidden(){
    const contents=host.querySelector('#hide-contents'), side=host.querySelector('#hide-side'), phone=mode==='narrow';
    host.classList.toggle('no-contents',hidden.contents);host.classList.toggle('no-side',hidden.side&&!phone);
    contents.textContent=(hidden.contents?'Show':'Hide')+' contents';contents.hidden=mode!=='wide';
    const word=hidden.side&&!phone?'Show':'Hide', all=mode==='wide'?'Overview and Transcript':phone?'this panel':'Contents, Overview and Transcript';
    side.textContent=compact()?word:word+(mode==='wide'?' side panel':' panels');side.title=`${word} ${all}`;side.setAttribute('aria-label',`${side.textContent}: ${all}`);
    side.hidden=phone&&!pane; // on an upright phone the tabs open a panel and this button closes it
  }
  const compact=()=>mode==='narrow'||mode==='short';
  function showPane(name){
    pane=name;
    const has={contents:mode!=='wide',overview:true,transcript:true};
    const now=has[name]?name:name||mode!=='narrow'?'overview':null; // an upright phone can close the panel
    host.querySelectorAll('[data-pane]').forEach(t=>{const n=t.dataset.pane;t.hidden=!has[n];t.setAttribute('aria-selected',String(n===now));t.tabIndex=n===(now??'overview')?0:-1;});
    host.querySelector('#panel-overview').hidden=now!=='overview';host.querySelector('#panel-transcript').hidden=now!=='transcript';
    host.querySelector('.course-panels').hidden=now==='contents';
    host.querySelector('#panel-contents').hidden=has.contents&&now!=='contents';
    host.classList.toggle('pane-closed',!now);
    // Forget the marked line, so the transcript scrolls to the current one when it opens.
    line?.classList.remove('now');line=null;
    if(mode==='narrow')showHidden();
  }
  addEventListener('resize',layout);
  function wireCoursePage(){
    const toggle=host.querySelector('#contents-toggle'), list=host.querySelector('#contents-list');
    toggle.onclick=()=>{list.hidden=!list.hidden;toggle.setAttribute('aria-expanded',String(!list.hidden));};
    host.querySelectorAll('[data-contents]').forEach(b=>b.onclick=()=>openLesson(window.videoLessons[Number(b.dataset.contents)]));
    host.querySelector('#series-about').onclick=()=>{showSeries('general');host.scrollIntoView({block:'start'});};
    host.querySelector('#hide-contents').onclick=()=>{hidden.contents=!hidden.contents;showHidden();};
    host.querySelector('#hide-side').onclick=()=>{
      if(mode==='narrow'){const tab=host.querySelector('[role=tab][aria-selected=true]');showPane(null);tab?.focus();return;}
      hidden.side=!hidden.side;showHidden();
    };
    const tabs=[...host.querySelectorAll('[role=tab]')];
    tabs.forEach(t=>{
      t.onclick=()=>showPane(mode==='narrow'&&t.getAttribute('aria-selected')==='true'?null:t.dataset.pane);
      t.onkeydown=e=>{
        if(e.key!=='ArrowRight'&&e.key!=='ArrowLeft')return;
        e.preventDefault();const shown=tabs.filter(x=>!x.hidden), next=shown[(shown.indexOf(t)+(e.key==='ArrowRight'?1:-1)+shown.length)%shown.length];
        showPane(next.dataset.pane);next.focus();
      };
    });
    mode='';pane=innerWidth<700?null:'overview';layout();
    host.querySelectorAll('[data-time]').forEach(b=>b.onclick=()=>{
      if(!adapter)return;
      if(!host.querySelector('#activity').hidden){status('Finish the questions first, or choose “Finish the video” in your report.');return;}
      jump(Number(b.dataset.time));adapter.play();showPlayer();
    });
  }
  // Keep the control bar in view with the video when the window is tall enough for both.
  function showPlayer(){const box=host.querySelector('.player');(box.offsetHeight<=innerHeight?box:host.querySelector('.video-frame')).scrollIntoView({block:'nearest'});}
  const LOCKED='You can go back at any time. To move forward, keep watching.';
  let lockedAt=0; function locked(){lockedAt=performance.now();status(LOCKED);}
  function controlBar(l){
    const count=l.cues.filter(c=>c.type!=='reflection').length;
    return `<div class="control-bar" role="group" aria-label="Video controls"><div class="timeline"><div class="timeline-track" aria-hidden="true"><i class="watched"></i><i class="played"></i><b class="question-mark" title="${count} questions at ${time(l.quizAt)}"></b></div><input type="range" id="bar-seek" min="0" max="${l.duration}" step="0.1" value="0" aria-label="Position in the video" aria-describedby="bar-note" disabled></div><div class="bar-row"><button id="bar-play" disabled>Play</button><span id="bar-time">0:00 / ${time(l.duration)}</span><span class="bar-volume"><button id="bar-mute" aria-pressed="false" disabled>Mute</button><input type="range" id="bar-volume" min="0" max="100" step="5" value="100" aria-label="Volume" disabled></span><label class="bar-speed"><span class="speed-word">Speed</span><select id="bar-speed" disabled><option value="1">Normal</option></select></label></div><p id="bar-note"><span class="question-key" aria-hidden="true"></span>${count} questions at ${time(l.quizAt)}<span class="bar-rule">. You can go back at any time, but not skip ahead.</span></p></div>`;
  }
  // Go to a time the student has already watched.
  function jump(t){
    if(t>watched)locked();
    segment=null;
    if(over||finishing)standBy();else{clearInterval(tick);tick=setInterval(update,120);}
    adapter.seek(Math.max(0,Math.min(t,watched)));
  }
  // Only playing the video moves the watched point forward. A jump beyond it, including one made inside
  // YouTube's own player, is returned to the watched point.
  function guard(){
    if(!lesson.split||!adapter)return false;
    const clock=performance.now(), playingNow=!adapter.paused(), ended=adapter.ended(), now=ended?adapter.duration():adapter.now();
    // While playing, YouTube's reported time can run up to about 0.7 s ahead and then correct itself.
    const allowed=watched+(playingNow||wasPlaying?1.75+(clock-guardAt)/1000*adapter.rate():0.75);
    guardAt=clock;wasPlaying=playingNow;
    if(now>allowed){
      if(clock-heldAt>400){heldAt=clock;adapter.seek(watched);locked();}
      return true;
    }
    if(now>watched){watched=now;progress.set(lesson.id,watched);}
    return false;
  }
  function startBar(){
    const yt=adapter.player, $=s=>host.querySelector(s), seek=$('#bar-seek'), volume=$('#bar-volume'), speed=$('#bar-speed'), mute=$('#bar-mute');
    host.querySelectorAll('.control-bar :disabled').forEach(e=>e.disabled=false);
    const rates=yt.getAvailablePlaybackRates?.()??[1];
    speed.innerHTML=rates.map(x=>`<option value="${x}">${x===1?'Normal':x+'×'}</option>`).join('');
    speed.onchange=()=>yt.setPlaybackRate(Number(speed.value));
    let muted=!!yt.isMuted?.(), level=yt.getVolume?.()??100, soundAt=-1e9;
    const sound=()=>{volume.value=muted?0:level;volume.setAttribute('aria-valuetext',muted?'Muted':`${level}%`);mute.textContent=muted?'Unmute':'Mute';mute.setAttribute('aria-pressed',String(muted));};
    volume.oninput=()=>{soundAt=performance.now();const v=Number(volume.value);muted=v===0;if(v){level=v;yt.setVolume(v);yt.unMute();}else yt.mute();sound();};
    mute.onclick=()=>{soundAt=performance.now();muted=!muted;if(muted)yt.mute();else{level=level||50;yt.setVolume(level);yt.unMute();}sound();};
    sound();
    $('#bar-play').onclick=()=>{
      if(!adapter.paused()){adapter.pause();return;}
      if(over){jump(0);}
      adapter.play();
      // Some phones only allow the first play from a tap on the video itself.
      const player=adapter, from=player.now();
      setTimeout(()=>{if(adapter===player&&player.paused()&&yt.getPlayerState()!==3&&Math.abs(player.now()-from)<0.1&&host.querySelector('#activity').hidden)status('If the video does not start, tap the picture to play it.');},4000);
    };
    const move=()=>{const wanted=Number(seek.value);if(wanted>watched){seek.value=watched;locked();}jump(Math.min(wanted,watched));};
    seek.oninput=()=>{dragging=true;move();};
    seek.onchange=()=>{dragging=false;};
    seek.onkeydown=e=>{
      const by={ArrowLeft:-5,ArrowDown:-5,ArrowRight:5,ArrowUp:5,PageDown:-15,PageUp:15}[e.key];
      if(by===undefined&&e.key!=='Home'&&e.key!=='End')return;
      e.preventDefault();seek.value=e.key==='Home'?0:e.key==='End'?watched:adapter.now()+by;move();
    };
    clearInterval(barTick);guardAt=performance.now();
    const draw=()=>{
      if(!adapter)return;
      guard();
      // Playing again after the end, for example by clicking the video, starts a normal rewatch.
      if(over&&!adapter.paused())standBy();
      if(lockedAt&&performance.now()-lockedAt>5000){lockedAt=0;if(host.querySelector('#player-status').textContent===LOCKED)status('The questions come near the end.');}
      markTranscript();
      const length=adapter.duration()||lesson.duration, now=Math.min(adapter.now(),watched), asking=!host.querySelector('#activity').hidden, bar=$('.control-bar');
      if(Number(seek.max)!==length)seek.max=length;
      if(!dragging)seek.value=now;
      seek.disabled=asking;$('#bar-play').disabled=asking&&!reviewing&&!segment;
      seek.setAttribute('aria-valuetext',`${time(now)} of ${time(length)}. Watched to ${time(watched)}.`);
      bar.style.setProperty('--played',now/length);bar.style.setProperty('--watched',Math.min(1,watched/length));bar.style.setProperty('--question',lesson.quizAt/length);
      $('#bar-time').textContent=`${time(now)} / ${time(length)}`;
      $('#bar-play').textContent=adapter.paused()?'Play':'Pause';
      // Follow changes made with YouTube's own speaker icon, but give our own change time to arrive first.
      if(performance.now()-soundAt>1500){const m=!!yt.isMuted?.(), v=yt.getVolume?.()??level;if(m!==muted||(v&&v!==level)){muted=m;if(v)level=v;sound();}}
      const rate=String(adapter.rate());if(document.activeElement!==speed&&speed.value!==rate&&rates.map(String).includes(rate))speed.value=rate;
      host.querySelectorAll('[data-time]').forEach(b=>b.disabled=Number(b.dataset.time)>watched+0.5);
    };
    draw();barTick=setInterval(draw,200);
  }
  let line=null;
  function markTranscript(){
    const now=adapter.now()+0.1, lines=[...host.querySelectorAll('[data-line]')], current=lines.filter(p=>Number(p.dataset.line)<=now).pop()??null;
    if(current===line)return;
    line?.classList.remove('now');line=current;current?.classList.add('now');
    if(current&&current.offsetParent){const box=current.parentElement;box.scrollTop=current.offsetTop-box.clientHeight/3;}
  }
  function summary(){
    clearInterval(tick);adapter.pause();playing=false;active=-1;
    if(lesson.quizAt)toQuizFrame();
    if(lesson.split){report();return;}
    const scored=lesson.cues.map((c,i)=>({c,i})).filter(({c})=>c.type!=='reflection'), correct=scored.filter(({i})=>first[i]===true).length;
    const el=panel(`<h4>Lesson results</h4><p><strong>${correct} / ${scored.length} first-attempt points</strong></p>${lesson.quizAt?'<p><button id="finish-video">Finish the video</button></p>':''}<p>Retries help you learn; they do not increase the first-attempt score. Open-ended descriptions are ungraded.</p><h4>What to review</h4>${wrong.size?[...wrong].map(i=>`<p>${esc(lesson.cues[i].advice)} <button data-review-result="${i}">Review from ${time(lesson.cues[i].start)}</button></p>`).join(''):'<p>No missed activities. Revisit the explanation to consolidate your learning.</p>'}<button id="restart-video">Restart lesson</button><button id="results-back">Back to series</button>`,'results');
    el.querySelectorAll('[data-review-result]').forEach(b=>b.onclick=()=>{active=Number(b.dataset.reviewResult);review();tick=setInterval(update,120);});
    const finish=el.querySelector('#finish-video');if(finish)finish.onclick=finishVideo;
    el.querySelector('#restart-video').onclick=()=>openLesson(lesson);el.querySelector('#results-back').onclick=goBack;
    const next=host.querySelector('#next-lesson');
    if(next){const action=document.createElement('button');action.id='results-next';action.textContent=next.textContent;action.onclick=()=>next.click();el.querySelector('#activity-body').append(action);}
    status(lesson.quizAt?'Here are your results. Finish the video to hear the closing words.':'Lesson finished. Results are only for this session.');
  }
})();
