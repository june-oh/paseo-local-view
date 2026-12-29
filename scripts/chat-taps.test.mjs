import "./ts.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { marked } from "marked";
const { bindChatLinks, hasLocalLink } = await import("../client/chat-taps.ts");
const url = "http://127.0.0.1:6420/open/project/tasks/T-1?q=yes#note";
const text = `[board](${url})`;
const target = markdown => markdown.match(/\]\((.*)\)/)[1];
const local = "http://localhost:3000/x";
for (const [name,md,count] of [
	["nested continuation",`- a\n  - b\n    ${local}`,1],
	["numbered continuation",`10. step\n\n    ${local}`,1],
	["nested fence","1. Run:\n    ```yaml\n    - url: "+local+"\n    ```",0],
	["fence after marker","- ```\n  "+local+"\n  ```\n\n"+local,1],
	["inline code across lines","`run\n"+local+"\nnow`",0],
	["single quotes",`'${local}'`,1],
	["reference title",`[x][r]\n\n[r]: ${local} "Title"`,1],
	["shortcut",`[r]\n\n[r]: ${local}`,1],
	["wrapped label",`[open\nhere](${local})`,1],
	["parentheses around emphasis",`(see **${local}**)`,1],
	["punctuation after parentheses",`(**${local}**)!`,1],
	["sentence punctuation",`${local}! ${local}?`,2],
	["indented continuation",`See\n    ${local}`,1],
	["indented code after paragraph",`See\n\n    ${local}`,0],
	["inline triple backticks","```cmd``` — "+local+"\n\n"+local,2],
	["linked image reference",`[![img](a.png)][1]\n\n[1]: ${local}`,1],
	...["***","___","* * *","- - -","Title\n=","Title\n--","a | b\n--- | ---\nx | y"].map(prefix=>
		[`code after ${JSON.stringify(prefix)}`,`${prefix}\n    ${local}`,0]),
	["unpaired trailing star",`**b** ${local}*`,1],
	["unpaired trailing underscore",`**b** ${local}_`,1],
	["parentheses inside emphasis",`**(see ${local})**`,1],
	["punctuation inside emphasis",`**${local}!**`,1],
]) test(`preserves rendered Markdown: ${name}`,()=>{
	const host=bindChatLinks({openURL:async()=>true},assert.fail);
	const output=host.markdown(md);
	const rendered=marked.parse(output);
	assert.equal(rendered.replace(/#lobi-host=[a-z0-9]+/g,""),marked.parse(md));
	assert.equal(rendered.split(`href="${local}#lobi-host=`).length-1,count);
	host.stop();
});
test("emphasis, list indentation and sentence punctuation leave destinations intact",async()=>{
	const log=[];
	const linking={openURL:async()=>assert.fail()};
	const host=bindChatLinks(linking,u=>log.push(u));
	for(const u of ["http://localhost:3000","http://localhost:3000/x"]){
		for(const md of [`**App: ${u}**`,`- a\n    - [x](${u})`,`- a\n\t- ${u}`,`${u}: готово`,`- a\n    - ${u}`]){
			const rendered=host.markdown(md);
			assert.ok(rendered.includes("lobi-host="),md);
			await linking.openURL(target(rendered));
			assert.equal(log.pop(),u,md);
		}
	}
});
test("reference links route; quoted code and image definitions stay untouched",()=>{
	const host=bindChatLinks({openURL:async()=>true},assert.fail);
	const def=`[1]: ${url}`;
	assert.ok(host.markdown(`[app][1]\n\n${def}`).includes("lobi-host="));
	for(const md of [`![app][1]\n\n${def}`,"> ```\n> "+url+"\n> ```","- item\n\n      "+url])
		assert.equal(host.markdown(md),md);
});
test("stock and chat handlers work in either registration order across reloads",async()=>{
	const {registerHooks}=await import("node:module");
	const linking=globalThis.testLinking={openURL:async()=>assert.fail()};
	const hook=registerHooks({resolve(s,c,next){return s==="react-native"?
		{url:'data:text/javascript,export const Platform={OS:"ios"}, Linking=globalThis.testLinking',shortCircuit:true}:next(s,c)}});
	try {
		const {catchTaps}=await import("../client/taps.ts");
		for(const first of [false,true]){
			const log=[];
			const stock=()=>catchTaps(u=>log.push(["stock",u]));
			const stop=first?stock():null;
			const reply=bindChatLinks(linking,u=>log.push(["source",u]));
			const done=stop??stock();
			const reload=stock();
			done();
			await linking.openURL(target(reply.markdown(text)));
			reply.stop();
			await linking.openURL(url);
			reload();
			assert.deepEqual(log,[["source",url],["stock",url]]);
		}
	} finally {hook.deregister();delete globalThis.testLinking;}
});

test("only the destination changes in formatted links", () => {
	const host = bindChatLinks({openURL:async()=>true},()=>{});
	const u = "http://localhost:3000/a(b)";
	for(const md of [`[x](${u} "Title")`,`[x](<${u}>)`,`[a [b]](${u})`,`[![i](i.png)](${u})`]){
		const result = host.markdown(md);
		assert.notEqual(result,md);
		assert.equal(result.replace(/#lobi-host=[a-z0-9]+/,""),md);
	}
});

test("code, images and reference definitions are not bare links", () => {
	const host = bindChatLinks({openURL:async()=>true},()=>{});
	for(const md of [`[x]: ${url}`,`    ${url}`,"``"+url+"``","````md\n```\n"+url+"\n````",`![x](<${url}> "img")`])
		assert.equal(host.markdown(md),md);
});

test("formatting never becomes part of the port or path", async () => {
	const linking = {openURL:async()=>assert.fail()};
	const log = [];
	const host = bindChatLinks(linking,u=>log.push(u));
	for (const u of ["http://localhost:3000","http://localhost:3000/a","http://localhost:3000/a_"]) {
		for(const mark of ["**","_","~~","|",""]){
			const md = mark+u+mark;
			assert.ok(hasLocalLink(md),md);
			const tagged = host.markdown(md);
			assert.ok(tagged.startsWith(`${mark}[${u}](`) && tagged.endsWith(`)${mark}`),tagged);
			await linking.openURL(target(tagged));
			assert.equal(log.pop(),u);
		}
	}
});

test("two workspaces can display the same link", async () => {
	const calls = [];
	const original = async u => calls.push(["stock",u]);
	const linking = {openURL:original};
	const replies = ["a","b"].map(id=>bindChatLinks(linking,u=>calls.push([id,u])));
	for(const i of [1,0]) await linking.openURL(target(replies[i].markdown(text)));
	assert.deepEqual(calls,[["b",url],["a",url]]);
	for(const reply of replies) reply.stop();
	assert.equal(linking.openURL,original);
});

for (const order of [["mac","pc"],["pc","mac"]]) {
	test(`Markdown opens from its host without a touch event, ${order[1]} loaded last`, async () => {
		const log = [];
		const linking = { openURL: async u => log.push(["default",u]) };
		const hosts = new Map(order.map(id => [id, bindChatLinks(linking, u => log.push([id,u]))]));
		for (const id of ["pc","mac","pc"]) {
			await linking.openURL(target(hosts.get(id).markdown(text)));
			assert.deepEqual(log.pop(), [id,url]);
		}
		await linking.openURL(url);
		assert.deepEqual(log.pop(), ["default",url]);
	});
}

test("a legacy opener still handles unmarked links; cleanup releases the source host", async () => {
	const log = [];
	const fallback = async u => log.push(["legacy",u]);
	const linking = {openURL:fallback};
	const mac = bindChatLinks(linking,u=>log.push(["mac",u]));
	const marked = target(mac.markdown(text));
	await linking.openURL(marked);
	assert.deepEqual(log.pop(),["mac",url]);
	mac.stop();
	assert.equal(linking.openURL,fallback);
});

test("an inherited gallery opener receives clean fragments after a reply unmounts",async()=>{
	const stock=Symbol.for("june-oh.local-view.taps"), log=[];
	const linking={openURL:async()=>assert.fail(),[stock]:[u=>log.push(u)]};
	const original=linking.openURL;
	const reply=bindChatLinks(linking,assert.fail);
	const tagged=target(reply.markdown(text));
	reply.stop();
	await linking.openURL(tagged);
	for(const suffix of ["?q=1&lobi-host=test","#lobi-host=test"])
		await linking.openURL(local+suffix);
	assert.deepEqual(log,[url,local+"?q=1&lobi-host=test",local+"#lobi-host=test"]);
	linking[stock].pop();
	const last=bindChatLinks(linking,assert.fail);
	last.stop();
	assert.equal(linking.openURL,original);
	assert.ok(linking[stock]);
});

test("external links, code, images and custom blocks stay intact", () => {
	const host = bindChatLinks({openURL:async()=>true},()=>{});
	for (const md of ["[x](http://localhost.example.com)", "`"+text+"`", "```ui\n"+text+"\n```", "!"+text])
		assert.equal(host.markdown(md),md);
	assert.notEqual(host.markdown("[test](http://localhost:6420/)"),"[test](http://localhost:6420/)");
});

test("bare localhost URLs keep their visible label and punctuation", () => {
	const host = bindChatLinks({openURL:async()=>true},()=>{});
	assert.ok(host.markdown(`See ${url}.`).startsWith(`See [${url}](`));
	assert.ok(host.markdown(`See ${url}.`).endsWith(")."));
});
