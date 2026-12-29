import { loopback } from "../shared/links";

type Open = (url: string) => void;
// Gallery versions also push their default opener onto this array.
const stock = Symbol.for("june-oh.local-view.taps");
const registry = Symbol.for("june-oh.local-view.link-dispatch");
export type LinkSource = {
	openURL(url: string): Promise<unknown>;
	[stock]?: Open[];
	[registry]?: { openers: Open[]; replies: Map<string, Open>; release(): void };
};

function dispatcher(linking: LinkSource) {
	const existing = linking[registry];
	if (existing) return existing;
	const inherited = linking[stock];
	const openers = inherited ?? (linking[stock] = []);
	const replies = new Map<string, Open>();
	const original = linking.openURL;
	function route(url: string) {
		if (loopback(url)) {
			const suffix = url.includes("#") ? /[#&]lobi-host=(lv1[a-z0-9]+)$/.exec(url) : null;
			const reply = suffix && replies.get(suffix[1]);
			const open = reply || openers.at(-1);
			if (open) {
				open(suffix ? url.slice(0,suffix.index) : url);
				return Promise.resolve(true);
			}
		}
		return original.call(linking,url);
	}
	linking.openURL = route;
	return linking[registry] = { openers, replies, release() {
		if (replies.size || openers.length || linking.openURL !== route) return;
		linking.openURL = original;
		if (!inherited) delete linking[stock];
		delete linking[registry];
	} };
}

export function registerDefault(linking: LinkSource, open: Open) {
	const state = dispatcher(linking);
	const handler = (url: string) => open(url);
	state.openers.push(handler);
	return () => {
		const at = state.openers.indexOf(handler);
		if (at >= 0) state.openers.splice(at,1);
		state.release();
	};
}

export function registerReply(linking: LinkSource, open: Open) {
	const state = dispatcher(linking);
	let key = "lv1" + (Math.random().toString(36).slice(2) || "0");
	while (state.replies.has(key)) key += "x";
	state.replies.set(key,open);
	return { key, stop() {
		if (state.replies.delete(key)) state.release();
	} };
}
