// Render from every cell, independent of the scroll offset or phone width.
export function cellText(value:string) {
	return value.replace(/!?\[([^\]]*)\]\([^)]*\)/g,"$1")
		.replace(/(\x60+|\*\*|~~|__)(.+?)\1/g,"$2")
		.replace(/<br\s*\/?>/gi,"\n");
}

export function tableTSV(rows:string[][]) {
	return rows.map(row=>row.map(value=>{
		const s=cellText(value).replace(/[\r\n\t]+/g," ").trim();
		// A pasted answer must not execute formulas in a spreadsheet.
		return /^[=+@-]/.test(s) && !/^[+-](?=\.?\d)(?:\d+|\d{1,3}(?:,\d{3})+)?(?:\.\d+)?%?$/.test(s) ? "'"+s : s;
	}).join("\t")).join("\n");
}

type TableColors={surface0:string;surface1:string;foreground:string;border:string};

export function tableFrame(rows:string[][],align:string[],colors:TableColors) {
	const {surface0,surface1,foreground,border}=colors;
	const bold=rows.map(row=>row.map(s=>/^(\*\*|__)(.+)\1$/.test(s)));
	const data=JSON.stringify({rows:rows.map(row=>row.map(cellText)),align,bold,
		surface0,surface1,foreground,border}).replace(/</g,"\\u003c");
	if(data.length>120000)throw Error("Table too large");
	return '<script>const input='+data+';\n'+paint+'</script>';
}

// Only the fixed script below runs inside an offline HtmlFrame. No HTML from cells.
const paint=String.raw`
try {
 const {rows,align,bold,surface0,surface1,foreground,border}=input,canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");
 const font=(i,j)=>(!i||bold[i][j]?"600":"400")+" 16px -apple-system,system-ui,sans-serif";
 const width=s=>ctx.measureText(s).width;
 const sizes=rows[0].map((_,j)=>Math.min(340,Math.max(100,...rows.map((row,i)=>{
   ctx.font=font(i,j);return Math.ceil(width(row[j]))+36
 }))));
 function lines(s,limit){
   const out=[];
   for(const part of s.split("\n")){
     let line="";
     for(const ch of part){
       if(line&&width(line+ch)>limit){out.push(line);line=""}
       line+=ch
     }
     out.push(line)
   }
   return out
 }
 const cells=rows.map((row,i)=>row.map((s,j)=>{
   ctx.font=font(i,j);return lines(s,sizes[j]-32)
 }));
 const heights=cells.map(row=>20+24*Math.max(...row.map(v=>v.length)));
 const total=a=>a.reduce((s,v)=>s+v,0),w=total(sizes)+2,h=total(heights)+2;
 const scale=Math.min(2,8192/w,8192/h,Math.sqrt(8000000/(w*h)));
 if(scale<0.75)throw Error("size");
 canvas.width=Math.ceil(w*scale);canvas.height=Math.ceil(h*scale);
 // Composite translucent theme borders on the table surface, even when pasted on white.
 ctx.scale(scale,scale);ctx.fillStyle=surface0;ctx.fillRect(0,0,w+2,h+2);
 ctx.fillStyle=border;ctx.fillRect(0,0,w+2,h+2);
 let y=1;
 cells.forEach((row,i)=>{
   let x=1;ctx.textBaseline="middle";
   row.forEach((lines,j)=>{
     const a=align[j],cw=sizes[j];
     ctx.fillStyle=i?surface0:surface1;ctx.fillRect(x,y,cw-1,heights[i]-1);
     ctx.font=font(i,j);ctx.fillStyle=foreground;ctx.textAlign=a;
     const left=x+(a==="right"?cw-16:a==="center"?cw/2:16);
     lines.forEach((s,k)=>ctx.fillText(s,left,y+heights[i]/2+(k-(lines.length-1)/2)*24));
     x+=cw
   });y+=heights[i]
 });
 const data=canvas.toDataURL("image/png").split(",")[1];
 if(!data||data.length>16000000)throw Error("size");
 for(let i=0;i<data.length;i+=48000)parent.postMessage({chunk:data.slice(i,i+48000),offset:i},"*");
 parent.postMessage({length:data.length,width:canvas.width,height:canvas.height},"*");
} catch(e) {parent.postMessage({error:true},"*")}
`;
