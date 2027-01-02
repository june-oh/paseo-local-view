// Reads one address for the viewer: a file on this computer, or a page a local server serves.
//
// The loopback request with its ::1 fallback, the header lists and the size limits are adapted from
// Paseo Portal, server/web-viewer.ts (validateLoopbackPath, fetchLoopback, STRIPPED_* lists).
//   https://github.com/zwpride/paseo-portal @ 968c6c3
//   Copyright 2026 zwpride, Apache License 2.0. See LICENSE and licenses/paseo-portal-NOTICE.txt.
// Changed here: Windows paths, https on localhost, cookies, other local ports under the browser's CORS rule.
import { readFile, realpath, stat } from "node:fs/promises";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { homedir } from "node:os";
import { extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import { decodePath, loopback } from "../shared/links";

export const FILE_ORIGIN = "http://local.file";
const MAX_BYTES = 24 * 1024 * 1024;
const TIMEOUT = 25_000;
const DROP_REQUEST = new Set(["host", "connection", "content-length", "accept-encoding", "transfer-encoding", "upgrade", "keep-alive", "te", "trailer", "origin", "referer", "cookie"]);
const DROP_RESPONSE = new Set(["content-encoding", "content-length", "transfer-encoding", "connection", "keep-alive", "set-cookie", "content-security-policy", "content-security-policy-report-only", "x-frame-options", "strict-transport-security"]);

const TYPES: Record<string, string> = {
	html: "text/html", htm: "text/html", xhtml: "text/html", css: "text/css", js: "text/javascript", mjs: "text/javascript", json: "application/json", map: "application/json",
	png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", avif: "image/avif", bmp: "image/bmp", ico: "image/x-icon",
	woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", ogg: "audio/ogg",
	txt: "text/plain", md: "text/plain", csv: "text/csv", wasm: "application/wasm",
};

export interface Answer { status: number; statusText: string; url: string; headers: Record<string, string>; body: Buffer }
export interface Session {
	office?: boolean;
	pdf?: boolean;
	findPages?: (query:string)=>Promise<number[]>;
	assets?: Map<string, () => Promise<{ type: string; data: Buffer }>>;
	id: string;
	/** Folders a file page may read from: its own, and the chat's folder. */
	roots: string[];
	/** The folder of the page, where "/style.css" is looked up when no such absolute path exists. */
	home: string | null;
	cookies: Map<string, Map<string, string>>;
	blocked: ReadonlySet<number>;
	used: number;
}

export function mimeOf(path: string) {
	return TYPES[extname(path).slice(1).toLowerCase()] ?? "application/octet-stream";
}

export function fileUrl(path: string) {
	return FILE_ORIGIN + "/" + path.replace(/\\/g, "/").replace(/^\//, "").split("/").map(encodeURIComponent).join("/").replace(/%3A/i, ":");
}

export function resolvePath(path: string, cwd: string | null) {
	if (path === "~" || /^~[\\/]/.test(path)) return join(homedir(), path.slice(2));
	// Git Bash writes F:\folder as /f/folder.
	if (process.platform === "win32" && /^\/[a-z]\//i.test(path)) return resolve(path[1].toUpperCase() + ":" + path.slice(2));
	return isAbsolute(path) ? resolve(path) : resolve(cwd ?? homedir(), path);
}

export function inside(root: string, path: string) {
	const way = relative(root, path);
	return way === "" || !(way === ".." || way.startsWith(".." + sep) || isAbsolute(way));
}

async function readLocal(session: Session, url: URL): Promise<Answer> {
	const name = decodePath(url.pathname).slice(1);
	const tries = [process.platform === "win32" ? /^[A-Za-z]:\//.test(name) ? name : null : "/" + name, session.home && join(session.home, name)];
	const answer = (status: number, statusText: string, body = Buffer.alloc(0), type = "text/plain"): Answer => ({ status, statusText, url: url.href, headers: { "content-type": type }, body });
	for (const candidate of tries) {
		if (!candidate) continue;
		let path: string;
		try { path = await realpath(candidate); } catch { continue; }
		// Links are followed first, so one that points outside the folder is refused.
		const root = session.roots.find(root => inside(root, path));
		if (!root) return answer(403, "Outside the page's folder");
		const info = await stat(path);
		if (info.isDirectory()) { try { path = await realpath(join(path, "index.html")); } catch { continue; } }
		// The page can reach the web sites it names, so it must not read keys or source code beside it.
		if (!inside(root, path) || !(extname(path).slice(1).toLowerCase() in TYPES) || relative(root, path).split(sep).some(part => part.startsWith("."))) return answer(403, "Not a file for a web page");
		if ((await stat(path)).size > MAX_BYTES) return answer(413, "File too large");
		return answer(200, "OK", await readFile(path), mimeOf(path));
	}
	return answer(404, "Not found");
}

function send(url: URL, host: string, method: string, headers: Record<string, string>, body: Buffer | undefined): Promise<Omit<Answer, "headers"> & { raw: IncomingMessage["headers"] }> {
	return new Promise((done, fail) => {
		const secure = url.protocol === "https:";
		const options = { host, port: portOf(url), path: url.pathname + url.search, method, timeout: TIMEOUT,
			headers: { ...headers, host: url.host, "accept-encoding": "identity", ...(body ? { "content-length": String(body.length) } : {}) } };
		const got = (res: IncomingMessage) => {
			const parts: Buffer[] = [];
			let size = 0;
			res.on("data", (part: Buffer) => {
				size += part.length;
				if (size > MAX_BYTES) { req.destroy(new Error("The answer is larger than 24 MB.")); return; }
				parts.push(part);
			});
			res.on("error", fail);
			res.on("end", () => done({ status: res.statusCode ?? 0, statusText: res.statusMessage ?? "", url: url.href, raw: res.headers, body: unpack(Buffer.concat(parts), res.headers["content-encoding"]) }));
		};
		// The address is this computer itself, so a self-signed certificate is expected.
		const req = secure ? httpsRequest({ ...options, rejectUnauthorized: false }, got) : httpRequest(options, got);
		req.on("timeout", () => req.destroy(new Error("The local server did not answer in 25 seconds.")));
		req.on("error", fail);
		req.end(body);
	});
}

function unpack(body: Buffer, encoding: string | undefined) {
	const limit = { maxOutputLength: MAX_BYTES };
	try {
		if (encoding === "gzip" || encoding === "x-gzip") return gunzipSync(body, limit);
		if (encoding === "deflate") return inflateSync(body, limit);
		if (encoding === "br") return brotliDecompressSync(body, limit);
	} catch { /* Show what came. */ }
	return body;
}

export function portOf(url: URL) {
	return Number(url.port) || (url.protocol === "https:" || url.protocol === "wss:" ? 443 : 80);
}

export function checkPort(session: Session, url: URL) {
	if (session.blocked.has(portOf(url))) throw new Error("Port " + portOf(url) + " is Paseo's own and does not open here.");
}

export async function readUrl(session: Session, raw: string, from: string | null, init: { method?: string; headers?: Record<string, string>; body?: Buffer } = {}): Promise<Answer> {
	let url = new URL(raw);
	if (url.origin === FILE_ORIGIN) {
		// Only a file page may read files.
		if (from && !from.startsWith(FILE_ORIGIN + "/")) throw new Error("A web page cannot read files.");
		return readLocal(session, url);
	}
	const origin = from ? new URL(from).origin : null;
	let method = (init.method ?? "GET").toUpperCase(), body = init.body;
	const headers: Record<string, string> = {};
	for (const [key, value] of Object.entries(init.headers ?? {})) if (!DROP_REQUEST.has(key.toLowerCase())) headers[key.toLowerCase()] = value;
	for (let hop = 0; ; hop++) {
		if (!loopback(url.href)) throw new Error("Only pages on this computer open here.");
		checkPort(session, url);
		const jar = session.cookies.get(url.host) ?? new Map<string, string>();
		const cookie = [...jar].map(([k, v]) => k + "=" + v).join("; ");
		const cross = origin !== null && origin !== url.origin;
		const sent = { ...headers, ...(cookie && !cross ? { cookie } : {}), ...(from && origin !== FILE_ORIGIN ? { referer: from } : {}),
			...(cross || method !== "GET" && method !== "HEAD" ? { origin: !origin || origin === FILE_ORIGIN ? "null" : origin } : {}) };
		const name = url.hostname.replace(/^\[|\]$/g, "");
		const first = /^(?:::1?)$/.test(name) ? "::1" : /^127\./.test(name) ? name : "127.0.0.1";
		const got = await send(url, first, method, sent, body).catch((error: NodeJS.ErrnoException) => {
			if (error.code !== "ECONNREFUSED" && error.code !== "EADDRNOTAVAIL") throw error;
			return send(url, first === "::1" ? "127.0.0.1" : "::1", method, sent, body).catch(() => { throw new Error("Nothing answers at " + url.host + ". Is the server running?"); });
		});
		for (const line of got.raw["set-cookie"] ?? []) {
			const pair = /^\s*([^=;\s]+)=([^;]*)/.exec(line);
			if (!pair) continue;
			if (/;\s*max-age=(?:0|-\d+)\b/i.test(line) || pair[2] === "") jar.delete(pair[1]); else jar.set(pair[1], pair[2]);
			session.cookies.set(url.host, jar);
		}
		// As in a browser, a page reads another port only when that server allows it.
		const allowed = got.raw["access-control-allow-origin"];
		if (cross && allowed !== "*" && allowed !== (origin === FILE_ORIGIN ? "null" : origin)) throw new Error(url.host + " does not allow this page to read it (CORS).");
		const next = got.raw.location;
		if (next && [301, 302, 303, 307, 308].includes(got.status) && hop < 5) {
			url = new URL(next, url);
			if (got.status < 307 && method !== "HEAD") { method = "GET"; body = undefined; }
			continue;
		}
		const out: Record<string, string> = {};
		for (const [key, value] of Object.entries(got.raw)) if (value !== undefined && !DROP_RESPONSE.has(key)) out[key] = Array.isArray(value) ? value.join(", ") : value;
		return { status: got.status, statusText: got.statusText, url: url.href, headers: out, body: got.body };
	}
}
