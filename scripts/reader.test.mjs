import "./ts.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Script } from "node:vm";
const { readerHtml, readerExtensions } = await import("../client/reader-html.ts");

test("keeps untrusted reader input in the JSON payload", () => {
	const data = { text: "</script><img src=x onerror=alert(1)>\n한글 < &", colors: {}, locale: "ko", ext: "md" };
	const html = readerHtml(data);
	assert.ok(!html.includes("<img src=x"));
	const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)];
	assert.equal(scripts.length,2);
	const {ui,...payload}=JSON.parse(scripts[0][1]);
	assert.equal(ui.find,"찾기");
	assert.deepEqual(payload,data);
	new Script(scripts[1][1]);
});
test("reader leaves existing Lobi file types alone", () => {
	for(const ext of ["md","txt","ts","py","json"]) assert.ok(readerExtensions.includes(ext));
	for(const ext of ["svg","pdf","docx","html","png","xlsx","pptx","mp4"]) assert.ok(!readerExtensions.includes(ext));
});
