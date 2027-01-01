import { lstat, readdir, readFile, realpath } from "node:fs/promises";
import { basename, dirname, isAbsolute, join } from "node:path";
import { imagePreview } from "./image-preview";
import { GALLERY_PREVIEW, IMAGE } from "../shared/links";
import { FILE_ORIGIN, mimeOf, type Session } from "./source";

// Pass the encoded canvas ratio before iOS decodes the first frame.
export function previewRatio(mime:string,data:Buffer){
 const [w,h]=mime==="image/png"&&data.length>=24?[data.readUInt32BE(16),data.readUInt32BE(20)]:
  mime==="image/gif"&&data.length>=10?[data.readUInt16LE(6),data.readUInt16LE(8)]:[0,0];
 return w&&h?w/h:undefined;
}

// Only read absolute local image files for native chat previews.
export async function galleryStill(path:string){
	if(!isAbsolute(path)||/^[\\/]{2}/.test(path)||path.replace(/^[A-Za-z]:/,"").includes(":")
		||!GALLERY_PREVIEW.test(path)||basename(path).startsWith("."))throw Error("Invalid picture");
	const info=await lstat(path);
	if(!info.isFile()||info.size>8*1024*1024)throw Error("Use host preview");
	const data=await readFile(path);
	const mime=mimeOf(path);
	const valid=mime==="image/gif"?/^GIF8[79]a$/.test(data.toString("latin1",0,6)):
		mime==="image/png"?data.subarray(0,8).toString("hex")==="89504e470d0a1a0a":
		mime==="image/jpeg"?data[0]===255&&data[1]===216&&data[2]===255:
		data.toString("ascii",0,4)==="RIFF"&&data.toString("ascii",8,12)==="WEBP";
	if(!valid)throw Error("Invalid picture");
	return {mime,data};
}

// Only bundle the selected original when it fits comfortably in page.open.
export async function firstPhoto(session:Session, file:string, url:string){
	if(!/\.(?:png|jpe?g|webp|gif|avif)$/i.test(file))return;
	try{
		const limit=512*1024;
		if((await lstat(file)).size>limit)return;
		const asset=await session.assets?.get(url)?.();
		if(asset&&asset.data.length<=limit)return "data:"+asset.type+";base64,"+asset.data.toString("base64");
	}catch{/* Let the normal loader report unavailable files and support retry. */}
}

export async function album(session: Session, path: string) {
	const folder = dirname(path), selected = basename(path);
	if (!IMAGE.test(selected) || selected.startsWith(".")) throw Error("Choose a visible picture.");
	// A user can have permission to open one file without permission to list the directory.
	const entries = await readdir(folder, { withFileTypes: true }).catch(() => null);
	const names = entries?.filter(e => e.isFile() && !e.name.startsWith(".") && IMAGE.test(e.name)).map(e => e.name) ?? [selected];
	const order = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
	names.sort(order.compare);
	const index = names.indexOf(selected);
	if (index < 0) throw Error("Picture unavailable.");
	return selectedAlbum(session,names.map(name=>join(folder,name)),index);
}

export function selectedAlbum(session:Session,files:string[],index:number){
	const names=files.map(f=>basename(f));
	if(!names[index] || names.some(name=>!IMAGE.test(name)||name.startsWith("."))) throw Error("Picture unavailable.");
	const assets: NonNullable<Session["assets"]> = new Map();
	const prefix = FILE_ORIGIN + "/.lobi/" + session.id + "/";
	for (const [i, name] of names.entries()) {
		assets.set(prefix + i, async () => {
			const file = files[i];
			const info = await lstat(file);
			if (!info.isFile() || await realpath(file) !== file) throw Error("Picture unavailable.");
			if (/\.(?:hei[cf]|tiff?)$/i.test(file)) return imagePreview(file, info.size);
			if (info.size > 24 * 1024 * 1024) throw Error("24 MiB");
			return { type: mimeOf(name), data: await readFile(file) };
		});
	}
	session.assets = assets;
	return { names, index, prefix };
}
