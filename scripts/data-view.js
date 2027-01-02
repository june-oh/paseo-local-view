import {windowRows} from "./window-rows.js";
import Papa from "papaparse";
import {createScanner,parseTree,SyntaxKind} from "jsonc-parser";

function el(tag,text,cls){
	const n=document.createElement(tag);
	if(text!==undefined)n.textContent=String(text);
	if(cls)n.className=cls;
	return n;
}
function button(text,action){
	const b=el("button",text);
	b.onclick=action;
	return b;
}
function pager(box,total,at,limit,move){
	const prev=button("‹",()=>move(at-limit)),next=button("›",()=>move(at+limit));
	prev.disabled=!at;
	next.disabled=at+limit>=total;
	box.replaceChildren(prev,el("span",total?(at+1)+"–"+Math.min(at+limit,total)+" / "+total:"0"),next);
}
export function csvView(main,text,ext,ko){
	const {data,errors}=Papa.parse(text,{preview:150002,delimiter:ext==="tsv"?"\t":"",delimitersToGuess:[",","\t",";","|"],skipEmptyLines:false});
	if(errors.some(e=>e.type==="Quotes"))throw Error("csv");
	if(/[\r\n]$/.test(text))data.pop();
	const width=data.reduce((w,row)=>Math.max(w,row.length),0);
	if(width>512||data.length>150000)throw Error("size");
	const bar=el("div",undefined,"controls"),total=el("span"),grid=el("section",undefined,"grid"),detail=el("div",undefined,"detail");
	let header=data.length>1,sort=-1,dir=1,query="",rows=[];
	// Ordinary sheets use one table. Only window the DOM for large ones.
	const virtual=data.length*width>6000 || data.length>1000;
	const rowHeight=matchMedia("(pointer:coarse)").matches?44:39;
	let selected="",paint=()=>{};
	const resize=new ResizeObserver(()=>paint());
	resize.observe(grid);
	grid.onscroll=()=>paint();
	const toggle=button(ko?"첫 행 제목":"Header",()=>{header=!header;sort=-1;filter(query);});
	bar.append(toggle,total);main.append(bar,grid,detail);
	const collator=new Intl.Collator(undefined,{numeric:true});
	function filter(q){
		query=q.toLowerCase();
		rows=[];
		for(let i=Number(header);i<data.length;i++)
			if(!query||data[i].some(v=>v.toLowerCase().includes(query)))rows.push(i);
		if(sort>=0)rows.sort((a,b)=>dir*collator.compare(data[a][sort]??"",data[b][sort]??""));
		draw();
	}
	function draw(){
		toggle.setAttribute("aria-pressed",String(header));
		total.textContent=rows.length.toLocaleString()+(ko?"행":" rows");
		selected="";
		const t=el("table"),h=t.createTHead().insertRow(),body=t.createTBody();
		if(virtual){
			t.style.tableLayout="fixed";
			t.style.width=(64+width*144)+"px";
			t.style.setProperty("--row-height",rowHeight+"px");
			t.className="windowed";
		}
		h.append(el("th","#"));
		for(let c=0;c<width;c++){
			const th=el("th");
			const title=(header&&data[0][c])||String(c+1);
			th.append(button(title+(sort===c?(dir>0?" ↑":" ↓"):""),()=>{dir=sort===c?-dir:1;sort=c;filter(query);}));
			h.append(th);
		}
		function appendRow(i){
			const row=body.insertRow();row.append(el("th",i+1));
			for(let c=0;c<width;c++){
				const cell=row.insertCell(),v=data[i][c]??"";
				cell.textContent=v;
				if(selected===i+":"+c)cell.classList.add("selected");
				if(query&&v.toLowerCase().includes(query))cell.classList.add("hit");
				cell.onclick=()=>{
					grid.querySelector(".selected")?.classList.remove("selected");
					selected=i+":"+c;
					cell.classList.add("selected");
					detail.textContent=(i+1)+" · "+((header&&data[0][c])||String(c+1))+"   "+v;
				};
			}
		}
		detail.textContent="";
		grid.replaceChildren(t);grid.scrollTop=0;
		if(!virtual){
			paint=()=>{};
			rows.forEach(appendRow);
			return;
		}
		paint=windowRows(grid,body,width,rows.length,rowHeight,i=>appendRow(rows[i]));
		paint();
	}
	filter.dispose=()=>resize.disconnect();
	return filter;
}

export function jsonView(main,text,ext,ko){
	text=text.replace(/^\uFEFF/,"");
	// Avoid allocating an enormous object tree from a small, very dense file.
	const scanner=createScanner(text,true);
	let depth=0,count=0;
	for(let t=scanner.scan();t!==SyntaxKind.EOF;t=scanner.scan()){
		if(t===SyntaxKind.OpenBraceToken||t===SyntaxKind.OpenBracketToken)depth++;
		if(t===SyntaxKind.CloseBraceToken||t===SyntaxKind.CloseBracketToken)depth--;
		if(depth>100||++count>200000)throw Error("size");
	}
	const errors=[];
	const root=parseTree(text,errors,{disallowComments:ext==="json",allowTrailingComma:ext==="jsonc"});
	if(!root||errors.length)throw Error("json");
	const tree=el("section",undefined,"tree"),nav=el("div",undefined,"pager");
	const bar=el("div",undefined,"controls");
	main.append(bar,tree);
	const branch=node=>node.type==="object"||node.type==="array";
	const value=node=>branch(node)?(node.type==="array"?"[ ]":"{ }")+" · "+node.children.length:
		text.slice(node.offset,node.offset+node.length);
	const children=node=>node.children.map((item,i)=>item.type==="property"?[item.children[0].value,item.children[1]]:[i,item]);
	function row(key,node,open=false){
		const line=el("div",undefined,"pair");
		const label=el("span",key,"key");
		if(!branch(node)){
			line.append(label,el("span",value(node),"val "+node.type));
			return line;
		}
		const box=el("details"),title=el("summary");
		title.append(label,el("span",value(node),"val"));
		box.append(title);
		function expand(){
			if(box.childElementCount>1)return;
			const list=children(node);
			let index=0;
			const more=button(ko?"더 보기":"More",add);
			function add(){
				more.remove();
				for(const [k,v] of list.slice(index,index+80))box.append(row(k,v));
				index+=80;
				if(index<list.length)box.append(more);
			}
			add();
		}
		box.ontoggle=()=>{if(box.open)expand();};
		if(open){box.open=true;expand();}
		return box;
	}
	function reset(){
		tree.replaceChildren(row("$",root,true));
		bar.replaceChildren(button(ko?"접기":"Collapse",()=>{tree.querySelectorAll("details").forEach(d=>d.open=false);}),
			button(ko?"처음으로":"Reset",reset));
	}
	return q=>{
		if(!q){reset();return;}
		const hits=[],needle=q.toLowerCase();
		function walk(node,path){
			if(!branch(node))return;
			for(const [key,item] of children(node)){
				const p=path+(typeof key==="number"?"["+key+"]":/[.\[\]]/.test(key)?"["+JSON.stringify(key)+"]":"."+key);
				if(String(key).toLowerCase().includes(needle)||(!branch(item)&&value(item).toLowerCase().includes(needle)))hits.push([p,item]);
				walk(item,p);
			}
		}
		if(!branch(root)&&value(root).toLowerCase().includes(needle))hits.push(["$",root]);
		walk(root,"$");
		function page(at){
			bar.replaceChildren(nav);
			pager(nav,hits.length,at,60,page);
			tree.replaceChildren(...hits.slice(at,at+60).map(([k,v])=>row(k,v)));
		}
		page(0);
	};
}
