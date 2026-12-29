import "./ts.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
const {linksFor, modes, openLink} = await import("../client/link-routing.ts");
const url = "http://localhost:6420/?q=test#note";

test("each host has an independent device choice, defaulting to stock behavior", () => {
	const links = linksFor("srv_Mac-1");
	assert.equal(links.id,linksFor("srv_Mac-1").id);
	assert.notEqual(links.id,linksFor("srv_mac-1").id);
	assert.notEqual(links.id,linksFor("srv_PC").id);
	assert.equal(links.version,1);
	assert.equal(links.scope,"device");
	assert.deepEqual(modes,["default","screen","tab"]);
	assert.deepEqual(links.schema.parse({}),{mode:"default"});
	assert.equal(links.schema.safeParse({mode:"bad"}).success,false);
});
test("bare authority shares a tab with the root; query and fragment distinguish pages", () => {
	const paths = new Set();
	for(const suffix of ["","/","/?a","/#a"]) openLink("tab","http://localhost:3000"+suffix,assert.fail,p=>paths.add(p.params.path));
	assert.equal(paths.size,3);
});
test("default and external links retain platform behavior",()=>{
	assert.equal(openLink("default",url,assert.fail,assert.fail),false);
	for(const u of ["https://localhost@example.org","https://localhost.example.org","file:///x"])
		assert.equal(openLink("tab",u,assert.fail,assert.fail),false);
});
test("screen and unavailable tabs use the source screen",()=>{
	const calls=[];
	for(const mode of ["screen","tab"]) openLink(mode,url,u=>calls.push(u));
	openLink("tab",url,u=>calls.push(u),()=>{throw Error("missing workspace")});
	assert.deepEqual(calls,[url,url,url]);
});
test("tab reveal uses the same page identity including query and fragment",()=>{
	const tabs=[];
	for(let i=0;i<2;i++) assert.ok(openLink("tab",url,assert.fail,target=>tabs.push(target)));
	assert.deepEqual(tabs[0],{panelId:"local-view/page",params:{path:url}});
	assert.deepEqual(tabs[1],tabs[0]);
});
