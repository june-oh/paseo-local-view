import "./ts.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { chatParts } from "../client/chat-markdown.ts";
const markdownPreview = s => chatParts(s)?.map(p => p.text).join("\n\n");
const { photoParts, repairFileLinks } = await import("../client/inline-photo.ts");

test("plain boxes open as source without requiring Markdown syntax", () => {
	const body = "첫 줄\n\n  second  line  ";
	for (const lang of ["", "text", "plaintext", "txt", "plain", "plain-text", "TEXT"]) {
		const s = "Before\n```"+lang+"\n"+body+"\n```\nAfter";
		assert.deepEqual(chatParts(s)[1], { text:body, block:true, plain:true });
	}
	assert.equal(chatParts("~~~text\nnot closed"), undefined);
	assert.equal(chatParts("~~~\n   \n~~~"), undefined);
	assert.equal(chatParts("~~~text\nhello\n~~~\n~~~ui\nCard()\n~~~"), undefined);
});

test("place a toolbar on each closed block while the rest of the reply streams", () => {
	const text = "Intro\n~~~markdown\n# One\n~~~\nBody\n~~~md\n# Two";
	assert.deepEqual(chatParts(text), [
		{text:"Intro",block:false}, {text:"# One",block:true}, {text:"Body\n~~~md\n# Two",block:false}
	]);
	assert.deepEqual(chatParts(text+"\n~~~").at(-1), {text:"# Two",block:true});
	assert.equal(chatParts(text+"\n~~~\n~~~ui\nCard()\n~~~"),undefined);
});

test("read fenced Markdown as a document, retaining surrounding text and code", () => {
	const s = "Intro\n~~~~markdown\n# A\n~~~js\nx()\n~~~\n~~~~\nEnd";
	assert.equal(markdownPreview(s), "Intro\n\n# A\n~~~js\nx()\n~~~\n\nEnd");
	assert.equal(markdownPreview("```md\r\n**ok**\r\n```"), "**ok**");
	for (const lang of ["", "text", "plaintext", "txt"])
		assert.equal(markdownPreview("~~~"+lang+"\n## Title\n~~~"), "## Title");
});
test("support inline tables, headings and task lists", () => {
	for (const s of ["## Heading", "- [ ] check", "| A | B |\n| :--- | ---: |\n| 1 | 2 |"])
		assert.equal(markdownPreview(s), s);
});
test("leave simple replies, incomplete fences, plugin cards alone", () => {
	for (const s of ["hello", "[photo](a.jpg)", "~~~md\n# Not yet",
		...["ui","app","browser-prompt","mermaid"].map(lang => "# Title\n~~~"+lang+"\nx\n~~~")])
		assert.equal(markdownPreview(s), undefined);
});
test("keep Lobi photos and corrected file destinations in the expanded document", () => {
	const s = markdownPreview(repairFileLinks("# Report\n\n![Dawn](a.jpg)\n\n[read](\u200bfile.md)"));
	assert.equal(photoParts(s)[1].path, "a.jpg");
	assert.ok(s.endsWith("[read](file.md)"));
});

import { splitTables, widths } from "../client/chat-table.ts";
test("code opens only after closing and preserves source text",()=>{
	for(const language of ["ts","python","sql","c++","c#","sh","js","json","html","diff"]){
		const code="  x = 'abc'   \n  " + "abcdef".repeat(100);
		const message="Intro\n~~~"+language+"\n"+code+"\n~~";
		assert.equal(chatParts(message),undefined);
		assert.deepEqual(chatParts(message+"~")[1],{text:code,language,block:true});
	}
	for(const owner of ["ui","app","browser-prompt","mermaid","math","latex"])
		assert.equal(chatParts("~~~js\nfoo()\n~~~\n~~~"+owner+"\nx\n~~~"),undefined);
});
test("fit ordinary tables, scroll wide tables and preserve fenced content",()=>{
	const sample="| A | B |\n| --- | ---: |\n| a | long\\|text |";
	const [,table,after]=splitTables("Intro\n"+sample+"\n\nEnd");
	assert.deepEqual(table.rows[1],["a","long|text"]);
	assert.equal(after.trim(),"End");
	assert.equal(table.align[1],"right");
	assert.equal(splitTables("~~~ts\n"+sample+"\n~~~"),undefined);
	const [a,b]=widths([["a","b"],["a","x".repeat(300)]],320);
	assert.ok(a+b>320);assert.ok(b>2*a);
	assert.ok(widths([Array(12).fill("x")],320).reduce((a,b)=>a+b)>320);
});
test("phone width never squeezes Korean headings or measurement units",()=>{
	const rows=[["지표","한국어 원본 → 최적화","영어 원본 → 최적화"],["메모리 사용량","120 → 104MiB","98 → 130MiB"]];
	const intrinsic=widths(rows,0);
	for(const space of [335,340,360,390,410]){
		assert.deepEqual(widths(rows,space),intrinsic);
	}
	assert.ok(widths(rows,800).every((w,i)=>w>=intrinsic[i]));
});
