import { lstat, realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { AUDIO, IMAGE, VIDEO, OFFICE, PDF, HTML, trimLinkBoundary } from "../shared/links";
import { documentGroup } from "../shared/documents";
import { inside } from "./source";

// A file sheet may already have the workspace prepended to the Markdown URL.
// Never guess by basename, or strip characters within a real filename.
export async function repairMissingLink(raw: string, cwd: string | null) {
	if (!cwd || !isAbsolute(cwd) || /^[\\/]{2}/.test(cwd) || /^[\\/]{2}/.test(raw) ||
		/[\0\r\n]|(?:^|[\\/])\.\.(?:[\\/]|$)/.test(raw)) return null;
	const original = resolve(cwd,raw);
	if (!inside(cwd,original)) return null;
	const rel = relative(cwd,original);
	const fixed = trimLinkBoundary(rel);
	if (!fixed || fixed === rel || /^(?:[\\/]|[a-z]:)|[:\0]|(?:^|[\\/])\.\.?(?:[\\/]|$)/i.test(fixed)) return null;
	if (!documentGroup(fixed) && !IMAGE.test(fixed) && !AUDIO.test(fixed) && !VIDEO.test(fixed)) return null;
	try {
		await lstat(original);
		return null;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") return null;
	}
	try {
		const path = resolve(cwd,fixed);
		if (!inside(cwd,path) || !inside(await realpath(cwd),await realpath(path))) return null;
		return (await stat(path)).isFile() ? path : null;
	} catch { return null; }
}

// A wide workspace creates an ordinary file tab even when lookup failed.
// Redirect only a missing, in-workspace destination. Existing files retain
// the user's chosen handler. Do not guess by name or search other folders.
export async function recoverChatFile(raw:string,cwd:string|null){
 const corrected=await repairMissingLink(raw,cwd);
 if(corrected)return corrected;
 if(!cwd||!isAbsolute(cwd)||/^[\\/]{2}|[\0\r\n]|(?:^|[\\/])\.\.(?:[\\/]|$)/.test(raw))return null;
 const original=resolve(cwd,raw);
 if(!inside(cwd,original))return null;
 const rel=trimLinkBoundary(relative(cwd,original));
 if(!rel||/^[\\/]|:|(?:^|[\\/])\.{1,2}(?:[\\/]|$)/.test(rel))return null;
 if(![IMAGE,VIDEO,AUDIO,HTML,PDF,OFFICE].some(re=>re.test(rel)))return null;
 const candidate=resolve(cwd,rel);
 for(const path of new Set([original,candidate])){
  try{await lstat(path);return null}
  catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")return null}
 }
 return candidate;
}
