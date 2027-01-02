import { trackpad, padStart, padEnd, padStyle } from "./trackpad.ts";
import { videoSheet } from "./video-sheet.ts";
// The browser owns playback controls, fullscreen, sound and seeking.
// Transport blocks need not line up with MP4 boxes. SourceBuffer assembles them.
export function player(duration: number, audio: boolean, size: number, original = false, sound?: { name: string; mime: string }) {
	const element = sound ? "audio" : "video";
	const title = sound?.name.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
	const sourceType = JSON.stringify(sound?.mime ?? "video/mp4").replaceAll("<", "\\u003c");
	return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body,video{width:100%;height:100%;margin:0;background:#000}video{display:block;object-fit:contain}video:not([src]):not([data-stream]){opacity:0}
p{position:absolute;top:35%;width:100%;color:white;text-align:center;font:14px system-ui;pointer-events:none}
${sound ? `#padView{display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;font:16px system-ui;color-scheme:dark}
strong{width:min(84%,520px);max-height:35dvh;overflow:auto;max-width:460px;overflow-wrap:anywhere;text-align:center;max-height:3.9em;overflow:hidden;line-height:1.3}
audio{width:min(90%,560px);max-width:480px;height:56px;margin:20px 0 4px}
p{position:static;height:2.5em;margin:0;color:#bbb}p[hidden]{display:block;visibility:hidden}
svg{margin-bottom:24px;color:#ff817b}@media(max-height:300px){svg{display:none}}` : ""}${padStyle}</style></head>
<body>${padStart}${sound ? `<svg aria-hidden="true" width="72" height="52" viewBox="0 0 72 52" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"><path d="M6 22v8M16 14v24M26 5v42M36 19v14M46 10v32M56 16v20M66 23v6"/></svg><strong>${title}</strong><audio controls preload="auto" disableRemotePlayback></audio>` : '<main style="height:100%"><video controls autoplay muted playsinline webkit-playsinline preload="auto" disableRemotePlayback></video></main>'}<p hidden role="status"></p>${padEnd}
<script>
const duration=${duration},size=${size},v=document.querySelector('${element}'),note=document.querySelector('p');
const MS=window.ManagedMediaSource||window.MediaSource,original=${original};
v.disableRemotePlayback=true;
const soundOnly=${!!sound};
v.defaultMuted=v.muted=!soundOnly;
let watchdog,ready=false,objectMode=false;
function deadline(job){
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('decoder timeout')),5000);
  job.then(value=>{clearTimeout(timer);resolve(value)},e=>{clearTimeout(timer);reject(e)});
 });
}
const calls=new Map(),uid=Math.random().toString(36).slice(2);
let seq=0,epoch=0,ms,sb,url,started=false,fullFile=false,position=0,muted=true,playing=true;
const say=(ko,en)=>{note.hidden=false;note.textContent=navigator.language.startsWith('ko')?ko:en};
const send=(op,data,id)=>parent.postMessage({localView:1,op,data,id},'*');
// Let the system player and a zoomed viewport own their gestures.
let nativeFull=false;
function reportGestureOwner(){
 send('playerGesture',!!(nativeFull||document.fullscreenElement||v.webkitDisplayingFullscreen||(window.visualViewport?.scale??1)>1.01));
}
window.visualViewport?.addEventListener('resize',reportGestureOwner);
document.addEventListener('fullscreenchange',reportGestureOwner);
v.addEventListener('webkitbeginfullscreen',()=>{nativeFull=true;reportGestureOwner()});
v.addEventListener('webkitendfullscreen',()=>{nativeFull=false;reportGestureOwner()});
const began=performance.now();
let reason='transport';
function timing(stage,bytes=0,transferMs=0){
 send('videoTiming',{stage,mode:fullFile||!MS?'file':window.ManagedMediaSource?'MMS':'MSE',
  elapsed:Math.round(performance.now()-began),bytes,transferMs:Math.round(transferMs)});
}
function pull(stream,index,start,raw=false){
 return new Promise((resolve,reject)=>{
  const id=uid+'-'+(++seq);
  const timer=setTimeout(()=>{calls.delete(id);reject(Error('timeout'))},35000);
  calls.set(id,m=>{clearTimeout(timer);m.error?reject(Error(m.error)):resolve(m.data)});
  send('videoPart',{stream,index,start,original:raw},id);
 });
}
function decode(text){
 if(Uint8Array.fromBase64)return Uint8Array.fromBase64(text);
 const raw=atob(text),bytes=new Uint8Array(raw.length);
 for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
 return bytes;
}
function codec(bytes){
 if(soundOnly)return 'audio/mp4; codecs="mp4a.40.2"';
 for(let i=4;i+7<bytes.length;i++){
  if(bytes[i]===97&&bytes[i+1]===118&&bytes[i+2]===99&&bytes[i+3]===67&&bytes[i+4]===1){
   const hex=Array.from(bytes.slice(i+5,i+8),x=>x.toString(16).padStart(2,'0')).join('');
   return 'video/mp4; codecs="avc1.'+hex+'${audio?',mp4a.40.2':''}"';
  }
 }
 return '';
}
// The relay may cut through a box header or sample payload. Submit the init
// segment separately and append media only through a complete mdat.
function fragments(){
 let tail=new Uint8Array(0);
 return (chunk,eof)=>{
  let bytes=chunk;
  if(tail.length){
   bytes=new Uint8Array(tail.length+chunk.length);
   bytes.set(tail);bytes.set(chunk,tail.length);
  }
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  let at=0,from=0;
  const parts=[];
  while(at+8<=bytes.length){
   let n=view.getUint32(at);
   const type=view.getUint32(at+4);
   if(n===1){
    if(at+16>bytes.length)break;
    if(view.getUint32(at+8)!==0)throw Error('decode');
    n=view.getUint32(at+12);
    if(n<16)throw Error('decode');
   }
   if(n<8||n>32*1024*1024)throw Error('decode');
   if(at+n>bytes.length)break;
   at+=n;
   if(type===0x6d6f6f76||type===0x6d646174){ // moov or mdat
    parts.push(bytes.subarray(from,at));from=at;
   }else if(type===0x6d667261)from=at; // optional random access trailer
  }
  tail=bytes.slice(from);
  if(tail.length>32*1024*1024||(eof&&tail.length))throw Error('decode');
  return parts;
 };
}
function attach(obj){
 if(url)URL.revokeObjectURL(url);
 v.autoplay=playing;v.muted=muted;
 url=null;objectMode=false;
 // WebKit can take a ManagedMediaSource directly, even in an opaque frame.
 if(window.ManagedMediaSource && obj===ms && 'srcObject' in v){
  try{
   v.srcObject=obj;
   objectMode=v.srcObject===obj;
  }catch{}
 }
 if(objectMode)v.setAttribute('data-stream','');
 else{
  if(v.srcObject)v.srcObject=null;
  v.removeAttribute('data-stream');
  url=URL.createObjectURL(obj);v.src=url;
 }
 if(playing)v.play().catch(()=>{});
 clearTimeout(watchdog);
 watchdog=setTimeout(()=>{
  if(v.readyState>=2)return;
  if(!fullFile)fallback('timeout');else say('파일을 열지 못했습니다.','Cannot open this file.');
 },12000);
}
const tick=()=>new Promise(r=>setTimeout(r,100));
function update(action){
 const buf=sb;
 return new Promise((resolve,reject)=>{
  function end(e){if(e.type==='updateend'&&buf.updating)return;clean();if(e.type==='error')reject(Error('decode'));else resolve()}
  function clean(){for(const k of ['updateend','error','abort'])buf.removeEventListener(k,end)}
  for(const k of ['updateend','error','abort'])buf.addEventListener(k,end);
  try{action()}catch(e){clean();reject(e)}
 });
}
function ahead(t){
 const r=v.buffered;
 for(let i=0;i<r.length;i++)if(r.start(i)<=t+.08&&r.end(i)>t)return r.end(i)-t;
 return 0;
}
// A rolling lookahead of roughly 20 MiB, capped in time for low bitrates.
const target=soundOnly?45:Math.max(4,Math.min(40,20*1024*1024*duration/size));
async function run(start,whole=false){
 const token=++epoch,stream=uid+'-'+token;
 let index=0,total=0,lastPull=Date.now();
 const chunks=[],split=fragments(),pending=[];
 let requested=0,receivedBytes=0,measuredAt=performance.now(),sampled=false;
 function fill(){
  while(pending.length<(priming?1:3)){
   pending.push(pull(stream,requested++,start).then(value=>({value}),error=>({error})));
  }
 }
 if(!ready)soundOnly?say('오디오 준비 중…','Preparing audio…'):say('영상 준비 중…','Preparing video…');
 try{
  if(whole&&original){
   const count=Math.ceil(size/600000),startedAt=performance.now();
   const parts=new Array(count);
   let cursor=0,received=0;
   async function receive(){
    while(token===epoch&&cursor<count){
     const i=cursor++;
     const part=await pull(stream,i,0,true);
     if(token!==epoch)return;
     parts[i]=decode(part.text);
     received+=parts[i].length;
     const ms=Math.max(1,performance.now()-startedAt);
     const pct=Math.floor(received*100/size)+'% · '+(received*8/1000/ms).toFixed(1)+' Mbps';
     say('원본 받는 중 '+pct,'Loading '+pct);
    }
   }
   await Promise.all([receive(),receive(),receive()]);
   if(token!==epoch)return;
   if(received!==size)throw Error('incomplete');
   timing('download',received,performance.now()-startedAt);
   soundOnly?say('오디오 준비 중…','Preparing audio…'):say('영상 준비 중…','Preparing video…');
   attach(new Blob(parts,{type:${sourceType}}));return;
  }
  if(sb&&!whole){
   // abort() queues a stale updateend if an append is in progress.
   // Let that append finish before removing the previous range.
   if(sb.updating)await deadline(new Promise(r=>sb.addEventListener('updateend',r,{once:true})));
   if(token!==epoch)return;
   if(ms.readyState==='open')sb.abort();
   if(sb.buffered.length)await update(()=>sb.remove(0,duration+1));
  }
  while(token===epoch){
   while(!whole&&sb&&token===epoch&&ahead(v.currentTime)>(priming?1:performance.now()<busyUntil?2:target))await tick();
   if(token!==epoch)return;
   // A long pause may have released the PC process.
   if(!whole&&index&&Date.now()-lastPull>110000)return run(Math.max(0,v.currentTime-.1));
   reason='transport';
   fill();
   const result=await pending.shift();
   if(result.error)throw result.error;
   const packet=result.value;
   index++;
   if(token!==epoch)return;
   while(!whole&&sb&&token===epoch&&performance.now()<busyUntil&&ahead(v.currentTime)>2)await tick();
   if(token!==epoch)return;
   if(!packet.eof)fill();
   lastPull=Date.now();
   if(token!==epoch)return;
   const data=decode(packet.text);
   receivedBytes+=data.length;
   if(!sampled&&!whole&&receivedBytes>=4000000){
    sampled=true;timing('sample',receivedBytes,performance.now()-measuredAt);
   }
   if(index===1&&!sb&&!whole){
    const mime=codec(data);
    if(!MS||!mime||!MS.isTypeSupported(mime))return fallback('mime');
    else{
     reason='open';ms=new MS();
     const opened=new Promise(resolve=>ms.addEventListener('sourceopen',resolve,{once:true}));
     attach(ms);
     await deadline(opened);
     if(token!==epoch)return;
     sb=ms.addSourceBuffer(mime);
     ms.duration=duration;
    }
   }
   if(whole){
    fullFile=true;
    total+=data.length;
    if(total>128*1024*1024)throw Error('large');
    soundOnly?say('오디오 받는 중…','Loading audio…'):say('영상 받는 중…','Loading video…');
    chunks.push(data);
    if(packet.eof){attach(new Blob(chunks,{type:soundOnly?'audio/mp4':'video/mp4'}));return}
    continue;
   }
   if(v.currentTime>20&&sb.buffered.length&&sb.buffered.start(0)<v.currentTime-18){
    await update(()=>sb.remove(0,v.currentTime-12));
    if(token!==epoch)return;
   }
   reason='append';
   for(const segment of split(data,packet.eof)){
    if(token!==epoch)return;
    await deadline(update(()=>sb.appendBuffer(segment)));
   }
   if(token!==epoch)return;
   if(!ready&&(packet.eof||ahead(v.currentTime)>.4))checkPlayback(true);
   if(packet.eof){
    if(ms.readyState==='open')ms.endOfStream();
    return;
   }
  }
 }catch(e){
  if(token!==epoch)return;
  if(!whole&&(!ready||e.message==='decode'||e.message==='decoder timeout'||e.name==='NotSupportedError'))return fallback(reason);
  ++epoch;clearTimeout(watchdog);
  if(e.message==='large')say('이 기기에서 한 번에 열기에는 파일이 너무 큽니다.','Too large for this device without streaming support.');
  else say('파일을 다시 열어 주세요.','Reopen the file to retry.');
 }
}
function fallback(cause){
 if(fullFile)return;
 timing(cause);
 if(ready){playing=!v.paused&&!v.ended;muted=v.muted}
 clearTimeout(watchdog);
 position=v.currentTime||position;fullFile=true;ready=false;sb=null;ms=null;
 if(objectMode){v.srcObject=null;objectMode=false;v.removeAttribute('data-stream');v.load()}
 if(url){v.removeAttribute('src');v.load();URL.revokeObjectURL(url);url=null}
 run(0,true);
}
v.onerror=()=>{if(!fullFile)fallback(!sb?(objectMode?'object-open':'media-open'):v.error?.code===3?'media-decode':v.error?.code===4?'media-format':'media-error');else say('파일을 재생할 수 없습니다.','Cannot play this file.')};
// A managed source can report a successful append but never present a
// frame. Bound recovery to a single copy of a small, native-compatible MP4.
let recovery=0;
function checkPlayback(startup){
 if(recovery||soundOnly||fullFile||!original||size>32*1024*1024)return;
 const at=v.currentTime;
 recovery=setTimeout(()=>{
  recovery=0;
  if(fullFile||document.hidden||v.ended)return;
  if(startup?ready:v.paused||Math.abs(v.currentTime-at)>.05)return;
  if(!startup){playing=true;muted=v.muted}
  fallback('timeout');
 },1800);
}
let priming=false;
let lastWait=-10000;
v.addEventListener('waiting',()=>{
 if(!ready||fullFile||v.seeking||v.paused||performance.now()-lastWait<2500)return;
 lastWait=performance.now();
 timing(ahead(v.currentTime)<.2?'empty':'buffered-wait');
});
function restorePosition(){
 if(position>0){const t=position;position=0;v.currentTime=t}
}
v.onloadedmetadata=()=>{if(fullFile||soundOnly)restorePosition()};
v.addEventListener('play',()=>{
 priming=false;
 if(ready&&v.currentTime<.2)checkPlayback(false);
});
v.onseeking=()=>{
 if(priming&&v.currentTime<.05)return;
 priming=false;
 if(!fullFile&&sb&&!ahead(v.currentTime)&&v.currentTime<duration-.05)run(Math.max(0,v.currentTime-.1));
};
v.onloadeddata=v.oncanplay=v.onplaying=()=>{
 if((!v.src&&!objectMode)||v.readyState<2)return;
 if(!ready){clearTimeout(recovery);recovery=0;restorePosition()}
 clearTimeout(watchdog);if(!ready)timing(objectMode?'object-ready':'ready');ready=true;note.hidden=true;
};
// Opening a short clip again should not seek away from the first
// fragment while WebKit is still waiting for a decodable keyframe.
function resumePoint(time){
 if(!soundOnly&&duration<=30)return 0;
 const t=Number(time);
 return Number.isFinite(t)&&t>0&&(soundOnly||t<duration-2)?t:0;
}
function begin(data){
 if(started)return;
 started=true;position=resumePoint(data?.time);muted=data?.muted??!soundOnly;playing=data?.playing??!soundOnly;
 if(soundOnly&&original&&size<=2000000){fullFile=true;run(0,true)}else if(!MS)fallback('no-source');else run(0);
}
// Preview only the target time while dragging. A single seek on release
// avoids restarting an unbuffered stream on every movement.
// A play() promise may settle before a managed stream has delivered
// its first frame at the new position. Check progress, not just paused.
let seekTimer=0;
function stopSeekWatch(){
 clearTimeout(seekTimer);seekTimer=0;
}
function watchSeek(at){
 stopSeekWatch();
 const since=performance.now();
 let retried=false,nudged=false,reported=false;
 function poll(){
  seekTimer=0;
  if(document.hidden||v.ended||v.error||nativeFull||document.fullscreenElement)return;
  const age=performance.now()-since, delta=v.currentTime-at;
  if(age>10000)return;
  // Wait for the decoder to leave the old clock before spending the retry.
  if(delta<-.2||delta>1.5){
   if(v.seeking)seekTimer=setTimeout(poll,220);
   return;
  }
  if(delta>.08&&!v.paused&&!v.seeking){timing('seek-ok');return}
  if(v.paused&&!retried){
   retried=true;timing('seek-paused');
   v.play().catch(()=>timing('seek-blocked'));
  }else if(!v.paused&&age>850){
   if(ahead(at)>.15&&!nudged){
    nudged=true;timing('seek-buffered');
    v.currentTime=at+.035;
    v.play().catch(()=>timing('seek-blocked'));
   }else if(!reported&&!ahead(at)){
    reported=true;timing('seek-empty');
   }
  }
  seekTimer=setTimeout(poll,220);
 }
 seekTimer=setTimeout(poll,160);
}
for(const type of ['touchstart','pointerdown','keydown','pagehide'])window.addEventListener(type,stopSeekWatch,true);
v.addEventListener('ended',stopSeekWatch);
let seekOrigin=null,seekHint,seekPlaying=false;
function scrub(command){
 if(!command)return;
 const {phase,fraction}=command;
 if(phase==='cancel'||phase==='commit'){
  if(seekHint)seekHint.remove();
 }
 if(phase==='cancel'||nativeFull||v.webkitDisplayingFullscreen||document.fullscreenElement||
    (window.visualViewport?.scale??1)>1.01||!v.readyState||!Number.isFinite(fraction)){
  seekOrigin=null;seekHint?.remove();return;
 }
 const length=Number.isFinite(v.duration)?v.duration:duration;
 if(!length)return;
 if(seekOrigin===null){
  seekOrigin=v.currentTime;
  seekPlaying=command.resume??(!v.paused&&!v.ended);
 }
 // Landing exactly at duration fires ended and prepareReplay rewinds to zero.
 const end=seekPlaying?Math.max(seekOrigin,length-Math.min(1,length*.15)):length;
 const time=Math.max(0,Math.min(end,seekOrigin+fraction*Math.min(90,length)));
 if(phase==='commit'){
  if(Math.abs(fraction)>.02){
   stopSeekWatch();
   playing=seekPlaying;
   v.currentTime=time;
   // Keep the play request within the original touch release on iOS.
   if(seekPlaying){watchSeek(time);v.play().catch(()=>timing('seek-blocked'))}
  }
  seekOrigin=null;return;
 }
 if(!seekHint){
  seekHint=document.createElement('div');
  seekHint.style.cssText='position:fixed;left:50%;top:28%;transform:translate(-50%,-50%);pointer-events:none;background:#111d;color:white;padding:7px 14px;border-radius:18px;font:600 15px system-ui;font-variant-numeric:tabular-nums';
 }
 if(!seekHint.isConnected)document.body.appendChild(seekHint);
 const stamp=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
 seekHint.textContent=stamp(time)+' / '+stamp(length);
}
${sound ? "const busyUntil=0;" : videoSheet}
${trackpad}
let padSheet=null,padClose=false;
bindPad(document.body,e=>{
 if(nativeFull||document.fullscreenElement||v.webkitDisplayingFullscreen||
    (padSheet&&padSheet.busy())||!v.readyState)return;
 const rect=v.getBoundingClientRect();
 if(e.target===v&&(soundOnly||e.clientY>rect.bottom-82||e.clientY<rect.top+55))return;
 const resume=!v.paused&&!v.ended;
 const threshold=padSheet?innerHeight*.34:Math.min(160,innerHeight*.22);
 let previous=0,decay=0;
 const fraction=dx=>Math.max(-1,Math.min(1,dx/Math.min(innerWidth,600)));
 return {
  // Track the visible displacement, including reversals. Unlike a photo,
  // don't commit mid-gesture when the scroll first crosses the threshold.
  vertical:padClose&&padSheet?(position,step)=>{
   if(step===0)return position;
   if(step<0){previous=decay=0;return position>0?Math.max(0,position+step*.5):position+step}
   // A shrinking sequence is usually inertial. Let new acceleration take over.
   if(step<previous)decay++;
   else if(step>previous)decay=0;
   previous=step;
   const delta=Math.min(step*.5,threshold*.18);
   return Math.min(innerHeight*.49,position+delta*(decay<3?1:Math.max(.05,.4**(decay-2))));
  }:null,
  move(axis,dx,dy){
   if(axis==='x'&&Math.abs(dx)>=22)scrub({phase:'preview',fraction:fraction(dx),resume});
   if(axis==='y'&&padSheet)padSheet.move(dy);
  },
  end(axis,dx,dy,n){
   if(axis==='x')return scrub({phase:Math.abs(dx)>=30?'commit':'cancel',fraction:fraction(dx),resume});
   const close=padClose&&n>=3&&dy>=threshold;
   const expand=!soundOnly&&n>=2&&dy<=-85;
   if(padSheet)return padSheet.end(close,expand);
   if(close)send('videoClose');
   else if(expand)send('videoExpand');
  },
  cancel(){scrub({phase:'cancel'});padSheet?.reset()}
 };
});
window.addEventListener('message',e=>{
 const m=e.data;if(!m||m.localView!==1)return;
 if(m.op==='padConfig'){padClose=!!m.data;return}
 if(!soundOnly&&m.op==='videoLayout'){mountSheet(m.data);return}
 if(m.op==='scrub'){scrub(m.data);return}
 if(m.op==='resumeMedia'){
  if(!started)begin(m.data);
  else if(resumePoint(m.data?.time)){if(v.readyState>=2)v.currentTime=m.data.time;else position=m.data.time}
  return;
 }
 if(m.op==='captureView'){send('viewState',{time:v.currentTime,playing:!v.paused,muted:v.muted});return}
 if(m.op==='restoreView'){if(!started)begin(m.data);else{
  // The source may still be attaching. It reads these two when it does.
  playing=!!m.data.playing;muted=v.muted=!!m.data.muted;
  if(!playing)v.pause();else if(v.readyState)v.play().catch(()=>{});
  if(v.readyState)v.currentTime=m.data.time;else position=m.data.time}return}
 const fn=calls.get(m.id);if(fn){calls.delete(m.id);fn(m)}
});
let lastSaved=-1;
function rememberTime(){
 const t=v.ended||v.duration-v.currentTime<2?0:Math.floor(v.currentTime);
 if(t!==lastSaved&&Number.isFinite(t)){lastSaved=t;send('position',{time:t})}
}
v.addEventListener('timeupdate',rememberTime);
v.addEventListener('ended',rememberTime);
// WebKit may evict the beginning of a managed stream. Reuse buffered
// frames when possible and prepare only the start of a missing range.
function prepareReplay(){
 if(soundOnly||!v.ended)return;
 clearTimeout(recovery);recovery=0;
 v.pause();
 position=0;
 priming=!!(!fullFile&&sb&&!ahead(0));
 v.currentTime=0;
 if(priming)run(0);
}
v.addEventListener('ended',prepareReplay);
send('viewReady');setTimeout(()=>begin(),40);
</script></body></html>`;
}
