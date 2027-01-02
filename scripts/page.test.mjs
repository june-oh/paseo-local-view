import "./ts.mjs";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import vm from "node:vm";
const { buildPage, place, deferPictures } = await import("../server/page.ts");
const { bridge } = await import("../server/bridge.ts");
const { fileUrl, readUrl, resolvePath } = await import("../server/source.ts");

const top = realpathSync(mkdtempSync(join(tmpdir(), "local view ")));
const site = join(top, "가게 시안");
const session = (more = {}) => ({ id: "s", roots: [site], home: site, cookies: new Map(), blocked: new Set([6767]), used: 0, ...more });
// One function out of the script that runs in the page.
const part = (name, scope = {}) => {
	const text = bridge("http://localhost:1/", "");
	const bare = /\nvar BARE = .*/.exec(text)[0], code = new RegExp("\nfunction " + name + "\\((?:.*\\}(?=\\n)|[\\s\\S]*?\\n\\})").exec(text)[0];
	return new Function(...Object.keys(scope), bare + code + ";return " + name)(...Object.values(scope));
};
const moduleRewrite = code => part("rewrite")(code);
let server, other, port, otherPort, seen;
before(async () => {
	mkdirSync(join(site, "css"), { recursive: true }); mkdirSync(join(site, ".git"));
	writeFileSync(join(site, "첫 화면.html"), `<!doctype html><html><head><title>가게 &amp; 카페</title><meta http-equiv="Content-Security-Policy" content="default-src 'none'"><link rel="stylesheet" href="css/a.css"><script src="a.js" defer></script></head><body><img src="p.png"><script>var x="<style>";window.location.href</script></body></html>`);
	writeFileSync(join(site, "css", "a.css"), `@import "b.css"; body{background:url(../p.png)}`);
	writeFileSync(join(site, "css", "b.css"), `h1{color:red}`);
	writeFileSync(join(site, "a.js"), `document.title="</script>"`);
	writeFileSync(join(site, "p.png"), Buffer.from([1, 2, 3]));
	for (const name of [".env", "key.pem", ".git/config.json"]) writeFileSync(join(site, name), "secret");
	writeFileSync(join(top, "outside.json"), "{}");
	server = createServer((req, res) => {
		seen = req.headers;
		if (req.url === "/move") return res.writeHead(302, { location: "/home", "set-cookie": "sid=7; Path=/; HttpOnly" }).end();
		if (req.url === "/away") return res.writeHead(302, { location: "http://example.com/" }).end();
		res.writeHead(200, { "content-type": "text/html" }).end("<h1>ok</h1>");
	});
	other = createServer((req, res) => res.writeHead(200, req.url === "/open" ? { "access-control-allow-origin": "*" } : {}).end("other"));
	await Promise.all([server, other].map(s => new Promise(done => s.listen(0, "127.0.0.1", done))));
	port = server.address().port; otherPort = other.address().port;
});
after(() => { server.close(); other.close(); rmSync(top, { recursive: true }); });

test("a file page comes out as one document", async () => {
	const s = session(), answer = await readUrl(s, fileUrl(join(site, "첫 화면.html")), null);
	const page = await buildPage(s, answer);
	assert.equal(page.title, "가게 & 카페");
	assert.match(page.html, /h1\{color:red\}/);
	assert.match(page.html, /background:url\("data:image\/png;base64,AQID"\)/);
	assert.match(page.html, /__localView\.later\(/);
	assert.match(page.html, /var x="<style>";window\.__localViewLocation\.href/);
	assert.doesNotMatch(page.html, /<meta[^>]*security-policy/i);
	assert.doesNotMatch(page.html, /<link/);
});
test("the script put into the page parses", () => {
	new vm.Script(bridge("http://localhost:1/", "var BASE='http://localhost:1/',MAPS=[];"));
	assert.equal(place("window.location.href; mywindow.location"), "window.__localViewLocation.href; mywindow.location");
});
test("plain location is checked while the code runs", () => {
	assert.equal(place("a()\nlocation.href = b; x.location.href; route.location"), "a()\n__localView.at(location).href = b; x.location.href; route.location");
	assert.equal(place("import('./a.js')"), "__localView.load('./a.js')");
});
test("location as a whole becomes the page's address", () => {
	const at = "__localView.at(location)";
	for (const [code, want] of [
		["new URL(location)", `new URL(${at})`], ["new window.URL( location )", `new window.URL( ${at} )`],
		["new URL('?a=1', location)", `new URL('?a=1', ${at})`], ["new URL(f(x), location)", `new URL(f(x), ${at})`],
		["String(location)", `String(${at})`], ["`${location}`", "`${" + at + "}`"],
	]) { assert.equal(place(code), want); assert.equal(moduleRewrite(code), want); }
	for (const code of ["function f(location) {}", "(location) => 1", "const { location } = props", "g(a, location)", "new URL(locations)", "new URL(route.location)"]) { assert.equal(place(code), code); assert.equal(moduleRewrite(code), code); }
});
test("an address the page builds from its own is not joined twice", () => {
	const resolve = part("resolve", { here: new URL("http://localhost:1/a?lang=ko&r=b#x"), BASE: "p", PAGE: "p" });
	assert.equal(resolve("about:srcdoc?r=a").href, "http://localhost:1/a?r=a");
	assert.equal(resolve("about:srcdoc#y").href, "http://localhost:1/a?lang=ko&r=b#y");
	assert.equal(resolve("about:srcdoc").href, "http://localhost:1/a?lang=ko&r=b");
});
test("a quick double tap does not zoom, and the page can change that", async () => {
	const page = await buildPage(session(), { url: "http://localhost:1/", status: 200, headers: { "content-type": "text/html" }, body: Buffer.from("<head><style>html{color:red}</style></head>") });
	assert.ok(page.html.indexOf("touch-action:manipulation") > 0 && page.html.indexOf("touch-action:manipulation") < page.html.indexOf("html{color:red}"));
});
test("a file page reads web files of its folder only", async () => {
	const s = session(), from = fileUrl(join(site, "첫 화면.html")), code = async path => (await readUrl(s, fileUrl(path), from)).status;
	assert.equal(await code(join(site, "p.png")), 200);
	for (const name of [".env", "key.pem", join(".git", "config.json"), join("..", "outside.json")]) assert.equal(await code(join(site, name)), 403, name);
	assert.equal((await readUrl(s, "http://local.file/css/b.css", from)).status, 200);
	assert.equal((await readUrl(s, "http://local.file/none.css", from)).status, 404);
	await assert.rejects(readUrl(s, fileUrl(join(site, "p.png")), `http://localhost:${port}/`), /cannot read files/);
});
test("a local server gets its cookie back, and a redirect must stay here", async () => {
	const s = session(), at = `http://localhost:${port}`;
	const got = await readUrl(s, at + "/move", null);
	assert.equal(got.url, at + "/home");
	await readUrl(s, at + "/home", at + "/home");
	assert.equal(seen.cookie, "sid=7");
	await assert.rejects(readUrl(s, at + "/away", null), /this computer/);
	await assert.rejects(readUrl(s, "http://127.0.0.1:6767/", null), /6767/);
});
test("another port answers only when it allows the page", async () => {
	const s = session(), from = `http://localhost:${port}/`;
	assert.equal((await readUrl(s, `http://localhost:${otherPort}/open`, from)).body.toString(), "other");
	await assert.rejects(readUrl(s, `http://localhost:${otherPort}/shut`, from));
});
test("Git Bash paths open on Windows", { skip: process.platform !== "win32" }, () => {
	assert.equal(resolvePath("/f/a b/c.html", null), "F:\\a b\\c.html");
	assert.equal(resolvePath("x/c.html", "F:\\w"), "F:\\w\\x\\c.html");
});

test("full screen restores ordinary fields and scroll without copying passwords or files", () => {
	const fields = [
		{ type: "text", id: "memo", value: "123" },
		{ type: "checkbox", id: "check", checked: true, value: "on" },
		{ type: "password", value: "secret" },
		{ type: "file", value: "private" },
		{ type: "text", autocomplete: "one-time-code", value: "code" },
	];
	let saved, scroll;
	const W = { scrollX: 0, scrollY: 310, requestAnimationFrame(fn) { fn(); }, scrollTo(x, y) { scroll = [x, y]; } };
	const viewFields = part("viewFields", { D: { querySelectorAll: () => fields } });
	part("captureView", { W, viewFields, post: message => saved = message.data })();
	assert.equal(saved.fields.length, 2);
	fields[0].value = ""; fields[1].checked = false;
	const restore = part("restoreView", { W, viewFields });
	restore(saved);
	assert.equal(fields[0].value, "123");
	assert.equal(fields[1].checked, true);
	assert.deepEqual(scroll, [0, 310]);
	fields[0].id = "other"; fields[0].value = "";
	restore(saved);
	assert.equal(fields[0].value, "");
});

test("defer large embedded photos and share one asset for duplicate images",async()=>{
	const s=session();
	const data=Buffer.alloc(110000,37);
	const img=`<img src="data:image/jpeg;base64,${data.toString("base64")}">`;
	const page=deferPictures(s,img+img+'<script>let src="data:image/png;base64,AA=="</script>',"http://local.file/path/test.html");
	assert.equal(s.assets.size,1);
	assert.equal(page.match(/data-lobi-src/g).length,2);
	assert.match(page,/data:image\/png/);
	assert.ok(page.length<500);
	assert.deepEqual((await s.assets.values().next().value()).data,data);
});

test("reserve separate spaces for PDF covers, spreads and rotated pages",async()=>{
	const {pageRatios}=await import("../server/pdf.ts");
	const ratios=pageRatios("Page    1 size:  600 x 600 pts\r\nPage    2 size:  1200 x 600 pts\r\nPage    3 size:  600 x 800 pts\r\nPage    3 rot:   90");
	assert.deepEqual([...ratios.values()],["600 / 600","1200 / 600","800 / 600"]);
	assert.equal(pageRatios("Page size:  600 x 800 pts").get(1),"600 / 800");
});

test("supply a split-view viewport only for HTML without one",async()=>{
 for(const meta of ['', '<meta content="width=900" name="viewport">']){
  const {html}=await buildPage(session(),{url:"http://localhost:3000/",headers:{"content-type":"text/html"},body:Buffer.from("<head>"+meta+"</head>")});
  assert.equal(html.match(/<meta [^>]*name="viewport"/gi)?.length,1);
  assert.ok(html.includes(meta||"width=device-width"));
 }
});

test("page rewrites leave script templates and JSON alone", async () => {
	const template = "<head><base href='/wrong/'></head><span style='background:url(icon.svg)'>OK</span>";
	const code = 'const tile = "' + template + '";';
	const page = await buildPage(session(), { url: "http://localhost:1/test", status: 200, headers: { "content-type": "text/html" },
		body: Buffer.from('<script>' + code + '</script><script type="application/json">' + JSON.stringify(template) + '</script>') });
	assert.ok(page.html.includes('<script>' + code + '</script>'));
	assert.ok(page.html.includes('<script type="application/json">' + JSON.stringify(template) + '</script>'));
	assert.ok(page.html.includes('var BASE="http://localhost:1/test"'));
	assert.doesNotMatch(page.html, /<!--lobi-script-/);
});

test("deferred classic files share global lexical bindings and continue after an error", () => {
	const text = bridge("http://localhost:1/", "");
	const later = /later: (function \(code\)[\s\S]*?\n\t\}\); \}),/.exec(text)[1];
	const context = vm.createContext({});
	const pending = [], errors = [];
	const D = { createElement: () => ({ remove() {} }), head: { appendChild(script) {
		try { vm.runInContext(script.textContent, context); } catch (error) { errors.push(error); }
	} } };
	const schedule = new Function("D", "whenParsed", "return " + later)(D, run => pending.push(run));
	schedule("const label = 'OK';");
	schedule("throw new Error('fixture')");
	schedule("globalThis.result = label;");
	assert.equal(context.result, undefined);
	pending.forEach(run => run());
	assert.equal(errors.length, 1);
	assert.equal(context.result, "OK");
});

test("HTML fullscreen uses the host for the document and leaves video alone", () => {
	const root = {}, doc = { documentElement: root }, sent = [];
	const W = { navigator: { userActivation: { isActive: true } } };
	const video = {};
	let active = null, exited = false;
	const Document = class { get fullscreenElement() { return active; } };
	doc.exitFullscreen = () => { exited = true; };
	const setup = part("installPageFullscreen", { D:doc, W, Document, pageFull:false, post:m=>sent.push(m) });
	setup();
	root.requestFullscreen();
	assert.deepEqual(sent, [{ op:"pageFullscreen", data:true }]);
	assert.equal(doc.fullscreenElement, null);
	active = video;
	assert.equal(doc.fullscreenElement, video);
	doc.exitFullscreen();
	assert.equal(exited, true);
	active = null;
	W.navigator.userActivation.isActive = false;
	return assert.rejects(root.requestFullscreen(), { name:"NotAllowedError" });
});

test("restoring a slide synchronizes its panel without replaying unrelated form events", () => {
	const events = [];
	const field = { type:"select-one", id:"choose", value:"0", selectedIndex:1, options:[{},{}],
		closest:tag=>tag==="nav", dispatchEvent:e=>events.push(e.type) };
	const D = { getElementById:()=>true, querySelectorAll:()=>[{},{}] };
	const restore = part("restoreView", { D, W:{ requestAnimationFrame() {} }, viewFields:()=>[field] });
	const state = { fields:[{ id:"choose", type:"select-one", value:"1" }] };
	restore(state);
	restore(state);
	field.form = {};
	field.value = "0";
	restore(state);
	assert.deepEqual(events, ["change"]);
});

test("UTF-16 reports and cascade layers keep their content",async()=>{
	const file=join(site,"report.html");
	writeFileSync(file,Buffer.from('\ufeff<style>@import "css/b.css" layer(base) supports(display:grid) print;</style><p>한글</p>',"utf16le"));
	const s=session(),page=await buildPage(s,await readUrl(s,fileUrl(file),null));
	assert.ok(page.html.includes("<p>한글</p>"));
	assert.ok(page.html.includes("@layer base{@supports (display:grid){@media print{h1{color:red}}}}"));
});
test("hash links move in the page, add history and tell hash routers",()=>{
	const text=bridge("http://localhost:1/","");
	const code=text.slice(text.indexOf("function go(raw"),text.indexOf("try { Object.defineProperty(history, \"state\""));
	const posts=[],events=[],scrolls=[];
	const spot=name=>({scrollIntoView:()=>scrolls.push(name)});
	const D={documentElement:spot("root"),getElementById:id=>id==="part"?spot(id):null,getElementsByName:()=>[]};
	const W={dispatchEvent:e=>events.push(e.type)},history={};
	class Evt{constructor(type,init){Object.assign(this,init,{type})}}
	const run=new Function("here","W","D","history","post","isLocal","PopStateEvent","HashChangeEvent",
		"function resolve(raw){return new URL(raw,here.href)}"+code+";return {go:go,url:function(){return here.href}}")
		(new URL("http://localhost:1/a"),W,D,history,m=>posts.push(m),()=>true,Evt,Evt);
	run.go("#");run.go("#top");run.go("#50%");run.go("#part");
	assert.deepEqual(scrolls,["root","root","part"]);
	assert.ok(posts.every(m=>m.op==="at"));
	assert.deepEqual(events.slice(-2),["popstate","hashchange"]);
	history.back();
	assert.equal(run.url(),"http://localhost:1/a#50%");
	run.go("#part",true);history.back();
	assert.equal(run.url(),"http://localhost:1/a#top");
	history.back();history.back();
	assert.equal(posts.at(-1).op,"back");
});
// Paseo's frame has no allow-forms, so Chromium gives only a click or a keypress, never a submit event.
function forms(){
	const text=bridge("http://localhost:1/","");
	const code=text.slice(text.indexOf("var submits = 0"),text.indexOf("// ---- pictures, media"));
	const on={},went=[],timers=[];
	const fire=(type,e)=>{for(const capture of [true,false])for(const [fn,c] of on[type]??[])if(!!c===capture)fn(e)};
	class Form{
		get elements(){return this.fields}
		reportValidity(){return this.valid}
		constructor(attrs,fields){Object.assign(this,{attrs,fields,valid:true,isConnected:true,box:null,seen:0});for(const f of fields)f.form=this}
		hasAttribute(n){return n in this.attrs}
		getAttribute(n){return this.attrs[n]??null}
		querySelectorAll(){return this.fields}
		closest(){return this.box}
		dispatchEvent(e){this.seen++;e.target=this;this.onsubmit?.(e);fire("submit",e);return !e.defaultPrevented}
	}
	class Submit{constructor(type,init){Object.assign(this,init,{type,isTrusted:false,defaultPrevented:false})}preventDefault(){this.defaultPrevented=true}}
	const W={HTMLFormElement:Form,addEventListener:(type,fn,c)=>(on[type]??=[]).push([fn,c])};
	new Function("W","SubmitEvent","setTimeout","FormData","resolve","here","go","isLocal","report","post",code)
		(W,Submit,fn=>timers.push(fn),class extends Array{constructor(f){super(...[]);for(const x of f.fields)if(x.name&&x.tagName==="INPUT")this.push([x.name,x.value])}append(...x){this.push(x)}},
			raw=>new URL(raw,"http://localhost:1/a"),{href:"http://localhost:1/a"},u=>went.push(u),()=>true,assert.fail,()=>{});
	const field=(tagName,type,attrs={})=>{const el={tagName,type,...attrs,getAttribute:n=>attrs[n]??null,closest:()=>el};return el};
	const act=(type,el,more={})=>{const e={type,composedPath:()=>[el],defaultPrevented:false,...more};fire(type,e);more.then?.(e);timers.splice(0).forEach(f=>f())};
	return {Form,field,act,fire,went};
}
test("a dialog form closes its dialog with the button's value in a frame without allow-forms",()=>{
	const {Form,field,act}=forms();
	for(const [attrs,want] of [[{value:"yes"},["yes"]],[{value:""},[""]],[{},[]]]){
		const ok=field("BUTTON","submit",attrs),form=new Form({method:"dialog"},[ok]),closed=[];
		form.box={open:true,close(...v){closed.push(v);this.open=false}};
		act("click",ok);act("click",ok);
		assert.deepEqual(closed,[want]);
	}
});
test("other forms submit once, after validation and the page's handlers",()=>{
	const {Form,field,act,fire,went}=forms();
	const q=field("INPUT","search",{name:"q",value:"한 글"}),ok=field("BUTTON","submit",{name:"b",value:"1"});
	const form=new Form({action:"/find"},[q,ok]),url="http://localhost:1/find?q=%ED%95%9C+%EA%B8%80&b=1";
	act("click",ok);
	assert.deepEqual(went.splice(0),[url]);
	// With a button, Enter arrives as a click on it.
	act("keypress",q,{key:"Enter"});
	act("click",ok,{defaultPrevented:true});
	act("click",field("BUTTON","button"));
	form.valid=false;act("click",ok);
	assert.equal(form.seen,1);
	form.valid=true;form.onsubmit=e=>e.preventDefault();act("click",ok);
	assert.equal(form.seen,2);
	assert.deepEqual(went,[]);
	form.onsubmit=null;
	// WebKit sends its own event during the click.
	act("click",ok,{then(){fire("submit",{isTrusted:true,target:form,submitter:ok,preventDefault(){}})}});
	assert.deepEqual(went.splice(0),[url]);
	const lone=new Form({},[field("INPUT","text",{name:"q",value:"x"})]);
	act("keypress",lone.fields[0],{key:"Enter"});lone.requestSubmit();lone.submit();
	assert.deepEqual(went.splice(0),Array(3).fill("http://localhost:1/a?q=x"));
	assert.equal(lone.seen,2);
	const pair=new Form({},[field("INPUT","text"),field("INPUT","text")]);
	act("keypress",pair.fields[0],{key:"Enter"});
	assert.equal(pair.seen,0);
});
test("a socket sends before it closes",async()=>{
	const text=bridge("http://localhost:1/","");
	const posts=[];
	const Socket=new Function("post","setTimeout",
		text.slice(text.indexOf("class Socket"),text.indexOf("class Source")).replace("extends Channel","")
			.replace(/constructor\(.*/,"constructor(){this._id='l1';this.readyState=1}")+";return Socket")(m=>posts.push(m.op),()=>{});
	const socket=new Socket();
	socket.send("bye");socket.close();
	await new Promise(done=>setImmediate(done));
	assert.deepEqual(posts,["send","end"]);
});
