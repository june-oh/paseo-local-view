import { frameLabels } from "../shared/i18n";
export function gallery(album: { names: string[]; index: number; prefix: string }, locale?: string) {
	const data = JSON.stringify(album).replace(/</g, "\\u003c");
	return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
*{box-sizing:border-box;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
html,body{overflow:hidden;margin:0;height:100%;color:white;background:transparent;font:14px system-ui,sans-serif}
#sheet{position:absolute;inset:0;will-change:transform;overflow:hidden}
#stage{position:absolute;inset:0;overflow:hidden;cursor:grab}
img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none;will-change:transform}
header,footer{pointer-events:none;position:absolute;left:0;width:100%;display:flex;align-items:center;justify-content:center;gap:8px;transition:opacity .16s}
header{top:0;padding:6px 8px 24px;background:linear-gradient(#000a,transparent)}
footer{bottom:0;padding:20px 0 8px;background:linear-gradient(transparent,#0009)}
#title{flex:1;min-width:0;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;text-align:center;font-weight:600;text-shadow:0 1px 3px #000}
header button,footer button{pointer-events:auto}
button{display:grid;place-items:center;color:#fff;background:#24242acc;border:0;border-radius:24px;width:44px;height:44px;cursor:pointer;font:24px system-ui}
button:disabled{opacity:.38}button:active{background:#595961}
svg{width:23px;height:23px;stroke:currentColor;stroke-width:2;fill:none;stroke-linecap:round;stroke-linejoin:round}
#count{font-variant-numeric:tabular-nums;background:#19191dcc;border-radius:16px;padding:6px 14px}
#note{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:auto;max-width:85%;font:14px system-ui;padding:0 18px;white-space:nowrap}
.hidden header,.hidden footer{opacity:0}.hidden button{pointer-events:none}[hidden]{display:none!important}
</style></head>
<body><div id="sheet"><div id="stage"></div><button id="note" hidden></button>
<header><button id="close" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6L18 18M6 18L18 6"/></svg></button><div id="title"></div>
<button id="full" aria-label="Full screen"><svg viewBox="0 0 24 24"><path id="corners" d="M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15"/></svg></button></header>
<footer><button id="prev" aria-label="Previous"><svg viewBox="0 0 24 24"><path d="M15 5L8 12L15 19"/></svg></button><div id="count"></div>
<button id="next" aria-label="Next"><svg viewBox="0 0 24 24"><path d="M9 5L16 12L9 19"/></svg></button></footer></div>
<script>
const {names,index,prefix}=${data};
const el=id=>document.getElementById(id),stage=el('stage'),note=el('note');
const ui=${frameLabels(locale)};
const cache=new Map(),pending=new Map(),pointers=new Map();
let overlay=false,shade=1;
let seq=0,current=index,scale=1,x=0,y=0,drag=0,drop=0,gesture,tap,preload,ready=false,canClose=false;
const uid=Math.random().toString(36);
function send(op,data,id){parent.postMessage({localView:1,op,data,id},'*')}
function request(op,data){
 return new Promise((resolve,reject)=>{
  const id=uid+'-'+(++seq);
  const timer=setTimeout(()=>{pending.delete(id);reject(Error('timeout'))},30000);
  pending.set(id,m=>{clearTimeout(timer);m.error?reject(Error(m.error)):resolve(m.data)});
  send(op,data,id);
 });
}
async function fetchPhoto(i,item){
 try{
  const url=prefix+i;
  const r=await request('fetch',{url,from:url,method:'GET',headers:{},body:null,gzip:false});
  if(r.status!==200)throw Error('image');
  const parts=[r.text];
  for(let more=r.more;more;){
   if(cache.get(i)!==item)return;
   const part=await request('more',{more});parts.push(part.text);more=part.more;
  }
  if(cache.get(i)!==item)return;
  const img=item.img;
  await new Promise((resolve,reject)=>{
   img.onload=resolve;img.onerror=reject;
   img.src='data:'+r.headers['content-type']+';base64,'+parts.join('');
  });
  item.ok=true;
 }catch(error){item.error=String(error).match(/(?:24|256) MiB/)?.[0]||true}
 if(cache.get(i)!==item)return;
 if(i===current)status();
 paint();
}
function ensure(i){
 if(i<0||i>=names.length||cache.has(i))return;
 const img=new Image();img.alt=names[i];img.draggable=false;img.hidden=true;
 const item={img};cache.set(i,item);stage.append(img);fetchPhoto(i,item);
}
function status(){
 const item=cache.get(current);
 note.hidden=!!item?.ok;note.disabled=!item?.error;
 note.textContent=typeof item?.error==='string'?ui.over.replace('%s',item.error.replace(/MiB$/,ui.mib)):item?.error?ui.retry:'…';
 clearTimeout(preload);
 if(item?.ok)preload=setTimeout(()=>{ensure(current+1);ensure(current-1)},140);
}
function show(i,animate=false){
 stopRelease();sway=0;
 if(i<0||i>=names.length)return;
 clearTimeout(tap);tap=null;clearTimeout(preload);
 current=i;scale=1;x=y=drop=drag=0;
 el('title').textContent=names[i];el('count').textContent=(i+1)+' / '+names.length;
 el('prev').disabled=i===0;el('next').disabled=i===names.length-1;
 for(const [j,item] of cache)if(Math.abs(j-i)>1){item.img.remove();cache.delete(j)}
 ensure(i);status();paint(animate);
}
function clamp(v,m){return Math.max(-m,Math.min(m,v))}
function paint(animate=false){
 const w=innerWidth,h=innerHeight,img=cache.get(current)?.img;
 if(img?.naturalWidth){
  const fit=Math.min(w/img.naturalWidth,h/img.naturalHeight);
  x=clamp(x,Math.max(0,(img.naturalWidth*fit*scale-w)/2));y=clamp(y,Math.max(0,(img.naturalHeight*fit*scale-h)/2));
 }
 // Move the photo and all its chrome in one compositor layer.
 sheet.style.transform='translate3d('+sway+'px,'+drop+'px,0)';
 if(overlay){
  const level=Math.max(0,1-Math.round(drop/h*48)/24);
  if(level!==shade){shade=level;send('photoShade',shade)}
 }
 sheet.style.opacity=String(1-Math.min(1,drop/h)**3);
 for(const [i,a] of cache){
  const here=i===current;
  a.img.hidden=!a.ok;
  a.img.style.transition=animate?'transform .19s ease-out,opacity .19s':'none';
  a.img.style.transform=here?'translate3d('+(x+drag)+'px,'+y+'px,0) scale('+scale+')':'translate3d('+((i-current)*(w+12)+drag)+'px,0,0)';
 }
}
// Keep the photo under the fingertip. Only release motion uses a spring.
const sheet=el('sheet');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let release=0,sway=0,closing=false;
function stopRelease(){cancelAnimationFrame(release);release=0}
function reset(){stopRelease();scale=1;x=y=drag=drop=sway=0;paint(true)}
function dismiss(){
 if(!closing&&canClose){closing=true;send('photoClose')}
}
function sample(a,e){
 const now=e.timeStamp;
 a.samples.push({t:now,y:e.clientY});
 while(a.samples.length>1&&now-a.samples[0].t>90)a.samples.shift();
}
function settle(close,speed){
 stopRelease();
 // The host has its own sheet dismissal. Start it on release, not after the spring.
 if(close)dismiss();
 const start=performance.now(),height=innerHeight,from=drop,side=sway;
 const target=close?height*1.08:0,rate=close?18:26;
 const velocity=close?Math.max(0,speed):clamp(speed,1800);
 function tick(now){
  const t=Math.max(0,(now-start)/1000);
  const decay=Math.exp(-rate*t);
  // Analytic critically damped spring. The first derivative starts at release speed.
  const rest=reduced.matches?Math.max(0,1-t/.09):(1+rate*t)*decay;
  drop=Math.max(0,target+(from-target)*rest+(reduced.matches?0:velocity*t*decay));
  sway=close?side:side*rest;
  if(close&&drop>=height){release=0;paint();return}
  if(!close&&((drop<.4&&Math.abs(sway)<.4)||t>.48)){release=0;drop=sway=0;paint();return}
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
document.body.onpointerdown=e=>{
 if(e.target.closest("button"))return;
 if(closing||e.button!==0||pointers.size>=2)return;
 const caught=!!release;
 stopRelease();
 stage.setPointerCapture(e.pointerId);pointers.set(e.pointerId,point(e));
 if(pointers.size===2){clearTimeout(tap);tap=null;gesture={mode:'pinch',...pair(),s:scale,px:x,py:y};drag=drop=sway=0;paint()}
 else {
  gesture={mode:caught?'drop':scale>1?'pan':'',...point(e),px:x,py:y,
   base:drop,side:sway,moved:caught,time:performance.now(),samples:[]};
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
  const j=current+(dx<0?1:-1);ensure(j);
  drag=names[j]?clamp(dx,innerWidth):dx*.18;
 }
 if(a.mode==='drop'&&canClose){
  sample(a,e);
  drop=Math.max(0,a.base+dy);sway=drop?dx+a.side:0;
 }
 paint();
};
stage.onpointerup=e=>{
 if(!pointers.delete(e.pointerId))return;
 if(pointers.size){gesture={mode:'pan',...[...pointers.values()][0],px:x,py:y,moved:true};return}
 const a=gesture,ms=Math.max(1,performance.now()-a.time);
 if(!a.moved){
  if(tap){clearTimeout(tap);tap=null;scale>1?reset():zoom(2.5,e.clientX-innerWidth/2,e.clientY-innerHeight/2)}
  else tap=setTimeout(()=>{tap=null;document.body.classList.toggle('hidden')},245);
  return;
 }
 if(a.mode==='drop'&&canClose){
  sample(a,e);
  const first=a.samples[0],dt=e.timeStamp-first.t;
  const speed=dt>=8?1000*(e.clientY-first.y)/dt:0;
  const far=drop>=Math.min(205,innerHeight*.24);
  const flick=drop>26&&speed>580;
  return settle((far&&speed>-260)||flick,speed);
 }
 if(Math.abs(drag)>innerWidth*.19||(Math.abs(drag)>38&&Math.abs(drag)/ms>.6)){
  const j=current+(drag<0?1:-1);if(names[j])return show(j,true);
 }
 drag=drop=0;paint(true);
};
stage.onpointercancel=()=>{
 pointers.clear();clearTimeout(tap);tap=null;
 if(drop)return settle(false,0);
 drag=0;paint(true);
};
el('prev').onclick=()=>show(current-1,true);el('next').onclick=()=>show(current+1,true);
el('close').onclick=dismiss;el('full').onclick=()=>send('photoFull');
note.onclick=()=>{cache.get(current)?.img.remove();cache.delete(current);show(current)};
window.onresize=()=>paint();
window.onkeydown=e=>{if(e.key==='ArrowLeft')show(current-1,true);if(e.key==='ArrowRight')show(current+1,true);if(e.key==='Escape')dismiss()};
window.addEventListener('message',e=>{
 const m=e.data;if(!m||m.localView!==1)return;
 if(m.op==='captureView')return send('viewState',{current});
 if(m.op==='photoLayout'||m.op==='config'){
  el('full').ariaLabel=m.full?ui.shrink:ui.full;
  el('corners').setAttribute('d',m.full?'M4 9H9V4M15 4V9H20M20 15H15V20M9 20V15H4':'M9 4H4V9M15 4H20V9M20 15V20H15M9 20H4V15');
  if(m.op==='photoLayout')return;
  el('prev').ariaLabel=ui.prevPhoto;el('next').ariaLabel=ui.nextPhoto;el('close').ariaLabel=ui.close;
  overlay=!!m.overlay;canClose=m.close;el('close').style.visibility=canClose?'visible':'hidden';
  el('full').style.visibility=m.mobile?'visible':'hidden';
  if(!ready&&!m.restoring){ready=true;show(index)}
 }
 if(m.op==='restoreView'){ready=true;show(m.data.current);return}
 if(m.op)return;
 const fn=pending.get(m.id);if(fn){pending.delete(m.id);fn(m)}
});
send('viewReady');
</script></body></html>`;
}
