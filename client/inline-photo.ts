import { cleanPath, IMAGE, trimLinkBoundary } from "../shared/links";

// Correct the destination before Paseo looks it up. Keep other renderers and code intact.
export function repairFileLinks(text: string) {
	if (!/[\u200b\u2060\ufeff]|%e2%80%8b|%e2%81%a0|%ef%bb%bf/i.test(text) ||
		/^ {0,3}(?:\x60{3,}|~{3,})(?:ui|app|browser-prompt)\b/im.test(text)) return text;
	let fence = "";
	return text.split("\n").map(line => {
		if (fence) {
			if (line.trim().startsWith(fence) && [...line.trim()].every(c => c === fence[0])) fence = "";
			return line;
		}
		const marker = /^ {0,3}(\x60{3,}|~{3,})/.exec(line);
		if (marker) fence = marker[1];
		if (fence || /^(?:    |\t)/.test(line)) return line;
		return line.replace(/\x60+[^\x60]*\x60+|\]\((?:<([^<>]+)>|([^ \t\r\n()]+))\)/g,
			(token, angle, plain) => {
				const raw = angle ?? plain;
				if (!raw) return token;
				const path = trimLinkBoundary(raw);
				if (raw === path || !/\.[a-z0-9]{1,12}$/i.test(path) || !cleanPath(path) ||
					/^(?:[a-z][\w+.-]+:|[\\/]{2})|(?:^|[\\/])\.\.(?:[\\/]|$)/i.test(path)) return token;
				return angle ? "](<" + path + ">)" : "](" + path + ")";
			});
	}).join("\n");
}

export type PhotoPart = { markdown: string; path?: string; label?: string };

// Standalone pictures, with remote Markdown opt-in for the gallery. Keep other renderers' blocks and code examples intact.
export function photoParts(text: string, includeWeb = false): PhotoPart[] | undefined {
	if (!text.includes("![") || /^(?: {0,3})(?:\x60{3,}|~{3,})(?:ui|app|browser-prompt)\b/im.test(text)) return;
	const parts: PhotoPart[] = [];
	let start = 0, index = 0, fence = "";
	for (const raw of text.split("\n")) {
		const offset = index;
		index += raw.length+1;
		const line = raw.trimEnd();
		if (fence) {
			if (line.trimStart().startsWith(fence) && [...line.trim()].every(ch => ch===fence[0])) fence = "";
			continue;
		}
		const marker = /^ {0,3}(\x60{3,}|~{3,})/.exec(line);
		if (marker) { fence = marker[1]; continue; }
		const adjacent=includeWeb && line.startsWith("![") ? line.split(/(?<=\))[ \t]*(?=!\[)/) : [line];
		if(adjacent.length>1){
			const batch=adjacent.map(fragment=>photoParts(fragment,true));
			if(batch.every(group=>group?.length===1&&group[0].path)){
				const before=text.slice(start,offset);
				if(before.trim())parts.push({markdown:before});
				for(const group of batch)parts.push(group![0]);
				start=index;
			}
			continue;
		}
		const image = /^!\[([^\]\n]*)\]\((?:<([^<>]+)>|([^\s]+))\)$/.exec(line);
		if (!image) continue;
		const path = image[2] ?? image[3];
		const web = includeWeb && /^https?:\/\/[^\s<>]+$/i.test(path);
		if (!web && (!IMAGE.test(path) || !cleanPath(path) || /[?#\x00-\x1f]/.test(path) || (!image[2] && /[()]/.test(path)))) continue;
		const before = text.slice(start,offset);
		if (before.trim()) parts.push({markdown:before});
		parts.push({markdown:line,path,label:image[1] || path.split(/[\\/]/).pop()});
		start = index;
	}
	if (!parts.length) return;
	const tail = text.slice(start);
	if (tail.trim()) parts.push({markdown:tail});
	return parts;
}
