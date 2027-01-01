const config = window.lobiOffice;
const root = document.querySelector("main"), note = document.getElementById("note");
const ko = navigator.language.startsWith("ko");
const requests = new Map();
let sequence = 0, saved, done = false;
let capture = () => ({ y: scrollY, x: scrollX });
let restore = state => scrollTo(state.x, state.y);
function send(op, data, id) { parent.postMessage({localView:1, op, data, id}, "*"); }
function ask(op, data) {
	return new Promise((resolve,reject) => {
		const id = config.id + "-" + ++sequence;
		const timer = setTimeout(() => { requests.delete(id); reject(Error("timeout")); }, 30000);
		requests.set(id, msg => { clearTimeout(timer); msg.error ? reject(Error("fetch")) : resolve(msg.data); });
		send(op, data, id);
	});
}
addEventListener("message", e => {
	const m = e.data;
	if (!m || m.localView !== 1) return;
	if (m.op === "captureView") return send("viewState", capture());
	if (m.op === "restoreView") {
		saved = m.data;
		if (done && saved) restore(saved);
		return;
	}
	if (m.op) return;
	const reply = requests.get(m.id);
	if (reply) { requests.delete(m.id); reply(m); }
});
export function css(text) {
	const style = document.createElement("style");
	style.textContent = text;
	document.head.append(style);
}
export function state(get, set) { capture = get; restore = set; }
let tick;
function record(){
	if(!done||tick)return;
	tick=setTimeout(()=>{tick=null;send("position",capture());},120);
}
addEventListener("scroll",record,true);
addEventListener("click",record,true);
export {root, ko};
export async function start(render) {
	send("viewReady");
	try {
		const binary = atob(config.payload);
		delete config.payload;
		const bytes = new Uint8Array(binary.length);
		for (let i=0; i<binary.length; i++) bytes[i] = binary.charCodeAt(i);
		await render(bytes.buffer);
		note.remove();
		done = true;
		if (saved) requestAnimationFrame(() => restore(saved));
	} catch (e) {
		root.replaceChildren();
		note.textContent = ko ? "문서를 표시할 수 없어요. 파일 형식과 내용을 확인해 주세요." : "Unable to display this document. Check its format and contents.";
	}
}

// Each image in the reduced document contains a short opaque ID. Fetch the
// original only near the viewport, with two transfers at most.
export function pages(nodes, onScale) {
	if (!nodes.length) throw Error("empty");
	css("main{width:100%;height:100dvh;overflow:auto;padding:8px 0 64px;box-sizing:border-box}.paper{isolation:isolate;position:relative;z-index:0;margin:0 auto 10px;overflow:hidden;background:white;color:#151515;box-shadow:0 1px 4px #0003} .paper img{max-width:100%} .paper a{pointer-events:none} #zoom{position:fixed;right:12px;bottom:16px;background:#16181cee;color:#fff;border-radius:24px;display:flex;align-items:center;box-shadow:0 2px 12px #0002;z-index:100}#zoom button{border:0;background:none;color:inherit;min-width:44px;height:44px;font:600 18px system-ui}#zoom button:nth-child(2){font:13px system-ui}");
	const media = new Map(Array.from({length:config.count}, (_,i) => [btoa(config.id+"/"+i), i]));
	const waiting = new Map();
	let busy = 0;
	async function load(index) {
		const url = config.prefix + index;
		const res = await ask("fetch",{url,from:url,method:"GET",headers:{},body:null,gzip:false});
		const parts=[res.text];
		for (let more=res.more; more;) {
			const next=await ask("more",{more}); parts.push(next.text); more=next.more;
		}
		return "data:"+res.headers["content-type"]+";base64,"+parts.join("");
	}
	const queue = new Set(), refs = new Map();
	function pump() {
		while (busy<2 && queue.size) {
			const el=queue.values().next().value;
			queue.delete(el);
			const {index, bg}=refs.get(el);
			if (!waiting.has(index)) {
				busy++;
				waiting.set(index,load(index).finally(()=>{busy--;pump();}));
			}
			waiting.get(index).then(url=>{
				if(bg) el.style.backgroundImage='url("'+url+'")'; else el.src=url;
			}).catch(()=>{el.title=ko?"이미지 로드 실패":"Image unavailable";});
		}
	}
	const images = new IntersectionObserver(list=>{
		for(const e of list) {
			if(e.isIntersecting) {queue.add(e.target); images.unobserve(e.target);}
		}
		pump();
	},{rootMargin:"500px"});
	const papers=nodes.map(node=>{
		const paper=document.createElement("div");
		paper.className="paper";
		paper.append(node);
		root.append(paper);
		for(const el of node.querySelectorAll("img,[style*='background-image']")) {
			const bg=el.tagName!=="IMG";
			const src=bg?el.style.backgroundImage:el.getAttribute("src");
			const match=src?.match(/base64,([A-Za-z0-9+/=]+)/);
			const index=media.get(match?.[1]);
			if(index==null)continue;
			if (!bg) {el.removeAttribute("src");el.alt="";}
			else el.style.backgroundImage="none";
			refs.set(el,{index,bg});
			images.observe(el);
		}
		return {paper,node,width:node.offsetWidth};
	});
	const bar=document.createElement("div");
	bar.id="zoom";
	let zoom=1;
	function fit() {
		for(const {paper,node,width} of papers){
			const scale=Math.min(1, (document.documentElement.clientWidth-12)/Math.max(width,1))*zoom;
			node.style.zoom=scale;
			onScale?.(node,scale);
			paper.style.width=Math.ceil(width*scale)+"px";
		}
		bar.children[1].textContent=Math.round(zoom*100)+"%";
	}
	for (const [label,delta] of [["−",-.25],["100%",0],["+",.25]]) {
		const btn=document.createElement("button");
		btn.textContent=label;
		btn.onclick=()=>{
			const pos=root.scrollTop/Math.max(1,root.scrollHeight);
			zoom=delta?Math.max(1,Math.min(4,zoom+delta)):1;
			fit();
			root.scrollTo(root.scrollLeft,pos*root.scrollHeight);
		};
		bar.append(btn);
	}
	document.body.append(bar);
	fit();
	addEventListener("resize",()=>{
  // Measure before fitting the pages to the new split-view width.
  const at=root.scrollTop/Math.max(1,root.scrollHeight);
  const left=root.scrollLeft/Math.max(1,root.scrollWidth);
  fit();
  root.scrollTo(left*root.scrollWidth,at*root.scrollHeight);
 });
	state(()=>({zoom,x:root.scrollLeft,y:root.scrollTop/Math.max(1,root.scrollHeight)}),s=>{
		zoom=s.zoom||1;fit();root.scrollTo(s.x,s.y*root.scrollHeight);
	});
}
