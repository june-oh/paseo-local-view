import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";
import { loopback } from "../shared/links";

export const modes = ["default", "screen", "tab"] as const;
export type Mode = typeof modes[number];
const mode = z.enum(modes).default("default");
export function linksFor(hostId: string) {
	// Settings IDs allow only lowercase ASCII, but host IDs are case-sensitive.
	const key = Array.from(hostId, c => c.codePointAt(0)!.toString(16)).join("-");
	return defineSettings({
		id: `links-${key}`, scope: "device", version: 1,
		schema: z.object({ mode }),
	});
}

export type OpenTab = (page: { panelId: string; params: { path: string } }) => void;
export function openLink(choice: Mode, url: string, screen: (url: string) => void, tab?: OpenTab) {
	if (choice === "default" || !loopback(url)) return false;
	if (choice === "tab" && tab) {
		try {
			const path = url.replace(/^(https?:\/\/[^/?#]+)(?=[?#]|$)/i, "$1/");
			tab({ panelId: "local-view/page", params: { path } });
			return true;
		} catch { /* The workspace or panel can disappear while the reply is visible. */ }
	}
	screen(url);
	return true;
}
