import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const code = buildSync({entryPoints:["client/chat-links.tsx"], bundle:true, packages:"external",
	platform:"node", format:"cjs", jsx:"automatic", write:false}).outputFiles[0].text;
const url = "http://localhost:3000/app";

function setup(OS) {
	const transforms = new Map(), renderers = new Map(), calls = [], effects = [];
	const Linking = {openURL: async u => calls.push(["stock",u])};
	let binding, click, workspaceId="ws";
	const refs=[];
	let cursor=0;
	const node = {addEventListener(_,f){click=f}, removeEventListener(){click=undefined}};
	const settings = {status:"loading"};
	const deps = {
		"react-native": {Platform:{OS}, Linking, View:"view", Pressable:"press"},
		"@getpaseo/plugin/client/ui": {Markdown:"markdown"},
		"@getpaseo/plugin/client": {useAgent:(_,select)=>select({workspaceId}), useSettings:()=>settings,
			openExternalUrl:u=>calls.push(["stock",u])},
		react: {useMemo:f=>f(), useRef:value=>refs[cursor++]??={current:value===null?node:value}, useState:()=>[binding,value=>{binding=value}],
			useLayoutEffect:f=>effects.push(f), useEffect:f=>effects.push(f)},
	};
	const mod = {exports:{}};
	Function("module","require",code)(mod,n=>deps[n]??require(n));
	const client = {
		addTimelineTransformer({id,transform}) {
			assert.ok(!transforms.has(id));
			transforms.set(id,transform);
			return ()=>transforms.delete(id);
		},
		addTimelineRenderer({kind,Component}) {
			renderers.set(kind,Component);
			return ()=>renderers.delete(kind);
		},
		workspaceLayout:ws=>({open:page=>calls.push([ws,page.params.path])}),
	};
	const chat = mod.exports.chatLinks(client,new Map(),u=>calls.push(["screen",u]));
	function mount(status,mode) {
		Object.assign(settings,{status,values:{mode}});
		chat.useChatLinks("mac");
		const stops=effects.splice(0).map(f=>f());
		return ()=>stops.forEach(stop=>stop?.());
	}
	function row(text,phase="complete") {
		for(const transform of transforms.values()) {
			const result=transform({phase,item:{text}});
			if(result) return result.items[0];
		}
	}
	function render(item) {
		cursor=0;
		return renderers.get(item.kind)({agentId:"agent",host:{id:"mac"},item});
	}
	async function tap(text=url) {
		render(row(text));
		const stops=effects.splice(0).map(f=>f());
		if(OS==="web") {
			const anchor={getAttribute:()=>url,click(){
				let prevented=false;
				click({button:0,target:{closest:()=>anchor},preventDefault(){prevented=true},stopPropagation(){}});
				if(!prevented) calls.push(["native",url]);
			}};
			anchor.click();
		}
		else await Linking.openURL(binding.markdown(url).match(/\]\((.*)\)/)[1]);
		return ()=>stops.forEach(stop=>stop?.());
	}
	return {mount,row,render,Linking,calls,effects,chat,renderers,tap,settings,workspace:id=>{workspaceId=id}};
}

test("a mobile photo reply can route links without a footer",async()=>{
	const {settings,tap,calls}=setup("ios");
	Object.assign(settings,{status:"ready",values:{mode:"screen"}});
	const release=await tap(`![shot](a.png)\n\n${url}`);
	assert.deepEqual(calls,[["screen",url]]);
	release();
});

test("plugin shutdown releases the transformer before the footer unmounts",()=>{
	const {chat,mount,row}=setup("web");
	const stop=mount("ready","tab");
	assert.ok(row(url));
	chat.stops.forEach(remove=>remove());
	assert.equal(row(url),undefined);
	stop();
});

for(const platform of ["web","ios"]) {
	test(`${platform}: resolving Default replays a pending tap through the original handler`,async()=>{
		const {mount,tap,calls}=setup(platform);
		const stop=mount("loading");
		const release=await tap();
		const ready=mount("ready","default");
		assert.deepEqual(calls,[[platform==="web"?"native":"stock",url]]);
		release(); stop(); ready();
	});
	test(`${platform}: offline taps fall back once even if settings load later`,async t=>{
		t.mock.timers.enable({apis:["setTimeout"]});
		const {mount,tap,calls}=setup(platform);
		const stop=mount("loading");
		const release=await tap();
		t.mock.timers.tick(1500);
		const ready=mount("ready","screen");
		assert.deepEqual(calls,[[platform==="web"?"native":"stock",url]]);
		release(); stop(); ready();
	});
	test(`${platform}: a pending tap uses the workspace that arrives before settings`,async()=>{
		const {mount,tap,calls,workspace,render,row,effects}=setup(platform);
		workspace(undefined);
		const stop=mount("loading");
		const release=await tap();
		workspace("new");
		render(row(url));
		const next=effects.splice(0).map(f=>f());
		const ready=mount("ready","tab");
		assert.deepEqual(calls,[["new",url]]);
		release(); next.forEach(f=>f?.()); stop(); ready();
	});
	test(`${platform}: a pending tap follows the saved mode only once`,async()=>{
		const {mount,tap,calls}=setup(platform);
		const stop=mount("loading");
		const release=await tap();
		assert.deepEqual(calls,[]);
		const ready=mount("ready","tab");
		assert.deepEqual(calls,[["ws",url]]);
		release(); stop(); ready();
	});
	test(`${platform}: a closed reply cannot trigger a delayed navigation`,async()=>{
		const {mount,tap,calls}=setup(platform);
		const stop=mount("loading");
		const release=await tap();
		release(); stop();
		const ready=mount("ready","screen");
		assert.deepEqual(calls,[]);
		ready();
	});
}

for(const platform of ["web","ios"]) test(`${platform}: default leaves replies alone, opt-in follows mounted chats`,()=>{
	const {mount,row,render,chat,renderers}=setup(platform);
	const stop=mount("ready","default");
	assert.equal(row(url),undefined);
	stop();
	const first=mount("ready","screen"), second=mount("ready","screen");
	assert.equal(row(url,"streaming"),undefined);
	assert.equal(row("```ui\n"+url+"\n```"),undefined);
	assert.ok(row(url));
	first();
	assert.ok(row(url));
	second();
	assert.equal(row(url),undefined);
	const pending=mount("loading");
	assert.ok(render(row(url)).props.children);
	pending();
	chat.stops.forEach(stop=>stop());
	assert.equal(renderers.size,0);
});

test("mobile photos and file repairs render while settings are pending without binding URLs",()=>{
	const {mount,row,render,Linking,effects}=setup("ios");
	const stop=mount("loading");
	for(const text of ["![shot](a.png)","[read](a.md\u200b)"]) {
		assert.ok(render(row(text)).props.children);
		effects.splice(0).forEach(f=>f());
		assert.equal(Linking[Symbol.for("june-oh.local-view.link-dispatch")],undefined);
	}
	stop();
});
