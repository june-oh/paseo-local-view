import {markdownLinks} from "./markdown-links.js";
import {csvView,jsonView} from "./data-view.js";
import {Marked} from "marked";
import clean from "dompurify";
import hl from "highlight.js/lib/core";
import javascript from "highlight.js/lib/languages/javascript";
import typescript from "highlight.js/lib/languages/typescript";
import python from "highlight.js/lib/languages/python";
import json from "highlight.js/lib/languages/json";
import css from "highlight.js/lib/languages/css";
import bash from "highlight.js/lib/languages/bash";
import sql from "highlight.js/lib/languages/sql";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";

for(const [id,fn] of Object.entries({javascript,typescript,python,json,css,bash,sql,xml,yaml})) hl.registerLanguage(id,fn);
const aliases={mjs:"javascript",cjs:"javascript",jsx:"javascript",tsx:"typescript",zsh:"bash",jsonc:"json"};
let {text,ext,ko,colors,line,end,revision,readOnly,position}=JSON.parse(document.getElementById("payload").textContent);
const root=document.documentElement;
for(const [k,v] of Object.entries(colors)) root.style.setProperty("--"+k,v);
const md=["md","markdown"].includes(ext);
const main=document.querySelector("main"),mode=document.querySelector("#mode"),wrap=document.querySelector("#wrap");
const input=document.querySelector("input"),count=document.querySelector("output");
const isJson=["json","jsonc"].includes(ext);
const sheet=["csv","tsv"].includes(ext);
const structured=isJson||sheet;
let filter=null, failed=false;
let preview=!line && (sheet || md && text.length<=256000), wrapped=md||["txt","log"].includes(ext);
const escape=s=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
function highlight(source,lang) {
	const id=Object.hasOwn(aliases,lang)?aliases[lang]:lang;
	if(source.length<=128000 && hl.getLanguage(id)) {
		try{return hl.highlight(source,{language:id,ignoreIllegals:true}).value;}catch{}
	}
	return escape(source);
}
const links=markdownLinks(revision,readOnly,status,ko);
const parser=new Marked({gfm:true,renderer:{
	html({text}){return escape(text);},
	image({text,href}){return links.node(href,escape(text||(ko?"이미지":"Image")),true);},
	link({tokens,href}){return links.node(href,this.parser.parseInline(tokens));},
	code({text,lang}){return "<pre><code>"+highlight(text,(lang||"").split(/\s/)[0])+"</code></pre>";}
}});
function source(){
	const pre=document.createElement("pre");
	const lines=text.split("\n");
	pre.className="source";
	if(lines.length>12000){pre.textContent=text;}
	else {
		// Keep multi-line token spans intact by drawing line numbers in a separate gutter.
		const code=document.createElement("code");
		code.innerHTML=highlight(text,ext)+"\n";
		pre.append(code);
		const gutter=document.createElement("aside");
		gutter.setAttribute("aria-hidden","true");
		gutter.textContent=lines.map((_,i)=>i+1).join("\n");
		pre.prepend(gutter);
	}
	main.append(pre);
}
// Mark positions in a second parse so identical labels, nested lists and fenced
// examples don't move the edit to another line. Verify against the real parse.
function taskPositions(){
	const tagged=text.replace(/^([ \t>]*(?:[-+*]|\d{1,9}[.)])[ \t]+\[)([ xX])\](?=\s|$)/gm,
		(match,prefix,_,at)=>match+" LOBI"+(at+prefix.length)+" ");
	const positions=[];
	parser.walkTokens(parser.lexer(tagged),token=>{
		if(token.type==="list_item" && token.task){
			const m=/^\s*(?:[-+*]|\d+[.)])\s+\[[ xX]\] LOBI(\d+) /.exec(token.raw);
			positions.push(m?Number(m[1]):-1);
		}
	});
	return positions;
}
function verifies(next,boxes){
	let n=0, valid=true;
	parser.walkTokens(parser.lexer(next),token=>{
		if(token.type==="checkbox" && boxes[n++]?.checked!==token.checked)valid=false;
	});
	return valid && n===boxes.length;
}
const notice=document.createElement("small");
notice.id="notice";
notice.setAttribute("role","status");
notice.hidden=true;
main.before(notice);
let pending,seq=0,hide;
function status(message){
	clearTimeout(hide);
	notice.hidden=false;
	notice.textContent=message;
}
function enableTasks(article){
	const boxes=[...article.querySelectorAll('input[type="checkbox"]')];
	if(!boxes.length)return;
	const positions=taskPositions();
	boxes.forEach((box,i)=>{
		box.disabled=false;
		const label=document.createElement("label");
		box.replaceWith(label);
		label.append(box);
		while(label.nextSibling && !label.nextSibling.matches?.("ul,ol,p,table,pre,blockquote,div"))
			label.append(label.nextSibling);
		box.onchange=e=>{
			const offset=positions[i];
			const next=text.slice(0,offset)+(box.checked?"x":" ")+text.slice(offset+1);
			if(!e.isTrusted || pending || !(offset>=0) || !verifies(next,boxes)){
				box.checked=!box.checked;
				status(ko?"체크 항목의 위치를 확인할 수 없어요.":"Could not locate this task.");
				return;
			}
			mode.disabled=true;
			for(const item of boxes)item.disabled=true;
			status(ko?"저장 중…":"Saving…");
			const id=++seq;
			pending={id,box,boxes,next};
			parent.postMessage({op:"task",revision,id,offset,checked:box.checked},"*");
		};
	});
}
addEventListener("message",({data:m})=>{
	if(!pending || m?.op!=="taskResult" || m.revision!==revision || m.id!==pending.id)return;
	const {box,boxes,next}=pending;
	pending=null;
	mode.disabled=false;
	for(const item of boxes)item.disabled=false;
	if(m.ok){
		text=next;
		status(ko?"원본에 저장했어요":"Saved to file");
		hide=setTimeout(()=>notice.hidden=true,1400);
	}else{
		box.checked=!box.checked;
		status(ko?"저장하지 못했어요. 파일을 다시 열어 주세요.":"Could not save. Reopen the file.");
	}
});
function render(){
	links.clear();
	filter?.dispose?.();
	main.replaceChildren();
	filter=null;
	if(preview&&structured){
		try{filter=(ext.startsWith("json")?jsonView:csvView)(main,text,ext,ko);}
		catch{
			main.replaceChildren();failed=true;preview=false;
			status(ko?"형식 또는 크기를 확인해 주세요. 원문을 표시합니다.":"Unable to parse data. Showing source.");
		}
	}
	main.classList.toggle("data",!!filter);
	for(const id of ["wrap","prev","next"])document.getElementById(id).hidden=!!filter;
	input.placeholder=filter?(ko?"전체 검색":"Filter"):(ko?"찾기":"Find");
	if(preview&&md){
		try{
			const article=document.createElement("article");
			article.append(clean.sanitize(parser.parse(text),{RETURN_DOM_FRAGMENT:true,
				ALLOWED_TAGS:["h1","h2","h3","h4","h5","h6","p","hr","br","strong","em","u","del","blockquote","ul","ol","li","table","thead","tbody","tr","td","th","pre","code","span","input"],
				ALLOWED_ATTR:["data-lobi","class","start","align","checked","disabled","type"]}));
			for(const table of article.querySelectorAll("table")){
				const box=document.createElement("div");box.className="table";box.tabIndex=0;table.replaceWith(box);box.append(table);
			}
			if(!readOnly){enableTasks(article);links.attach(article);}
			main.append(article);
		}catch{preview=false;}
	}
	if(!preview)source();
	if(!text.length)main.textContent=ko?"빈 파일입니다.":"Empty file.";
	mode.hidden=failed||(!structured&&(!md||text.length>256000));
	mode.textContent=preview?(ko?"원문":"Source"):isJson?(ko?"트리 보기":"Tree"):sheet?(ko?"표 보기":"Table"):(ko?"미리보기":"Preview");
	setWrap();
	main.scrollTo(0,0);
	find();
	if(!preview&&line>0&&text.length){
		wrapped=false;setWrap();
		const code=main.querySelector(".source");
		const h=parseFloat(getComputedStyle(code).lineHeight);
		code.style.backgroundImage="linear-gradient(transparent "+(line-1)*h+"px,#eaa72936 "+(line-1)*h+"px "+Math.max(line,end||line)*h+"px,transparent 0)";
		main.scrollTop=Math.max(0,(line-3)*h);
	}
}
function setWrap(){
	main.classList.toggle("wrap",wrapped);
	wrap.setAttribute("aria-pressed",String(wrapped));
}
mode.onclick=()=>{preview=!preview;render();};
wrap.onclick=()=>{wrapped=!wrapped;setWrap();};
wrap.textContent=ko?"줄바꿈":"Wrap";
input.placeholder=ko?"찾기":"Find";
let results=[],index=0,timer;
function go(n){
	if(!results.length){count.textContent=input.value?"0":"";return;}
	results[index]?.classList.remove("active");
	index=(n+results.length)%results.length;
	const hit=results[index];
	hit.classList.add("active");
	count.textContent=(index+1)+"/"+results.length+(results.length===500?"+":"");
	hit.scrollIntoView({block:"center",inline:"nearest"});
}
function find(){
	if(filter){
		results=[];count.textContent="";
		filter(input.value);
		return;
	}
	for(const m of results)m.replaceWith(document.createTextNode(m.textContent));
	main.normalize();results=[];index=0;
	const q=input.value;
	if(q){
		const re=new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),"gi");
		const walker=document.createTreeWalker(main,NodeFilter.SHOW_TEXT);
		const nodes=[];
		while(walker.nextNode())if(!walker.currentNode.parentElement.closest("aside"))nodes.push(walker.currentNode);
		for(const node of nodes){
			if(results.length>=500)break;
			const s=node.data;let last=0;
			const f=document.createDocumentFragment();
			for(const m of s.matchAll(re)){
				const hit=document.createElement("mark");hit.textContent=m[0];
				f.append(s.slice(last,m.index),hit);results.push(hit);last=m.index+q.length;
				if(results.length>=500)break;
			}
			if(last){f.append(s.slice(last));node.replaceWith(f);}
		}
	}
	go(0);
}
input.oninput=()=>{clearTimeout(timer);timer=setTimeout(find,120);};
input.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();go(index+(e.shiftKey?-1:1));}};
for(const [id,delta] of [["prev",-1],["next",1]])document.getElementById(id).onclick=()=>go(index+delta);
render();

if(!readOnly){
	const surface=()=>main.querySelector(".grid")||main;
	if(position&&!line)requestAnimationFrame(()=>surface().scrollTo(position.x,position.y));
	let timer;
	main.addEventListener("scroll",e=>{
		if(timer||e.target!==surface()||input.value)return;
		timer=setTimeout(()=>{
			timer=null;
			const {scrollLeft:x,scrollTop:y}=surface();
			if(!input.value)parent.postMessage({op:"position",revision,data:{x,y}},"*");
		},120);
	},true);
}
