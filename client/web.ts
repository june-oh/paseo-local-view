import { Platform } from "react-native";
import { loopback } from "../shared/links";
import { hasCustomBlock } from "./inline-photo";

export function webCandidate(text: string) {
	if (hasCustomBlock(text)) return false;
	return /https?:\/\/(?:(?:[a-z0-9-]+\.)?localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[::1?\])(?=$|[^\w.-]|\.(?![\w-]))/i.test(text);
}

type Click = {
	button: number; defaultPrevented: boolean;
	metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean;
	target?: { closest?(selector: string): { getAttribute(name: string): string | null; click(): void } | null };
	preventDefault(): void;
	stopPropagation(): void;
};
type Container = {
	addEventListener(type: string, listener: (event: Click) => void, capture: boolean): void;
	removeEventListener(type: string, listener: (event: Click) => void, capture: boolean): void;
};

// Scope the capture listener to this reply. The Markdown component still owns
// selection, copying, context menus and the default action for all other links.
export function listenForLinks(ref: unknown, open: (url:string, replay:()=>void) => boolean) {
	if (Platform.OS !== "web") return;
	const node = ref as Container | null;
	if (!node?.addEventListener) return;
	let replaying = false;
	function click(event: Click) {
		if (replaying || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		const anchor = event.target?.closest?.("a[href]");
		const href = anchor?.getAttribute("href");
		if (!anchor || !href || !loopback(href)) return;
		if (!open(href, () => {
			if (anchor.getAttribute("href") !== href) return;
			replaying = true;
			try { anchor.click(); } finally { replaying = false; }
		})) return;
		event.preventDefault();
		event.stopPropagation();
	}
	node.addEventListener("click", click, true);
	return () => node.removeEventListener("click", click, true);
}
