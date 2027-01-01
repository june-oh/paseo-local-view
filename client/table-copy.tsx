import {useEffect,useRef,useState} from "react";
import {Platform,Pressable,Text,View} from "react-native";
import {HtmlFrame,Icon,copyText} from "@getpaseo/plugin/client/ui";
import type {PluginTheme} from "@getpaseo/plugin";
import {useLabels} from "./i18n";
import {imageClipboard,writePhoto} from "./photo-clipboard";
import {tableFrame,tableTSV} from "./table-export";

type Job={html:string; data:string; finished:boolean; resolve:(s:string)=>void; reject:()=>void};
type WebClipboard={
	navigator:{clipboard:{write:(items:unknown[])=>Promise<void>}};
	ClipboardItem:new (items:Record<string,Promise<unknown>>)=>unknown;
	fetch:(url:string)=>Promise<{blob():Promise<unknown>}>;
};

export function TableCopy({rows,align,theme}:{rows:string[][];align:string[];theme:PluginTheme}){
	const t=useLabels();
	const [job,setJob]=useState<Job>();
	const [state,setState]=useState<{image:boolean;label:"copied"|"copyFailed"|"copying"}>();
	const active=useRef(false);
	const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
	useEffect(()=>()=>clearTimeout(timer.current),[]);
	useEffect(()=>{
		if(!job)return;
		const timeout=setTimeout(job.reject,12000);
		return ()=>{clearTimeout(timeout);job.reject()};
	},[job]);
	async function copy(image:boolean){
		if(active.current)return;
		active.current=true;
		clearTimeout(timer.current);
		setState({image,label:"copying"});
		let label:"copied"|"copyFailed"="copyFailed";
		try{
			if(!image)await copyText(tableTSV(rows));
			else {
				const html=tableFrame(rows,align,theme.colors);
				let task!:Job;
				const png=new Promise<string>((resolve,reject)=>{task={html,data:"",finished:false,resolve,reject}});
				setJob(task);
				if(Platform.OS==="web"){
					const web=globalThis as unknown as WebClipboard;
					const blob=png.then(s=>web.fetch("data:image/png;base64,"+s)).then(r=>r.blob());
					void blob.catch(()=>{});
					await web.navigator.clipboard.write([new web.ClipboardItem({"image/png":blob})]);
				}else await png;
			}
			label="copied";
		}catch{}finally{
			setJob(undefined);
			active.current=false;
			setState({image,label});
			timer.current=setTimeout(()=>setState(undefined),2400);
		}
	}
	function receive(raw:unknown){
		if(!job||job.finished)return;
		const m=raw as {chunk?:string;offset?:number;length?:number;width:number;height:number};
		if(typeof m?.chunk==="string"&&m.offset===job.data.length&&job.data.length+m.chunk.length<=16000000){
			job.data+=m.chunk;return;
		}
		job.finished=true;
		if(m?.length!==job.data.length||!job.data.startsWith("iVBORw0KGgo"))return job.reject();
		if(Platform.OS==="web")return job.resolve(job.data);
		void writePhoto(imageClipboard(),{data:job.data,width:m.width,height:m.height})
			.then(ok=>ok?job.resolve(job.data):job.reject(),job.reject);
	}
	const c=theme.colors;
	return <View style={{flexDirection:"row",flexWrap:"wrap",justifyContent:"flex-end",alignItems:"center"}}>
		{[false,true].map(image=>{
			const label=state?.image===image?state.label:image?"copyTableImage":"copyTable";
			const color=label==="copyFailed"?c.statusDanger:label==="copied"?c.statusSuccess:c.foregroundMuted;
			return <Pressable key={String(image)} accessibilityRole="button" accessibilityLabel={t(label)}
				disabled={state?.label==="copying"} onPress={()=>void copy(image)}
				style={{flexDirection:"row",gap:5,minHeight:44,alignItems:"center",paddingHorizontal:9}}>
				<Icon name={image?"Camera":"Copy"} size={15} color={color}/>
				<Text accessibilityLiveRegion="polite" style={{fontSize:13,color}}>{t(label)}</Text>
			</Pressable>
		})}
		{job&&<View pointerEvents="none" style={{position:"absolute",width:2,height:2,opacity:0}}>
			<HtmlFrame html={job.html} height={2} csp={{connectDomains:[],resourceDomains:[]}}
				onMessage={receive} onError={()=>job.reject()}/>
		</View>}
	</View>;
}
