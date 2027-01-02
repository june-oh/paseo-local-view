import { repairMissingLink } from "./repair";
import { decodePath } from "../shared/links";
import { readFile, realpath, stat } from "node:fs/promises";
import { dirname, extname, relative, resolve, sep } from "node:path";

const types = new Map(Object.entries({
	".jpg":"image/jpeg", ".jpeg":"image/jpeg", ".png":"image/png", ".gif":"image/gif",
	".webp":"image/webp", ".bmp":"image/bmp", ".avif":"image/avif",
}));

export async function markdownFile({document,target,image}:{document:string;target:string;image:boolean}) {
	const doc=await realpath(document);
	if(!/\.(md|markdown)$/i.test(doc)||!(await stat(doc)).isFile()) throw Error("Invalid Markdown document");
	const base=dirname(doc);
	const name=decodePath(target.split(/[?#]/)[0]).replaceAll("\\","/");
	if(!name || /^\/\//.test(name)||/[\0-\x1f]/.test(name)||name.replace(/^[A-Za-z]:\//,"").includes(":")) throw Error("Invalid link");
	function check(file:string){
		const parts=relative(base,file).split(sep);
		if(parts.some(part=>!part||part.startsWith(".")||part.includes(":"))) throw Error("Outside document folder");
	}
	const path=resolve(base,name);
	check(path);
	const file=await realpath(path).catch(async error=>{
		if(error.code==="ENOENT"){
			const fixed=await repairMissingLink(name,base);
			if(fixed)return realpath(fixed);
		}
		throw error;
	});
	check(file);
	const info=await stat(file);
	if(!info.isFile())throw Error("Not a file");
	if(!image)return {path:file};
	const mime=types.get(extname(file).toLowerCase());
	if(!mime||info.size>12*1024*1024)throw Error("Unsupported image");
	return {path:file,mime,data:await readFile(file)};
}
