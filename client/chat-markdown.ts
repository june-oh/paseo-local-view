// Leave ordinary messages, executable blocks and other plugins' cards to Paseo.
export type ChatPart = { text: string; block: boolean; plain?: true; language?: string };

export function chatParts(text: string): ChatPart[] | undefined {
	if (!/[#|`~*\n\[]/.test(text)) return;
	const lines = text.split(/\r?\n/);
	const parts: ChatPart[] = [];
	let cursor = 0;
	function prose(end: number) {
		const value = lines.slice(cursor, end).join("\n");
		if (value.trim()) parts.push({text:value,block:false});
	}
	let document = false;
	let start = -1, marker = "", language = "";
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		if (start >= 0) {
			const end = line.trimEnd().replace(/^ {0,3}/, "");
			if (end.length < marker.length || end[0] !== marker[0] || ![...end].every(c => c === marker[0])) continue;
			const body = lines.slice(start + 1, i).join("\n");
			const plain = /^(text|txt|plain|plaintext|plain-text)?$/i.test(language);
			if (body.trim() && (plain || /^[a-z0-9#+._-]{1,40}$/i.test(language))) {
				prose(start);
				parts.push(plain ? {text:body,block:true,plain:true} : /^(md|markdown)$/i.test(language) ? {text:body,block:true} : {text:body,block:true,language});
				cursor = i + 1;
			}
			start = -1;
			continue;
		}
		const fence = /^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line);
		if (fence) {
			marker = fence[1];
			language = fence[2].trim().split(/\s+/)[0];
			if (/^(ui|app|browser-prompt|mermaid|math|latex|diagram)$/i.test(language)) return;
			start = i;
		} else {
			if (structured(line)) document = true;
		}
	}
	if (!parts.length && (start >= 0 || !document)) return;
	prose(lines.length);
	return parts;
}

function structured(value: string) {
	return /^ {0,3}(?:#{1,6}[ \t]+\S|\|?[ \t]*:?-{3,}:?[ \t]*\|[ \t]*:?-{3,}|[-*+] \[[ xX]\] )/m.test(value);
}
