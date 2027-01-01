import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { realpath, stat } from "node:fs/promises";
import { promisify } from "node:util";
import { FILE_ORIGIN, type Session } from "./source";

const run = promisify(execFile);
let active = 0;

async function poppler(tool: "pdfinfo" | "pdftoppm" | "pdftotext", args: string[]) {
	if (active >= 6) throw Error("PDF preview busy. Try again.");
	active++;
	try {
		const { stdout } = await run(tool, args, {
			encoding: "buffer", windowsHide: true, timeout: 20000, maxBuffer: 6 * 1024 * 1024,
			env: { ...process.env, LC_ALL: "C" },
		});
		return stdout;
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code === "ENOENT") throw Error("Install Poppler (pdfinfo, pdftoppm and pdftotext) on the Paseo computer.");
		throw Error("Cannot open this PDF. Check that it is readable and unlocked.");
	} finally { active--; }
}

export async function pdfPage(session: Session, path: string) {
	const info = await stat(path);
	if (!info.isFile() || !/\.pdf$/i.test(path)) throw Error("Choose a PDF file.");
	const summary = (await poppler("pdfinfo", ["-f","1","-l","5000",path])).toString("utf8");
	const pages = Number(/^Pages:\s+(\d+)/m.exec(summary)?.[1]);
	if (!Number.isInteger(pages) || pages < 1 || pages > 5000) throw Error("PDF preview supports 1 to 5000 pages.");
	const ratios = pageRatios(summary);
	const normal=(s:string)=>s.normalize("NFC").toLowerCase().replace(/\s+/g,"");
	let searching=false;
	session.findPages=async query=>{
		if(searching)throw Error("Search in progress.");
		searching=true;
		try{
			const now=await stat(path);
			if(now.size!==info.size||now.mtimeMs!==info.mtimeMs||await realpath(path)!==path)throw Error("PDF changed.");
			const key=normal(query), hits:number[]=[];
			for(let start=1;start<=pages;start+=250){
				const end=Math.min(start+249,pages);
				const result=await poppler("pdftotext",["-enc","UTF-8","-f",String(start),"-l",String(end),path,"-"]);
				const blocks=result.toString("utf8").split("\f");
				for(let i=0;i<=end-start;i++)if(key&&normal(blocks[i]||"").includes(key))hits.push(start+i);
			}
			return hits;
		}finally{searching=false;}
	};
	const prefix = FILE_ORIGIN + "/.lobi/" + randomUUID() + "/";
	const assets: NonNullable<Session["assets"]> = new Map();
	session.assets = assets;
	const markup: string[] = [];
	for (let i=1;i<=pages;i++) {
		const url = prefix + i + ".jpg";
		assets.set(url, async () => {
			const current = await stat(path);
			if (current.size !== info.size || current.mtimeMs !== info.mtimeMs || await realpath(path) !== path)
				throw Error("PDF changed. Reload it.");
			const page = String(i);
			const data = await poppler("pdftoppm", ["-singlefile","-f",page,"-l",page,"-scale-to","1600","-jpeg",path]);
			if (data[0] !== 255 || data[1] !== 216) throw Error("Cannot draw PDF page.");
			return { type:"image/jpeg", data };
		});
		markup.push(`<img id="page=${i}" style="aspect-ratio:${ratios.get(i) ?? "1 / 1.414"}" data-lobi-src="${url}" alt="${i} / ${pages}">`);
	}
	return `<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>
body{margin:0;background:#252627}img{display:block;width:100%;height:auto;max-width:1200px;margin:0 auto 8px;background:white;color:#444}
</style></head><body>${searchBar}${markup.join("")}${searchScript}</body></html>`;
}

// Covers and spreads often have different dimensions. Reserve each page's
// own space before its image arrives, so scrolling doesn't jump.
export function pageRatios(summary: string) {
	const ratios = new Map<number,string>();
	for (const m of summary.matchAll(/^Page(?:[ \t]+(\d+))?[ \t]+size:[ \t]+([\d.]+) x ([\d.]+)/gm)) {
		const w = Number(m[2]), h = Number(m[3]);
		if (w > 0 && h > 0) ratios.set(Number(m[1] ?? 1), w+" / "+h);
	}
	for (const m of summary.matchAll(/^Page(?:[ \t]+(\d+))?[ \t]+rot:[ \t]+(-?\d+)/gm)) {
		const i = Number(m[1] ?? 1), ratio = ratios.get(i);
		if (ratio && Math.abs(Number(m[2])) % 180 === 90) ratios.set(i, ratio.split(" / ").reverse().join(" / "));
	}
	return ratios;
}

const searchBar=String.raw`
<style>
#tools{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:4px;padding:2px 50px 5px 10px;background:#252627;color:#eee;font:13px system-ui}
#tools input{font-size:16px;flex:1;min-width:0;border:0;border-radius:9px;background:#393a3c;color:white;padding:9px}
#tools button{min-width:44px;height:44px;background:transparent;color:white;border:0;font-size:17px}
#tools button:disabled{opacity:.35}img{scroll-margin-top:50px}
</style>
<div id="tools"><input type="search" maxlength="160"><button id="run">⌕</button><span id="counter"></span><button id="prev">↑</button><button id="next">↓</button></div>`;
const searchScript=String.raw`<script>
(()=>{
 const ko=navigator.language.startsWith('ko'),get=id=>document.getElementById(id);
 const box=document.querySelector('#tools input'),run=get('run'),counter=get('counter'),prev=get('prev'),next=get('next');
 const pages=[...document.images];
 let hits=[],index=0,seq=0;
 box.placeholder=ko?'PDF 검색':'Find in PDF';run.setAttribute("aria-label",box.placeholder);
 function current(){
  let lo=0,hi=pages.length-1;
  while(lo<hi){const mid=(lo+hi)>>1;if(pages[mid].getBoundingClientRect().bottom<54)lo=mid+1;else hi=mid;}
  const rect=pages[lo].getBoundingClientRect();
  return {page:lo,offset:Math.max(0,(48-rect.top)/Math.max(1,rect.height))};
 }
 function move(n){
  if(!hits.length)return;
  index=(n+hits.length)%hits.length;
  counter.textContent=(index+1)+'/'+hits.length;
  pages[hits[index]-1].scrollIntoView({block:'start'});
 }
 function reset(){
  seq++;hits=[];counter.textContent='';prev.disabled=next.disabled=true;
 }
 box.oninput=reset;reset();
 run.onclick=async()=>{
  if(run.disabled)return;
  if(hits.length)return move(index+1);
  const q=box.value.trim();if(!q)return;
  const mine=++seq;run.disabled=true;box.blur();counter.textContent='…';
  try{
   const result=await window.__localView.findPages(q);
   if(seq!==mine)return;
   hits=result;prev.disabled=next.disabled=hits.length<2;
   if(hits.length)move(0);else counter.textContent=ko?'결과 없음':'No hits';
  }catch{if(mine===seq)counter.textContent=ko?'검색 실패':'Failed';}
  finally{run.disabled=false;}
 };
 box.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();run.click();}};
 prev.onclick=()=>move(index-1);next.onclick=()=>move(index+1);
 addEventListener('lobi-pdf-position',e=>{
  const {page,offset}=e.detail, img=pages[page];
  if(img)requestAnimationFrame(()=>scrollBy(0,img.getBoundingClientRect().top-48+img.getBoundingClientRect().height*offset));
 });
 let timer, width=innerWidth, anchor=current();
 // Safari may dispatch scroll before resize. Never sample a changed layout
 // until the old page and its fractional offset have been restored.
 addEventListener('resize',()=>{
  if(width===innerWidth||!innerWidth)return;
  width=innerWidth;
  const rect=pages[anchor.page].getBoundingClientRect();
  scrollBy(0,rect.top-48+rect.height*anchor.offset);
 });
 addEventListener('scroll',()=>{
  if(width===innerWidth)anchor=current();
  if(!timer)timer=setTimeout(()=>{
  timer=null;parent.postMessage({localView:1,op:'position',data:current()},'*');
 },140);},{passive:true});
})();
</script>`;
