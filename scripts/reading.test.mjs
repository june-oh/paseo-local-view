import "./ts.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp,writeFile,mkdir,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const {markdownFile}=await import("../server/markdown.ts");
const {lastPosition,rememberPosition}=await import("../client/positions.ts");

test("Markdown resolves relative assets while keeping inline reads inside its folder", async t=>{
	const root=await mkdtemp(join(tmpdir(),"lobi-test-"));
	t.after(()=>rm(root,{recursive:true,force:true}));
	const dir=join(root,"docs");
	await mkdir(dir);
	const document=join(dir,"README.md");
	const link=(target,image=true)=>markdownFile({document,target,image});
	for(const f of [document,join(dir,"test image.png"),join(dir,"book.pdf"),join(root,"outside.png")])await writeFile(f,"sample");
	assert.equal((await link("test%20image.png")).mime,"image/png");
	assert.equal((await link("book.pdf",false)).data,undefined);
	assert.equal((await link("\u200bbook.pdf",false)).path,(await link("book.pdf",false)).path);
	assert.equal((await link("%E2%80%8Btest%20image.png")).mime,"image/png");
	await assert.rejects(link("\u200b../outside.png"));
	for(const name of ["book.pdf","../outside.png","%2e%2e/outside.png","https://example.org/img.jpg","//remote/share/img.png","file:///private","javascript:alert(0)"])await assert.rejects(link(name));
});
test("Viewer positions contain only supported coordinates and expire",()=>{
	rememberPosition("a",{selected:"AA2",current:3,x:-1,time:NaN,text:"private"});
	assert.deepEqual(lastPosition("a"),{selected:"AA2",current:3});
	for(let i=0;i<100;i++)rememberPosition(String(i),{page:i});
	assert.equal(lastPosition("a"),undefined);
});
test("a literal percent sign in a Markdown target names the file",async t=>{
	const root=await mkdtemp(join(tmpdir(),"lobi-test-"));
	t.after(()=>rm(root,{recursive:true,force:true}));
	for(const f of ["a.md","한 100%.png"])await writeFile(join(root,f),"sample");
	for(const target of ["한 100%.png","%ED%95%9C%20100%.png"])
		assert.equal((await markdownFile({document:join(root,"a.md"),target,image:true})).mime,"image/png");
});
test("heading links follow GitHub's addresses",async()=>{
	const {findHeading}=await import("./markdown-links.js");
	const list=["What's new?","A & B","설치 방법","Notes","Notes"].map(textContent=>({textContent}));
	for(const [slug,i] of [["whats-new",0],["a--b",1],["설치-방법",2],["notes",3],["notes-1",4]])assert.equal(findHeading(list,slug),list[i],slug);
	assert.equal(findHeading(list,"none"),undefined);
});
