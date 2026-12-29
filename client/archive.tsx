import { fileSize, labels } from "../shared/i18n";
import {useEffect,useMemo,useRef,useState} from "react";
import {View,Pressable,FlatList,Text,ActivityIndicator} from "react-native";
import {useRpc,useTranslation,type PluginClientContext,type PluginFilePanelProps} from "@getpaseo/plugin/client";
import {HtmlFrame,TextInput} from "@getpaseo/plugin/client/ui";
import {archive,type ArchiveItem} from "../shared/archive";
import {messages,errorText} from "./i18n";
import {Viewer} from "./viewer";
import {more} from "../shared/rpc";
import {readerHtml} from "./reader-html";

type Props=PluginFilePanelProps & {subscribe:PluginClientContext["subscribe"]};
export function Archive(props:Props){
	return <Browser key={props.file.path} {...props}/>;
}
function Browser(props:Props){
	const {file,theme:{colors}}=props;
	const rest=useRpc(more);
	const [photo,setPhoto]=useState<string>();
	const read=useRpc(archive), {locale}=useTranslation(messages), ui=labels(locale);
	const [items,setItems]=useState<ArchiveItem[]>([]), [folder,setFolder]=useState(""), [query,setQuery]=useState("");
	const [busy,setBusy]=useState(true),[error,setError]=useState(""),[revision,setRevision]=useState(0);
	const [preview,setPreview]=useState<{name:string;html:string}>();
	const version=useRef(""),request=useRef(0);
	async function open(member?:string){
		const seq=++request.current;
		setError("");setBusy(true);
		try{
			const data=await read({path:file.path,member,version:version.current});
			if(request.current!==seq)return;
			if(!member){
				setItems(data.items);version.current=data.version;
			}else if(data.content!=null){
				const ext=member.split(".").pop()!.toLowerCase();
				let text=data.content;
				for(let next=data.more;next;){
					const part=await rest({more:next});
					if(seq!==request.current)return;
					text+=part.text;next=part.more;
				}
				setPreview({name:member,html:readerHtml({text,ext,locale,colors,readOnly:true})});
			}
		}catch(e){if(seq===request.current)setError(e instanceof Error?e.message:String(e));}
		finally{if(seq===request.current)setBusy(false);}
	}
	useEffect(()=>{
		setPhoto(undefined);setPreview(undefined);setFolder("");setQuery("");setItems([]);
		void open();
		const stop=file.watch(()=>setRevision(n=>n+1));
		return ()=>{request.current++;stop();};
	},[file,revision]);
	const rows=useMemo(()=>{
		const result=new Map<string,ArchiveItem>(),q=query.trim().toLowerCase();
		for(const item of items){
			if(!item.name.startsWith(folder))continue;
			const relative=item.name.slice(folder.length);
			if(!relative)continue;
			if(q){if(relative.toLowerCase().includes(q))result.set(item.name,item);continue;}
			const slash=relative.indexOf("/");
			if(slash<0)result.set(item.name,item);
			else{
				const name=folder+relative.slice(0,slash+1);
				result.set(name,{name,kind:"folder",size:0});
			}
		}
		return [...result.values()].sort((a,b)=>Number(b.kind==="folder")-Number(a.kind==="folder")||a.name.localeCompare(b.name));
	},[items,folder,query]);
	const muted={color:colors.foregroundMuted,fontSize:12};
	function back(){
		if(photo)setPhoto(undefined);
		else if(preview)setPreview(undefined);
		else{setFolder(folder.slice(0,folder.lastIndexOf("/",folder.length-2)+1));setQuery("");setError("");}
	}
	const kinds={folder:"›",locked:ui.locked,large:ui.tooLarge,other:ui.listOnly,text:"",image:""};
	return <View style={{flex:1,backgroundColor:colors.surface0}}>
		<View style={{flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:14,minHeight:48,backgroundColor:colors.surface1}}>
			{(photo||preview||folder)&&<Pressable hitSlop={8} onPress={back}><Text style={{color:colors.accent}}>‹ {ui.back}</Text></Pressable>}
			<Text numberOfLines={1} ellipsizeMode="middle" style={{flex:1,color:colors.foreground,fontWeight:"600"}}>{photo||preview?.name||folder||file.name}</Text>
			{busy?<ActivityIndicator/>:<Pressable hitSlop={8} onPress={()=>setRevision(n=>n+1)}><Text style={{color:colors.accent}}>{ui.reload}</Text></Pressable>}
		</View>
		{!!error&&<Text style={{padding:12,color:colors.statusDanger}}>{errorText(error,locale)}</Text>}
		{photo?<Viewer {...props} params={{u:photo}} archivePhoto={{path:file.path,version:version.current}}
			exit={{shown:()=>true,go:()=>setPhoto(undefined)}}/>:preview?
			<HtmlFrame fill scrollEnabled html={preview.html} csp={{connectDomains:[],resourceDomains:[]}}/>:
			<>
				<TextInput value={query} onChangeText={setQuery} placeholderTextColor={colors.foregroundMuted} placeholder={ui.searchFolders} autoCapitalize="none" autoCorrect={false} style={{margin:12,padding:10,backgroundColor:colors.surface1,color:colors.foreground,borderRadius:9}}/>
				<FlatList key={folder} data={rows} keyExtractor={item=>item.name} keyboardShouldPersistTaps="handled"
					ListEmptyComponent={!busy&&!error?<Text style={{...muted,padding:16}}>{ui.noEntries}</Text>:null}
					renderItem={({item})=>{
						const dir=item.kind==="folder",enabled=dir||item.kind==="text"||item.kind==="image";
						return <Pressable disabled={!enabled||busy} onPress={()=>{if(dir){setQuery("");setFolder(item.name);setError("");}else if(item.kind==="image"){setError("");setPhoto(item.name);}else void open(item.name);}}
							style={{flexDirection:"row",alignItems:"center",gap:12,minHeight:52,paddingHorizontal:16,borderBottomWidth:0.5,borderColor:colors.border}}>
							<Text style={{flex:1,color:dir?colors.accent:colors.foreground,fontWeight:dir?"600":"400"}}>{item.name.slice(folder.length)}</Text>
							<Text style={muted}>{dir?"":fileSize(item.size,locale,"archive")+"  "}{kinds[item.kind]}</Text>
						</Pressable>;
					}}/>
			</>}
	</View>;
}
