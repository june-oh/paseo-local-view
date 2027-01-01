import "./ts.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
const { cleanPath, loopback } = await import("../shared/links.ts");

test("only this computer counts as local", () => {
	for (const url of ["http://localhost:3000", "https://127.0.0.1/", "http://[::1]:8080/x", "http://shop.localhost:1/"]) assert.ok(loopback(url), url);
	for (const url of ["http://localhost.evil.com", "http://192.168.0.2", "ftp://localhost", "nope", "http://localhost@evil.com"]) assert.equal(loopback(url), null, url);
});
test("paths lose their file scheme and escapes", () => {
	assert.equal(cleanPath("file:///F:/a%20b/%EC%8B%9C%EC%95%88.html"), "F:/a b/시안.html");
	assert.equal(cleanPath("/F:/x.html"), "F:/x.html");
	assert.equal(cleanPath("https://x.com/a.html"), null);
	for (const other of ["\\\\pc\\share\\a.html", "//pc/share/a.html", "file://///pc/a.html", "%5C%5Cpc%5Ca.html"]) assert.equal(cleanPath(other), null, other);
});

test("absolute Windows file links are local, other schemes remain excluded",()=>{
 assert.equal(cleanPath("F:/general/_workspace/android/lobi-work/02-Noon.png"),"F:/general/_workspace/android/lobi-work/02-Noon.png");
 assert.equal(cleanPath("C:\\dir\\image.png"),"C:\\dir\\image.png");
 assert.equal(cleanPath("x:relative.png"),null);
 assert.equal(cleanPath("https://example.org/image.png"),null);
});
