import {photoParts,repairFileLinks, type PhotoPart} from "./inline-photo";

export function fitPreview(width:number,height:number,ratio?:number){
 if(!ratio||!Number.isFinite(ratio)||ratio<=0)return {width,height};
 return {width:Math.min(width,height*ratio),height:Math.min(height,width/ratio)};
}

export type Picture = PhotoPart & {path:string};
export function imageOnly(parts?: PhotoPart[]): parts is Picture[] {
	return !!parts?.length && parts.every(p=>!!p.path);
}

export function runs(parts:PhotoPart[],group=true) {
	const result:(string|Picture[])[]=[];
	for(const part of parts){
		if(!part.path){result.push(part.markdown);continue;}
		const prev=result[result.length-1];
		const picture={...part,path:part.path};
		if(group&&Array.isArray(prev))prev.push(picture);
		else result.push([picture]);
	}
	return result;
}

type Row={timestamp:string;turnId?:string|null;item:{type:string;text?:string;messageId?:string}};
// Tool output has its own per-call image number. The live row and the
// persisted projection can have different timestamps for that same output.
export const identity=(ms:number,id:string|undefined,text:string)=>
	JSON.stringify([id?.startsWith("tool-image:")?null:ms,id,repairFileLinks(text).trim()]);

// Never infer order from component mounts: Paseo virtualizes and recycles rows.
export function galleryIndex(rows:readonly Row[]){
	const index=new Map<string,Picture[]>();
	let current:Picture[]|undefined, turn:string|null|undefined;
	const ambiguous=new Set<string>();
	const seen=new Set<string>();
	for(const row of rows){
		const {type,text,messageId}=row.item;
		if(type!=="assistant_message"||!text?.trimStart().startsWith("!["))continue;
		const key=identity(Date.parse(row.timestamp),messageId,text);
		if(seen.has(key))ambiguous.add(key);
		seen.add(key);
	}
	for(const row of rows){
		const {type,text,messageId}=row.item;
		if(type==="tool_call"||type==="reasoning")continue;
		if(turn!==row.turnId)current=undefined;
		turn=row.turnId;
		const pictures=type==="assistant_message"&&text?photoParts(repairFileLinks(text),true):undefined;
		if(!text||!imageOnly(pictures)){current=undefined;continue;}
		const key=identity(Date.parse(row.timestamp),messageId,text);
		if(ambiguous.has(key)){current=undefined;continue;}
		if(current){current.push(...pictures);index.set(key,[]);}
		else {current=[...pictures];index.set(key,current);}
	}
	return index;
}

export function galleryTarget(home:number,slots:number,step:number,distance:number){
	const delta=Math.abs(distance)>=step*.35?Math.sign(distance):0;
	return Math.max(0,Math.min(slots-1,home+delta));
}

// Clamp travel, never the set of physical slots. The same image must
// keep its position and mounted Markdown when a swipe settles.
export function galleryBound(home:number,count:number,step:number,x:number){
	return Math.max(0,(home-1)*step,Math.min(x,(home+1)*step,(count-1)*step));
}

// Once scrolling stops, the selected picture owns the final appearance.

export function restingSlide(index:number,selected:number,step:number,stride:number,sideScale:number){
	const delta=index-selected;
	return {
		opacity:delta===0 ? 1 : Math.abs(delta)===1 ? .36 : 0,
		scale:delta===0?1:sideScale,
		translateX:delta*(stride-step),
	};
}

// The two moving pictures have complementary scales, keeping their gap constant.
// Paseo Markdown fits every image inside a 320px-high box. Give wide
// desktop images more room without enlarging tall screenshots or icons.
export function desktopHeight(width:number,ratio:number,single=false){
	if(ratio<=1)return 320;
	return Math.max(320,Math.min(single?600:520,Math.round(width/ratio)));
}

// The pressable includes the empty sides of a contained portrait.
export function desktopGutter(width:number,center:number,height:number,ratio:number){
	const visible=ratio>0?Math.min(center,height*ratio):center;
	return Math.max(0,(width-visible)/2);
}

export function galleryLayout(width:number,desktop=false){
	// A 48px navigation target and the 8px gap fit in each desktop gutter.
	const peek=desktop&&width>=600?56:width>=240?Math.min(96,Math.max(48,Math.round(width*.115))):0;
	const height=Math.min(320,Math.max(216,Math.round(width*.94)));
	const sideScale=peek ? .76 : 1;
	const gap=peek?8:0;
	// Allow for the blank margins of a contained tall screenshot. Keep at
	// least one button's width of the actual next picture inside the chat.
	const limit=(width/2+height*.45*sideScale/2-48-gap)*2/(1+sideScale);
	const center=desktop ? Math.min(1000,width-2*peek) : Math.min(610,Math.max(0,width-2*peek),Math.max(236,limit));
	const stride=center*(1+sideScale)/2+gap;
	const interval=Math.min(184,Math.round(stride));
	return {center,height,peek,sideScale,gap,stride,interval};
}
