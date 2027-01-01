type Table = { rows:string[][]; align: ("left"|"center"|"right")[] };

function cells(line:string) {
	const s=line.trim().replace(/^\|/,"").replace(/(?<!\\)\|$/,"");
	return s.split(/(?<!\\)\|/).map(cell=>cell.trim().replace(/\\\|/g,"|"));
}

// Leave nested, incomplete and very large tables with Paseo.
export function splitTables(markdown:string) {
	if (!markdown.includes("|")) return;
	const lines=markdown.split(/\r?\n/);
	const parts:(string|Table)[]=[];
	let start=0, fence="";
	for(let i=0;i<lines.length-1;i++){
		const line=lines[i];
		if(fence){
			const end=line.trim();
			if(end.startsWith(fence)&&[...end].every(c=>c===fence[0])) fence="";
			continue;
		}
		const mark=/^ {0,3}(`{3,}|~{3,})/.exec(line);
		if(mark){fence=mark[1];continue;}
		if(!line.includes("|") || /^(?: {4}|\t|\s*>)/.test(line) || !/^ {0,3}\|?\s*:?-+/.test(lines[i+1]))continue;
		const divider=cells(lines[i+1]);
		const header=cells(line);
		if(divider.length<2||header.length!==divider.length||!divider.every(c=>/^:?-+:?$/.test(c)))continue;
		const rows=[header];
		let j=i+2;
		while(j<lines.length && lines[j].includes("|") && !/^\s*(?:`{3,}|~{3,}|>)/.test(lines[j])){
			const row=cells(lines[j]);
			if(row.length!==header.length)break;
			rows.push(row);j++;
		}
		if(rows.length===1||rows.length*header.length>500||lines[j]?.includes("|"))continue;
		const before=lines.slice(start,i).join("\n");
		if(before.trim())parts.push(before);
		parts.push({rows,align:divider.map(c=>c.endsWith(":")?c.startsWith(":")?"center":"right":"left")});
		start=j;i=j-1;
	}
	if(!parts.length)return;
	const after=lines.slice(start).join("\n");
	if(after.trim())parts.push(after);
	return parts;
}

// Keep simple emphasis in the same text block as plain cells. Delegate
// links, code and other rich Markdown to the host without losing actions.
export function cellRuns(value:string){
	const runs:{text:string;bold:boolean}[]=[];
	let pos=0;
	for(const m of value.matchAll(/(\*\*|__)([^*_]+?)\1/g)){
		if(m.index>pos)runs.push({text:value.slice(pos,m.index),bold:false});
		runs.push({text:m[2],bold:true});
		pos=m.index+m[0].length;
	}
	if(pos<value.length||!runs.length)runs.push({text:value.slice(pos),bold:false});
	if(runs.some(r=>/[\[\x60*_~]|https?:\/\//.test(r.text)))return;
	return runs;
}

export function widths(rows:string[][], available:number) {
	const desired=rows[0].map((_,i)=>Math.min(300,Math.max(80,...rows.map(r=>
		32+Array.from(cellRuns(r[i])?.map(v=>v.text).join("")??r[i]).reduce((n,c)=>n+(c.charCodeAt(0)>255?16:9),0)))));
	const min=desired.map(w=>Math.min(w,112));
	const total=(a:number[])=>a.reduce((x,y)=>x+y,0);
	const room=available-total(min);
	if(room<=0)return desired;
	const growth=total(desired)-total(min);
	if(growth<=room)return desired.map(w=>w+(room-growth)/desired.length);
	return min.map((w,i)=>w+room*(desired[i]-w)/growth);
}
