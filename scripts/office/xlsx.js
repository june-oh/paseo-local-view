import {windowRows} from "../window-rows.js";
import read from "read-excel-file/universal-single-thread";
import {root,ko,css,start,state} from "./common.js";
function column(n) {
	let value="";
	for(n++;n>0;n=Math.floor((n-1)/26)) value=String.fromCharCode(65+(n-1)%26)+value;
	return value;
}
function display(v) {
	return v instanceof Date ? v.toISOString().replace(/T00:00:00.000Z$/, "").replace("T"," ").replace(/\.000Z$/,"") : String(v??"");
}
start(async bytes=>{
	const sheets=await read(bytes);
	if(!sheets.length)throw Error("empty");
	const rowHeight=matchMedia("(pointer:coarse)").matches?44:34;
	css(`body{background:#fff;color:#20272a}main{display:flex;flex-direction:column;height:100dvh}nav{padding-right:54px;scroll-padding-right:54px;display:flex;flex:none;overflow:auto;background:#f3f6f5;border-bottom:1px solid #dae3df}button{height:44px;border:0;white-space:nowrap;padding:0 16px;font:600 14px system-ui;color:#515e5b;background:none}button[aria-current=true]{color:#096949;background:white;box-shadow:inset 0 -3px #11845d}article{flex:1;overflow:auto;min-height:0;overflow-anchor:none}td.spacer{padding:0;border:0}table.fixed{table-layout:fixed}.fixed tr>:first-child{width:58px}footer input{flex:1;min-width:70px;max-width:42%;font-size:16px;border:none;padding:9px}td.match{background:#fff2a8}table{border-spacing:0;font:14px system-ui;font-variant-numeric:tabular-nums;min-width:100%}td,th{height:${rowHeight}px;box-sizing:border-box;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:300px;min-width:104px;padding:5px 10px;border:solid #dfe5e3;border-width:0 1px 1px 0}td{cursor:pointer}td.num{text-align:right}th{position:sticky;background:#eef3f1;font:600 12px system-ui;color:#51605d;z-index:1}thead th{top:0}tr>:first-child{left:0;min-width:44px}thead th:first-child{z-index:2}td.selected{background:#ddf5ea;outline:2px solid #13805c;outline-offset:-2px}footer{display:flex;align-items:center;justify-content:space-between;border-top:1px solid #dfe5e3}footer output{max-height:88px;overflow:auto;font-size:13px;overflow-wrap:anywhere;white-space:pre-wrap;padding:6px}button:disabled{opacity:.28}`);
	const nav=document.createElement("nav"), box=document.createElement("article"), bottom=document.createElement("footer");
	const output=document.createElement("output"),input=document.createElement("input");
	input.type="search";input.placeholder=ko?"시트 검색":"Filter sheet";
	bottom.append(input,output);root.append(nav,box,bottom);
	let current=0,selected="",paint=()=>{},timer;
	const positions=new Map();
	const remember=()=>({current,selected,x:box.scrollLeft,y:box.scrollTop});
	box.onscroll=()=>paint();
	new ResizeObserver(()=>paint()).observe(box);
	sheets.forEach(({sheet},i)=>{
		const tab=document.createElement("button");tab.textContent=sheet;
		tab.onclick=()=>{
			if(!input.value)positions.set(current,remember());
			input.value="";show(i,positions.get(i));
		};nav.append(tab);
	});
	function show(i,s) {
		clearTimeout(timer);
		current=i;selected=s?.selected||"";
		const rows=sheets[i].data, n=rows.reduce((count,row)=>Math.max(count,row.length),0);
		const q=input.value.toLowerCase(),indices=[];
		for(let j=0;j<rows.length;j++)if(!q||rows[j].some(v=>display(v).toLowerCase().includes(q)))indices.push(j);
		[...nav.children].forEach((el,j)=>el.setAttribute("aria-current",String(i===j)));
		const table=document.createElement("table"), head=table.createTHead().insertRow(), body=table.createTBody();
		function label(row,text){const th=document.createElement("th");th.textContent=text;row.append(th);}
		label(head,"");for(let c=0;c<n;c++)label(head,column(c));
		output.textContent=indices.length.toLocaleString()+(ko?"행":" rows");
		function append(r){
			const row=body.insertRow();label(row,String(r+1));
			for(let c=0;c<n;c++){
				const cell=row.insertCell(),value=rows[r][c],id=column(c)+(r+1);
				cell.textContent=display(value);
				if(typeof value==="number")cell.classList.add("num");
				if(q&&cell.textContent.toLowerCase().includes(q))cell.classList.add("match");
				if(selected===id){cell.classList.add("selected");output.textContent=id+"   "+display(value);}
				cell.onclick=()=>{
					table.querySelector(".selected")?.classList.remove("selected");
					selected=id;
					cell.classList.add("selected");
					output.textContent=id+"   "+display(value);
				};
			}
		}
		box.replaceChildren(table);
		paint=()=>{};
		if(indices.length*n>6000||indices.length>1000){
			table.className="fixed";table.style.width=58+n*140+"px";
			paint=windowRows(box,body,n,indices.length,rowHeight,k=>append(indices[k]));
			paint();
		}else indices.forEach(append);
		box.scrollTo(s?.x||0,s?.y||0);paint();
	}
	input.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>show(current),150);};
	show(0);
	state(remember,s=>{if(sheets[s.current])show(s.current,s);nav.children[current].scrollIntoView({inline:"nearest"});});
});
