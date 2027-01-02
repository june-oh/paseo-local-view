// The script that runs in the frame before the page's own scripts. The frame has no network, so
// requests go to the app with postMessage, over Paseo's connection, to this plugin on the computer.
//
// The idea and the shims for fetch, XMLHttpRequest, EventSource, WebSocket, history, links, forms and
// pictures are adapted from Paseo Portal, server/web-viewer.ts (buildVirtualBrowserBridgeScript).
//   https://github.com/zwpride/paseo-portal @ 968c6c3
//   Copyright 2026 zwpride, Apache License 2.0. See LICENSE and licenses/paseo-portal-NOTICE.txt.
// Changed here: rewritten more briefly on EventTarget, large answers in pieces, a stand-in for
// `location` and history, hash links, and module scripts loaded in the page with ES Module Shims
// (Portal inlines them on the host as data URLs, which the frame's CSP does not run).

// `location` used as a whole, where only the page's address can be meant: new URL(location),
// new URL("?a", location), String(location) and ${location} in a template. A plain name elsewhere may be
// a parameter, so it stays. page.ts uses the same rule for classic scripts.
export const WHOLE = /(\bnew\s+(?:\w+\.)?URL\(\s*|\bString\(\s*|\$\{\s*|\bnew\s+(?:\w+\.)?URL\((?:[^()]|\([^()]*\)){1,300}?,\s*)location(?=\s*[,)}])/g;

const SCRIPT = String.raw`
var calls = new Map(), channels = new Map(), count = 0, W = window, D = document;
var here = new URL(PAGE), nativeFetch = W.fetch && W.fetch.bind(W);
function post(m) { m.localView = 1; W.parent.postMessage(m, "*"); }
function call(op, data) {
	return new Promise(function (ok, no) {
		var id = "c" + ++count; calls.set(id, { ok: ok, no: no }); post({ id: id, op: op, data: data });
	}).then(function (r) {
		// The rest comes the same way, so each piece asks for the next one.
		return r && r.more ? call("more", { more: r.more }).then(function (p) { r.text += p.text; r.more = null; return r; }) : r;
	});
}
function bytes(b64) { var s = atob(b64), out = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; }
function base64(u8) { var s = ""; for (var i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); }
function isLocal(u) { return u.origin === here.origin || /^(localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1?\]|[a-z0-9-]+\.localhost)$/i.test(u.hostname); }
// In the frame a page's own idea of its address can be "about:srcdoc", "null" or empty.
function resolve(raw, from) {
	var s = String(raw && raw.url || raw).trim().replace(/^null(?=[\/?#])/, "").replace(/^about:(\/\/)?(?=\/)/, "").replace(/^(https?|wss?):\/\/\/+/, "/").replace(/^about:srcdoc(?:(?=(\?))|(?=#|$))/, function (_, query) { return query ? here.origin + here.pathname : here.href.split("#")[0]; });
	try { return new URL(s, from || (BASE === PAGE ? here.href : BASE)); } catch (e) { return null; }
}
function request(url, init) {
	return call("fetch", { url: url.href.split("#")[0], from: here.href.split("#")[0], method: init.method || "GET", headers: init.headers || {}, body: init.body || null, gzip: typeof DecompressionStream === "function" }).then(function (r) {
		var raw = bytes(r.text);
		if (!r.gzip) { r.bytes = raw; return r; }
		return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer().then(function (b) { r.bytes = new Uint8Array(b); return r; });
	});
}
// Pictures and media share one connection with the chat, and each request has a time limit. All at once,
// the later ones run out of time. So a few go at a time, the ones on the screen first.
var got = new Map(), blobs = new Map(), line = [], busy = 0, LANES = 3, WAITS = [1000, 3000];
function onScreen(el) {
	if (!el || !el.isConnected || !el.getClientRects().length) return false;
	var r = el.getBoundingClientRect();
	return r.bottom >= 0 && r.top <= W.innerHeight && r.right >= 0 && r.left <= W.innerWidth;
}
function next() {
	while (busy < LANES && line.length) {
		var at = line.findIndex(function (job) { return job.els.some(onScreen); });
		var job = line.splice(at < 0 ? 0 : at, 1)[0];
		busy++;
		job.run().finally(function () { busy--; next(); });
	}
}
function blobUrl(url, el) {
	var job = got.get(url.href);
	if (job) { if (el) job.els.push(el); return job.done; }
	job = { els: el ? [el] : [] };
	got.set(url.href, job);
	job.done = new Promise(function (ok, no) {
		var tries = 0;
		job.run = function () {
			return request(url, {}).then(function (r) {
				if (r.status < 200 || r.status > 299) { tries = WAITS.length; throw new Error(r.status + " " + r.statusText); }
				var blob = new Blob([r.bytes], { type: r.headers["content-type"] || "" }), made = URL.createObjectURL(blob);
				blobs.set(made, blob); job.els = [];
				ok(made);
			}).catch(function (e) {
				if (tries < WAITS.length) return void setTimeout(function () { line.push(job); next(); }, WAITS[tries++]);
				// Forget it, so that the page can ask again.
				got.delete(url.href); job.els = [];
				report("Not loaded: " + url.pathname.split("/").pop() + " (" + (e && e.message || e) + ")");
				no(e);
			});
		};
	});
	line.push(job); next();
	return job.done;
}
// A picture that arrived but does not show as a blob gets one more chance as a data URL.
W.addEventListener("error", function (e) {
	var el = e.target, src = el && el.tagName === "IMG" && el.currentSrc || "", blob = blobs.get(src.split("#")[0]);
	if (!blob || el.__data === src) return;
	el.__data = src;
	e.stopImmediatePropagation();
	var from = el.__from, name = String(from).split(/[?#]/)[0].split("/").pop(), reader = new FileReader();
	reader.onload = function () {
		if (el.__from !== from) return;
		el.addEventListener("error", function () { report("Not a picture this phone can show: " + name); }, { once: true });
		setters.IMG.set.call(el, reader.result);
	};
	reader.readAsDataURL(blob);
}, true);

// ---- errors, for the viewer's own list ----
function report(text) { post({ op: "error", data: String(text).slice(0, 600) }); }
W.addEventListener("error", function (e) { if (e.message) report(e.message + (e.lineno ? " (" + e.lineno + ")" : "")); });
var logError = console.error;
console.error = function () { report(Array.from(arguments, function (a) { return a && a.message || String(a); }).join(" ")); return logError.apply(console, arguments); };
W.addEventListener("unhandledrejection", function (e) { report(e.reason && e.reason.message || e.reason); });

// ---- fetch and XMLHttpRequest ----
W.fetch = function (input, init) {
	var url = resolve(input);
	if (!url || !/^https?:$/.test(url.protocol) || !isLocal(url)) return nativeFetch(input, init);
	var req;
	try { req = new Request("https://local.invalid/", input instanceof Request ? new Request(input, init) : init && Object.assign({}, init, { mode: undefined, duplex: init.body && init.body.getReader ? "half" : undefined })); } catch (e) { return Promise.reject(e); }
	var signal = init && init.signal || input instanceof Request && input.signal, method = (init && init.method || input.method || "GET").toUpperCase();
	return new Promise(function (ok, no) {
		function stop() { no(signal.reason || new DOMException("Aborted", "AbortError")); }
		if (signal) { if (signal.aborted) return stop(); signal.addEventListener("abort", stop, { once: true }); }
		(method === "GET" || method === "HEAD" ? Promise.resolve(new ArrayBuffer(0)) : req.arrayBuffer()).then(function (body) {
			return request(url, { method: method, headers: Object.fromEntries(req.headers), body: body.byteLength ? base64(new Uint8Array(body)) : null });
		}).then(function (r) {
			var empty = method === "HEAD" || r.status === 204 || r.status === 205 || r.status === 304;
			var res = new Response(empty ? null : r.bytes, { status: r.status, statusText: r.statusText, headers: r.headers });
			Object.defineProperty(res, "url", { value: r.url });
			ok(res);
		}).catch(function (e) { no(new TypeError(e.message)); });
	});
};
var NativeXHR = W.XMLHttpRequest;
class XHR extends EventTarget {
	constructor() { super(); this.readyState = 0; this.status = 0; this.statusText = ""; this.response = ""; this.responseText = ""; this.responseType = ""; this.responseURL = ""; this.timeout = 0; this.withCredentials = false; this.upload = new EventTarget(); this._h = {}; }
	_fire(t) { var e = new ProgressEvent(t); if (typeof this["on" + t] === "function") this["on" + t](e); this.dispatchEvent(e); }
	_state(n) { this.readyState = n; this._fire("readystatechange"); }
	open(m, u) { this._m = String(m).toUpperCase(); this._u = resolve(u); this._h = {}; this._r = null; this._off = false; this._state(1); }
	setRequestHeader(k, v) { this._h[k] = this._h[k] ? this._h[k] + ", " + v : String(v); }
	overrideMimeType() {}
	getResponseHeader(k) { return this._r && this._r.headers.get(k); }
	getAllResponseHeaders() { return this._r ? Array.from(this._r.headers, function (p) { return p[0] + ": " + p[1]; }).join("\r\n") + "\r\n" : ""; }
	abort() { if (this._off || !this.readyState || this.readyState === 4) return; this._off = true; this._state(4); this._fire("abort"); this._fire("loadend"); }
	send(body) {
		var self = this;
		if (!this._u) return this._fail();
		if (typeof Document !== "undefined" && body instanceof Document) body = new XMLSerializer().serializeToString(body);
		W.fetch(this._u.href, { method: this._m, headers: this._h, body: this._m === "GET" || this._m === "HEAD" ? undefined : body }).then(function (r) {
			return r.arrayBuffer().then(function (buf) {
				if (self._off) return;
				self._r = r; self.status = r.status; self.statusText = r.statusText; self.responseURL = r.url || self._u.href; self._state(2);
				var type = self.responseType, text = type === "arraybuffer" || type === "blob" ? "" : new TextDecoder().decode(buf);
				if (!type || type === "text") self.responseText = self.response = text;
				else if (type === "json") { try { self.response = JSON.parse(text); } catch (e) { self.response = null; } }
				else if (type === "blob") self.response = new Blob([buf], { type: r.headers.get("content-type") || "" });
				else if (type === "document") self.response = new DOMParser().parseFromString(text, "text/html");
				else self.response = buf;
				self._state(3); self._fire("progress"); self._state(4); self._fire("load"); self._fire("loadend");
			});
		}).catch(function () { if (!self._off) self._fail(); });
	}
	_fail() { this.status = 0; this._state(4); this._fire("error"); this._fire("loadend"); }
}
["UNSENT", "OPENED", "HEADERS_RECEIVED", "LOADING", "DONE"].forEach(function (k, i) { XHR[k] = XHR.prototype[k] = i; });
if (NativeXHR) W.XMLHttpRequest = XHR;
if (navigator.sendBeacon) navigator.sendBeacon = function (u, b) { W.fetch(u, { method: "POST", body: b }).catch(function () {}); return true; };

// ---- WebSocket and EventSource ----
class Channel extends EventTarget {
	_start(kind, raw, protocols) {
		var self = this, url = resolve(raw);
		this.url = url ? url.href : String(raw); this.readyState = 0; this._id = "l" + ++count;
		if (url && kind === "ws") url.protocol = /^(https|wss):$/.test(url.protocol) ? "wss:" : "ws:";
		if (!url || !isLocal(new URL(url.href.replace(/^ws/, "http")))) return void setTimeout(function () { self._on({ type: "error" }); self._on({ type: "close", code: 1006 }); });
		this.url = url.href; channels.set(this._id, this);
		post({ op: "live", id: this._id, data: { id: this._id, kind: kind, url: url.href, protocols: protocols } });
	}
	_emit(e) { if (typeof this["on" + e.type] === "function") this["on" + e.type](e); this.dispatchEvent(e); }
}
class Socket extends Channel {
	constructor(url, protocols) { super(); this.binaryType = "blob"; this.bufferedAmount = 0; this.protocol = ""; this.extensions = ""; this._start("ws", url, [].concat(protocols || [])); }
	_on(m) {
		if (m.type === "open") { this.readyState = 1; this.protocol = m.data || ""; this._emit(new Event("open")); }
		else if (m.type === "message") { var d = m.data || ""; if (m.binary) { d = bytes(d); d = this.binaryType === "arraybuffer" ? d.buffer : new Blob([d]); } this._emit(new MessageEvent("message", { data: d, origin: here.origin })); }
		else if (m.type === "error") this._emit(new Event("error"));
		else if (this.readyState !== 3) { this.readyState = 3; channels.delete(this._id); this._emit(new CloseEvent("close", { code: m.code || 1006, reason: m.data || "", wasClean: m.code === 1000 })); }
	}
	send(d) {
		if (this.readyState === 0) throw new DOMException("Still connecting", "InvalidStateError");
		if (this.readyState !== 1) return;
		var id = this._id;
		// One queue, so a Blob that takes time to read keeps its place.
		this._q = (this._q || Promise.resolve()).then(function () {
			if (typeof d === "string") return post({ op: "send", data: { id: id, data: d, binary: false } });
			return new Response(d).arrayBuffer().then(function (b) { post({ op: "send", data: { id: id, data: base64(new Uint8Array(b)), binary: true } }); });
		});
	}
	close(code, reason) { if (this.readyState > 1) return; this.readyState = 2; var self = this; this._q = (this._q || Promise.resolve()).then(function () { post({ op: "end", id: self._id }); }); setTimeout(function () { self._on({ type: "close", code: code || 1000, data: reason }); }); }
}
class Source extends Channel {
	constructor(url, o) { super(); this.withCredentials = !!(o && o.withCredentials); this._start("sse", url, []); }
	_on(m) {
		if (m.type === "open") { this.readyState = 1; this._emit(new Event("open")); }
		else if (m.type === "message") this._emit(new MessageEvent(m.name || "message", { data: m.data || "", lastEventId: m.lastId || "", origin: here.origin }));
		else if (this.readyState !== 2) { this.readyState = m.type === "close" ? 2 : 0; if (m.type === "close") channels.delete(this._id); this._emit(new Event("error")); }
	}
	close() { this.readyState = 2; channels.delete(this._id); post({ op: "end", id: this._id }); }
}
["CONNECTING", "OPEN", "CLOSING", "CLOSED"].forEach(function (k, i) { Socket[k] = Socket.prototype[k] = i; });
["CONNECTING", "OPEN", "CLOSED"].forEach(function (k, i) { Source[k] = Source.prototype[k] = i; });
W.WebSocket = Socket; W.EventSource = Source;
// The sandbox cannot present a document fullscreen. Let Lobi own the modal
// and keep its exit control accessible. Leave element/video playback alone.
var pageFull = false;
function installPageFullscreen() {
	var root = D.documentElement, nativeExit = D.exitFullscreen && D.exitFullscreen.bind(D);
	var getNative = Object.getOwnPropertyDescriptor(Document.prototype, "fullscreenElement")?.get;
	function nativeElement() { return getNative && getNative.call(D); }
	function change(full) {
		if (pageFull === full) return Promise.resolve();
		if (full && !(W.navigator.userActivation?.isActive || (W.event?.isTrusted && /^(click|keydown|touchend|pointerup)$/.test(W.event.type))))
			return Promise.reject(new DOMException("User interaction required", "NotAllowedError"));
		post({ op: "pageFullscreen", data: full });
		return Promise.resolve();
	}
	Object.defineProperties(D, {
		fullscreenElement: { configurable: true, get: function () { return nativeElement() || (pageFull ? root : null); } },
		fullscreenEnabled: { configurable: true, value: true },
		exitFullscreen: { configurable: true, value: function () {
			return nativeElement() && nativeExit ? nativeExit() : change(false);
		} }
	});
	Object.defineProperty(root, "requestFullscreen", { configurable: true, value: function () { return change(true); } });
}
if (typeof HTML_PAGE !== "undefined") installPageFullscreen();

// A native modal owns a separate WebView. Keep ordinary form edits and scroll
// coordinates in memory on this device. Skip sensitive fields and file pickers.
function viewFields() {
	return Array.from(D.querySelectorAll("input,textarea,select")).filter(function (el) {
		return /^(text|search|url|email|tel|number|date|time|range|color|checkbox|radio|textarea|select-one|select-multiple)$/.test(el.type)
			&& !/off|password|one-time-code|cc-/i.test(el.autocomplete || "") && el.form?.autocomplete !== "off";
	}).slice(0, 200);
}
function captureView() {
	var left = 64000;
	var fields = viewFields().map(function (el) {
		var value = el.value;
		if ((left -= value.length) < 0) return null;
		return { id: el.id, name: el.name, type: el.type, value: value, checked: el.checked,
			selected: el.type === "select-multiple" ? Array.from(el.selectedOptions, function (o) { return o.index; }) : null };
	});
	post({ op: "viewState", data: { x: W.scrollX, y: W.scrollY, fields: fields } });
}
function restoreView(state) {
	if (!state || !Array.isArray(state.fields)) return;
	viewFields().forEach(function (el, index) {
		var f = state.fields[index];
		if (!f || f.id !== el.id || f.name !== el.name || f.type !== el.type) return;
		if (/^(checkbox|radio)$/.test(el.type)) el.checked = f.checked;
		else if (f.selected) Array.from(el.options).forEach(function (o) { o.selected = f.selected.includes(o.index); });
		else {
			var changed = el.value !== f.value;
			el.value = f.value;
			// A slide selector drives the visible panel. Never replay ordinary form changes.
			if (changed && el.type === "select-one" && el.id === "choose" && !el.form
				&& el.closest("nav") && D.getElementById("count") && D.getElementById("fs")
				&& el.selectedIndex >= 0 && el.options.length === D.querySelectorAll("main .s").length)
				el.dispatchEvent(new Event("change"));
		}
	});
	W.requestAnimationFrame(function () { W.scrollTo(state.x, state.y); });
}
W.addEventListener("load", function () { if (here.hash && !W.scrollY) anchor(here.hash); post({ op: "viewReady" }); }, { once: true });
W.addEventListener("message", function (e) {
	var m = e.data;
	if (!m || m.localView !== 1) return;
	e.stopImmediatePropagation();
	if (m.op === "pageLayout" && typeof m.data === "boolean") {
		if (pageFull !== m.data) {
			pageFull = m.data;
			D.dispatchEvent(new Event("fullscreenchange", { bubbles: true }));
		}
		return;
	}
	if (m.op === "captureView") return captureView();
	if (m.op === "pdfPosition") return W.dispatchEvent(new CustomEvent("lobi-pdf-position",{detail:m.data}));
	if (m.op === "restoreView") return restoreView(m.data);
	if (m.op === "live") { var c = channels.get(m.id); if (c) c._on(m.event); return; }
	var w = calls.get(m.id);
	if (w) { calls.delete(m.id); if (m.error) w.no(new Error(m.error)); else w.ok(m.data); }
});

// ---- address, history and links ----
function go(raw, replace) {
	var url = resolve(raw);
	if (!url) return;
	if (url.href.split("#")[0] === here.href.split("#")[0] && url.href.includes("#")) return jump(url.hash, replace);
	if (/^https?:$/.test(url.protocol) && isLocal(url)) post({ op: "go", data: { url: url.href, replace: !!replace } });
	else if (/^(https?|mailto|tel):$/.test(url.protocol)) post({ op: "outside", data: url.href });
}
function anchor(hash) {
	var name = hash.slice(1);
	try { name = decodeURIComponent(name); } catch (e) {}
	var spot = name ? D.getElementById(name) || D.getElementsByName(name)[0] || (/^top$/i.test(name) ? D.documentElement : null) : D.documentElement;
	if (spot) spot.scrollIntoView();
}
function jump(hash, replace) {
	var old = here.href;
	here = new URL(old); here.hash = hash;
	var changed = old !== here.href;
	if (changed) {
		if (!replace) trail.length = ++at;
		trail[at] = { url: here.href, state: null };
		post({ op: "at", data: { url: here.href, depth: at } });
	}
	anchor(here.hash);
	if (!changed) return;
	// Hash routers listen for either one.
	W.dispatchEvent(new PopStateEvent("popstate", { state: null }));
	W.dispatchEvent(new HashChangeEvent("hashchange", { oldURL: old, newURL: here.href }));
}
var place = {
	assign: function (u) { go(u); }, replace: function (u) { go(u, true); }, reload: function () { post({ op: "go", data: { url: here.href, replace: true } }); }, toString: function () { return here.href; }
};
["href", "origin", "protocol", "host", "hostname", "port", "pathname", "search", "hash"].forEach(function (k) {
	Object.defineProperty(place, k, { enumerable: true, get: function () { return here[k]; }, set: function (v) {
		if (k === "href") return go(v);
		if (k === "hash") return jump(String(v)[0] === "#" ? String(v) : "#" + v);
		var u = new URL(here.href); u[k] = v; go(u.href);
	} });
});
[W, D].forEach(function (o) { Object.defineProperty(o, "__localViewLocation", { get: function () { return place; }, set: function (v) { go(v); } }); });
var trail = [{ url: here.href, state: null }], at = 0;
function record(replace) { return function (state, _, raw) {
	var url = raw == null ? here : resolve(raw);
	if (!url || url.origin !== here.origin) throw new DOMException("Another origin", "SecurityError");
	here = new URL(url.href);
	if (!replace) trail.length = ++at;
	trail[at] = { url: here.href, state: state === undefined ? null : state };
	post({ op: "at", data: { url: here.href, depth: at } });
}; }
function move(n) {
	if (!trail[at + n]) { if (n < 0) post({ op: "back" }); return; }
	var old = here.href; at += n; here = new URL(trail[at].url);
	post({ op: "at", data: { url: here.href, depth: at } });
	var hashed = old.split("#")[0] === here.href.split("#")[0] && old !== here.href;
	if (hashed) anchor(here.hash);
	W.dispatchEvent(new PopStateEvent("popstate", { state: trail[at].state }));
	if (hashed) W.dispatchEvent(new HashChangeEvent("hashchange", { oldURL: old, newURL: here.href }));
}
[["pushState", record(false)], ["replaceState", record(true)], ["back", function () { move(-1); }], ["forward", function () { move(1); }], ["go", function (n) { n ? move(n) : place.reload(); }]].forEach(function (p) { try { Object.defineProperty(history, p[0], { value: p[1], configurable: true }); } catch (e) {} });
try { Object.defineProperty(history, "state", { get: function () { return trail[at].state; } }); Object.defineProperty(history, "length", { get: function () { return trail.length; } }); } catch (e) {}
W.open = function (u) { if (u) go(u); return null; };
// Paseo's frame cancels every link click in a document listener that comes before this script. Then the
// page's router and the check below would think that somebody handled the click. Ignore that one cancel.
W.addEventListener("click", function (e) { Object.defineProperty(e, "preventDefault", { configurable: true, value: function () {} }); }, true);
D.addEventListener("click", function (e) { delete e.preventDefault; }, true);
// Bubble phase on window: the page's own handlers decide first.
W.addEventListener("click", function (e) {
	var a = e.target && e.target.closest && e.target.closest("a[href],area[href]");
	if (!a || e.defaultPrevented) return;
	var raw = a.getAttribute("href") || "";
	if (/^\s*javascript:/i.test(raw)) return;
	e.preventDefault();
	go(raw);
});
// Paseo's frame has no allow-forms. Chromium then drops a form without a submit event, and WebKit drops it
// after the event. So do the browser's own steps here, unless the event already came.
var submits = 0, Form = W.HTMLFormElement.prototype;
W.addEventListener("submit", function () { submits++; }, true);
W.addEventListener("submit", function (e) {
	if (!e.isTrusted || e.defaultPrevented) return;
	e.preventDefault();
	sendForm(e.target, e.submitter);
});
function submitForm(f, by) {
	if (!f.isConnected) return;
	if (!f.hasAttribute("novalidate") && !(by && by.formNoValidate) && !Form.reportValidity.call(f)) return;
	if (f.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true, submitter: by || null }))) sendForm(f, by);
}
// Wait until every handler of the page has run. One of them may cancel, or stop the event before window.
function submitAfter(e, f, by) {
	var before = submits;
	setTimeout(function () { if (!e.defaultPrevented && submits === before && !(by && by.disabled)) submitForm(f, by); });
}
function sends(el) { return /^(submit|image)$/.test(el.type); }
W.addEventListener("click", function (e) {
	var el = e.composedPath()[0], by = el && el.closest && el.closest("button,input");
	if (by && by.form && sends(by) && !by.disabled) submitAfter(e, by.form, by);
}, true);
// Enter clicks the submit button. Without a button, it submits a form that has one text field.
W.addEventListener("keypress", function (e) {
	var el = e.composedPath()[0], f = el && el.form;
	var text = /^(text|search|url|tel|email|password|date|month|week|time|datetime-local|number)$/;
	if (e.key !== "Enter" || !f || el.tagName !== "INPUT" || !text.test(el.type)) return;
	var all = Array.from(f.querySelectorAll("button,input")).concat(Array.from(Form.__lookupGetter__("elements").call(f)));
	if (all.some(sends) || all.some(function (x) { return x !== el && x.tagName === "INPUT" && text.test(x.type); })) return;
	submitAfter(e, f, null);
}, true);
Form.requestSubmit = function (by) { submitForm(this, by); };
Form.submit = function () { sendForm(this, null); };
function sendForm(f, by) {
	var method = (by && by.getAttribute("formmethod") || f.getAttribute("method") || "get").toLowerCase();
	if (method === "dialog") {
		var box = f.closest("dialog"), value = by && by.getAttribute("value");
		if (box && box.open) value === null ? box.close() : box.close(value);
		return;
	}
	var url = resolve(by && by.getAttribute("formaction") || f.getAttribute("action") || here.href), data = new FormData(f);
	if (by && by.name) data.append(by.name, by.value);
	if (!url) return;
	if (method !== "post") { url.search = new URLSearchParams(data).toString(); return go(url.href); }
	var body = /multipart/i.test(f.enctype) ? data : new URLSearchParams(data);
	if (!/^https?:$/.test(url.protocol) || !isLocal(url)) return report("This form sends to " + url.host + ", which this viewer does not open.");
	var made = new Response(body);
	made.arrayBuffer().then(function (b) { post({ op: "go", data: { url: url.href, form: { type: made.headers.get("content-type") || "", body: base64(new Uint8Array(b)) } } }); }).catch(function (x) { report(x.message); });
}

// ---- pictures, media, and scripts or styles added later ----
function swapUrl(proto, name) {
	var d = proto && Object.getOwnPropertyDescriptor(proto, name);
	if (!d || !d.set) return;
	Object.defineProperty(proto, name, { configurable: true, enumerable: true, get: function () { return this.__from || d.get.call(this); }, set: function (v) { if (!lend(this, name, v, d)) d.set.call(this, v); } });
	return d;
}
function lend(el, name, raw, d) {
	if (!raw || /^\s*(data|blob|javascript):/i.test(raw)) { el.__from = null; return false; }
	var url = resolve(raw);
	if (!url || !/^https?:$/.test(url.protocol) || !isLocal(url)) { el.__from = null; return false; }
	el.__from = url.href;
	blobUrl(url, el).then(function (b) { if (el.__from === url.href) d.set.call(el, b + url.hash); }, function () { el.dispatchEvent(new Event("error")); });
	return true;
}
var setters = { IMG: swapUrl(W.HTMLImageElement.prototype, "src"), SOURCE: swapUrl(W.HTMLSourceElement.prototype, "src"), VIDEO: swapUrl(W.HTMLMediaElement.prototype, "src"), SCRIPT: swapUrl(W.HTMLScriptElement.prototype, "src") };
setters.AUDIO = setters.VIDEO;
// Observe parser-created images. A script assigning .src still loads immediately.
var waitingImages = new Set(), loadingImages = 0;
function loadNear() {
	while (loadingImages < LANES && waitingImages.size) {
		var el = waitingImages.values().next().value;
		waitingImages.delete(el);
		if (!el.isConnected || el.__near) continue;
		// A previously unsized image can push the rest of the gallery offscreen.
		var box = el.getBoundingClientRect();
		if (box.top > W.innerHeight + 420 || box.bottom < -420) continue;
		near.unobserve(el);
		el.__near = true;
		loadingImages++;
		watchImage(el);
		fix(el);
	}
}
function watchImage(el) {
	var timer = setTimeout(finish,30000);
	function finish() {
		clearTimeout(timer);
		el.removeEventListener("load",finish);
		el.removeEventListener("error",finish);
		loadingImages--;
		W.requestAnimationFrame(loadNear);
	}
	el.addEventListener("load",finish);
	el.addEventListener("error",finish);
}
var near = W.IntersectionObserver && new IntersectionObserver(function (entries) {
	entries.forEach(function (e) {
		if (e.isIntersecting) waitingImages.add(e.target); else waitingImages.delete(e.target);
	});
	loadNear();
}, { rootMargin: "420px 0px" });
function fix(el) {
	var tag = el.tagName, set = el.getAttribute("srcset");
	if (tag === "IMG") {
		var deferred = el.getAttribute("data-lobi-src"), original = el.getAttribute("src");
		if (near && !el.__near && !el.__from && el.loading !== "eager" &&
			(deferred || (original && !/^(data|blob):/i.test(original) && isLocal(resolve(original) || {})))) {
			near.observe(el);
			return;
		}
		if (deferred) {
			el.removeAttribute("data-lobi-src");
			if (!original) el.src = deferred;
			return;
		}
	}
	if (set && !el.__set) {
		// The sharpest candidate is enough. Each one would cost a separate transfer.
		el.__set = true;
		var best = set.split(/,\s+|,(?=\S+\s+[\d.]+[wx])/).map(function (s) { var p = s.trim().split(/\s+/); return [p[0], parseFloat(p[1]) || 1]; }).sort(function (a, b) { return b[1] - a[1]; })[0];
		var u = best && resolve(best[0]);
		if (u && isLocal(u)) { el.removeAttribute("srcset"); if (tag === "IMG") { if (!el.getAttribute("src")) el.src = u.href; } else blobUrl(u, el).then(function (b) { el.srcset = b; }, function () {}); }
	}
	var src = el.getAttribute("src");
	if (src && setters[tag] && tag !== "SCRIPT" && !/^(data|blob):/i.test(src)) { if (el.__from !== (resolve(src) || {}).href) { if (lend(el, "src", src, setters[tag])) { if (tag === "SOURCE" && el.parentNode && el.parentNode.load) blobUrl(resolve(src), el).then(function () { el.parentNode.load(); }, function () {}); } } }
	if (tag === "VIDEO" && el.getAttribute("poster") && !/^(data|blob):/.test(el.getAttribute("poster"))) { var p = resolve(el.getAttribute("poster")); if (p && isLocal(p)) blobUrl(p, el).then(function (b) { el.poster = b; }, function () {}); }
	if (tag.toLowerCase() === "image") { var h = el.getAttribute("href") || el.getAttribute("xlink:href"); if (h && !/^(data|blob|#)/.test(h)) { var i = resolve(h); if (i && isLocal(i)) blobUrl(i, el).then(function (b) { el.setAttribute("href", b); }, function () {}); } }
	if (tag === "LINK" && /stylesheet/i.test(el.rel) && !el.__done) {
		var s = resolve(el.getAttribute("href"));
		if (s && isLocal(s)) { el.__done = true; W.fetch(s.href).then(function (r) { return r.text(); }).then(function (t) { var st = D.createElement("style"); st.textContent = t; el.after(st); el.dispatchEvent(new Event("load")); }, function () { el.dispatchEvent(new Event("error")); }); }
	}
}
var wanted = "img,source,video,audio,image,link[rel~=stylesheet]";
function scan(n) { if (n.nodeType !== 1) return; if (n.matches(wanted)) fix(n); n.querySelectorAll(wanted).forEach(fix); }
new MutationObserver(function (list) { list.forEach(function (m) { if (m.type === "attributes") { if (m.target.matches(wanted)) fix(m.target); } else m.addedNodes.forEach(scan); }); })
	.observe(D, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "srcset", "href"] });

// ---- scripts that wait: defer and module ----
// Modules load over the connection and can finish after the page is ready. A listener added late still runs.
var parsed = false, loaded = false, waiting = [], queue = Promise.resolve();
[[D, "DOMContentLoaded", function () { return parsed; }], [W, "DOMContentLoaded", function () { return parsed; }], [W, "load", function () { return loaded; }]].forEach(function (p) {
	var target = p[0], add = target.addEventListener;
	target.addEventListener = function (type, fn) { if (type === p[1] && fn && p[2]()) { var e = new Event(type); setTimeout(function () { typeof fn === "function" ? fn.call(target, e) : fn.handleEvent(e); }); return; } return add.apply(target, arguments); };
});
D.addEventListener("DOMContentLoaded", function () { waiting.splice(0).forEach(function (run) { run(); }); parsed = true; }, { capture: true });
W.addEventListener("load", function () { loaded = true; });
function whenParsed(run) { if (parsed) run(); else waiting.push(run); }
// ES Module Shims does the loading (see shims.ts). These hooks give it the page's addresses and connection.
// Plain "location" may be the page's own variable, so at() decides while the code runs.
var BARE = /(^|[^.\w$"'\x60-])location\.(?=(?:href|origin|protocol|host|hostname|port|pathname|search|hash|reload|assign|replace|toString)\b)/g;
var inline = new Map(), MODULE = /[?&]__localView=\d+$/;
function full(map) { var out = {}; Object.keys(map || {}).forEach(function (k) { var u = /^(\.{0,2}\/|[a-z][a-z0-9+.-]*:)/i.test(map[k]) && resolve(map[k], BASE); out[/^\.{0,2}\//.test(k) ? resolve(k, BASE).href : k] = u ? u.href : map[k]; }); return out; }
function rewrite(code) { return code.replace(/\b(window|document|globalThis|self)\.location\b/g, "$1.__localViewLocation").replace(BARE, "$1__localView.at(location).").replace(${WHOLE}, "$1__localView.at(location)"); }
W.esmsInitOptions = {
	shimMode: true,
	resolve: function (id, parent, next) { return next(id, /^https?:/.test(parent) ? parent : BASE); },
	meta: function (meta, url) { if (MODULE.test(url)) meta.url = BASE; },
	fetch: function (url, init) {
		var code = inline.get(url);
		if (code !== undefined) return Promise.resolve(named(rewrite(code), url));
		if (!isLocal(new URL(url))) return nativeFetch(url, init);
		return W.fetch(url).then(function (r) {
			if (!r.ok || !/javascript|typescript|^$/.test(r.headers.get("content-type") || "")) return r;
			return r.text().then(function (t) { return named(rewrite(t), r.url); });
		});
	},
	onerror: function (e) { report(e && e.message || e); }
};
function named(code, url) { var r = new Response(code, { headers: { "content-type": "text/javascript" } }); Object.defineProperty(r, "url", { value: url }); return r; }
var mapped = false;
function start(spec, from) {
	if (!mapped) {
		mapped = true;
		MAPS.forEach(function (t) { try {
			var map = JSON.parse(t), scopes = {};
			Object.keys(map.scopes || {}).forEach(function (k) { scopes[resolve(k, BASE).href] = full(map.scopes[k]); });
			W.importShim.addImportMap({ imports: full(map.imports), scopes: scopes });
		} catch (e) { report("importmap: " + e.message); } });
	}
	return W.importShim(spec, {}, from || BASE);
}
W.__localView = {
	findPages: function (query) { return call("pdfFind", query); },
	// Separate eval calls discard top-level const/let/class declarations.
	// Run classic deferred files in order in the document's shared global scope.
	later: function (code) { whenParsed(function () {
		var script = D.createElement("script");
		script.textContent = code;
		(D.head || D.documentElement).appendChild(script);
		script.remove();
	}); },
	module: function (o) {
		var url = o.src ? resolve(o.src, BASE).href : BASE.split("#")[0] + (BASE.indexOf("?") < 0 ? "?" : "&") + "__localView=" + ++count;
		if (!o.src) inline.set(url, o.code);
		whenParsed(function () { queue = queue.then(function () { return start(url); }).catch(function (e) { report(e && e.message || e); }); });
	},
	load: function (spec) { return start(String(spec)); },
	at: function (l) { return l === W.location ? place : l; }
};
`;

export function bridge(page: string, extra: string) {
	return "(function(){var PAGE=" + JSON.stringify(page) + ";" + (extra || "var BASE=PAGE,MAPS=[];") + SCRIPT + "})();";
}
