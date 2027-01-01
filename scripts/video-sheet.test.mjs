import "./ts.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Script } from "node:vm";
import { videoSheet } from "../server/video-sheet.ts";

test("mobile video routes one axis at a time and yields to zoom, controls and cancellation", () => {
 const listeners = {}, commands = [], events = [];
 const element = () => ({
  style: {}, append() {}, prepend() {}, setAttribute() {}, querySelector: () => element(),
 });
 const sheet = element(), video = { ...element(), parentElement: sheet,addEventListener:(type,fn)=>{listeners[type]=fn} };
 const viewport = { scale: 1 };
 const motion={matches:true};
 let frame,now=0,edge,idle;
 const advance=ms=>{now+=ms;const run=frame;frame=null;run?.()};
 const context = {
  requestAnimationFrame:cb=>{frame=cb;return 1},cancelAnimationFrame:()=>{frame=null},matchMedia:()=>motion,
  reportGestureOwner(){},v:video, innerWidth:400, innerHeight:800, soundOnly:false, nativeFull:false,
  document:{getElementById:()=>null,createElement:element,head:element(),
   addEventListener:(type,fn)=>{listeners[type]=fn}},
  setTimeout:(fn,ms)=>{if(ms===280)edge=fn;if(ms===650)idle=fn;return ms},clearTimeout:id=>{if(id===280)edge=null},window:{visualViewport:viewport,addEventListener:(type,fn)=>{listeners[type]=fn}}, performance:{now:()=>now},
  send:op=>events.push(op), scrub:cmd=>commands.push(cmd),
 };
 new Script(videoSheet+";mountSheet({title:'movie.mp4'})").runInNewContext(context);
 let timeStamp=0;
 function touch(type,x,y){
  const point={clientX:x,clientY:y};
  listeners[type]({timeStamp:timeStamp+=150,target:{closest:()=>null},touches:[point],changedTouches:[point]});
 }
 function drag(x,y,start=340,end="touchend"){
  touch("touchstart",160,start);touch("touchmove",x,y);touch(end,x,y);
 }
 drag(300,742,730);
 viewport.scale=1.5;drag(320,340);viewport.scale=1;
 assert.equal(commands.length,0);
 drag(260,340);
 assert.equal(commands[0].phase,"preview");
 assert.equal(commands[1].phase,"commit");
 assert.equal(commands[1].fraction,.25);
 for(const width of [820,1180]){
  context.innerWidth=width;
  drag(310,340);
  assert.equal(commands.at(-1).fraction,.25,"tablet seek distance stays consistent on rotation");
 }
 context.innerWidth=400;
 for(const sign of [-1,1]){
  for(const [lead,side,move] of [[13,52,true],[45,60,true],[47,62,false],[12,120,true]]){
   commands.length=0;
   touch("touchstart",160,340);
   touch("touchmove",160+lead*sign,342);
   if(lead<32)assert.equal(commands.length,0,"thumb drift should not preview a seek");
   if(move)touch("touchmove",160+side*sign,475);
   touch("touchend",160+side*sign,475);
   assert.ok(!commands.some(c=>c.phase==="commit"),"downward finish must never seek");
   if(lead>32)assert.equal(commands.at(-1).phase,"cancel");
   assert.equal(sheet.style.top,"0px","partial down returns without parking");
  }
 }
 commands.length=0;
 drag(120,365);
 assert.equal(commands.length,0,"ambiguous diagonal must not change playback time");
 touch("touchstart",160,340);touch("touchmove",160,366);
 touch("touchmove",280,370);touch("touchend",280,370);
 assert.equal(commands.length,0,"vertical lock survives sideways drift");
 drag(50,363);
 assert.equal(commands.at(-1).phase,"commit","intentional left swipe still seeks");
 touch("touchstart",160,340);touch("touchmove",165,455);
 timeStamp+=400;touch("touchmove",166,456);touch("touchend",166,456);
 assert.equal(sheet.style.top,"0px","resting halfway must not park the player in mini mode");
 touch("touchstart",160,300);touch("touchmove",160,460);
 timeStamp+=500;touch("touchend",160,410);
 assert.equal(sheet.style.top,"0px","the last predicted move may overshoot the lift point");
 drag(180,550,340,"touchcancel");
 assert.equal(sheet.style.top,"0px");
 listeners.ended();
 video.currentTime=0; video.webkitDisplayingFullscreen=false; context.nativeFull=true;listeners.play();
 assert.equal(context.nativeFull,false);
 drag(180,475);
 assert.equal(sheet.style.top,"0px");
 assert.equal(sheet.style.height,"auto");

 assert.equal(sheet.style.top,"0px");
 let native=0;
 video.webkitEnterFullscreen=()=>native++;
 drag(160,240);
 assert.equal(native,1,"swipe up on first open enters the system player");
 motion.matches=false;
 touch("touchstart",160,340);touch("touchmove",160,364);advance(16);
 const dragged=sheet.style.transform;
 touch("touchend",160,364);
 assert.notEqual(sheet.style.transform,dragged,"release must start returning immediately");
 advance(150);
 assert.equal(sheet.style.transform,"");
 drag(160,420);advance(32);
 drag(160,288);advance(200);
 assert.equal(sheet.style.top,"0px","an upward swipe can interrupt shrinking");
 const finger={target:{closest:()=>null},pointerType:"touch",pointerId:3,isPrimary:true,clientX:180,clientY:310,timeStamp:30};
 // Losing the video element's pointer capture must not end a live touch.
 listeners.pointerdown?.(finger);
 touch("touchstart",160,310);
 touch("touchmove",160,343);advance(16);
 listeners.lostpointercapture?.(finger);
 listeners.pointercancel?.(finger);
 touch("touchmove",160,500);advance(16);
 touch("touchend",160,500);advance(200);
 assert.equal(sheet.style.top,"0px","partial pull returns after pointer cancellation");
 drag(160,240);advance(200);
 assert.equal(sheet.style.top,"0px");
 touch("touchstart",160,300);touch("touchmove",160,437);advance(16);
 assert.ok(sheet.style.transform);
 idle();advance(200);assert.equal(sheet.style.transform,"");
 motion.matches=true;
 touch('touchstart',160,170);touch('touchmove',160,734);
 touch('touchmove',160,260);touch('touchend',160,260);
 assert.equal(edge,null,"reversing from the edge cancels close");
 assert.equal(sheet.style.top,"0px");
 touch('touchstart',160,170);touch('touchmove',160,750);
 edge();touch('touchend',160,750);
 assert.deepEqual(events,["videoMounted","videoClose"]);
});
import { player } from "../server/player.ts";

test("horizontal seek keeps playback intent and avoids triggering replay at EOF", () => {
 const html=player(20,false,1000000,true);
 const code=html.slice(html.indexOf("let seekOrigin="),html.indexOf(videoSheet));
 const v={readyState:4,currentTime:5,duration:20,paused:false,play(){this.paused=false;return Promise.resolve()}};
 const document={createElement:()=>({style:{},remove(){}}),body:{appendChild(){}}};
 const scrub=new Script(code+";scrub").runInNewContext({v,document,window:{},soundOnly:false,nativeFull:false,playing:true,stopSeekWatch(){},watchSeek(){}});
 scrub({phase:"preview",fraction:.1});
 v.paused=true;
 scrub({phase:"commit",fraction:.25});
 assert.equal(v.currentTime,10);
 assert.equal(v.paused,false);
 scrub({phase:"commit",fraction:.7});
 assert.equal(v.currentTime,19);
 v.paused=true;
 scrub({phase:"commit",fraction:-.5});
 assert.equal(v.currentTime,9);
 assert.equal(v.paused,true);
 scrub({phase:"preview",fraction:.2,resume:true});
 scrub({phase:"cancel"});
 assert.equal(v.paused,true);
 assert.equal(v.currentTime,9);
});

test("seek recovery retries an unexpected pause, nudges a stalled clock once and yields to the next touch",()=>{
 const html=player(20,false,1000000,true);
 const code=html.slice(html.indexOf("let seekTimer="),html.indexOf("let seekOrigin="));
 const events=[],listeners={};
 let callback,now=0;
 const video={currentTime:5,paused:true,play(){this.paused=false;return Promise.resolve()},addEventListener(){}};
 const watch=new Script(code+";watchSeek").runInNewContext({
  document:{},nativeFull:false,window:{addEventListener:(type,fn)=>listeners[type]=fn},v:video,
  performance:{now:()=>now},timing:s=>events.push(s),ahead:()=>2,
  setTimeout:fn=>{callback=fn;return 1},clearTimeout:()=>{callback=null},
 });
 watch(5);now=170;callback();
 assert.equal(video.paused,false);
 now=950;callback();
 assert.equal(video.currentTime,5.035);
 now=1300;callback();
 video.currentTime=5.3;callback();
 assert.deepEqual(events,["seek-paused","seek-buffered","seek-ok"]);
 // A slow decoder may still expose the previous clock on the first poll.
 for(const oldTime of [2,14]){
  video.currentTime=oldTime;video.seeking=true;video.paused=true;
  watch(8);
  const first=callback;callback=null;now+=180;first();
  assert.ok(callback,"keep watching during a delayed seek in either direction");
  assert.equal(video.paused,true,"do not spend the retry on the old position");
  video.currentTime=8;video.seeking=false;now+=240;callback();
  assert.equal(video.paused,false);
  video.currentTime=8.25;now+=240;callback();
  assert.equal(events.at(-1),"seek-ok");
 }
 watch(8);listeners.touchstart();
 assert.equal(callback,null);
});

test("video trackpad close continues from the pull, sends once and recovers if the host stays open",()=>{
 const html=player(20,false,1000000,true);
 const code=html.slice(html.indexOf(videoSheet),html.indexOf("window.addEventListener('message',e=>{",html.indexOf('let padSheet=')));
 for(const kind of ["wheel","scroll"])for(const steps of [[60,60,60,60],Array(8).fill(60),[...Array(11).fill(60),-160],[110,110,105,100,95,90,85,80,75,70,65,60],[900,40,25],[60,60,60,60,-90,70],null]){
  const handlers={},messages=[];
  const element=()=>({style:{},append(){},prepend(){},setAttribute(){},querySelector:element,
   addEventListener(type,fn){handlers[type]=fn}});
  const main=element(),port=element(),body=element();
  const v={...element(),parentElement:main,readyState:4,getBoundingClientRect:()=>({top:44,bottom:820})};
  let raf,now=0,recover,release,armed=0;
  const ctx={v,innerWidth:1180,innerHeight:820,soundOnly:false,nativeFull:false,
   document:{...element(),body,head:element(),createElement:element,getElementById:key=>key==="padPort"?port:null},
   window:element(),send:op=>messages.push(op),reportGestureOwner(){},performance:{now:()=>now},
   requestAnimationFrame(fn){raf=fn;return 1},cancelAnimationFrame(){raf=null},
   setTimeout(fn,ms){if(ms===260)recover=fn;if(ms===90){release=fn;armed++}return 1},clearTimeout(){},scrub(){}};
  new Script(code+";padClose=true;mountSheet({title:'demo'})").runInNewContext(ctx);
  function pull(d){
   if(kind==="wheel")handlers.wheel({target:body,deltaMode:0,deltaX:0,deltaY:-d,cancelable:true,preventDefault(){}});
   else {port.scrollTop-=d;handlers.scroll()}
   const run=raf;raf=null;run?.();
  }
  if(steps){
   for(const d of steps)pull(d);
   const before=armed;
   for(let i=0;i<30;i++)pull(1);
   assert.equal(armed,before,"inertia must not keep resetting release");
   now=125;
   if(kind==="scroll")handlers.scrollend();
   else release();
   now=350;raf?.();
   assert.deepEqual(messages,["videoMounted"],kind+" short pull stays open");
   assert.equal(main.style.transform,"");
   continue;
  }
  for(let i=0;i<10;i++)pull(60);
  assert.doesNotMatch(main.style.transform,/(?:820|900)px/,"a sustained pull keeps the movie visible before release");
  const y=()=>Number(main.style.transform.split(',')[1].replace('px',''));
  assert.equal(y(),300);
  pull(-80);
  assert.equal(y(),260);
  pull(80);
  const from=y();
  assert.equal(from,300);
  assert.equal(raf,null,"no exit animation while the pull is active");
  release();
  assert.deepEqual(messages,["videoMounted"]);
  assert.ok(y()>=from&&y()-from<10);
  now=90;raf();
  assert.ok(y()>from+40&&y()<600);
  now=230;raf();
  assert.deepEqual(messages,["videoMounted","videoClose"]);
  for(let i=0;i<12;i++)pull(18);
  assert.deepEqual(messages,["videoMounted","videoClose"]);
  recover();now+=200;raf();
  assert.equal(main.style.transform,"","the player returns if the host cannot close");
 }
});
