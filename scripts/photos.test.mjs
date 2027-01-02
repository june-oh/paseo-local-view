import "./ts.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, realpath, rm, rename } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
const { album } = await import("../server/photos.ts");
const { gallery } = await import("../server/gallery.ts");

test("album: numeric order, immediate visible image files only", async t => {
 const dir = await realpath(await mkdtemp(join(tmpdir(),"lobi-album-")));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 await mkdir(join(dir,"folder.png"));
 for (const file of ["10.jpg","2.PNG","1.webp",".hide.jpg","test.js","note.txt"]) await writeFile(join(dir,file),file);
 const session = {id:"test"};
 const a = await album(session,join(dir,"2.PNG"));
 assert.deepEqual(a.names, ["1.webp","2.PNG","10.jpg"]);
 assert.equal(a.index,1);
 assert.equal(session.assets.size,3);
 const load=session.assets.get(a.prefix+1);
 assert.equal((await load()).type,"image/png");
 assert.equal((await load()).data.toString(),"2.PNG");
 await assert.rejects(album(session,join(dir,".hide.jpg")));
 await rename(join(dir,"2.PNG"),join(dir,"old.png"));
 await mkdir(join(dir,"2.PNG"));
 await assert.rejects(load());
});
test("photo names cannot break out of the gallery script",()=>{
 const html=gallery({names:["</script><script>alert(1)</script>.jpg"],index:0,prefix:"abc"});
 assert.equal(html.split("</script>").length,2);
 new Function(html.split("<script>")[1].split("</script>")[0]);
});
test("chat album includes only the selected pictures in message order", async t=>{
 const {selectedAlbum}=await import("../server/photos.ts");
 const dir=await realpath(await mkdtemp(join(tmpdir(),"lobi-chat-")));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 for(const name of ["z.png","a.png","other.png"])await writeFile(join(dir,name),name);
 const session={id:"demo"};
 const selection=selectedAlbum(session,["z.png","a.png"].map(name=>join(dir,name)),1);
 assert.deepEqual(selection.names,["z.png","a.png"]);
 assert.equal(selection.index,1);
 assert.equal(session.assets.size,2);
 assert.equal((await session.assets.get(selection.prefix+0)()).data.toString(),"z.png");
 assert.throws(()=>selectedAlbum(session,[join(dir,".hidden.jpg")],0));
 assert.throws(()=>selectedAlbum(session,[join(dir,"file.txt")],0));
});

test("one picture has no paging controls, a group keeps them",()=>{
 const render=names=>gallery({names,index:0,prefix:"abc"});
 assert.match(render(["one.png"]),/<footer hidden>/);
 assert.match(render(["one.png","two.png"]),/<footer>/);
});

test("native gallery preserves GIF animation bytes and rejects a fake GIF",async t=>{
 const {galleryStill}=await import("../server/photos.ts");
 const dir=await realpath(await mkdtemp(join(tmpdir(),"lobi-gif-")));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const frame="21f904000a0000002c0000000001000100000202";
 const data=Buffer.from("47494638396101000100800000000000ffffff"+frame+"440100"+frame+"4c01003b","hex");
 const file=join(dir,"animated.GIF");
 await writeFile(file,data);
 assert.deepEqual(await galleryStill(file),{mime:"image/gif",data});
 await writeFile(file,Buffer.from("not a GIF"));
 await assert.rejects(galleryStill(file));
});

test("native gallery reads an intact local PNG and rejects disguised or hidden files",async t=>{
 const {galleryStill}=await import("../server/photos.ts");
 const dir=await realpath(await mkdtemp(join(tmpdir(),"lobi-still-")));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const bytes=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL3WQAAAABJRU5ErkJggg==","base64");
 for(const name of ["x.PNG",".x.png","x.jpg","x.html"])await writeFile(join(dir,name),bytes);
 assert.deepEqual(await galleryStill(join(dir,"x.PNG")),{mime:"image/png",data:bytes});
 for(const name of [".x.png","x.jpg","x.html"])await assert.rejects(galleryStill(join(dir,name)));
 await assert.rejects(galleryStill("x.PNG"));
});

test("gallery copy uses the current image and only retries a denied write on a fresh tap", async()=>{
 const html=gallery({names:["left.png","right.png"],index:1,prefix:"abc"});
 const code=html.slice(html.indexOf("async function copyPhoto()"),html.indexOf("copy.onclick="));
 const img={},cache=new Map([[0,{ok:true,img:{}}],[1,{ok:true,img}]]);
 let busy=false,writes=0,copies=0;
 const copy={hasAttribute:()=>busy,setAttribute(){busy=true},removeAttribute(){busy=false}};
 const navigator={clipboard:{async write(){writes++;throw Error("denied")}}};
 const run=new Function("copy","cache","navigator","pngBlob","copySelection",`
  let current=1,closing=false,selectionOnly=false,ko=false,ios=false,nativeCopy=false,lastCopy=-Infinity;const performance={now:()=>lastCopy===-Infinity?0:lastCopy+300};
  const document={},ClipboardItem=class {},FileReader=class {readAsDataURL(){this.onload()}};
  const notifyCopy=()=>{};
  ${code}
  return copyPhoto;
 `)(copy,cache,navigator,source=>{assert.equal(source,img);return Promise.resolve(new Blob())},
  source=>{assert.equal(source,img);copies++;return true});
 await run();
 assert.equal(writes,1);
 assert.equal(copies,0);
 assert.equal(busy,false);
 await run();
 assert.equal(copies,1);
 cache.get(1).ok=false;
 await run();
 assert.equal(copies,1);
});

test("iOS copy requires an image on the pasteboard after the write",async()=>{
 const {writePhoto}=await import("../client/photo-clipboard.ts");
 const calls=[];
 const data="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL3WQAAAABJRU5ErkJggg==";
 const raster={data,width:1,height:1};
 const api={async setImageAsync(data){calls.push(data)},async hasImageAsync(){calls.push("confirm");return true},
  async getImageAsync(opts){calls.push(opts.format);return {data:"data:image/png;base64,"+data,size:{width:1,height:1}}}};

 assert.equal(await writePhoto(api,raster),true);
 assert.deepEqual(calls,[data,"confirm","png"]);
 assert.equal(await writePhoto({...api,getImageAsync:async()=>null},raster),false);
 assert.equal(await writePhoto(api,{...raster,width:2}),false);
 assert.equal(await writePhoto({...api,getImageAsync:async()=>({data:"\n",size:{width:1,height:1}})},raster),false);
 await assert.rejects(writePhoto({...api,hasImageAsync:async()=>false},raster));
 await assert.rejects(writePhoto({...api,setImageAsync:async()=>{throw Error("denied")}},raster));
 await assert.rejects(writePhoto(undefined,raster));
 await assert.rejects(writePhoto(api,"<img src=...>"));
});

test("gallery arrows accept host and frame keys once per press",()=>{
 const html=gallery({names:["a.png","b.png","c.png"],index:0,prefix:"abc"});
 const start=html.indexOf("let lastArrow=null;");
 const code=html.slice(start,html.indexOf("window.addEventListener('message'",start));
 const keys=new Function(`
  const names=[1,2,3],pointers=new Map(),window={},ready=true;
  let current=0,now=0;
  const performance={now:()=>now},show=i=>{current=i};
  ${code}
  return {host:d=>photoArrow(d,'host'),frame:(key,extra={})=>window.onkeydown({key,isTrusted:true,preventDefault(){},...extra}),index:()=>current,tick:()=>now+=150,pointers};
 `)();
 keys.host(1);keys.frame("ArrowRight");
 assert.equal(keys.index(),1);
 keys.host(1);keys.host(1);keys.host(2);
 assert.equal(keys.index(),2);
 keys.tick();keys.frame("ArrowLeft");keys.host(-1);
 assert.equal(keys.index(),1);
 for(const flag of ["repeat","isComposing","shiftKey","metaKey","altKey","ctrlKey","defaultPrevented"])keys.frame("ArrowLeft",{[flag]:true});
 keys.pointers.set(1,{});keys.host(-1);keys.pointers.clear();
 assert.equal(keys.index(),1);
 keys.frame("ArrowLeft");keys.frame("ArrowLeft");
 assert.equal(keys.index(),0);
});

test("gallery reuses the request ID on a lost chunk, stops on delivery and never repeats copy",async()=>{
 const html=gallery({names:["one.jpg"],index:0,prefix:"abc"});
 const code=html.slice(html.indexOf("function request(op,data,live)"),html.indexOf("async function fetchPhoto"));
 const timers=new Map(),sent=[],pending=new Map();
 const {request,loadPixels}=new Function("pending","send","setTimeout","clearTimeout",`
  let seq=0,uid="x",closing=false;
  ${code}
  return {request,loadPixels};
 `)(pending,(op,data,id)=>sent.push([op,id]),(fn,ms)=>{timers.set(ms,fn);return ms},ms=>timers.delete(ms));
 const job=request("more",{more:"cursor"},()=>true);
 timers.get(1300)();
 assert.deepEqual(sent,[["more","x-1"],["more","x-1"]]);
 pending.get("x-1")({data:"piece"});
 assert.equal(await job,"piece");
 assert.equal(timers.size,0);
 assert.equal(pending.size,0);
 assert.deepEqual(sent.at(-1),["photoAck","x-1"]);
 const copy=request("copyPhoto",{});
 assert.deepEqual([...timers.keys()],[30000]);
 pending.get("x-2")({data:true});await copy;
 const cancelled=request("fetch",{},()=>false);
 timers.get(1300)();
 await assert.rejects(cancelled,/cancelled/);
 assert.equal(sent.filter(([op])=>op==="fetch").length,1);
 const img={complete:true,naturalWidth:300};
 const drawn=loadPixels(img,"data:image/png;base64,fixture");
 timers.get(150)();
 await drawn;
 assert.equal(img.onload,null);
 assert.equal(timers.size,0);
});

test("the selected small original rides with the gallery and large files stay lazy",async t=>{
 const {firstPhoto,selectedAlbum}=await import("../server/photos.ts");
 const dir=await realpath(await mkdtemp(join(tmpdir(),"lobi-first-")));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const files=["large.png","selected.jpg"].map(n=>join(dir,n));
 await writeFile(files[0],Buffer.alloc(524289));
 await writeFile(files[1],Buffer.from([1,2,3]));
 const session={id:"qa"};
 const group=selectedAlbum(session,files,1);
 const data=await firstPhoto(session,files[1],group.prefix+1);
 assert.equal(data,"data:image/jpeg;base64,AQID");
 assert.ok(gallery(group,data).includes(data));
 assert.equal(await firstPhoto(session,files[0],group.prefix+0),undefined);
 assert.equal(await firstPhoto(session,files[1],group.prefix+2),undefined);
});
test("gallery uses oriented dimensions before the first render",async()=>{
 const {previewRatio}=await import("../server/photos.ts");
 const {fitPreview}=await import("../client/gallery-runs.ts");
 const cases=[
  ["89504e470d0a1a0a0000000d494844520000078000000438",16/9],
  ["4749463839610003b001",16/9],
  ["ffd8ffe100224578696600004d4d002a00000008000101120003000000010006000000000000ffc000110801900320",.5],
  ["52494646ee0d00005745425056503820e20d00007085009d012ae8039001",2.5],
 ];
 for(const [header,expected] of cases){
  const ratio=previewRatio(Buffer.from(header,"hex"));
  assert.equal(ratio,expected);
  for(const w of [236,514,236]){
   const size=fitPreview(w,320,ratio);
   assert.ok(size.width<=w&&size.height<=320);
   assert.ok(Math.abs(size.width/size.height-ratio)<1e-6);
  }
 }
 assert.throws(()=>previewRatio(Buffer.alloc(24)));
});
test("gallery shares pending reads and preserves dimensions across remounts",async()=>{
 const {previewCache}=await import("../client/preview-cache.ts");
 let reads=0,offline=false;
 const cache=previewCache(async i=>{
  if(offline)throw Error("offline");
  reads++;
  return {uri:i,ratio:Number(i)};
 },6);
 const get=cache.get;
 await Promise.all([get("1"),get("1")]);
 for(const id of "123456543212345654321")assert.equal((await get(id)).ratio,Number(id));
 assert.equal(reads,6);
 await get("7");
 assert.equal(cache.peek("6"),undefined);
 const fresh=await get("6");
 assert.equal(reads,8);
 cache.drop("6",{...fresh});
 assert.equal(cache.peek("6"),fresh);
 cache.drop("6",fresh);
 offline=true;
 await assert.rejects(get("6"));
 offline=false;
 assert.equal((await get("6")).ratio,6);
});
test("every waiting preview rejects invalid dimensions and a retry still works",async()=>{
 const {previewCache}=await import("../client/preview-cache.ts");
 let ratio=0,reads=0;
 const cache=previewCache(async()=>{reads++;return {ratio,uri:"x"}});
 const both=()=>Promise.allSettled([cache.get("a"),cache.get("a")]);
 for(const bad of [0,NaN,Infinity,-1]){
  ratio=bad;
  assert.deepEqual((await both()).map(r=>r.status),["rejected","rejected"]);
  assert.equal(cache.peek("a"),undefined);
 }
 assert.equal(reads,4);
 ratio=2;
 assert.deepEqual((await both()).map(r=>r.value?.ratio),[2,2]);
 assert.equal(reads,5);
 assert.equal(cache.peek("a").ratio,2);
});
