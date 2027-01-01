// Keep the video mounted. Gestures run in the frame, independent of the
// React Native JS queue that transports video chunks.
export const videoSheet = `
let busyUntil=0;
function mountSheet(labels){
 if(soundOnly||document.getElementById('videoSheet'))return;
 const sheet=v.parentElement,bar=document.createElement('header'),name=document.createElement('strong');
 const style=document.createElement('style');
 style.textContent='html,body{background:transparent;overflow:hidden;overscroll-behavior:none}#videoSheet{position:absolute;inset:0;overflow:hidden;background:#000;will-change:transform;touch-action:pinch-zoom;user-select:none;-webkit-user-select:none}#videoSheet header{position:relative;z-index:1;height:44px;display:flex;align-items:center;justify-content:space-between;color:white;font:15px system-ui}#videoSheet strong{white-space:nowrap;text-overflow:ellipsis;overflow:hidden}#videoSheet button{color:white;background:none;border:0;flex:none;width:48px;height:44px;padding:10px}#videoSheet button:active{opacity:.5}#videoSheet video{will-change:transform;height:calc(100% - 44px)}';
 document.head.append(style);
 sheet.id='videoSheet';
 sheet.style.height='auto';
 sheet.prepend(bar);
 function control(label,path,action){
  const b=document.createElement('button');
  b.setAttribute('aria-label',label);
  b.innerHTML='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
  b.onclick=action;bar.append(b);return b;
 }
 const shrink='M8 3v5H3m13-5v5h5M8 21v-5H3m13 5v-5h5';
 const expand='M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5';
 let full=true,start=0,mode='',x,y,w,h,last,dy,speed,closing=false;
 let movedAt=0,movedY=0;
 let pending=0,frame=0,shift=0,base=0,limit=0,settling=false,destination=true;
 let watchdog=0,edgeTimer=0,idleTimer=0,immersive=false;
 const reduce=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)');
 control(labels.close,'M6 6l12 12M6 18L18 6',()=>send('videoClose'));
 bar.append(name);name.textContent=labels.title;
 const toggle=control(labels.shrink,shrink,()=>finish(full?'mini':'full'));
 // The native media controls can swallow touches after replay. Keep
 // the empty letterbox areas independent of the platform video view.
 const bands=[document.createElement('div'),document.createElement('div')];
 for(const band of bands){
  band.setAttribute('aria-hidden','true');
  band.style.cssText='position:absolute;left:0;right:0;touch-action:pinch-zoom';
  sheet.append(band);
 }
 function fitBands(){
  const header=immersive?0:44;
  const height=innerHeight-start-header;
  const gap=v.videoWidth?Math.max(0,(height-innerWidth*v.videoHeight/v.videoWidth)/2):0;
  bands[0].style.top=header+64+'px';
  bands[1].style.bottom='84px';
  bands[0].style.height=Math.max(0,gap-64)+'px';
  bands[1].style.height=Math.max(0,gap-84)+'px';
 }
 // Keep the native safe areas in sync with the space above the movie.
 // The sheet itself moves locally and never waits for the bridge.
 let shade=1;
 function reveal(value){
  if(!labels.overlay)return;
  const progress=Math.min(1,Math.max(0,value)/Math.max(1,innerHeight*.28));
  const level=Math.round(32*(full?1:.65)*(1-progress)**2)/32;
  if(level!==shade){shade=level;send('videoShade',level)}
  sheet.style.borderRadius=full?(24*progress)+'px '+(24*progress)+'px 0 0':'24px 24px 0 0';
 }
 const offset=()=>Math.round(Math.min(112,innerWidth*.22,innerHeight*.16));
 function layout(){
  if(!full)immersive=false;
  bar.hidden=immersive;bar.style.display=immersive?'none':'';
  v.style.height=immersive?'100%':'';
  limit=offset();start=full?0:limit;shift=0;fitBands();reveal(0);
  sheet.style.top=start+'px';
  sheet.style.borderRadius=full?'0':'24px 24px 0 0';
  sheet.style.transform=v.style.transform='';
  name.hidden=full;
  bar.style.background=full?'black':'#151519';
  toggle.setAttribute('aria-label',full?labels.shrink:labels.full);
  toggle.querySelector('path').setAttribute('d',full?shrink:expand);
 }
 const move=d=>'translate3d(0,'+d+'px,0)';
 // Keep the movie centered as the top inset changes. Only change the
 // viewport height once, and never relayout on a cancelled pull.
 function paint(value){
  shift=value;reveal(value);
  sheet.style.transform=move(value);
  v.style.transform=move(value<0?-value/2:0);
 }
 function clearEdge(){
  if(idleTimer)clearTimeout(idleTimer);idleTimer=0;
  if(edgeTimer)clearTimeout(edgeTimer);
  edgeTimer=0;
 }
 function stop(){
  clearEdge();
  if(watchdog)clearTimeout(watchdog);watchdog=0;
  if(frame)cancelAnimationFrame(frame);
  frame=0;settling=false;
 }
 function finish(action){
  if(closing)return;
  stop();
  const indirect=action==='padClose';
  mode='';closing=indirect||action==='close';destination=action==='full';
  // A floating sheet reveals the chat. An opaque tab must retain video
  // until Paseo switches tabs, even when its JS bridge is busy.
  const to=indirect?(innerHeight-start)*(labels.overlay?1:.6):
   (closing?h||innerHeight:destination?0:limit)-start;
  const from=shift,dist=Math.abs(to-from);
  const done=()=>{
   stop();busyUntil=0;
   if(indirect){
    // The host may decline a close after a tab switch. Recover without a click.
    watchdog=setTimeout(()=>{
     closing=false;destination=full;
     finish(full?'full':'mini');
    },260);
   }
   if(closing)return send('videoClose');
   if(full!==destination){full=destination;layout();return}
   shift=0;reveal(0);sheet.style.transform=v.style.transform='';
   sheet.style.borderRadius=full?'0':'24px 24px 0 0';
  };
  if(dist<1||typeof requestAnimationFrame!=='function'||reduce?.matches)return done();
  const duration=indirect?Math.min(225,145+dist*.1):closing?165:Math.min(155,68+dist*.72);
  // Give the release frame its first small step instead of keeping the
  // last dragged position for another refresh. Cap the step on long pulls.
  const lead=Math.min(7,2*duration/dist);
  const began=performance.now()-lead;
  busyUntil=began+duration+40;
  settling=true;
  // Start from the last displayed position, without waiting for two
  // independent Web Animations to acquire a start time.
  function step(){
   const t=Math.min(1,(performance.now()-began)/duration);
   if(t>=1)return done();
   // Continue at the pull speed and accelerate out. Avoid a long tail
   // with the player nearly invisible over the tab background.
   if(indirect)paint(from+(to-from)*t*(.65+.35*t));
   else paint(to+(from-to)*(1-t)**3);
   frame=requestAnimationFrame(step);
  }
  watchdog=setTimeout(done,duration+50);
  step();
 }
 // Lobi already starts expanded. A further upward swipe should still
 // reach the platform video player, including on iOS.
 function maximize(){
  finish('full');
  const fallback=()=>{
   if(!closing&&full&&!blocked()){immersive=true;layout()}
  };
  try{
   if(v.webkitEnterFullscreen&&v.webkitSupportsFullscreen!==false){
    v.webkitEnterFullscreen();return;
   }
   if(document.fullscreenEnabled&&v.requestFullscreen){
    v.requestFullscreen().catch(fallback);return;
   }
  }catch{}
  fallback();
 }
 function cancel(){
  if(mode==='seek')scrub({phase:'cancel'});
  if(mode==='pull')finish(destination?'full':'mini');
  mode='';if(!settling)busyUntil=0;
 }
 const blocked=()=>nativeFull||v.webkitDisplayingFullscreen||document.fullscreenElement||(window.visualViewport?.scale??1)>1.01;
 let resumeSeek=false;
 function beginDrag(p,e){
  if(blocked()||closing||e.target.closest?.('button'))return;
  x=p.clientX;y=p.clientY;w=innerWidth;h=innerHeight;
  if(y<start+shift||y>h-80||x<16||x>w-16)return;
  resumeSeek=!v.paused&&!v.ended;
  movedAt=last=e.timeStamp;movedY=dy=speed=0;mode='wait';
 }
 // Favour vertical pulls. A horizontal preview is provisional until lift:
 // a thumb often moves sideways first, then curves down the screen.
 const horizontal=(dx,d)=>Math.abs(dx)>=32&&Math.abs(dx)>2.4*Math.abs(d);
 function route(dx,d){
  if(mode==='pull')return;
  if(Math.abs(d)>=10&&Math.abs(d)>=.75*Math.abs(dx)){
   if(mode==='seek')scrub({phase:'cancel'});
   if(!settling)destination=full;
   stop();base=shift;mode='pull';
   if(!full||d>0)sheet.style.borderRadius='24px 24px 0 0';
  }else if(mode==='wait'&&horizontal(dx,d)&&y>start+65)mode='seek';
 }
 function drag(p,e){
  if(!mode)return;
  if(blocked())return cancel();
  const dx=p.clientX-x,d=p.clientY-y;
  route(dx,d);
  if(mode==='wait')return;
  if(e.cancelable)e.preventDefault();
  busyUntil=performance.now()+280;
  if(mode==='seek')return scrub({phase:'preview',fraction:Math.max(-1,Math.min(1,dx/Math.min(w,600))),resume:resumeSeek});
  if(Math.abs(d-movedY)>=4){movedY=d;movedAt=e.timeStamp}
  // A long downward pull can leave the WebView through the home
  // indicator. The OS may cancel the touch or omit its final event.
  clearEdge();
  if(d>=h*.4&&p.clientY>=h*.8&&d>=dy-3){
   edgeTimer=setTimeout(completeEdge,280);
  }else{
   // No touchend at all: never leave a half-translated sheet on screen.
   idleTimer=setTimeout(cancel,650);
  }
  const dt=e.timeStamp-last;
  if(dt>=8){speed=(d-dy)/dt;dy=d;last=e.timeStamp}
  const raw=Math.max(-start,base+d);
  pending=raw;
  if(!frame)frame=requestAnimationFrame(()=>{frame=0;paint(pending)});
 }
 function completeEdge(){
  if(edgeTimer&&mode==='pull'&&!blocked())return finish('close');
  cancel();
 }
 function release(p,e){
  if(!mode||blocked()||!p)return cancel();
  const dx=p.clientX-x,d=p.clientY-y,s=e.timeStamp-last<50?speed:0;
  // A fast flick may change direction after the last delivered move.
  route(dx,d);
  if(mode==='seek'){
   if(e.cancelable)e.preventDefault();
   scrub({phase:horizontal(dx,d)?'commit':'cancel',fraction:Math.max(-1,Math.min(1,dx/Math.min(w,600))),resume:resumeSeek});
  }
  if(mode==='pull'){
   // A deliberate pause halfway is a cancelled pull, not a request to
   // park at the smaller layout. Ignore tiny finger tremors during the hold.
   const rested=movedY>0&&e.timeStamp-movedAt>=230;
   if(rested&&d>0&&d<h*.5)return finish(full?'full':'mini');
   const down=d>26&&s>-.26&&d+Math.max(0,s)*150>=Math.min(205,h*.25);
   const up=d< -16&&s<.35&&-d+Math.max(0,-s)*140>=Math.min(48,limit*.45);
   if(up&&destination&&full&&base===0)return maximize();
   return finish(down?'close':up||full?'full':'mini');
  }
  mode='';if(!settling)busyUntil=0;
 }
 // Use a single touch stream. A video control can lose pointer capture
 // while the finger is still on the screen, without cancelling the touch.
 const listen=(type,fn)=>document.addEventListener(type,fn,{capture:true,passive:type!=='touchmove'&&type!=='touchend'});
 let sequence=0;
 listen('touchstart',e=>{
  sequence++;
  if(mode)cancel();
  if(e.touches.length===1)beginDrag(e.touches[0],e);
 });
 listen('touchmove',e=>{
  if(e.touches.length!==1)return cancel();
  drag(e.touches[0],e);
 });
 listen('touchend',e=>{if(mode)release(e.changedTouches[0],e)});
 listen('touchcancel',completeEdge);
 // A pointer release can back up a lost touchend. Never capture or route
 // pointer moves: the TouchEvent stream is the sole owner of direction.
 window.addEventListener('pointerup',e=>{
  if(e.pointerType!=='touch'||mode!=='pull')return;
  const id=sequence;
  setTimeout(()=>{if(sequence===id&&mode==='pull')release(e,e)},32);
 },true);
 function resetOnReplay(){
  if(closing)return;
  sequence++;
  if(mode==='seek')scrub({phase:'cancel'});
  mode='';stop();busyUntil=0;destination=full;
  if(v.webkitPresentationMode==='inline'||v.webkitDisplayingFullscreen===false)nativeFull=false;
  layout();reportGestureOwner();
 }
 v.addEventListener('ended',resetOnReplay);
 v.addEventListener('play',()=>{if(v.currentTime<.25)resetOnReplay()});
 v.addEventListener('webkitendfullscreen',resetOnReplay);
 v.addEventListener('loadedmetadata',fitBands);
 window.addEventListener('blur',cancel);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel()});
 window.addEventListener('resize',()=>{if(closing)return;cancel();stop();full=destination;layout()});
 if(typeof padSheet!=='undefined')padSheet={
  busy:()=>!!mode||closing||settling||blocked(),
  // Momentum can travel multiple viewports before the final scroll event.
  // Keep the movie in view until the native owner removes its modal.
  move(d){
   if(mode||closing)return;
   paint(Math.max(-start,Math.min(innerHeight*.49,d)));
  },
  end(close,expand){
   if(mode||closing)return;
   if(close)return finish('padClose');
   if(expand&&full)return maximize();
   finish(expand||full?'full':'mini');
  },
  reset(){if(!mode&&!closing&&!settling)paint(0)}
 };
 layout();send('videoMounted');
}
`;
