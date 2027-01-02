/// <reference lib="dom.asynciterable" />
/// <reference lib="dom" />
import {galleryBound} from "./gallery-runs";

// Touch and trackpad already scroll the strip. Handle only Shift+wheel and primary mouse drags.
export function mousePaging(node:HTMLElement,step:number,count:number,settle:(x:number,animated:boolean)=>void){
	const win=node.ownerDocument.defaultView!;
	const events=new AbortController();
	const options={capture:true,signal:events.signal};
	const style=node.style;
	const snap=style.scrollSnapType, cursor=style.cursor;
	let target:number|undefined;
	function restore(){
		target=undefined;
		style.scrollSnapType=snap;
	}
	node.addEventListener("scroll",()=>{
		if(target!==undefined&&Math.abs(node.scrollLeft-target)<1)restore();
	},options);
	node.addEventListener("scrollend",e=>{
		if(e.target===node&&target!==undefined&&!start)restore();
	},options);
	function go(x:number){
		target=x;
		settle(x,!win.matchMedia("(prefers-reduced-motion: reduce)").matches);
		if(Math.abs(node.scrollLeft-x)<1)restore();
	}
	// Shift+wheel can arrive on either axis. Page once per burst without
	// restarting the smooth scroll on each tick. Reversal is immediate.
	let wheelTime=-Infinity,direction=0;
	node.addEventListener("wheel",e=>{
		if(start)return;
		if(!e.shiftKey||e.ctrlKey||e.metaKey||e.altKey||!e.cancelable){
			direction=0;
			restore();
			return;
		}
		const dir=Math.sign(Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY);
		if(!dir)return;
		e.preventDefault();
		const repeat=direction===dir&&e.timeStamp-wheelTime<160;
		wheelTime=e.timeStamp;
		direction=dir;
		if(repeat)return;
		const current=Math.round((target??node.scrollLeft)/step);
		const next=current+dir;
		if(next>=0&&next<count)go(next*step);
	},{...options,passive:false});
	let start:PointerEvent|undefined, home=0, left=0, moved=false;
	let lastX=0,lastTime=0,speed=0;
	function finish(e?:PointerEvent){
		if(!start||(e&&e.pointerId!==start.pointerId))return;
		const id=start.pointerId;
		win.removeEventListener("pointermove",move,true);
		start=undefined;
		if(!moved)return;
		if(node.hasPointerCapture(id))node.releasePointerCapture(id);
		style.cursor=cursor;
		const distance=node.scrollLeft-home*step;
		const velocity=e&&e.timeStamp-lastTime<80?speed:0;
		const advance=e?.type==="pointerup"&&
			(Math.abs(distance)>=Math.min(step*.25,140)||(Math.abs(distance)>24&&velocity*Math.sign(distance)>.5));
		go((home+(advance?Math.sign(distance):0))*step);
	}
	node.addEventListener("pointerdown",e=>{
		if(start)return;
		restore();
		direction=0;
		moved=false;
		if(e.pointerType!=="mouse"||e.button!==0||!e.isPrimary)return;
		start=e;
		win.addEventListener("pointermove",move,options);
		left=node.scrollLeft;
		home=Math.round(left/step);
		lastX=e.clientX;lastTime=e.timeStamp;speed=0;
	},options);
	node.addEventListener("dragstart",e=>{if(start)e.preventDefault()},options);
	function move(e:PointerEvent){
		if(!start||e.pointerId!==start.pointerId)return;
		if(!(e.buttons&1))return finish();
		const dx=start.clientX-e.clientX;
		if(!moved){
			const dy=Math.abs(start.clientY-e.clientY);
			if(Math.max(Math.abs(dx),dy)<6)return;
			if(dy>Math.abs(dx))return finish();
			node.setPointerCapture(e.pointerId);
			moved=true;
			style.scrollSnapType="none";
			style.cursor="grabbing";
		}
		e.preventDefault();
		speed=(lastX-e.clientX)/Math.max(1,e.timeStamp-lastTime);
		lastX=e.clientX;lastTime=e.timeStamp;
		node.scrollLeft=galleryBound(home,count,step,left+dx);
	}
	node.addEventListener("click",e=>{
		if(moved&&e.detail){e.preventDefault();e.stopPropagation();moved=false;}
	},options);
	win.addEventListener("pointerup",finish,options);
	win.addEventListener("pointercancel",finish,options);
	node.addEventListener("lostpointercapture",e=>{if(e.target===node)finish(e)},options);
	// Focus can move between pressables during pointerdown. Only window blur cancels.
	win.addEventListener("blur",()=>finish(),{signal:events.signal});
	return ()=>{events.abort();style.scrollSnapType=snap;style.cursor=cursor;};
}
