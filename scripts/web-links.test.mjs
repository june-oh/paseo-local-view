import "./ts.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
const hook=registerHooks({resolve(s,c,next){return s==="react-native"?
	{url:'data:text/javascript,export const Platform={OS:"web"}',shortCircuit:true}:next(s,c)}});
const {listenForLinks,webCandidate}=await import("../client/web.ts");
hook.deregister();
test("web candidates do not need mobile formatting",()=>{
	assert.ok(webCandidate("- a\n    - **App: http://localhost:3000**"));
	assert.ok(!webCandidate("```ui\nhttp://localhost:3000\n```"));
	assert.ok(!webCandidate("https://localhost.example.org"));
});
test("capture only ordinary clicks on loopback anchors and release the listener",()=>{
	let click;
	const calls=[];
	const stop=listenForLinks({addEventListener(_,fn){click=fn},removeEventListener(_,fn){assert.equal(click,fn);click=null}},u=>{calls.push(u);return true});
	const local="http://localhost:3000";
	function fire(url,extra={}) {
		let prevented=false;
		click({button:0,target:{closest:()=>({getAttribute:()=>url})},preventDefault(){prevented=true},stopPropagation(){},...extra});
		return prevented;
	}
	for(const extra of [{metaKey:true},{ctrlKey:true},{altKey:true},{shiftKey:true},{button:1}]) assert.ok(!fire(local,extra));
	assert.ok(!fire("https://example.org"));
	assert.ok(fire(local));
	assert.deepEqual(calls,[local]);
	stop();
	assert.equal(click,null);
});
