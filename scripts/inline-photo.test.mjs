import "./ts.mjs";
import {test} from "node:test";
import assert from "node:assert/strict";
const {photoParts}=await import("../client/inline-photo.ts");

test("separates local photos and preserves surrounding Markdown",()=>{
	const parts=photoParts("Intro\n\n![Dawn](Album/a.png)\n\nCaption\n\n![B](<F:/My Pictures/2.JPG>)");
	assert.deepEqual(parts.map(p=>p.path),[undefined,"Album/a.png",undefined,"F:/My Pictures/2.JPG"]);
	assert.equal(parts[0].markdown,"Intro\n\n");
	assert.equal(parts[2].markdown,"\nCaption\n\n");
});
test("leaves other renderers, URLs, code and file links alone",()=>{
	for(const s of ["![remote](https://site/photo.jpg)","![share](//host/photos/x.png)","[link](x.png)","see ![alt](photo.png)","~~~md\n![](a.png)\n~~~","![](a.png)\n\n~~~ui\ncontent\n~~~"])
		assert.equal(photoParts(s),undefined);
});

const {repairFileLinks}=await import("../client/inline-photo.ts");
test("repair invisible prefixes before file lookup",()=>{
	for(const ext of ["csv","json","zip"]){
		const path="_workspace/local-view/data-check/Walk."+ext;
		for(const mark of ["\u200b","%E2%80%8B","\ufeff","\u2060"])
			assert.equal(repairFileLinks("[test]("+mark+path+")"),"[test]("+path+")");
	}
	assert.equal(repairFileLinks("[a](<\u200ba b.csv>)"),"[a](<a b.csv>)");
});
test("preserve code, remote links and internal filename characters",()=>{
	for(const text of ["[x](a\u200bb.csv)","[x](\u200bhttps://example.com/a.csv)","[x](\u200b//host/a.csv)","~~~md\n[x](\u200ba.csv)\n~~~","\x60[x](\u200ba.csv)\x60"])
		assert.equal(repairFileLinks(text),text);
});

const {galleryIndex,runs,identity}=await import("../client/gallery-runs.ts");
test("disabling gallery preserves each image and caption in order",()=>{
 const parts=photoParts("![A](a.png)\n![B](b.png)\nCaption\n![C](c.png)",true);
 const layout=enabled=>runs(parts,enabled).map(p=>typeof p==="string"?p.trim():p.map(v=>v.path));
 assert.deepEqual(layout(false),[["a.png"],["b.png"],"Caption",["c.png"]]);
 assert.deepEqual(layout(true),[["a.png","b.png"],"Caption",["c.png"]]);
});
test("gallery groups adjacent web and local pictures, preserving captions and code",()=>{
 const a="![A](<F:/long path/a.png>)", b="![B](https://example.org/x?width=100)";
 for(const separator of [""," ","\n","\n\n"]){
  const result=runs(photoParts("Before\n"+a+separator+b+"\nAfter",true));
  assert.equal(result.length,3);
  assert.deepEqual(result[1].map(p=>p.label),["A","B"]);
 }
 assert.equal(photoParts("~~~js\n"+a+"\n~~~",true),undefined);
 assert.equal(photoParts("![image](//other/share.png)",true),undefined);
 assert.equal(runs(photoParts(a+"\nCaption\n"+b,true)).length,3);
});
test("separate image messages share a gallery only across uninterrupted output",()=>{
 const row=(i,text,turnId="a",type="assistant_message")=>({timestamp:new Date(i).toISOString(),turnId,item:{type,text,messageId:"id"+i}});
 const img=i=>"![image]("+i+".png)";
 const get=(index,i)=>index.get(identity(i,"id"+i,img(i)))?.map(p=>p.path);
 const index=galleryIndex([row(1,img(1)),row(2,"","a","tool_call"),row(3,img(3)),row(4,"caption"),row(5,img(5)),row(6,img(6),"b"),row(7,"new","b","user_message"),row(8,img(8),"b")]);
 assert.deepEqual(get(index,1),["1.png","3.png"]);
 assert.deepEqual(get(index,3),[]);
 for(const i of [5,6,8])assert.deepEqual(get(index,i),[i+".png"]);
 assert.equal(galleryIndex([row(1,img(1)),row(1,img(1))]).size,0);
});
test("live tool images survive replay time changes and unscoped tool rows",()=>{
 const row=i=>({timestamp:new Date(i).toISOString(),turnId:"a",item:{type:"assistant_message",messageId:"tool-image:call:"+i,text:"![image]("+i+".png)"}});
 const index=galleryIndex([row(1),{timestamp:new Date(2).toISOString(),item:{type:"tool_call"}},row(3)]);
 const live=i=>index.get(identity(i+123,row(i).item.messageId,row(i).item.text));
 assert.deepEqual(live(1).map(p=>p.path),["1.png","3.png"]);
 assert.deepEqual(live(3),[]);
 assert.notEqual(identity(1,"plain","x"),identity(2,"plain","x"));
});
test("one swipe stays within the neighbors without rebasing the last page",async()=>{
 const {galleryBound}=await import("../client/gallery-runs.ts");
 for(const [home,raw,x] of [[0,710,184],[1,510,368],[2,368,368],[2,-1,184],[1,-50,0],[0,0,0]])
  assert.equal(galleryBound(home,3,184,raw),x);
});
test("iPhone return leaves the selected photo opaque at a stable coordinate",async()=>{
 const {galleryLayout,restingSlide}=await import("../client/gallery-runs.ts");
 for(const w of [362,804]){
  const {interval,stride,sideScale}=galleryLayout(w);
  for(const selected of [0,1,2,1,0]){
   for(const index of [0,1,2]){
    const style=restingSlide(index,selected,interval,stride,sideScale);
    if(index===selected)assert.deepEqual(style,{opacity:1,scale:1,translateX:0});
    else assert.ok(style.opacity<=.36 && style.scale<1);
    assert.ok(Math.abs((index-selected)*interval+style.translateX-(index-selected)*stride)<1e-6);
   }
  }
 }
});
test("one release moves at most one slot and never bounces off the end",async()=>{
 const {galleryTarget}=await import("../client/gallery-runs.ts");
 for(const [home,count,travel,to] of [[0,2,800,1],[1,3,-800,0],[1,3,800,2],[1,3,24,1],[0,2,-800,0],[1,2,800,1]])
  assert.equal(galleryTarget(home,count,184,travel),to);
});
test("wide mobile photos leave a visible sliver of portrait and landscape neighbours",async()=>{
 const {galleryLayout,slideStride}=await import("../client/gallery-runs.ts");
 for(const width of [320,337,362,390,420,450,550,720,820,1024,1200]){
  const layout=galleryLayout(width);
  const {center,sideScale,height,interval,gap}=layout;
  if(width>=362&&width<=550)assert.ok(center>=.90*width);
  for(const ratio of [.45,.75,1,16/9]){
   const edge=slideStride(layout,height,ratio)-Math.min(center,height*ratio)*sideScale/2;
   assert.ok(Math.abs(edge-center/2-gap)<1e-6);
   assert.ok(width/2-edge>=12.99);
  }
  assert.ok(interval<=184 && Number.isInteger(interval));
 }
});
test("neighbor grows continuously without changing the gap or jumping at the midpoint",async()=>{
 const {galleryLayout}=await import("../client/gallery-runs.ts");
 for(const w of [184,239,240,290,337,390,740,1100]){
  const {height,center,peek,sideScale,gap,stride}=galleryLayout(w);
  assert.ok(height<=320 && center+2*peek<=w);
  if(w>=240)assert.ok(peek>=18 && gap===5 && sideScale<1);
  for(let i=0;i<=100;i++){
   const t=i/100, outgoing=1-t*(1-sideScale), incoming=sideScale+t*(1-sideScale);
   assert.ok(Math.abs(stride-center*(outgoing+incoming)/2-gap)<1e-6);
  }
 }
});

test("desktop previews expand wide photos but keep portraits at host height",async()=>{
 const {galleryGutter,desktopHeight,galleryLayout}=await import("../client/gallery-runs.ts");
 assert.equal(galleryGutter(390,354,320,.5),115);
 assert.equal(galleryGutter(390,354,320,16/9),18);
 assert.equal(galleryGutter(783,671,320,3/4),271.5);
 assert.equal(galleryGutter(783,671,377,16/9),(783-377*16/9)/2);
 assert.equal(galleryGutter(783,671,378,16/9),56);
 assert.equal(galleryGutter(783,671,320,0),56);
 const {center}=galleryLayout(783,true);
 assert.equal(center,735);
 assert.equal(galleryLayout(1000,true).center,952);
 assert.equal(galleryLayout(600,true).peek,24);
 assert.equal(desktopHeight(center,16/9),413);
 assert.equal(desktopHeight(783,1200/630,true),411);
 assert.equal(desktopHeight(783,3/4,true),320);
 assert.equal(desktopHeight(center,3/4),320);
 assert.equal(desktopHeight(center,4/3),520);
 assert.equal(desktopHeight(1000,4/3,true),600);
 assert.equal(galleryLayout(337).center,301);
});

test("mouse paging tracks displacement, cancels, limits flings and preserves clicks",async()=>{
 const {mousePaging}=await import("../client/mouse-paging.ts");
 const win=Object.assign(new EventTarget(),{matchMedia:()=>({matches:false})});
 const node=Object.assign(new EventTarget(),{ownerDocument:{defaultView:win},style:{scrollSnapType:"x mandatory"},
  scrollLeft:400,setPointerCapture(){},hasPointerCapture:()=>false});
 const off=mousePaging(node,400,4,x=>node.scrollLeft=x);
 function send(type,x,props={}){
  const event=Object.assign(new Event(type,{cancelable:true}),{pointerId:1,isPrimary:true,pointerType:"mouse",button:0,buttons:1,clientX:x,clientY:0,detail:1,...props});
  return (["pointermove","pointerup","pointercancel","blur"].includes(type)?win:node).dispatchEvent(event);
 }
 send("pointerdown",200);send("pointermove",130);
 assert.equal(node.scrollLeft,470);
 send("pointercancel",130);
 assert.equal(node.scrollLeft,400);
 assert.equal(node.style.scrollSnapType,"x mandatory");
 send("pointerdown",200);send("pointermove",-700);send("pointerup",-700);
 assert.equal(node.scrollLeft,800);
 assert.equal(send("click",0),false);
 send("pointerdown",100);send("pointermove",102);send("pointerup",102);
 assert.equal(send("click",102),true);
 send("pointerdown",100);send("pointermove",160);send("pointerup",160);
 assert.equal(node.scrollLeft,400);
 send("pointerdown",100,{pointerType:"touch"});send("pointermove",190);
 assert.equal(node.scrollLeft,400);
 off();
});

test("Shift wheel groups a burst, reverses immediately and leaves ordinary scrolling alone",async()=>{
 const {mousePaging}=await import("../client/mouse-paging.ts");
 const win=Object.assign(new EventTarget(),{matchMedia:()=>({matches:false})});
 const node=Object.assign(new EventTarget(),{ownerDocument:{defaultView:win},style:{},scrollLeft:0});
 const calls=[];
 const off=mousePaging(node,400,3,(x,animated)=>{calls.push([x,animated]);node.scrollLeft=x});
 function wheel(time,dx,dy,props={}){
  const event=Object.assign(new Event("wheel",{cancelable:true}),{shiftKey:true,deltaX:dx,deltaY:dy,...props});
  Object.defineProperty(event,"timeStamp",{value:time});
  return node.dispatchEvent(event);
 }
 assert.equal(wheel(0,0,120,{shiftKey:false}),true);
 assert.equal(wheel(5,0,120,{ctrlKey:true}),true);
 assert.equal(wheel(10,0,120),false);
 for(let time=20;time<=180;time+=20)wheel(time,120,0);
 wheel(200,0,-120);
 wheel(450,120,0);wheel(800,120,0);wheel(1200,120,0);
 assert.deepEqual(calls,[[400,true],[0,true],[400,true],[800,true]]);
 off();
 assert.equal(wheel(1500,0,-120),true);
});

test("an interrupted smooth scroll does not skip the next photo",async()=>{
 const {mousePaging}=await import("../client/mouse-paging.ts");
 const win=Object.assign(new EventTarget(),{matchMedia:()=>({matches:false})});
 const node=Object.assign(new EventTarget(),{ownerDocument:{defaultView:win},style:{},scrollLeft:0});
 const calls=[];
 const off=mousePaging(node,400,3,x=>calls.push(x));
 for(const time of [10,700]){
  const e=Object.assign(new Event("wheel",{cancelable:true}),{shiftKey:true,deltaX:0,deltaY:120});
  Object.defineProperty(e,"timeStamp",{value:time});
  node.dispatchEvent(e);
  node.scrollLeft=80;
  node.dispatchEvent(new Event("scrollend"));
 }
 off();
 assert.deepEqual(calls,[400,400]);
});
