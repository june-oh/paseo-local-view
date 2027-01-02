export type Preview={uri:string;ratio:number};

// Retain encoded sources, never decoded views. Share a read across remounts.
export function previewCache(load:(path:string)=>Promise<Preview>,limit=12*1024*1024){
	const ready=new Map<string,Preview>();
	const pending=new Map<string,Promise<Preview>>();
	let used=0;
	function drop(path:string,image:Preview){
		if(ready.get(path)===image){ready.delete(path);used-=image.uri.length;}
	}
	return {
		peek:(path:string)=>ready.get(path),
		drop,
		async get(path:string){
			const hit=ready.get(path);
			if(hit){ready.delete(path);ready.set(path,hit);return hit;}
			const task=pending.get(path);
			if(task)return task;
			try{
				// Everyone waiting shares the checked result.
				const request=load(path).then(image=>{
					if(!(image.ratio>0&&Number.isFinite(image.ratio)))throw Error("Invalid dimensions");
					return image;
				});
				pending.set(path,request);
				const image=await request;
				ready.set(path,image);
				used+=image.uri.length;
				while(used>limit)drop(...ready.entries().next().value!);
				return image;
			}finally{pending.delete(path);}
		}
	};
}
