import { loopback } from "../shared/links";
import { hasCustomBlock } from "./inline-photo";
import { registerReply, type LinkSource } from "./link-dispatch";

type Open = (url: string) => void;

// The native Markdown view can open a link without sending touch events to
// its parent. Carry a per-reply key in the rendered destination only.
function format(text: string, key: string) {
	if (!/https?:\/\//i.test(text) || hasCustomBlock(text)) return text;
	function tag(url: string) {
		return url + (url.includes("#") ? "&" : "#") + "lobi-host=" + key;
	}
	let fence = "";
	let paragraph = false, table = false;
	const indents: number[] = [];
	const refs = new Map<string, {url:string; title:string}>();
	const lines = text.split("\n");
	const content = lines.map(line => {
		const body = line.replace(/^(?: {0,3}>[ \t]?)+/, "").replace(/^\s+/,s=>s.replace(/\t/g,"    "));
		if (!body.trim()) { paragraph = table = false; return false; }
		const indent = body.length - body.trimStart().length;
		while (indents.length && indent < indents[indents.length-1]) {
			indents.pop();
			paragraph = table = false;
			fence = "";
		}
		// Four spaces start code relative to the list item's content column.
		let rest = body.slice(indents.at(-1) ?? 0);
		if (fence) {
			const end = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(rest)?.[1];
			if (end?.startsWith(fence)) fence = "";
			return false;
		}
		if (/^ {0,3}(?:(?:\*\s*){3,}|(?:_\s*){3,}|(?:-\s*){3,}|=+|-+)\s*$/.test(rest)) {
			paragraph = table = false;
			return false;
		}
		const bullet = /^ {0,3}(?:[-+*]|\d+[.)]) +/.exec(rest)?.[0];
		if (bullet) {
			indents.push((indents.at(-1) ?? 0) + bullet.length);
			rest = rest.slice(bullet.length);
		}
		// Indented code cannot interrupt a paragraph.
		if (rest.startsWith("    ")) return paragraph;
		table = !bullet && rest.includes("|") && (table || (paragraph && /^[\s:|-]+$/.test(rest) && rest.includes("-")));
		paragraph = false;
		fence = /^ {0,3}(`{3,}(?!`)(?=[^`]*$)|~{3,})/.exec(rest)?.[1] ?? "";
		if (fence) return false;
		const def = /^ {0,3}\[([^\]]+)\]:\s*<?(https?:\/\/[^\s<>]+)>?(\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*$/i.exec(rest);
		if (def && loopback(def[2])) refs.set(def[1].toLowerCase(),{url:def[2],title:def[3] ?? ""});
		if (/^ {0,3}\[[^\]]+\]:/.test(rest)) return false;
		paragraph = !table && !/^ {0,3}#{1,6}(?:\s|$)/.test(rest);
		return true;
	});
	function inline(line:string) {
		// Consume the whole label and title before considering bare URLs.
		const tokens = /(`+)[\s\S]*?\1(?!`)|(!?\[(?:[^\[\]]|\[[^\]]*\])*\]\(\s*)(?:<([^<>]+)>|((?:[^\s()<>]|\([^()]*\))+))(\s*(?:"[^"]*"|'[^']*'|\([^)]*\))?\s*\))|<(https?:\/\/[^\s<>]+)>|!?\[((?:[^\[\]]|\[[^\]]*\])+)\](?:\[([^\]]*)\])?|https?:\/\/[^\s<>"`|]+/gi;
		return line.replace(tokens, (token, code, prefix, angle, plain, tail, auto, label, ref, offset) => {
			if (code || token.startsWith("!")) return token;
			if (label) {
				const def = refs.get((ref || label).toLowerCase());
				return def ? `[${label}](${tag(def.url)}${def.title})` : token;
			}
			if (prefix) {
				const dest = angle ?? plain;
				if (!loopback(dest)) return token;
				return prefix + (angle ? `<${tag(dest)}>` : tag(dest)) + tail;
			}
			if (auto) return loopback(auto) ? `[${auto}](${tag(auto)})` : token;
			const before = line.slice(0,offset);
			if (/\]\(\s*<?$/.test(before)) return token;
			let raw = token;
			let emphasis = /[*_~]+$/.exec(before)?.[0] ?? /(\*\*|__|~~|\*|_)[^*_~]*$/.exec(before)?.[1];
			let excess = (raw.match(/\)/g)?.length ?? 0) - (raw.match(/\(/g)?.length ?? 0);
			// Closing punctuation can surround emphasis or sit inside it.
			while (raw) {
				raw = raw.replace(/[.,;:!?]+$/, "");
				if (excess > 0 && raw.endsWith(")")) { raw = raw.slice(0,-1); excess--; }
				else if (emphasis && raw.endsWith(emphasis)) { raw = raw.slice(0,-emphasis.length); emphasis = undefined; }
				else if (emphasis && raw.endsWith("_")) raw = raw.replace(/_+$/, "");
				else if (/[*~]$/.test(raw)) raw = raw.replace(/[*~]+$/, "");
				else if (before.endsWith("'") && raw.endsWith("'")) raw = raw.slice(0,-1);
				else break;
			}
			if (!loopback(raw)) return token;
			return `[${raw}](${tag(raw)})` + token.slice(raw.length);
		});
	}
	const result: string[] = [];
	for (let i=0; i<lines.length;) {
		if (!content[i]) { result.push(lines[i++]); continue; }
		const start = i;
		while (content[i]) i++;
		result.push(inline(lines.slice(start,i).join("\n")));
	}
	return result.join("\n");
}

export function bindChatLinks(linking: LinkSource, open: Open) {
	const {key,stop} = registerReply(linking,open);
	return { markdown: (text: string) => format(text,key), stop };
}

export function hasLocalLink(text: string) {
	return format(text, "check") !== text;
}
