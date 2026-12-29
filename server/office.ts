import { frameLabels } from "../shared/i18n";
import { realpath, stat } from "node:fs/promises";
import { extname } from "node:path";
import { gunzipSync } from "node:zlib";
import { buffer } from "node:stream/consumers";
import { openPromise, zipSync, type Entry, type ZipFile } from "./zip.cjs";
import { FILE_ORIGIN, mimeOf, type Session } from "./source";
import { viewers } from "./office-bundles";

const MiB = 1024 * 1024;
const roots = { docx: "word/document.xml", pptx: "ppt/presentation.xml", xlsx: "xl/workbook.xml" };
const error = "Cannot preview this Office file. Check its format and password protection.";
let active = 0;

// Sparse sheets can expand to a huge rectangular array before pagination.
function sheetCells(xml: string) {
	let rows = 0, columns = 0;
	for (const m of xml.matchAll(/<(?:\w+:)?(?:c|dimension)\s[^>]*?\b(?:r|ref)\s*=\s*["'](?:[A-Z]+\d+:)?([A-Z]+)(\d+)["']/gi)) {
		let col = 0;
		for (const ch of m[1].toUpperCase()) col = col * 26 + ch.charCodeAt(0) - 64;
		columns = Math.max(columns, col);
		rows = Math.max(rows, Number(m[2]));
		if (columns > 512 || rows > 200000) throw Error("Worksheet exceeds the preview limit.");
	}
	return rows * columns;
}

async function part(zip: ZipFile, entry: Entry) {
	if (entry.isEncrypted() || entry.uncompressedSize > 24 * MiB || entry.compressedSize > 25 * MiB) throw Error(error);
	return buffer(await zip.openReadStreamPromise(entry));
}

// Keep only a ZIP entry descriptor, never a whole deck or a persistent file handle.
async function picture(path: string, size: number, modified: number, entry: Entry) {
	const info = await stat(path);
	if (info.size !== size || info.mtimeMs !== modified || await realpath(path) !== path)
		throw Error("Document changed. Reload it.");
	const zip = await openPromise(path, { autoClose: false });
	try { return { type: mimeOf(entry.fileName), data: await part(zip, entry) }; }
	finally { zip.close(); }
}

export async function officePage(session: Session, path: string, locale?: string) {
	const kind = extname(path).slice(1).toLowerCase() as keyof typeof roots;
	if (!Object.hasOwn(roots, kind) || (await realpath(path)) !== path) throw Error(error);
	const info = await stat(path);
	if (!info.isFile() || info.size > 256 * MiB) throw Error("Office preview supports files up to 256 MiB.");
	if (active >= 3) throw Error("Office preview busy. Try again.");
	active++;
	try {
		const zip = await openPromise(path, { autoClose: false, strictFileNames: true }).catch(() => { throw Error(error); });
		const parts: Record<string, Uint8Array> = Object.create(null);
		const assets: NonNullable<Session["assets"]> = new Map();
		const prefix = FILE_ORIGIN + "/.lobi/" + session.id + "/";
		let bytes = 0, cells = 0;
		try {
			if (zip.entryCount > 10000) throw Error("Too many document parts.");
			for await (const entry of zip.eachEntry()) {
				const name = entry.fileName;
				if (name.endsWith("/")) continue;
				if (entry.isEncrypted() || /(?:^|\/)vbaProject\.bin$/i.test(name) || Object.hasOwn(parts, name)) throw Error(error);
				if (kind !== "xlsx" && /^(?:word|ppt)\/media\/[^/]+\.(?:png|jpe?g|gif|webp|bmp)$/i.test(name)) {
					const id = assets.size;
					assets.set(prefix + id, () => picture(path, info.size, info.mtimeMs, entry));
					parts[name] = Buffer.from(session.id + "/" + id);
					continue;
				}
				if (!/^(?:\[Content_Types\]\.xml|_rels\/\.rels|(?:word|ppt|xl)\/.+\.(?:xml|rels))$/.test(name)) continue;
				bytes += entry.uncompressedSize;
				if (bytes > 24 * MiB) throw Error("Document text exceeds the preview limit.");
				const data = await part(zip, entry);
				const xml = data.toString("utf8");
				if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error(error);
				if (kind === "xlsx" && /^xl\/worksheets\/[^/]+\.xml$/i.test(name)) {
					cells += sheetCells(xml);
					if (cells > 2000000) throw Error("Workbook exceeds the preview limit.");
				}
				parts[name] = data;
			}
		} finally { zip.close(); }
		if (!parts[roots[kind]] || !parts["[Content_Types].xml"]) throw Error(error);
		const payload = Buffer.from(zipSync(parts, { level: 1 })).toString("base64");
		const script = gunzipSync(Buffer.from(viewers[kind], "base64")).toString("utf8").replace(/<\/script/gi, "<\\/script");
		session.assets = assets;
		session.office = true;
		const config = JSON.stringify({ payload, prefix, count: assets.size, id: session.id });
		return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=5">' +
			'<style>body{margin:0;background:#202125;color:#ddd;font:14px system-ui}#note{padding:24px;text-align:center}</style></head>' +
			'<body><div id="note" role="status">…</div><main></main><script>window.lobiOffice=' + config + ";window.lobiOffice.ui=" + frameLabels(locale) + ";" + script + "</script></body></html>";
	} finally { active--; }
}
