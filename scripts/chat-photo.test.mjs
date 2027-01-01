import "./ts.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
const { chatPreview } = await import("../client/chat-photo.ts");

const chat = {id:"chat",panelId:"paseo/agent",params:{agentId:"a"},paneId:"main"};
const prev = {tabs:[chat],panes:[{id:"main",activeTabId:"chat"}],focusedPaneId:"main",focusedTabId:"chat",explorer:{visible:false}};
const file = {id:"new",panelId:"paseo/file",paneId:null,modified:false,params:{path:"pics/A.JPG"}};
const opened = (changes={}) => ({...prev,focusedTabId:"new",tabs:[chat,{...file,...changes}]});

test("fresh mobile image sheet over the matching chat",()=>{
	for(const path of ["pics/A.JPG","F:/작업/해안.png","/tmp/photo.heic"])
		assert.deepEqual(chatPreview(prev,opened({params:{path}}),"a"),{id:"new",path,kind:"photo"});
});
test("leave existing tabs, Explorer, other chats and modified sheets alone",()=>{
	const next = opened();
	for(const before of [{...prev,tabs:next.tabs},{...prev,explorer:{visible:true}},next])
		assert.equal(chatPreview(before,next,"a"),undefined);
	assert.equal(chatPreview(prev,next,"b"),undefined);
	assert.equal(chatPreview(prev,{...next,explorer:{visible:true}},"a"),undefined);
	for(const change of [{paneId:"main"},{panelId:"another/file"},{modified:true}])
		assert.equal(chatPreview(prev,opened(change),"a"),undefined);
});
test("leave line jumps, remote URLs and other documents alone",()=>{
	for(const params of [{path:"x.png",lineStart:1},{path:"report.pdf"},{path:"https://example.org/i.png"},{path:"//host/i.png"},{}])
		assert.equal(chatPreview(prev,opened({params}),"a"),undefined);
});

test("local chat HTML opens the Lobi page, including the CONPLUS link",()=>{
	for(const path of ["F:/workspace/sample-app/dist/preview.html","dist/test.HTM","/tmp/demo.xhtml"]){
		const next=opened({params:{path}});
		assert.deepEqual(chatPreview(prev,next,"a"),{id:"new",path,kind:"html"});
		assert.equal(chatPreview(prev,next,"other"),undefined);
		assert.equal(chatPreview({...prev,explorer:{visible:true}},next,"a"),undefined);
	}
	for(const params of [{path:"test.html",lineStart:13},{path:"https://example.org/test.html"},{path:"//host/test.html"}])
		assert.equal(chatPreview(prev,opened({params}),"a"),undefined);
});

test("a native video may return only to the original chat on the same pane",async()=>{
 const {videoOrigin,canOverlayVideo}=await import("../client/chat-photo.ts");
 const path="F:/demo/movie.mp4";
 const wide={...opened({params:{path},paneId:"main"}),panes:[{id:"main",activeTabId:"new"}]};
 const origin=videoOrigin(prev,wide,"a");
 assert.deepEqual(origin,{id:"new",chat:"chat",agentId:"a",path});
 assert.equal(canOverlayVideo(wide,origin),true);
 assert.equal(canOverlayVideo(opened({params:{path}}),origin),true);
 for(const state of [
  {...wide,focusedTabId:"chat"}, {...wide,explorer:{visible:true}},
  {...wide,tabs:[wide.tabs[1]]}, {...wide,tabs:[{...chat,params:{agentId:"b"}},wide.tabs[1]]},
  ...[{modified:true},{params:{path,lineStart:1}},{params:{path:"other.mp4"}},{paneId:"split"}].map(change=>({...wide,tabs:[chat,{...wide.tabs[1],...change}]}))
 ])assert.ok(!canOverlayVideo(state,origin));
 assert.equal(videoOrigin(prev,wide,"b"),undefined);
 assert.equal(videoOrigin({...prev,tabs:wide.tabs},wide,"a"),undefined);
 assert.equal(videoOrigin({...prev,explorer:{visible:true}},wide,"a"),undefined);
 for(const path of ["https://host/x.mp4","//host/x.mp4","x.pdf","x.mp3"])
  assert.equal(videoOrigin(prev,opened({params:{path}}),"a"),undefined);
});

test("after copying, focus only the visible chat, never another composer or hidden workspace",async()=>{
 const {focusVisibleChat}=await import("../client/photo-focus.ts");
 const calls=[];
 const a={context:"agent",focus:async()=>calls.push("a")};
 const b={context:"agent",focus:async()=>calls.push("b")};
 const client={composers:selector=>[selector.focused||selector.agentId==="a"?a:b]};
 const layout={get:()=>prev};
 const source={agentId:"a",chat:"chat"};
 await focusVisibleChat(client,layout,source);
 assert.deepEqual(calls,["a"]);
 for(const state of [opened(),{...prev,explorer:{visible:true}},{...prev,focusedPaneId:"other"},
  {...prev,tabs:[{...chat,params:{agentId:"b"}}]},{...prev,panes:[{id:"main",activeTabId:"other"}]}]){
  await focusVisibleChat(client,{get:()=>state},source);
 }
 await focusVisibleChat({composers:s=>s.focused?[b]:[a]},layout,source);
 await focusVisibleChat(client,layout,{...source,chat:"old-tab"});
 await focusVisibleChat({},layout,source);
 assert.deepEqual(calls,["a"]);
});

test("iOS focus retry after dismissal stops when the active agent changes",async t=>{
 const {afterPhotoDismiss}=await import("../client/photo-focus.ts");
 const frames=[],calls=[];
 const original=globalThis.requestAnimationFrame;
 t.after(()=>{if(original)globalThis.requestAnimationFrame=original;else delete globalThis.requestAnimationFrame});
 globalThis.requestAnimationFrame=fn=>frames.push(fn);
 const a={context:"agent",focus:async()=>{calls.push("a");throw Error("native input not ready")}};
 const b={context:"agent",focus:async()=>calls.push("b")};
 let active=a;
 const client={composers:s=>[s.focused?active:a]};
 const run=async()=>{frames.shift()();await Promise.resolve()};
 const dismiss=()=>afterPhotoDismiss(client,{get:()=>prev},{agentId:"a",chat:"chat"});
 dismiss();
 assert.equal(calls.length,0);
 await run();
 active=b;
 await run();
 assert.deepEqual(calls,["a"]);
 active=a;
 dismiss();
 await run();await run();
 assert.deepEqual(calls,["a","a","a"]);
 assert.equal(frames.length,0);
});
