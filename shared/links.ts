/** Host of the made-up address a file on the computer gets inside the viewer. */
export const FILE_HOST = "local.file";

export const OFFICE = /\.(?:docx|pptx|xlsx)$/i;
export const PDF = /\.pdf$/i;
export const HTML = /\.x?html?$/i;
export const GALLERY_PREVIEW = /\.(?:png|jpe?g|gif|webp)$/i;
export const IMAGE = /\.(?:png|jpe?g|gif|webp|svg|avif|bmp|ico|heic|heif|tiff?)$/i;

/** An http(s) address on this computer, or null. */
export function loopback(raw: string): URL | null {
	let url: URL;
	try { url = new URL(raw); } catch { return null; }
	if (url.protocol !== "http:" && url.protocol !== "https:") return null;
	return /^(?:localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[::1?\]|[a-z0-9-]+\.localhost)$/i.test(url.hostname) ? url : null;
}

// Chat clients sometimes insert zero-width spaces at a Markdown destination boundary.
export function trimLinkBoundary(path: string) {
	return path.replace(/^(?:[\u200b\u2060\ufeff]|%e2%80%8b|%e2%81%a0|%ef%bb%bf)+|(?:[\u200b\u2060\ufeff]|%e2%80%8b|%e2%81%a0|%ef%bb%bf)+$/gi, "");
}

/** Decodes valid escapes and keeps a literal percent sign, as in "100%.png". */
export function decodePath(text: string) {
	return text.replace(/(?:%[0-9a-f]{2})+/gi, part => { try { return decodeURIComponent(part); } catch { return part; } });
}

/** A path on the host from a link or a file URL. Null for a web address. */
export function cleanPath(raw: string): string | null {
	let path = trimLinkBoundary(raw.trim()).trim();
	if (/^(?:file|sandbox):/i.test(path)) path = path.replace(/^file:\/\/(?:localhost)?|^sandbox:/i, "");
	else if (!/^[a-z]:[\\/]/i.test(path) && /^[a-z][a-z0-9+.-]*:/i.test(path)) return null;
	if (/%[0-9a-f]{2}/i.test(path)) try { path = decodeURIComponent(path); } catch { /* A literal percent sign. */ }
	path = path.replace(/^\/(?=[A-Za-z]:[\\/])/, "");
	// Windows would sign in to the server that such a path names.
	return /^[\\/]{2}/.test(path) ? null : path || null;
}

export const AUDIO = /\.(?:mp3|m4a|wav|flac)$/i;
export const VIDEO = /\.(?:mp4|m4v|mov|webm)$/i;
