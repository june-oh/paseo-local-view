// Turns one page into a single document the sandboxed frame can draw.
//
// Inlining styles and scripts, dropping the page's own CSP and collecting the https origins it loads
// from are adapted from Paseo Portal, server/web-viewer.ts (PortalWebViewerService.openPage).
//   https://github.com/zwpride/paseo-portal @ 968c6c3
//   Copyright 2026 zwpride, Apache License 2.0. See LICENSE and licenses/paseo-portal-NOTICE.txt.
// Changed here: pictures load after the page shows, and module scripts load in the page (see bridge.ts).
import { randomUUID } from "node:crypto";
import { bridge, WHOLE } from "./bridge";
import { SHIMS } from "./shims";
import { decodePath } from "../shared/links";
import { type Answer, mimeOf, readUrl, type Session } from "./source";

const BUDGET = 3 * 1024 * 1024;

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const unescape = (text: string) => text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, "&");
const shutScript = (code: string) => code.replace(/<\/(script)/gi, "<\\/$1");
// Inside a string literal the comment mark is escaped too. In plain code it may start a real comment.
const literal = (value: unknown) => JSON.stringify(value).replace(/<(?=[!/]|script)/gi, "\\u003c");

function attribute(attrs: string, name: string) {
	const m = new RegExp("(?:^|\\s)" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i").exec(attrs);
	return m ? unescape(m[1] ?? m[2] ?? m[3] ?? "") : null;
}
const without = (attrs: string, ...names: string[]) => names.reduce((left, name) => left.replace(new RegExp("\\s+" + name + "(?:\\s*=\\s*(?:\"[^\"]*\"|'[^']*'|[^\\s>]+))?(?=\\s|$|/)", "gi"), ""), attrs);

async function swap(text: string, pattern: RegExp, next: (m: RegExpMatchArray) => Promise<string>) {
	const found = [...text.matchAll(pattern)];
	const parts = await Promise.all(found.map(next));
	let out = "", at = 0;
	found.forEach((m, i) => { out += text.slice(at, m.index) + parts[i]; at = m.index! + m[0].length; });
	return out + text.slice(at);
}

export async function buildPage(session: Session, answer: Answer) {
	const url = answer.url;
	const type = (answer.headers["content-type"] ?? mimeOf(new URL(url).pathname)).split(";")[0].trim().toLowerCase();
	const name = decodePath(new URL(url).pathname.split("/").pop() || new URL(url).host);
	// Two quick taps on a button are two taps, not a zoom. Two fingers still zoom, and the page's own styles come later.
	const viewport = '<meta name="viewport" content="width=device-width,initial-scale=1">';
	const head = (extra = "", responsive = false) => `${responsive ? "" : viewport}<script>${shutScript(bridge(url, extra))}</script><style>html{touch-action:manipulation}</style>`;
	const none = { resourceDomains: [], connectDomains: [] };
	if (type.startsWith("image/"))
		return { title: name, csp: none, html: `<html><head>${head()}<style>html,body{margin:0;min-height:100%}body{display:flex;align-items:center;justify-content:center;min-height:100vh;background:repeating-conic-gradient(#e9e9ec 0 25%,#fff 0 50%) 0 0/20px 20px}img{max-width:100%;height:auto}</style></head><body><img alt="${escape(name)}" src="data:${type};base64,${answer.body.toString("base64")}"></body></html>` };
	if (type !== "text/html" && type !== "application/xhtml+xml") {
		let text = answer.body.toString("utf8");
		if (type.endsWith("json")) try { text = JSON.stringify(JSON.parse(text), null, 2); } catch { /* Show it as it came. */ }
		return { title: name, csp: none, html: `<html><head>${head()}<style>body{margin:0;padding:14px;background:#fff;color:#1c1c1e;font:13px/1.5 ui-monospace,Menlo,monospace}pre{margin:0;white-space:pre-wrap;word-break:break-word}</style></head><body><pre>${escape(text)}</pre></body></html>` };
	}

	// A byte order mark wins over any declared charset. Windows PowerShell writes UTF-16 reports.
	const mark = answer.body.subarray(0, 2).toString("hex");
	const charset = mark === "fffe" ? "utf-16le" : mark === "feff" ? "utf-16be" : /charset=["']?([\w-]+)/i.exec(answer.headers["content-type"] ?? "")?.[1] ?? /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(answer.body.subarray(0, 2048).toString("latin1"))?.[1] ?? "utf-8";
	let html: string;
	try { html = new TextDecoder(charset).decode(answer.body); } catch { html = answer.body.toString("utf8"); }
	// Keep script bodies opaque to document-level rewrites. JS strings may
	// contain full HTML templates, including head/base tags and inline styles.
	const scripts: string[] = [];
	const marker = "lobi-script-" + randomUUID() + "-";
	const protect = (source: string) => source.replace(/<!--[\s\S]*?-->|<script\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/script\s*>/gi,
		tag => "<!--" + marker + (scripts.push(tag) - 1) + "-->");
	const restore = (source: string) => source.replace(new RegExp("<!--" + marker + "(\\d+)-->", "g"), (_, n) => scripts[Number(n)]);
	html = protect(html);
	html = html.replace(/^\s*<!doctype[^>]*>/i, "").replace(/<meta\b[^>]*http-equiv\s*=\s*["']?content-security-policy[^>]*>/gi, "");
	const title = unescape(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1].replace(/\s+/g, " ").trim() ?? "") || name;
	const base = new URL(attribute(/<base\b([^>]*)>/i.exec(html)?.[1] ?? "", "href") ?? "", url).href;
	html = html.replace(/<base\b[^>]*>/gi, "");

	const origins = new Set<string>();
	const outside = (text: string) => {
		for (const m of text.matchAll(/(?:https:)?\/\/((?:[a-z0-9-]+\.)+[a-z]{2,})(:\d+)?(?=[/"'`)\s?]|$)/gi)) if (origins.size < 24) origins.add("https://" + m[1].toLowerCase() + (m[2] ?? "") + "/");
		if (origins.has("https://fonts.googleapis.com/")) origins.add("https://fonts.gstatic.com/");
	};
	let left = BUDGET;
	const cache = new Map<string, Promise<Answer | null>>();
	const load = (address: string, limit = BUDGET) => {
		let job = cache.get(address);
		if (!job) cache.set(address, job = readUrl(session, address, url).then(got => {
			if (got.status < 200 || got.status > 299 || got.body.length > Math.min(left, limit)) return null;
			left -= got.body.length;
			return got;
		}, () => null));
		return job;
	};
	const local = (raw: string, from: string) => {
		try { const at = new URL(raw, from); return at.origin === new URL(url).origin ? at.href : null; } catch { return null; }
	};
	const css = async (text: string, from: string, depth = 0): Promise<string> => {
		outside(text);
		text = await swap(text, /@import\s+(?:url\(\s*)?["']?([^"')\s;]+)["']?\s*\)?([^;]*);/gi, async m => {
			const at = local(m[1], from), got = at && depth < 4 ? await load(at) : null;
			if (!got) return m[0];
			const inner = await css(got.body.toString("utf8"), got.url, depth + 1);
			const [, , layer, supports, media] = /^(layer(?:\(([^)]*)\)|(?=\s|$)))?\s*(?:supports\(((?:[^()]|\([^()]*\))*)\))?\s*([\s\S]*)$/i.exec(m[2].trim())!;
			let out = media ? `@media ${media}{${inner}}` : inner;
			if (supports) out = `@supports (${supports}){${out}}`;
			return /^layer\b/i.test(m[2].trim()) ? `@layer ${layer ?? ""}{${out}}` : out;
		});
		return swap(text, /url\(\s*(?:"([^"]+)"|'([^']+)'|([^"')\s]+))\s*\)/gi, async m => {
			const raw = m[1] ?? m[2] ?? m[3];
			if (/^(?:data|blob|https?):|^#/i.test(raw) && !local(raw, from)) return m[0];
			const at = local(raw, from), got = at ? await load(at, 1024 * 1024) : null;
			return got ? `url("data:${(got.headers["content-type"] ?? mimeOf(at!)).split(";")[0]};base64,${got.body.toString("base64")}")` : m[0];
		});
	};

	outside(restore(html));
	html = restore(html);
	scripts.length = 0;
	const maps: string[] = [];
	// Scripts and styles go in one pass, so text inside one is never taken for the other.
	html = await swap(html, /<!--[\s\S]*?-->|<script\b([^>]*)>([\s\S]*?)<\/script\s*>|<style\b([^>]*)>([\s\S]*?)<\/style\s*>|<link\b([^>]*)>/gi, async m => {
		if (m[5] !== undefined) {
			const rel = (attribute(m[5], "rel") ?? "").toLowerCase().split(/\s+/), href = attribute(m[5], "href");
			if (/preload|modulepreload|prefetch|icon|manifest/.test(rel.join(" "))) return "";
			const at = rel.includes("stylesheet") && href ? local(href, base) : null, got = at ? await load(at) : null;
			if (!got) return m[0];
			const media = attribute(m[5], "media");
			return `<style${media ? ` media="${escape(media)}"` : ""}>${(await css(got.body.toString("utf8"), got.url)).replace(/<\/style/gi, "<\\/style")}</style>`;
		}
		if (m[4] !== undefined) return `<style${m[3]}>${(await css(m[4], base)).replace(/<\/style/gi, "<\\/style")}</style>`;
		if (m[1] === undefined) return m[0];
		const kind = (attribute(m[1], "type") ?? "").toLowerCase(), src = attribute(m[1], "src");
		if (kind === "importmap") { maps.push(m[2]); return ""; }
		if (kind === "module") return `<script>__localView.module(${literal(src ? { src } : { code: m[2] })})</script>`;
		if (!src) return `<script${m[1]}>${kind && !/javascript/.test(kind) ? m[2] : place(m[2])}</script>`;
		const at = local(src, base), got = at ? await load(at) : null;
		if (!got) return m[0];
		const code = place(got.body.toString("utf8"));
		// `defer` means nothing on an inline script, so the bridge holds the code until the page is read.
		if (/(?:^|\s)defer(?:\s|=|$)/i.test(m[1])) return `<script>__localView.later(${literal(code)})</script>`;
		return `<script${without(m[1], "src", "integrity", "crossorigin", "async")}>${shutScript(code)}</script>`;
	});
	html = await swap(protect(html), /(\sstyle\s*=\s*)("[^"]*url\([^"]*"|'[^']*url\([^']*')/gi, async m => m[1] + '"' + escape(await css(unescape(m[2].slice(1, -1)), base)) + '"');
	let start = head(`var BASE=${literal(base)},MAPS=${literal(maps)},HTML_PAGE=true;`, /<meta\b[^>]*\bname\s*=\s*["']?viewport\b/i.test(html));
	if (scripts.some(tag => /__localView\.(?:module|load)\(/.test(tag))) start += `<script>${shutScript(SHIMS)}</script>`;
	html = /<head\b[^>]*>/i.test(html) ? html.replace(/<head\b[^>]*>/i, tag => tag + start) : start + html;
	const list = [...origins];
	return { title, html: restore(html), csp: { resourceDomains: list, connectDomains: list } };
}

/** A page cannot replace `window.location` or `import()`, and in the frame neither knows the page's address. */
export function place(code: string) {
	return code.replace(/\b(window|document|globalThis|self)\.location\b/g, "$1.__localViewLocation").replace(/(^|[^.\w$"'`-])location\.(?=(?:href|origin|protocol|host|hostname|port|pathname|search|hash|reload|assign|replace|toString)\b)/g, "$1__localView.at(location).").replace(WHOLE, "$1__localView.at(location)").replace(/(^|[^.\w$])import\s*\((?=\s*["'`])/g, "$1__localView.load(");
}

// Fetch large embedded photos separately through the page's existing session.
export function deferPictures(session: Session, html: string, url: string) {
	session.assets = undefined;
	if (html.length < 256000 || !/data:image\//i.test(html)) return html;
	const prefix = new URL(url).origin + "/.lobi/" + randomUUID() + "/";
	const seen = new Map<string,string>();
	const assets: NonNullable<Session["assets"]> = new Map();
	const result = html.replace(/<!--[\s\S]*?-->|<(script|style|textarea)\b[^>]*>[\s\S]*?<\/\1\s*>|<img\b[^>]*>/gi, tag => {
		if (!/^<img\b/i.test(tag)) return tag;
		return tag.replace(/\ssrc\s*=\s*(["'])data:(image\/(?:jpeg|png|webp|avif|gif));base64,([A-Za-z0-9+/=]+)\1/i,
			(attr: string, _quote: string, type: string, encoded: string) => {
				if (encoded.length < 16000) return attr;
				let src = seen.get(encoded);
				if (!src) {
					src = prefix + seen.size;
					seen.set(encoded,src);
					const data = Buffer.from(encoded,"base64");
					assets.set(src,async()=>({ type,data }));
				}
				return ' data-lobi-src="' + src + '"';
			});
	});
	if (assets.size) session.assets = assets;
	return result;
}
