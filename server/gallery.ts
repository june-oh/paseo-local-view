import { trackpad, padStart, padEnd, padStyle } from "./trackpad.ts";
export function gallery(album: { names: string[]; index: number; prefix: string }, initial?:string) {
	const data = JSON.stringify({...album,initial}).replace(/</g, "\\u003c");
	return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=5,user-scalable=yes">
<style>
*{box-sizing:border-box;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
html,body{overflow:hidden;margin:0;height:100%;color:white;background:transparent;font:14px system-ui,sans-serif}
#sheet{position:absolute;inset:0;will-change:transform;overflow:hidden;background:#050506}
#stage{position:absolute;inset:0;overflow:hidden;cursor:grab}
img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none;will-change:transform}
header,footer{pointer-events:none;position:absolute;left:0;width:100%;display:flex;align-items:center;justify-content:center;gap:8px;opacity:var(--controls,1);transition:opacity .16s}
header{top:0;padding:6px 8px 24px}
#feedback{position:absolute;top:60px;left:50%;transform:translateX(-50%);padding:8px 14px;border-radius:16px;background:#19191df2;color:#fff;max-width:90%;width:max-content;pointer-events:none;text-align:center}
#copy[aria-busy=true]{opacity:.65}
#stage img{pointer-events:auto;-webkit-touch-callout:default}
#selection,#selection img{position:fixed;left:-10000px;top:0;width:1px;height:1px;user-select:text;-webkit-user-select:text}
footer{bottom:0;padding:20px 0 8px}
#sheet.pulling header,#sheet.pulling footer{transition:none}
#sheet.pulling button{pointer-events:none}
#title{flex:1;min-width:0;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;text-align:center;font-weight:600;text-shadow:0 1px 3px #000,0 0 6px #000a}
header button,footer button{pointer-events:auto}
button{display:grid;place-items:center;color:#fff;background:#24242acc;border:0;border-radius:24px;width:44px;height:44px;cursor:pointer;font:24px system-ui}
button:disabled{opacity:.38}button:active{background:#595961}
svg{width:23px;height:23px;stroke:currentColor;stroke-width:2;fill:none;stroke-linecap:round;stroke-linejoin:round}
#count{font-variant-numeric:tabular-nums;background:#19191dcc;border-radius:16px;padding:6px 14px}
#note{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:auto;max-width:85%;font:14px system-ui;padding:0 18px;white-space:nowrap}
.hidden header,.hidden footer{opacity:0}.hidden button{pointer-events:none}[hidden]{display:none!important}
${padStyle}
@supports (-webkit-touch-callout:none){
 html,body,#padPort,#padRange,#padView,#sheet,#stage{touch-action:pinch-zoom}
}</style></head>
<body>${padStart}<div id="sheet"><div id="stage"></div><button id="note" hidden></button>
<header><button id="close" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6L18 18M6 18L18 6"/></svg></button><div id="title"></div>
<button id="copy" disabled aria-label="Copy image"><svg viewBox="0 0 24 24"><rect x="8" y="8" width="13" height="13" rx="3"/><path d="M15 5V4a1 1 0 0 0-1-1H6a3 3 0 0 0-3 3v8a1 1 0 0 0 1 1h1"/></svg></button>
<button id="full" aria-label="Full screen"><svg viewBox="0 0 24 24"><path id="corners" d="M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15"/></svg></button></header><div id="feedback" role="status" hidden></div>
<footer${album.names.length===1?" hidden":""}><button id="prev" aria-label="Previous"><svg viewBox="0 0 24 24"><path d="M15 5L8 12L15 19"/></svg></button><div id="count"></div>
<button id="next" aria-label="Next"><svg viewBox="0 0 24 24"><path d="M9 5L16 12L9 19"/></svg></button></footer></div>${padEnd}
<script>
const {names,index,prefix,initial}=${data};
const el=id=>document.getElementById(id),stage=el('stage'),note=el('note'),ko=navigator.language.startsWith('ko');
const cache=new Map(),pending=new Map(),pointers=new Map();
let overlay=false,shade=1;
let seq=0,current=index,scale=1,x=0,y=0,drag=0,drop=0,gesture,tap,preload,ready=false,canClose=false;
const uid=Math.random().toString(36);
function send(op,data,id){parent.postMessage({localView:1,op,data,id},'*')}
function request(op,data,live){
 return new Promise((resolve,reject)=>{
  const id=uid+'-'+(++seq);
  // Only read requests are replayable. Never repeat a clipboard write.
  const timers=[];
  function finish(m){
   for(const timer of timers)clearTimeout(timer);
   pending.delete(id);
   if(live)send('photoAck',null,id);
   m.error?reject(Error(m.error)):resolve(m.data);
  }
  pending.set(id,finish);
  if(live)for(const delay of [300,1300,4000,10000]){
   timers.push(setTimeout(()=>{
    if(!live()||closing)return finish({error:'cancelled'});
    send(op,data,id);
   },delay));
  }
  timers.push(setTimeout(()=>finish({error:'timeout'}),30000));
  send(op,data,id);
 });
}
function loadPixels(img,src){
 return new Promise((resolve,reject)=>{
  let timer;
  function finish(ok){
   clearTimeout(timer);
   img.onload=img.onerror=null;
   if(ok)resolve();else reject(Error('image'));
  }
  img.onload=()=>finish(true);
  img.onerror=()=>finish(false);
  img.src=src;
  // A hidden image may be complete even if the load event never arrived.
  const deadline=Date.now()+15000;
  function check(){
   if(img.complete&&img.naturalWidth>0)return finish(true);
   if(Date.now()>=deadline)return finish(false);
   timer=setTimeout(check,250);
  }
  timer=setTimeout(check,150);
  if(typeof img.decode==='function')img.decode().then(()=>{
   if(img.onload&&img.naturalWidth>0)finish(true);
  },()=>{});
 });
}
async function fetchPhoto(i,item){
 try{
  const url=prefix+i,live=()=>cache.get(i)===item;
  if(i===index&&initial&&!item.retry){
   await loadPixels(item.img,initial);
  }else{
   const r=await request('fetch',{url,from:url,method:'GET',headers:{},body:null,gzip:false},live);
   if(r.status!==200)throw Error('image');
   const parts=[r.text];
   for(let more=r.more;more;){
    if(cache.get(i)!==item)return;
    const part=await request('more',{more},live);parts.push(part.text);more=part.more;
   }
   if(cache.get(i)!==item)return;
   const img=item.img;
   await loadPixels(img,'data:'+r.headers['content-type']+';base64,'+parts.join(''));
  }
  item.ok=true;
 }catch(error){item.error=String(error).match(/(?:24|256) MiB/)?.[0]||true}
 if(cache.get(i)!==item)return;
 if(i===current)status();
 // Loading a neighbor must not stop an in-flight transition.
 paint(false,0,item);
}
function ensure(i,retry=false){
 if(i<0||i>=names.length||cache.has(i))return;
 const img=new Image();img.alt=names[i];img.draggable=false;img.hidden=true;
 const item={img,retry};cache.set(i,item);stage.append(img);fetchPhoto(i,item);
}
function status(){
 const item=cache.get(current);
 copy.disabled=!item?.ok;
 note.hidden=!!item?.ok;note.disabled=!item?.error;
 note.textContent=typeof item?.error==='string'?(ko?item.error+' 초과':'Over '+item.error):item?.error?(ko?'다시 시도':'Tap to retry'):'…';
 clearTimeout(preload);
 if(item?.ok)preload=setTimeout(()=>{ensure(current+1);ensure(current-1)},140);
}
function show(i,animate=false,ms){
 stopRelease();
 if(i<0||i>=names.length)return;
 clearTimeout(tap);tap=null;clearTimeout(preload);
 feedback.hidden=true;
 current=i;scale=1;x=y=drop=drag=0;
 el('title').textContent=names[i];el('count').textContent=(i+1)+' / '+names.length;
 el('prev').disabled=i===0;el('next').disabled=i===names.length-1;
 for(const [j,item] of cache)if(Math.abs(j-i)>1){item.img.remove();cache.delete(j)}
 ensure(i);status();paint(animate,ms);
}
function clamp(v,m){return Math.max(-m,Math.min(m,v))}
function paint(animate=false,ms=150,only=null){
 const w=innerWidth,h=Math.max(1,innerHeight),img=cache.get(current)?.img;
 // The photo, controls and opaque surface move as one viewer.
 // Only the stationary scrim behind the rounded viewer fades away.
 const pull=Math.min(1,drop/Math.min(72,h*.09));
 sheet.style.clipPath=drop?'inset(0 round '+(26*pull)+'px)':'';
 sheet.classList.toggle('pulling',drop>0);
 sheet.style.setProperty('--controls',String(1-.4*pull));
 if(img?.naturalWidth){
  const fit=Math.min(w/img.naturalWidth,h/img.naturalHeight);
  x=clamp(x,Math.max(0,(img.naturalWidth*fit*scale-w)/2));y=clamp(y,Math.max(0,(img.naturalHeight*fit*scale-h)/2));
 }
 // Move the photo and all its chrome in one compositor layer.
 sheet.style.transform='translate3d(0,'+drop+'px,0)';
 if(overlay){
  const level=Math.max(0,1-drop/(h*.28))**2;
  if(level!==shade){shade=level;send('photoShade',shade)}
 }
 for(const [i,a] of cache){
  if(only&&a!==only)continue;
  const here=i===current;
  a.img.hidden=!a.ok;
  a.img.style.transition=animate&&!reduced.matches?'transform '+ms+'ms ease-out,opacity .15s':'none';
  a.img.style.transform=here?'translate3d('+(x+drag)+'px,'+y+'px,0) scale('+scale+')':'translate3d('+((i-current)*(w+12)+drag)+'px,0,0)';
 }
}
// Keep the photo under the fingertip. Only release motion uses a spring.
const sheet=el('sheet');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let release=0,closing=false,departing=false;
function stopRelease(){cancelAnimationFrame(release);release=0;departing=false}
function reset(){stopRelease();scale=1;x=y=drag=drop=0;paint(true)}
function dismiss(){
 if(!closing&&canClose){closing=true;send('photoClose')}
}
function sample(a,e){
 const now=e.timeStamp;
 a.samples.push({t:now,x:e.clientX,y:e.clientY});
 while(a.samples.length>1&&now-a.samples[0].t>90)a.samples.shift();
}
function settle(close,speed){
 stopRelease();departing=close;
 // The transparent chat overlay has no host animation. Keep it mounted
 // until the moving viewer clears the screen. Host-owned sheets dismiss directly.
 if(close&&(!overlay||reduced.matches))return dismiss();
 const start=performance.now(),height=innerHeight,from=drop;
 const target=close?height*1.08:0,rate=close?25:26;
 const velocity=close?Math.max(0,speed):clamp(speed,1800);
 function tick(now){
  const t=Math.max(0,(now-start)/1000);
  const decay=Math.exp(-rate*t);
  // Analytic critically damped spring. The first derivative starts at release speed.
  const rest=reduced.matches?Math.max(0,1-t/.09):(1+rate*t)*decay;
  drop=Math.max(0,target+(from-target)*rest+(reduced.matches?0:velocity*t*decay));
  if(close&&drop>=height){release=0;paint();dismiss();return}
  if(!close&&(drop<.4||t>.48)){release=0;drop=0;paint();return}
  paint();release=requestAnimationFrame(tick);
 }
 release=requestAnimationFrame(tick);
}
function point(e){return {x:e.clientX,y:e.clientY}}
function pair(){
 const [a,b]=[...pointers.values()];
 return {x:(a.x+b.x)/2-innerWidth/2,y:(a.y+b.y)/2-innerHeight/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
}
function zoom(s,ox,oy){
 const ratio=s/scale;x=ox-(ox-x)*ratio;y=oy-(oy-y)*ratio;scale=s;paint(true);
}
${trackpad}
// Touch and indirect input share the same signed release decisions.
// A WebView may batch a long movement into one scroll event.
function shouldPage(distance,speed){
 const forward=Math.sign(distance)*speed;
 return forward>-240&&(Math.abs(distance)>=Math.min(112,innerWidth*.19)||
  (Math.abs(distance)>38&&forward>600));
}
function shouldDrop(distance,speed){
 const threshold=Math.min(136,innerHeight*.21);
 return speed>-260&&(distance>=threshold||
  (distance>34&&speed>0&&distance+Math.min(speed,1800)*.14>=threshold));
}
const cancelPad=bindPad(sheet,e=>{
 if(!ready||closing||pointers.size||departing||pinchBase)return;
 if(release){stopRelease();drop=0;paint()}
 // Zoom rounding after a pinch must not trap the viewer in pan mode.
 if(scale<=1.01){scale=1;x=y=0}
 let prevX=0,prevY=0;
 return {
  pan:scale>1,
  dropAt:canClose?Math.min(240,innerHeight*.35):0,
  move(axis,dx,dy){
   if(axis==='pan'){
    // Discard overshoot at either edge so reversing moves immediately.
    x+=dx-prevX;y+=dy-prevY;prevX=dx;prevY=dy;
   }
   if(axis==='x'){
    const j=current+(dx<0?1:-1);
    if(names[j])ensure(j);
    drag=clamp(dx,innerWidth)*(names[j]?1:.15);
   }
   if(axis==='y'&&canClose){
    // Keep the picture visible until the native modal actually closes.
    drop=Math.max(0,Math.min(innerHeight*.32,dy));
   }
   paint();
  },
  end(axis,dx,dy,n,vx,vy){
   if(axis==='pan')return;
   if(axis==='y'&&canClose){
    if(shouldDrop(dy,vy))return dismiss();
    return settle(false,vy);
   }
   const j=current+(dx<0?1:-1),distance=Math.abs(dx);
   const commit=axis==='x'&&names[j]&&shouldPage(dx,vx);
   const remaining=commit?Math.max(0,innerWidth+12-distance):distance;
   const duration=Math.max(105,Math.min(290,1000*remaining/(innerWidth*2.7+Math.abs(vx)*.8)));
   if(commit){show(j,true,duration);return true}
   drag=drop=0;paint(true,duration);
  },
  cancel(){drag=drop=0;paint()}
 };
},true);
// WebKit can send gesture events to the document rather than the image.
// If the host zooms the viewport, let it own both zoom and pan.
let pinchBase=0,pinchX=0,pinchY=0,pinchTimer=0;
const nativeZoom=()=> (window.visualViewport?.scale??1)>1.01;
function stopPinch(){pinchBase=0;clearTimeout(pinchTimer)}
function padZoom(e,s){
 if(!ready||pointers.size||closing||departing||nativeZoom()||!Number.isFinite(s))return;
 if(e.cancelable)e.preventDefault();
 cancelPad();stopRelease();
 const ox=Number.isFinite(e.clientX)&&e.clientX>0?e.clientX-innerWidth/2:0;
 const oy=Number.isFinite(e.clientY)&&e.clientY>0?e.clientY-innerHeight/2:0;
 const next=Math.max(1,Math.min(5,s)),ratio=next/scale;
 x=ox-(ox-x)*ratio;y=oy-(oy-y)*ratio;scale=next;paint();
}
function pinch(e){
 if(pointers.size||nativeZoom()||closing)return;
 if(!pinchBase){pinchBase=scale;pinchX=x;pinchY=y}
 clearTimeout(pinchTimer);pinchTimer=setTimeout(stopPinch,650);
 padZoom(e,pinchBase*(e.scale||1));
}
window.addEventListener('gesturestart',pinch,{capture:true,passive:false});
window.addEventListener('gesturechange',pinch,{capture:true,passive:false});
window.addEventListener('gestureend',stopPinch,true);
window.addEventListener('blur',stopPinch);
window.visualViewport?.addEventListener('resize',()=>{
 if(!nativeZoom())return;
 cancelPad();
 if(pinchBase){scale=pinchBase;x=pinchX;y=pinchY;stopPinch();paint()}
});
window.addEventListener('wheel',e=>{
 if(e.ctrlKey&&!pinchBase&&e.deltaMode===0)padZoom(e,scale*Math.exp(-e.deltaY*.01));
},{capture:true,passive:false});
document.body.onpointerdown=e=>{
 if(nativeZoom()||e.target.closest("button"))return;
 if(closing||e.button!==0||pointers.size>=2)return;
 const caught=!!release;
 stopRelease();
 stage.setPointerCapture(e.pointerId);pointers.set(e.pointerId,point(e));
 if(pointers.size===2){clearTimeout(tap);tap=null;gesture={mode:'pinch',...pair(),s:scale,px:x,py:y};drag=drop=0;paint()}
 else {
  gesture={mode:caught?'drop':scale>1?'pan':'',...point(e),px:x,py:y,
   base:drop,moved:caught,time:performance.now(),samples:[]};
  sample(gesture,e);
 }
};
stage.onpointermove=e=>{
 if(!pointers.has(e.pointerId))return;
 pointers.set(e.pointerId,point(e));const a=gesture;
 if(pointers.size===2){
  const b=pair();scale=Math.max(1,Math.min(6,a.s*b.d/a.d));
  x=b.x-(a.x-a.px)*scale/a.s;y=b.y-(a.y-a.py)*scale/a.s;paint();return;
 }
 const dx=e.clientX-a.x,dy=e.clientY-a.y;
 if(Math.hypot(dx,dy)<7&&!a.moved)return;
 a.moved=true;clearTimeout(tap);tap=null;
 if(!a.mode){
  if(Math.abs(Math.abs(dx)-Math.abs(dy))<3&&Math.hypot(dx,dy)<16)return;
  a.mode=Math.abs(dx)>Math.abs(dy)?'slide':'drop';
 }
 if(a.mode==='pan'){x=a.px+dx;y=a.py+dy}
 if(a.mode==='slide'){
  sample(a,e);
  const j=current+(dx<0?1:-1);ensure(j);
  drag=names[j]?clamp(dx,innerWidth):dx*.18;
 }
 if(a.mode==='drop'&&canClose){
  sample(a,e);
  drop=Math.max(0,a.base+dy);
 }
 paint();
};
stage.onpointerup=e=>{
 if(!pointers.delete(e.pointerId))return;
 if(pointers.size){gesture={mode:'pan',...[...pointers.values()][0],px:x,py:y,moved:true};return}
 const a=gesture;
 if(!a.moved){
  if(tap){clearTimeout(tap);tap=null;scale>1?reset():zoom(2.5,e.clientX-innerWidth/2,e.clientY-innerHeight/2)}
  else tap=setTimeout(()=>{tap=null;document.body.classList.toggle('hidden')},245);
  return;
 }
 if(a.mode==='pan')return;
 sample(a,e);
 const first=a.samples[0],dt=e.timeStamp-first.t;
 if(a.mode==='drop'&&canClose){
  const speed=dt>=8?1000*(e.clientY-first.y)/dt:0;
  return settle(shouldDrop(drop,speed),speed);
 }
 const speed=dt>=8?1000*(e.clientX-first.x)/dt:0;
 if(shouldPage(drag,speed)){
  const j=current+(drag<0?1:-1);if(names[j])return show(j,true);
 }
 drag=drop=0;paint(true);
};
stage.onpointercancel=()=>{
 pointers.clear();clearTimeout(tap);tap=null;
 if(drop)return settle(false,0);
 drag=0;paint(true);
};
const copy=el('copy'),feedback=el('feedback');
copy.title=ko?'이미지 복사':'Copy image';
copy.setAttribute('aria-label',copy.title);
let feedbackTimer,selectionOnly=false,ios=false,nativeCopy=false,lastCopy=-Infinity;
function notifyCopy(text){
 clearTimeout(feedbackTimer);
 feedback.textContent=text;feedback.hidden=false;
 feedbackTimer=setTimeout(()=>{feedback.hidden=true},ios?3800:2300);
}
function pngBlob(img){
 return new Promise((resolve,reject)=>{
  const canvas=document.createElement('canvas');
  canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
  canvas.getContext('2d').drawImage(img,0,0);
  canvas.toBlob(blob=>{
   canvas.width=canvas.height=0;
   if(blob)resolve(blob);else reject(Error('PNG'));
  },'image/png');
 });
}
// Sandboxed frames may only allow the built-in copy command. Select just
// the current image, never the gallery, filename or an adjacent preview.
function copySelection(img){
 const box=document.createElement('div'),sel=window.getSelection();
 box.id='selection';box.contentEditable='true';
 const clone=img.cloneNode(false);clone.removeAttribute('alt');clone.removeAttribute('style');
 box.append(clone);document.body.append(box);
 const focus=document.activeElement;
 try{
  const range=document.createRange();range.selectNode(clone);
  sel.removeAllRanges();sel.addRange(range);
  return document.execCommand('copy');
 }finally{
  sel.removeAllRanges();box.remove();focus?.focus?.({preventScroll:true});
 }
}
async function copyPhoto(){
 const item=cache.get(current);
 if(!item?.ok||closing||copy.hasAttribute('aria-busy')||performance.now()-lastCopy<180)return;
 lastCopy=performance.now();
 copy.setAttribute('aria-busy','true');
 try{
  if(nativeCopy){
   const source=item.img.src;
   const raster=source.startsWith('data:image/png;base64,')||source.startsWith('data:image/jpeg;base64,')
    ?source:await new Promise((resolve,reject)=>{
     pngBlob(item.img).then(blob=>{
      const reader=new FileReader();reader.onerror=()=>reject(reader.error);
      reader.onload=()=>resolve(reader.result);reader.readAsDataURL(blob);
     }).catch(reject);
    });
   if(cache.get(current)!==item||closing)return;
   const width=item.img.naturalWidth,height=item.img.naturalHeight;
   const verified=await request('copyPhoto',{data:raster.slice(raster.indexOf(',')+1),width,height});
   if(cache.get(current)!==item)return;
   if(!verified){
    notifyCopy(ko?'복사한 사진을 다시 읽지 못했어요':'Could not verify the copied image');
    return;
   }
   const size=width+' × '+height;
   notifyCopy(ko?size+' 사진 확인 · ＋ → 이미지 붙여넣기':size+' image verified · + → Paste image');
   return;
  }
  if(ios){
   notifyCopy(ko?'사진을 길게 눌러 복사해 주세요':'Touch and hold the photo to copy');
   return;
  }
  // WebKit requires write() inside the user activation, before encoding finishes.
  const modern=!selectionOnly&&navigator.clipboard?.write&&typeof ClipboardItem==='function'&&
   (!document.featurePolicy||document.featurePolicy.allowsFeature('clipboard-write'));
  if(modern){
   const png=pngBlob(item.img);
   // Some rich editors paste only HTML. Supply the same raster without a
   // filename or a link back to the local computer.
   const html=png.then(blob=>new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onerror=()=>reject(reader.error);
    reader.onload=()=>resolve(new Blob(['<img src="'+reader.result+'">'],{type:'text/html'}));
    reader.readAsDataURL(blob);
   }));
   try{
    await navigator.clipboard.write([new ClipboardItem({'image/png':png,'text/html':html})]);
   }catch{
    // A rejected write can consume user activation. Retry only on a fresh tap.
    selectionOnly=true;
    if(cache.get(current)===item)notifyCopy(ko?'다시 누르면 다른 방식으로 복사해요':'Tap again to try another copy method');
    return;
   }
  }else{
   if(!copySelection(item.img))throw Error('copy');
   notifyCopy(ko?'서식 있는 편집기에 붙여넣을 수 있어요':'Paste into a rich text editor');
   return;
  }
  if(cache.get(current)===item)notifyCopy(ko?'이미지를 복사했어요':'Image copied');
 }catch{
  if(cache.get(current)===item)notifyCopy(ko?'복사할 수 없어요. 사진을 길게 눌러 보세요.':'Copy unavailable. Try holding the image.');
 }finally{copy.removeAttribute('aria-busy')}
}
copy.onclick=e=>{if(e.isTrusted)copyPhoto()};
// iPadOS can deliver the system Copy action without a DOM keydown.
document.addEventListener('copy',e=>{
 if(ios&&e.isTrusted){e.preventDefault();copyPhoto()}
});
window.addEventListener('keydown',e=>{
 if(e.isTrusted&&(e.metaKey||e.ctrlKey)&&!e.altKey&&!e.shiftKey&&!e.isComposing&&(e.key?.toLowerCase()==='c'||e.code==='KeyC')){
  e.preventDefault();if(!e.repeat)copyPhoto();
 }
});
el('prev').onclick=()=>show(current-1,true);el('next').onclick=()=>show(current+1,true);
el('close').onclick=dismiss;el('full').onclick=()=>send('photoFull');
note.onclick=()=>{cache.get(current)?.img.remove();cache.delete(current);ensure(current,true);show(current)};
window.onresize=()=>{
 if(pointers.size){
  pointers.clear();clearTimeout(tap);tap=null;drag=drop=0;
 }
 paint();
};
// Either the host or the focused WebView may receive the hardware key.
let lastArrow=null;
function photoArrow(delta,source){
 if(!ready||pointers.size||names.length<2||(delta!==1&&delta!==-1))return;
 const now=performance.now();
 if(lastArrow&&lastArrow.source!==source&&lastArrow.delta===delta&&now-lastArrow.time<85){
  lastArrow=null;return;
 }
 lastArrow={delta,source,time:now};
 if(current+delta>=0&&current+delta<names.length)show(current+delta,true);
}
window.onkeydown=e=>{
 if(!e.isTrusted||e.defaultPrevented||e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
 if(e.key==='Escape'){if(!e.repeat){e.preventDefault();dismiss()}return}
 const key=e.key||e.code;
 if(key!=='ArrowLeft'&&key!=='ArrowRight')return;
 e.preventDefault();
 if(!e.repeat)photoArrow(key==='ArrowLeft'?-1:1,'frame');
};
window.addEventListener('message',e=>{
 const m=e.data;if(!m||m.localView!==1)return;
 if(m.op==='photoStep')return photoArrow(m.delta,'host');
 if(m.op==='copyCurrentPhoto'&&ios)return copyPhoto();
 if(m.op==='captureView')return send('viewState',{current});
 if(m.op==='photoLayout'||m.op==='config'){
  el('full').ariaLabel=ko?(m.full?'전체 화면 해제':'전체 화면'):(m.full?'Exit full screen':'Full screen');
  el('corners').setAttribute('d',m.full?'M4 9H9V4M15 4V9H20M20 15H15V20M9 20V15H4':'M9 4H4V9M15 4H20V9M20 15V20H15M9 20H4V15');
  if(m.op==='photoLayout')return;
  if(ko){el('prev').ariaLabel='이전 사진';el('next').ariaLabel='다음 사진';el('close').ariaLabel='닫기'}
  ios=!!m.ios;nativeCopy=ios&&!!m.nativeCopy;
  overlay=!!m.overlay;canClose=m.close;el('close').style.visibility=canClose?'visible':'hidden';
  el('full').style.visibility=m.mobile?'visible':'hidden';
  if(!ready&&!m.restoring){ready=true;show(index)}
 }
 if(m.op==='restoreView'){ready=true;show(m.data.current);return}
 if(m.op)return;
 const fn=pending.get(m.id);if(fn){pending.delete(m.id);fn(m)}
});
if(initial)ensure(index);
send('viewReady');
</script></body></html>`;
}
