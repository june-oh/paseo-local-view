// Installed only inside Lobi-owned media frames. Wheel has no finger-up
// event. Settle once after the last delta, then drain the remaining tail.
// Keep the content pinned while an indirect scroll moves a real scrollport.
// Some WebViews deliver only scroll offsets, with no cancelable wheel event.
export const padStyle = `
#padPort{position:absolute;inset:0;overflow:scroll;overscroll-behavior:none;scrollbar-width:none;overflow-anchor:none;touch-action:pinch-zoom}
#padPort::-webkit-scrollbar{display:none}
#padRange{width:calc(100% + 8192px);height:calc(100% + 8192px)}
#padView{position:sticky;top:0;left:0;width:100vw;height:100vh;height:100dvh;overflow:hidden}
`;
export const padStart = '<div id="padPort" tabindex="-1"><div id="padRange"><div id="padView">';
export const padEnd = '</div></div></div>';

export const trackpad = `
function bindPad(surface,begin,photo=false){
 const port=document.getElementById?.('padPort');
 let sx=0,sy=0,source='',ignoreUntil=0,turn=0;
 let lastX=0,lastY=0,lastTime=0,vx=0,vy=0;
 function center(){
  if(!port)return;
  port.scrollLeft=4096;port.scrollTop=4096;
  sx=port.scrollLeft;sy=port.scrollTop;
 }
 // A quiet gap alone cannot distinguish an interrupted momentum tail from
 // the next swipe. Retain only motion history, never a locked page index.
 let peak=0,lastStep=0,lastPacket=-Infinity,previous=null,spacing=0,falling=0;
 let action=null,axis='',dx=0,dy=0,count=0,timer=0,raf=0,tail=false;
 function clean(){
  clearTimeout(timer);cancelAnimationFrame(raf);
  spacing=falling=peak=lastStep=0;timer=raf=0;vx=vy=lastTime=0;source='';action=null;axis='';dx=dy=count=0;
 }
 function cancel(){
  const old=action;
  previous=null;clean();tail=false;turn=0;old?.cancel?.();
 }
 function paint(){
  raf=0;
  if(action&&axis)action.move?.(axis,dx,dy);
 }
 function drain(){
  tail=true;clearTimeout(timer);timer=setTimeout(()=>{tail=false;center()},200);
 }
 function settle(){
  const old=action,a=axis,x=dx,y=dy,n=count,speed=vx,vertical=vy;
  if(raf){cancelAnimationFrame(raf);paint()}
  const motion={at:lastPacket,peak,last:Math.abs(lastStep),dir:Math.sign(x)};
  clean();turn=0;
  // Recenter only near an edge. Rewriting the offset after each page
  // can interrupt an immediately following native scroll.
  if(!photo)drain();
  else if(port&&(sx<1024||sx>7168||sy<1024||sy>7168))center();
  if(!a)old.cancel?.();
  else if(photo){
   const paged=old.end?.(a,x,y,n,speed,vertical);
   if(a==='x'&&paged)previous=motion;
  }
  else old.end?.(a,x,y,n,speed);
 }
 function continuation(e){
  const now=performance.now(),step=-e.deltaX,size=Math.abs(step);
  const horizontal=size>Math.abs(e.deltaY)*1.5;
  // A second push after a clear deceleration may start before the idle
  // timer fires. Finish the old page first and keep this packet.
  if(axis==='x'&&horizontal&&count>=4&&falling>=2&&Math.abs(dx)>60&&
     Math.abs(lastStep)<peak*.28&&size>Math.max(10,Math.abs(lastStep)*2.5)&&
     (now-lastPacket>32||size>peak*.65)){
   settle();
  }
  if(previous){
   const gap=now-previous.at;
   const same=horizontal&&Math.sign(step)===previous.dir;
   const rising=size>=Math.max(8,previous.last*1.35);
   const resumed=same&&gap<205&&size<previous.peak*.55;
   // A steady new swipe may be slower than the previous flick. Do not
   // discard it indefinitely just because it does not accelerate.
   previous.steady=size>=4&&size>=previous.last*.95?(previous.steady||0)+1:0;
   // A short interruption may split one decaying tail into several
   // packets. Keep draining while it shrinks, but not across a real rest.
   if(resumed&&previous.steady<3&&(!previous.draining||!rising)){
    previous.draining=true;previous.last=size;previous.at=now;
    if(e.cancelable)e.preventDefault();
    return true;
   }
   previous=null;
  }
  if(count){
   const dt=Math.min(75,now-lastPacket);
   spacing=spacing?spacing*.6+dt*.4:dt;
   falling=size<Math.abs(lastStep)?falling+1:0;
  }
  lastPacket=now;lastStep=step;peak=Math.max(peak,size);
  return false;
 }
 function input(e,kind){
  // A downward pull can start before horizontal momentum has ended.
  // Require a fresh vertical displacement, so diagonal drift stays horizontal.
  if(source&&source!==kind)return;
  if(photo&&continuation(e))return;
  if(photo&&axis==='x'){
   if(-e.deltaY>2*Math.abs(e.deltaX))turn-=e.deltaY;
   else if(e.deltaY>0||Math.abs(e.deltaX)>4)turn=0;
   if(turn>=14){
    const down=turn;
    cancel();
    e={deltaX:0,deltaY:-down,deltaMode:0,cancelable:e.cancelable,
     preventDefault:e.preventDefault?.bind(e),target:e.target};
   }
  }
  if(tail){drain();return}
  if(!action){
   action=begin(e);
   if(!action){if(!photo)ignoreUntil=Date.now()+300;return}
   source=kind;
  }
  if(e.cancelable)e.preventDefault();
  const unit=e.deltaMode;
  accumulate(e,unit);
 }
 function accumulate(e,unit){
  // Accumulate signed displacement to let reversals cancel the pull.
  dx-=e.deltaX*(unit===1?16:unit===2?innerWidth:1);
  // A large initial offset followed by tiny momentum packets is not a sustained pull.
  const down=-e.deltaY*(unit===1?16:unit===2?innerHeight:1);
  const nextY=action.vertical?action.vertical(dy,down):dy+down;
  // Tiny inertial offsets (including sideways noise) must not postpone
  // release indefinitely. Always honor a deliberate reversal.
  if(axis==='y'&&action.vertical&&dy>0&&Math.abs(nextY-dy)<1.5&&down>=-2)return;
  dy=nextY;
  if(photo){
   const now=performance.now(),dt=now-lastTime;
   if(count&&dt>=4){
    const sample=(delta,previous)=>{
     const velocity=delta*1000/dt;
     if(dt>60)return 0;
     return velocity*previous<=0?velocity:velocity*.65+previous*.35;
    };
    vx=sample(dx-lastX,vx);vy=sample(dy-lastY,vy);
   }
   if(!count||dt>=4){lastTime=now;lastX=dx;lastY=dy}
  }
  count++;
  if(!axis&&Math.max(Math.abs(dx),Math.abs(dy))>=(photo?4:10)){
   if(action.pan)axis='pan';
   else if(Math.abs(dx)>1.65*Math.abs(dy))axis='x';
   else if(Math.abs(dy)>1.45*Math.abs(dx))axis='y';
  }
  // A sustained downward pull must not wait for the OS momentum tail.
  if(axis==='y'&&count>=3&&action.dropAt&&dy>=action.dropAt&&vy>=0){
   settle();return;
  }
  if(axis&&!raf)raf=requestAnimationFrame(paint);
  // Slow native offset delivery must not split one steady swipe. A
  // decaying stream still finishes promptly, as does a downward pull.
  const quiet=photo&&axis==='x'&&falling<2?Math.max(source==='scroll'?115:86,spacing*2.35):86;
  clearTimeout(timer);timer=setTimeout(settle,photo?quiet:axis==="y"&&action.vertical&&dy>0?90:125);
 }
 center();
 port?.addEventListener('scrollend',()=>{
  if(source==='scroll'&&axis==='y'&&action?.vertical&&dy>0)settle();
 },{passive:true});
 port?.addEventListener('scroll',()=>{
  const deltaX=port.scrollLeft-sx,deltaY=port.scrollTop-sy;
  sx=port.scrollLeft;sy=port.scrollTop;
  if((!deltaX&&!deltaY)||Date.now()<ignoreUntil||(window.visualViewport?.scale??1)>1.01)return;
  input({deltaX,deltaY,deltaMode:0,target:port,cancelable:false},'scroll');
 },{passive:true});
 (surface===document.body?surface:port||surface).addEventListener('wheel',e=>{
  if(photo&&e.defaultPrevented)return;
  if(photo&&e.deltaMode!==0){ignoreUntil=Date.now()+250;cancel();return}
  if(e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.defaultPrevented||
    e.target.closest?.('button,input,textarea,select,a,[contenteditable=true]')||
    (window.visualViewport?.scale??1)>1.01){ignoreUntil=Date.now()+300;cancel();return}
  // A WebView may stop sending cancelable wheel events after the first
  // packet. In that case the scroll offsets own the remaining motion.
  if(photo&&port&&!e.cancelable){
   if(source==='wheel')source='scroll';
   return;
  }
  if(!e.cancelable&&source!=='wheel')return;
  input(e,'wheel');
 },{passive:false});
 for(const type of ['pointerdown','touchstart','keydown','blur','resize','pagehide'])
  window.addEventListener(type,cancel,true);
 document.addEventListener('visibilitychange',cancel);
 return cancel;
}
`;
