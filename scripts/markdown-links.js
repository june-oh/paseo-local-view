// GitHub drops punctuation from a heading's address and numbers the repeats.
export function findHeading(headings,slug){
	const seen=new Map();
	for(const h of headings){
		const text=h.textContent.trim().toLowerCase();
		const base=text.replace(/[^\p{L}\p{M}\p{N}\p{Pc}\-\s]/gu,"").replace(/\s/g,"-");
		const n=seen.get(base)??0;
		seen.set(base,n+1);
		if((n?base+"-"+n:base)===slug||text.replace(/\s+/g,"-")===slug)return h;
	}
}
export function markdownLinks(revision,readOnly,status,ko){
	const links=new Map();
	let seq=0, observer;
	function node(target,content,image=false){
		if(readOnly)return content;
		links.set(++seq,{target,image});
		return '<span data-lobi="'+seq+'">'+content+'</span>';
	}
	function send(op,id){
		const {target}=links.get(id);
		parent.postMessage({op,id,revision,target},"*");
	}
	addEventListener("message",({data:m})=>{
		if(m?.op!=="mdResult"||m.revision!==revision)return;
		const link=links.get(m.id);
		if(!link?.el)return;
		if(m.error){
			if(!link.image||link.clicked)status(ko?"링크를 열 수 없어요":"Cannot open link");
			return;
		}
		if(!link.image||!/^data:image\/(png|jpeg|gif|webp|avif|bmp);base64,/.test(m.url))return;
		const img=document.createElement("img");
		img.alt=link.el.textContent;
		img.onload=()=>link.el.replaceChildren(img);
		img.src=m.url;
	});
	function attach(article){
		observer=new IntersectionObserver(entries=>{
			for(const {target,isIntersecting} of entries){
				if(!isIntersecting)continue;
				observer.unobserve(target);
				const id=Number(target.dataset.lobi);
				if(links.has(id))send("mdImage",id);
			}
		},{rootMargin:"250px"});
		for(const el of article.querySelectorAll("[data-lobi]")){
			const id=Number(el.dataset.lobi), link=links.get(id);
			if(!link)continue;
			link.el=el;
			if(link.image&&!/^(?:[a-z]+:|\/\/)/i.test(link.target))observer.observe(el);
			if(el.parentElement.closest("[data-lobi]"))continue;
			el.setAttribute("role","link");el.tabIndex=0;
			el.onclick=el.onkeydown=e=>{
				if(!e.isTrusted||e.type==="keydown"&&e.key!=="Enter")return;
				e.preventDefault();e.stopPropagation();
				if(link.target.startsWith("#")){
					let slug;
					try{slug=decodeURIComponent(link.target.slice(1)).toLowerCase();}catch{return;}
					const heading=findHeading(article.querySelectorAll("h1,h2,h3,h4,h5,h6"),slug);
					if(heading)return heading.scrollIntoView();
					return status(ko?"제목을 찾지 못했어요":"Heading not found");
				}
				link.clicked=true;
				send("mdOpen",id);
			};
		}
	}
	return {node,attach,clear(){observer?.disconnect();links.clear();}};
}
