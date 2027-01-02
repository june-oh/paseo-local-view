import "./ts.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Script } from "node:vm";
const { inspectMovie, moviePart, closeMovie, readOriginal } = await import("../server/movie.ts");
const { player } = await import("../server/player.ts");

test("use one video element with native controls and no custom transport UI", () => {
	const page = player(30, true, 42_000_000);
	new Script(page.split("<script>")[1].split("</script>")[0]);
	assert.match(page,/<video controls autoplay muted playsinline/);
	assert.doesNotMatch(page,/<button|<canvas|<footer|https?:\/\//);
	assert.match(page,/ManagedMediaSource/);
	assert.match(page,/appendBuffer/);
	assert.match(page,/sb.remove/);
});
test("WebKit attaches directly and still supports the native MP4 fallback", () => {
	const code=player(10,true,1000);
	const testAttach=new Script(code.slice(code.indexOf("function attach("),code.indexOf("const tick="))+";attach");
	for (const accepts of [true,false]) {
		const ms={},v={play:async()=>{},setAttribute(){},removeAttribute(){}};
		let assigned=null;
		Object.defineProperty(v,"srcObject",{get:()=>assigned,set:obj=>{if(!accepts)throw Error("Unsupported");assigned=obj}});
		const context={window:{ManagedMediaSource:class{}},ms,v,playing:true,muted:true,url:null,watchdog:null,objectMode:false,
			setTimeout(){},clearTimeout(){},URL:{createObjectURL:()=>"blob:local",revokeObjectURL(){}}};
		const attach=testAttach.runInNewContext(context);
		attach(ms);
		assert.equal(context.objectMode,accepts);
		assert.equal(assigned,accepts?ms:null);
		assert.equal(v.src,accepts?undefined:"blob:local");
		attach({});
		assert.equal(assigned,null);
		assert.equal(v.src,"blob:local");
	}
});
test("append complete MP4 units even across header and payload splits", () => {
	const code = player(1,false,100);
	const make = new Script(code.slice(code.indexOf("function fragments"),code.indexOf("function attach"))+";fragments").runInNewContext();
	const atom = name => Buffer.concat([Buffer.from([0,0,0,11]),Buffer.from(name+"abc")]);
	const init = Buffer.concat([atom("ftyp"),atom("moov")]);
	const media = Buffer.concat([atom("moof"),atom("mdat")]);
	const all = Buffer.concat([init,media,media,atom("mfra")]);
	for(let i=0;i<=all.length;i++){
		const split=make();
		const parts=[...split(all.subarray(0,i),false),...split(all.subarray(i),true)];
		assert.deepEqual(parts.map(b=>Buffer.from(b)),[init,media,media]);
	}
	assert.throws(()=>make()(media.subarray(0,-1),true),/decode/);
});
test("reject non-video paths, network paths and invalid seeks", async () => {
	for (const path of ["x.html","movie.mp4.txt","//host/private.mov","\\\\host\\movie.mp4"])
		await assert.rejects(inspectMovie(path),/local video/);
	for (const t of [-1,12,Infinity]) await assert.rejects(moviePart({duration:12},"a",0,t),/Outside/);
	await assert.rejects(moviePart({duration:12},"a",1,0),/expired/);
});
const available = ["ffmpeg","ffprobe"].every(cmd=>spawnSync(cmd,["-version"]).status===0);
for (const extension of ["mp4","mov","webm","m4v"]) test("stream and seek a local ." + extension, {skip:!available}, async t => {
	const dir = mkdtempSync(join(tmpdir(),"lobi movie "));
	t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:5}));
	const name = join(dir,"sample video."+extension);
	execFileSync("ffmpeg",["-nostdin","-v","error","-f","lavfi","-i","testsrc2=size=160x120:rate=10","-f","lavfi","-i","anullsrc","-t","5.1","-c:v",extension==="webm"?"libvpx":"libx264","-c:a",extension==="webm"?"libopus":"aac",name]);
	const movie = await inspectMovie(realpathSync(name));
	assert.ok(movie.audio && movie.duration>5);
	t.after(()=>closeMovie(movie));
	assert.equal(movie.copy,extension!=="webm");
	if(extension==="mp4"||extension==="m4v"){
		const part=await readOriginal(movie,0);
		assert.equal(part.eof,true);
		assert.deepEqual(Buffer.from(part.text,"base64"),readFileSync(name));
		await assert.rejects(readOriginal(movie,1),/Outside/);
	}else await assert.rejects(readOriginal(movie,0),/Outside/);
	const chunks=[];
	let ended=false;
	for(let index=0; !ended;index+=3){
		const [first,third,second]=await Promise.all([0,2,1].map(offset=>moviePart(movie,"stream",index+offset,0)));
		for(const {text,eof} of [first,second,third]){
			if(ended)assert.equal(text,"");
			assert.ok(text.length<=800000);
			chunks.push(Buffer.from(text,"base64"));
			ended=eof;
		}
	}
	const data=Buffer.concat(chunks);
	assert.equal(data.toString("ascii",4,8),"ftyp");
	assert.ok(data.includes("moof"));
	assert.equal(movie.pipe,undefined);
	execFileSync("ffmpeg",["-v","error","-i","pipe:0","-f","null","-"],{input:data});
	if (movie.copy) {
		const hash = ["-map","0:v:0","-c","copy","-f","hash","-"];
		assert.equal(execFileSync("ffmpeg",["-v","error","-i","pipe:0",...hash],{input:data}).toString(),
			execFileSync("ffmpeg",["-v","error","-i",name,...hash]).toString());
	}
	await moviePart(movie,"seek",0,3);
	await closeMovie(movie);
	appendFileSync(name,"changed");
	if(movie.original) await assert.rejects(readOriginal(movie,0),/changed/);
	await assert.rejects(moviePart(movie,"changed",0,0),/changed/);
});

test("finished video cues the first frame once and preserves manual playback",()=>{
 const code=player(60,true,50000000);
 const prepare=new Script(code.slice(code.indexOf("function prepareReplay("),code.indexOf("v.addEventListener('ended',prepareReplay)"))+";prepareReplay");
 for(const cached of [true,false]){
  const starts=[];
  const v={ended:true,currentTime:60,muted:false,pause(){this.paused=true}};
  const ctx={v,clearTimeout(){},recovery:0,fullFile:false,sb:{},soundOnly:false,position:60,priming:false,ahead:()=>cached?2:0,run:t=>starts.push(t)};
  prepare.runInNewContext(ctx)();
  assert.equal(v.currentTime,0);
  assert.equal(v.muted,false);
  assert.equal(v.paused,true);
  assert.deepEqual(starts,cached?[]:[0]);
  assert.equal(ctx.priming,!cached);
 }
});

test("short clips do not restore stale positions and small stalled streams recover once",()=>{
 const code=player(6,false,6000000,true);
 const point=new Script(code.slice(code.indexOf("function resumePoint"),code.indexOf("function begin(data)"))+";resumePoint");
 assert.equal(point.runInNewContext({duration:6,soundOnly:false})(3),0);
 assert.equal(point.runInNewContext({duration:60,soundOnly:false})(17),17);
 const check=new Script(code.slice(code.indexOf("let recovery=0"),code.indexOf("let priming=false"))+";checkPlayback");
 const jobs=[],errors=[],v={currentTime:0};
 const context={v,soundOnly:false,original:true,size:6000000,document:{},ready:false,fullFile:false,
  setTimeout(fn){jobs.push(fn);return 1},fallback(e){errors.push(e);context.fullFile=true}};
 const probe=check.runInNewContext(context);
 probe(true);probe(true);
 assert.equal(jobs.length,1);
 context.ready=true;jobs.shift()();
 probe(false);v.currentTime=1;jobs.shift()();
 assert.equal(errors.length,0);
 probe(false);jobs.shift()();probe(false);
 assert.deepEqual(errors,["timeout"]);
 assert.equal(jobs.length,0);
});

test("restored sound and pause survive a source that is still attaching",()=>{
 const code=player(60,true,50000000);
 const at=code.indexOf("if(m.op==='restoreView')");
 const restore=new Script("(function(m){"+code.slice(at,code.indexOf("const fn=calls.get(m.id)",at))+"})");
 for(const [state,loaded] of [[{muted:false,playing:false,time:9},0],[{muted:false,playing:true,time:9},2]]){
  let plays=0;
  const v={readyState:loaded,muted:true,pause(){},play(){plays++;return Promise.resolve()}};
  const ctx={v,started:true,playing:!state.playing,muted:true,position:0};
  restore.runInNewContext(ctx)({op:"restoreView",data:state});
  assert.equal(ctx.playing,state.playing);
  assert.equal(ctx.muted,false);
  assert.equal(v.muted,false);
  assert.equal(plays,loaded?1:0);
  assert.equal(loaded?v.currentTime:ctx.position,9);
 }
});
