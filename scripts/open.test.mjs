import "./ts.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
const { default: contribute } = await import("../index.server.ts");
const { reopens } = await import("../client/reload.ts");

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL3WQAAAABJRU5ErkJggg==", "base64");
async function host(t, files = {}) {
	const dir = await realpath(await mkdtemp(join(tmpdir(), "lobi-open-")));
	for (const [name, data] of Object.entries(files)) await writeFile(join(dir, name), data);
	const calls = new Map(), stop = contribute({ handle: (rpc, fn) => calls.set(rpc.name, fn) });
	t.after(() => { stop(); return rm(dir, { recursive: true, force: true }); });
	const paseo = { agents: { ref: () => ({ refresh: async () => ({ agent: { cwd: dir } }) }) } };
	return { dir, open: input => calls.get("page.open")(input, { paseo }), get: input => calls.get("page.fetch")(input) };
}

test("a file name may contain a number sign, and a fragment still works", async t => {
	const { dir, open } = await host(t, { "note #3.html": "<p>three</p>", "page.html": "<p>page</p>" });
	const named = await open({ target: join(dir, "note #3.html") });
	assert.match(named.url, /note%20%233\.html$/);
	assert.ok(named.text.includes("<p>three</p>"));
	assert.match((await open({ target: join(dir, "page.html") + "#part" })).url, /page\.html#part$/);
});
test("chat pictures open from a path with another drive letter case", { skip: process.platform !== "win32" }, async t => {
	const { dir, open, get } = await host(t, { "a.png": PNG, "b.png": PNG });
	const paths = ["a.png", "b.png"].map(name => join(dir[0].toLowerCase() + dir.slice(1), name));
	const page = await open({ target: paths[0], agentId: "a", chatAlbum: { paths, index: 0 } });
	const prefix = /"prefix":"([^"]+)"/.exec(page.text)[1];
	for (const i of [0, 1]) assert.equal((await get({ session: page.session, url: prefix + i, from: prefix, method: "GET", headers: {}, body: null, gzip: false })).status, 200);
});
test("chat pictures behind a linked folder stay unavailable", async t => {
	const { dir, open, get } = await host(t, { "a.png": PNG });
	await mkdir(join(dir, "real"));
	await writeFile(join(dir, "real", "b.png"), PNG);
	await symlink(join(dir, "real"), join(dir, "link"), "junction");
	const paths = [join(dir, "a.png"), join(dir, "link", "b.png")];
	const page = await open({ target: paths[0], agentId: "a", chatAlbum: { paths, index: 0 } });
	const prefix = /"prefix":"([^"]+)"/.exec(page.text)[1];
	const status = i => get({ session: page.session, url: prefix + i, from: prefix, method: "GET", headers: {}, body: null, gzip: false }).then(r => r.status, () => "refused");
	assert.equal(await status(0), 200);
	assert.notEqual(await status(1), 200);
});
test("reload opens a picture or an expired file again from its path", async t => {
	const { dir, open } = await host(t, { "a.png": PNG });
	const first = await open({ target: join(dir, "a.png") });
	// Its address alone has no page behind it.
	await assert.rejects(open({ target: first.url, session: first.session }));
	assert.equal(reopens(first.url, first.url, false), true);
	assert.equal((await open({ target: join(dir, "a.png") })).photo, true);
	const html = "http://local.file/F:/a.html";
	assert.equal(reopens(html + "#x", html, false), false);
	assert.equal(reopens(html + "#x", html, true), true);
	assert.equal(reopens(html, html, false), true);
	assert.equal(reopens("http://local.file/F:/b.html", html, true), false);
	assert.equal(reopens("http://localhost:3000/", "http://localhost:3000/", true), false);
});
test("a stray percent sign in an address does not stop the page", async t => {
	const { open } = await host(t);
	const server = createServer((_, res) => res.setHeader("content-type", "text/html").end("<h1>half</h1>"));
	await new Promise(done => server.listen(0, "127.0.0.1", done));
	t.after(() => server.close());
	assert.equal((await open({ target: `http://localhost:${server.address().port}/50%` })).title, "50%");
});
