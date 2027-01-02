import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";
import { gzip as deflate } from "node:zlib";
import type { PluginHandlerContext, PluginServerContext } from "@getpaseo/plugin/server";
import { inspectMovie, moviePart, readOriginal, closeMovie, type Movie } from "./server/movie";
import { album, selectedAlbum, galleryStill, previewRatio, firstPhoto } from "./server/photos";
import { gallery } from "./server/gallery";
import { player } from "./server/player";
import { archive } from "./shared/archive";
import { readArchive, archiveAlbum } from "./server/archive";
import { officePage } from "./server/office";
import { pdfPage } from "./server/pdf";
import { buildPage, deferPictures } from "./server/page";
import { checkPort, FILE_ORIGIN, fileUrl, portOf, readUrl, resolvePath, type Session } from "./server/source";
import { AUDIO, cleanPath, HTML, IMAGE, OFFICE, PDF, VIDEO, loopback } from "./shared/links";

import { repairMissingLink, recoverChatFile } from "./server/repair";
import { galleryImage, repairLink, documentInfo } from "./shared/rpc";
import { inspectDocument } from "./server/documents";
import { markdownFile } from "./server/markdown";
import { pdfFind, markdownAsset, live, liveSend, more, openPage, pageFetch, videoPart, videoTiming } from "./shared/rpc";

const pack = promisify<Buffer, Buffer>(deflate);
const PIECE = 900_000;
const IDLE = 60 * 60_000;

/** Paseo's own port: a page must not reach the host that runs the chats. */
function paseoPort() {
	try { return Number(/:(\d+)$/.exec(JSON.parse(readFileSync(join(process.env.PASEO_HOME?.trim() || join(homedir(), ".paseo"), "paseo.pid"), "utf8")).listen)?.[1]) || 6767; }
	catch { return 6767; }
}

export default function contribute(server: PluginServerContext) {
	const sessions = new Map<string, Session>();
	const rest = new Map<string, { text: string; at: number; used: number }>();
	const sockets = new Map<string, WebSocket>();
	const blocked = new Set([6767, paseoPort()]);

	const movies = new Map<string, Movie>();
	server.handle(videoTiming, ({ session, stage, mode, elapsed, bytes, transferMs }) => {
		if (!movies.has(session)) return false;
		const mbps = transferMs ? Math.round(bytes * 8 / transferMs / 10) / 100 : 0;
		console.info("[Lobi video]", JSON.stringify({ stage, mode, elapsed, bytes, transferMs, mbps }));
		return true;
	});
	server.handle(videoPart, async ({ session, index, stream, start, original }) => {
		const movie = movies.get(session);
		if (!movie || Date.now() - movie.used > IDLE) throw Error("Reload the video.");
		return original ? readOriginal(movie, index) : moviePart(movie, stream, index, start);
	});

	const sweep = setInterval(() => {
		const old = Date.now();
		for (const [id, movie] of movies) if (old - movie.used > IDLE) { closeMovie(movie); movies.delete(id); }

		for (const [id, s] of sessions) if (old - s.used > IDLE) sessions.delete(id);
		for (const [id, r] of rest) if (old - r.used > 120_000) rest.delete(id);
	}, 60_000);
	const cut = (text: string) => {
		if (text.length <= PIECE) return { text, more: null };
		const id = randomUUID();
		rest.set(id, { text, at: PIECE, used: Date.now() });
		return { text: text.slice(0, PIECE), more: id };
	};
	const find = (id: string) => {
		const session = sessions.get(id);
		if (!session) throw new Error("This page was open too long. Reload it.");
		session.used = Date.now();
		return session;
	};
	const folderOf = async (paseo: PluginHandlerContext["paseo"], agentId?: string) => agentId ? (await paseo.agents.ref(agentId).refresh())?.agent.cwd ?? null : null;

	server.handle(repairLink,async ({path,agentId},{paseo})=>recoverChatFile(path,await folderOf(paseo,agentId)));
	server.handle(documentInfo,async ({path,agentId},{paseo})=>inspectDocument(path,await folderOf(paseo,agentId)));
	server.handle(galleryImage,async ({path})=>{
		const {mime,data}=await galleryStill(path);
		return {mime,ratio:previewRatio(data),...cut(data.toString("base64"))};
	});
	server.handle(markdownAsset,async input=>{
		const {path,mime,data}=await markdownFile(input);
		return {path,mime,...(data?cut(data.toString("base64")):{})};
	});
	server.handle(pdfFind,({session,query})=>{
		const doc=find(session);
		if(!doc.pdf||!doc.findPages)throw Error("Open a PDF first.");
		return doc.findPages(query);
	});
	server.handle(archive, async input=>{
		const result=await readArchive(input);
		const content=result.image?.toString("base64")??result.content;
		if(content===undefined)return {items:result.items,version:result.version};
		const {text,more}=cut(content);
		return {items:result.items,version:result.version,content:text,more,mime:result.mime};
	});
	server.handle(openPage, async ({ target, agentId, session: known, form, archivePhoto, chatAlbum }, { paseo }) => {
		if(archivePhoto){
			if(form)throw Error("Invalid photo request.");
			const id=randomUUID();
			const photos:Session={id,roots:[],home:null,cookies:new Map(),blocked,used:Date.now()};
			const data=await archiveAlbum(photos,archivePhoto.path,archivePhoto.version,target);
			sessions.set(id,photos);
			return {session:id,photo:true,url:data.prefix+data.index,title:data.names[data.index],
				csp:{resourceDomains:[],connectDomains:[]},...cut(gallery(data))};
		}
		let session = known ? sessions.get(known) : undefined;
		let address: string;
		const web = loopback(target);
		if (web && web.origin !== FILE_ORIGIN) address = web.href;
		else if (target.startsWith(FILE_ORIGIN + "/")) {
			if (!session) throw new Error("This page was open too long. Reload it.");
			address = target;
		} else {
			const cwd = await folderOf(paseo, agentId);
			// "#" and "?" may belong to the file name. Only an existing file settles that.
			const whole = cleanPath(target), plain = cleanPath(target.replace(/[?#].*$/, ""));
			const named = whole !== null && whole !== plain && await stat(resolvePath(whole, cwd)).then(info => info.isFile(), () => false);
			const path = named ? whole : plain;
			if (!path) throw new Error("Only pages on this computer open here.");
			const video = VIDEO.test(path) || AUDIO.test(path), pdf = PDF.test(path);
			if (!OFFICE.test(path) && !HTML.test(path) && !IMAGE.test(path) && !video && !pdf) throw new Error("Choose HTML, an Office document, a PDF, an image, audio or a video.");
			if (video && (form || known && !movies.has(known))) throw Error("Open media directly from Paseo.");
			const requested = resolvePath(path, cwd);
			const real = await realpath(requested).catch(async error => {
				if (error.code === "ENOENT" && !known && !form) {
					const fixed = await repairMissingLink(requested,cwd);
					if (fixed) return realpath(fixed);
					return null;
				}
				throw error;
			});
			if (real === null) return {missingPath:requested};
			if (IMAGE.test(path) && !form && !known) {
				const id = randomUUID(), url = fileUrl(real);
				const photos: Session = { id, roots: [], home: null, cookies: new Map(), blocked, used: Date.now() };
				let selection;
				if(chatAlbum && chatAlbum.index<chatAlbum.paths.length){
					// The album refuses links. Only settle how Windows spells the same path, such as the drive letter's case.
					const files=await Promise.all(chatAlbum.paths.map(async raw=>{
						const name=cleanPath(raw);
						if(!name||!IMAGE.test(name))throw Error("Invalid picture.");
						const file=resolvePath(name,cwd),at=await realpath(file).catch(()=>file);
						return process.platform==="win32"&&at.toLowerCase()===file.toLowerCase()?at:file;
					}));
					files[chatAlbum.index]=real;
					selection=selectedAlbum(photos,files,chatAlbum.index);
				}
				const group = selection ?? await album(photos, real);
				const firstUrl = group.prefix + group.index;
				const initial = await firstPhoto(photos, real, firstUrl);
				const html = gallery(group,initial);
				sessions.set(id, photos);
				return { session: id, photo: true, warmPhoto: initial ? undefined : firstUrl, url, title: basename(real),
					csp: { resourceDomains: [], connectDomains: [] }, ...cut(html) };
			}
			if (OFFICE.test(path)) {
				if (form || known && !session?.office) throw Error("Open documents directly from Paseo.");
				const id = randomUUID();
				const doc: Session = { id, roots: [], home: null, cookies: new Map(), blocked, used: Date.now() };
				const html = await officePage(doc, real);
				sessions.set(id, doc);
				return { session: id, office: true, url: fileUrl(real), title: basename(real),
					csp: { resourceDomains: [], connectDomains: [] }, ...cut(html) };
			}
			if (pdf) {
				if (form || known && !session?.pdf) throw Error("Open PDFs directly from Paseo.");
				const id = randomUUID(), url = fileUrl(real);
				const doc: Session = { id, roots: [], home: null, cookies: new Map(), blocked, used: Date.now(), pdf: true };
				const html = await pdfPage(doc,real);
				const page = await buildPage(doc,{ status:200, statusText:"OK", url, headers:{"content-type":"text/html"}, body:Buffer.from(html) });
				sessions.set(id, doc);
				return { session:id, pdf:true, url, title:basename(real),  csp:page.csp, ...cut(page.html) };
			}
			if (video) {
				const movie = await inspectMovie(real);
				const id = randomUUID();
				while (movies.size >= 32) {
					const oldest = movies.keys().next().value!;
					closeMovie(movies.get(oldest)!);
					movies.delete(oldest);
				}
				movies.set(id, movie);
				return { video: true, session: id, url: fileUrl(real), title: basename(real),
					csp: { resourceDomains: [], connectDomains: [] }, ...cut(player(movie.duration, movie.audio, movie.size, movie.original, movie.audioType ? { name: basename(real), mime: movie.audioType } : undefined)) };
			}
			const home = dirname(real);
			const root = cwd ? await realpath(cwd).catch(() => null) : null;
			session = { id: randomUUID(), roots: root ? [home, root] : [home], home, cookies: new Map(), blocked, used: Date.now() };
			address = fileUrl(real) + (named ? "" : /#.*$/.exec(target)?.[0] ?? "");
		}
		session ??= { id: randomUUID(), roots: [], home: null, cookies: new Map(), blocked, used: Date.now() };
		session.used = Date.now();
		sessions.set(session.id, session);
		const answer = await readUrl(session, address, null, { headers: { accept: "text/html,application/xhtml+xml,*/*;q=0.8", ...(form ? { "content-type": form.type } : {}) },
			...(form ? { method: "POST", body: Buffer.from(form.body, "base64") } : {}) });
		if (address.startsWith(FILE_ORIGIN) && answer.status !== 200) throw new Error(answer.statusText);
		const page = await buildPage(session, answer);
		const hash = new URL(address).hash;
		return { session: session.id, url: answer.url.split("#")[0] + hash, title: page.title, csp: page.csp, ...cut(deferPictures(session, page.html, answer.url)) };
	});
	server.handle(more, ({ more: id }) => {
		const left = rest.get(id);
		if (!left) throw new Error("The rest of this answer is gone. Reload the page.");
		const text = left.text.slice(left.at, left.at + PIECE);
		left.at += PIECE; left.used = Date.now();
		if (left.at < left.text.length) return { text, more: id };
		rest.delete(id);
		return { text, more: null };
	});
	server.handle(pageFetch, async ({ session, url, from, method, headers, body, gzip }) => {
		const current = find(session);
		const asset = current.assets?.get(url);
		if (asset && method === "GET") {
			const { data,type } = await asset();
			return { status:200,statusText:"OK",url,headers:{"content-type":type},gzip:false,...cut(data.toString("base64")) };
		}
		if (current.office) throw Error("Not a document asset.");
		const got = await readUrl(current, url, from, { method, headers, body: body ? Buffer.from(body, "base64") : undefined });
		const type = got.headers["content-type"] ?? "";
		let bytes = got.body;
		// A dev server puts a source map in the file. It is most of the bytes, and nothing here reads it.
		if (/javascript|css/.test(type)) bytes = Buffer.from(bytes.toString("utf8").replace(/\n(?:\/\/|\/\*)# sourceMappingURL=data:[^\n]*\s*$/, "\n"));
		const small = gzip && bytes.length > 2000 && /text|javascript|json|xml|svg|wasm/.test(type);
		if (small) bytes = await pack(bytes);
		return { status: got.status, statusText: got.statusText, url: got.url, headers: got.headers, gzip: small, ...cut(bytes.toString("base64")) };
	});

	server.handle(live, (input, { push, signal }) => {
		const session = find(input.session), key = input.session + "/" + input.id, url = new URL(input.url);
		if (!loopback(input.url.replace(/^ws/, "http"))) throw new Error("Only pages on this computer open here.");
		checkPort(session, url);
		const say = (event: Parameters<typeof push>[0]) => { void push(event).catch(() => {}); };
		const cookie = [...session.cookies.get(url.host) ?? []].map(([k, v]) => k + "=" + v).join("; ");
		if (url.hostname === "0.0.0.0") url.hostname = "127.0.0.1";
		if (input.kind === "ws") {
			// Node's WebSocket takes headers in its options. A cookie and the page's origin are what a browser would send.
			const socket = new WebSocket(url.href, { protocols: input.protocols, headers: { origin: url.origin.replace(/^ws/, "http"), ...(cookie ? { cookie } : {}) } } as unknown as string[]);
			socket.binaryType = "arraybuffer";
			sockets.set(key, socket);
			socket.onopen = () => say({ type: "open", data: socket.protocol });
			socket.onmessage = e => say(typeof e.data === "string" ? { type: "message", data: e.data } : { type: "message", binary: true, data: Buffer.from(e.data as ArrayBuffer).toString("base64") });
			socket.onerror = () => say({ type: "error" });
			socket.onclose = e => { sockets.delete(key); say({ type: "close", code: e.code, data: e.reason }); };
			return () => { sockets.delete(key); try { socket.close(); } catch { /* It never opened. */ } };
		}
		const stop = new AbortController();
		signal.addEventListener("abort", () => stop.abort(), { once: true });
		void (async () => {
			let lastId = "", wait = 2000;
			while (!stop.signal.aborted) {
				try {
					const res = await fetch(url, { signal: stop.signal, headers: { accept: "text/event-stream", "cache-control": "no-cache", ...(cookie ? { cookie } : {}), ...(lastId ? { "last-event-id": lastId } : {}) } });
					if (!res.ok || !res.body || !/event-stream/.test(res.headers.get("content-type") ?? "")) { say({ type: "close" }); return; }
					say({ type: "open" });
					let buffer = "";
					const decoder = new TextDecoder();
					for await (const part of res.body) {
						buffer = (buffer + decoder.decode(part as Uint8Array, { stream: true })).replace(/\r\n/g, "\n");
						for (let end; (end = buffer.indexOf("\n\n")) >= 0;) {
							const block = buffer.slice(0, end); buffer = buffer.slice(end + 2);
							let name = "message"; const data: string[] = [];
							for (const line of block.split("\n")) {
								const m = /^(event|data|id|retry)(?:: ?(.*))?$/.exec(line);
								if (!m) continue;
								const value = m[2] ?? "";
								if (m[1] === "event") name = value; else if (m[1] === "data") data.push(value); else if (m[1] === "id") lastId = value; else wait = Number(value) || wait;
							}
							if (data.length) say({ type: "message", name, data: data.join("\n"), lastId });
						}
					}
				} catch { /* Try again, as a browser does. */ }
				if (stop.signal.aborted) return;
				say({ type: "error" });
				await new Promise(done => setTimeout(done, wait));
			}
		})();
		return () => stop.abort();
	});
	server.handle(liveSend, ({ session, id, data, binary }) => {
		const socket = sockets.get(session + "/" + id);
		if (socket?.readyState !== 1) return { ok: false };
		socket.send(binary ? Buffer.from(data, "base64") : data);
		return { ok: true };
	});

	return () => { clearInterval(sweep); for (const movie of movies.values()) closeMovie(movie); for (const socket of sockets.values()) try { socket.close(); } catch { /* It never opened. */ } sockets.clear(); };
}
