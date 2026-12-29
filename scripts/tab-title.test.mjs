import "./ts.mjs";
import test from "node:test";
import assert from "node:assert/strict";
const {buildPage} = await import("../server/page.ts");
const url = "http://localhost:3000/tasks/1";
for (const [html, expected] of [["", "localhost:3000"], ["<title>  </title>", "localhost:3000"], ["<title>1</title>", "1"]]) {
	test(`HTML tab title: ${html || "missing title"}`, async () => {
		const page = await buildPage({}, {url,headers:{"content-type":"text/html"},body:Buffer.from(html)});
		assert.equal(page.title, expected);
	});
}

for (const type of ["text/plain", "application/json", "image/png", undefined]) {
	test(`HTTP tab keeps the host for ${type ?? "missing content type"}`, async () => {
		const page = await buildPage({}, {url, headers:{"content-type":type}, body:Buffer.from("{}")});
		assert.equal(page.title, "localhost:3000");
	});
}

test("local HTML without a title keeps its filename", async () => {
	const page = await buildPage({}, {url:"http://local.file/docs/note.html",headers:{"content-type":"text/html"},body:Buffer.from("Hi")});
	assert.equal(page.title, "note.html");
});

test("workspace page titles prefer HTML titles and keep file names",async()=>{
 const {pageTitle}=await import("../client/tab-title.ts");
 assert.equal(pageTitle("http://localhost:bad"),null);
 const hub="http://127.0.0.1:6420/?q=hidden#details";
 assert.equal(pageTitle(hub),"127.0.0.1:6420");
 assert.equal(pageTitle(hub,"Backlog Hub"),"Backlog Hub");
 assert.equal(pageTitle("http://localhost:3000/tasks/1","  "),"localhost:3000");
 assert.equal(pageTitle("C:\\docs\\report.pdf","Other"),"report.pdf");
 assert.equal(pageTitle("/docs/note.html","Other"),"note.html");
 assert.equal(pageTitle("https://[::1]:8443/tasks/1?q=x#y"),"[::1]:8443");
 assert.equal(pageTitle("http:localhost:3000/tasks/1"),"localhost:3000");
});
