import {useViewerEscape,frameEscape} from "./viewer-escape";
import {useEffect,useMemo,useRef,useState} from "react";
import {View,Pressable,FlatList,Text,ActivityIndicator} from "react-native";
import {useWorkspaceLayout,useRpc,useTranslation,type PluginClientContext,type PluginFilePanelProps} from "@getpaseo/plugin/client";
import {HtmlFrame,TextInput} from "@getpaseo/plugin/client/ui";
import {archive,type ArchiveItem} from "../shared/archive";
import {messages} from "./i18n";
import {Viewer} from "./viewer";
import {more} from "../shared/rpc";
import {readerHtml} from "./reader-html";

function size(n:number){
	return n<1024?n+" B":n<1048576?(n/1024).toFixed(1)+" KB":(n/1048576).toFixed(1)+" MB";
}
type Props=PluginFilePanelProps & {subscribe:PluginClientContext["subscribe"]};
export function Archive(props:Props){
	return <Browser key={props.file.path} {...props}/>;
}
function Browser(props:Props){
	const {file,theme:{colors}}=props;
	const rest=useRpc(more);
	const [photo,setPhoto]=useState<string>();
	const read=useRpc(archive), {locale}=useTranslation(messages), ko=/^ko\b/i.test(locale);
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
				setPreview({name:member,html:readerHtml({text,ext,ko,colors,readOnly:true})});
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
	const tabs=useWorkspaceLayout(props.workspaceId);
	function escapeArchive(){
		const state=tabs.get(),id=props.tab.id;
		if(state.focusedTabId!==id)return false;
		if(photo||preview||folder)back();
		else if(query)setQuery("");
		else if(state.tabs.some(t=>t.id===id&&!t.modified))tabs.close(id);
		else return false;
		return true;
	}
	useViewerEscape(escapeArchive,!photo);
	const labels={folder:"›",locked:ko?"암호화":"Locked",large:ko?"미리보기 한도 초과":"Too large",other:ko?"목록만":"List only",text:"",image:""};
	return <View style={{flex:1,backgroundColor:colors.surface0}}>
		<View style={{flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:14,minHeight:48,backgroundColor:colors.surface1}}>
			{(photo||preview||folder)&&<Pressable accessibilityRole="button" style={{minWidth:44,minHeight:44,justifyContent:"center"}} onPress={back}><Text style={{color:colors.accent}}>‹ {ko?"뒤로":"Back"}</Text></Pressable>}
			<Text numberOfLines={1} ellipsizeMode="middle" style={{flex:1,color:colors.foreground,fontWeight:"600"}}>{photo||preview?.name||folder||file.name}</Text>
			{busy?<ActivityIndicator/>:<Pressable accessibilityRole="button" style={{minWidth:44,minHeight:44,justifyContent:"center"}} onPress={()=>setRevision(n=>n+1)}><Text style={{color:colors.accent}}>{ko?"새로고침":"Reload"}</Text></Pressable>}
		</View>
		{!!error&&<Text selectable style={{padding:12,color:colors.statusDanger}}>{error+"\n"+file.path}</Text>}
		{photo?<Viewer {...props} params={{u:photo}} archivePhoto={{path:file.path,version:version.current}}
			exit={{shown:()=>true,go:()=>setPhoto(undefined)}}/>:preview?
			<HtmlFrame fill scrollEnabled html={frameEscape(preview.html)} onMessage={m=>{if((m as {op?:string})?.op==="viewerEscape")escapeArchive();}} csp={{connectDomains:[],resourceDomains:[]}}/>:
			<>
				<TextInput value={query} onChangeText={setQuery} placeholderTextColor={colors.foregroundMuted} placeholder={ko?"하위 폴더까지 검색":"Search including subfolders"} autoCapitalize="none" autoCorrect={false} style={{minHeight:44,fontSize:16,margin:12,padding:10,backgroundColor:colors.surface1,color:colors.foreground,borderRadius:9}}/>
				<FlatList key={folder} data={rows} keyExtractor={item=>item.name} keyboardShouldPersistTaps="handled"
					ListEmptyComponent={!busy&&!error?<Text style={{...muted,padding:16}}>{ko?"항목이 없어요":"No entries"}</Text>:null}
					renderItem={({item})=>{
						const dir=item.kind==="folder",enabled=dir||item.kind==="text"||item.kind==="image";
						return <Pressable disabled={!enabled||busy} onPress={()=>{if(dir){setQuery("");setFolder(item.name);setError("");}else if(item.kind==="image"){setError("");setPhoto(item.name);}else void open(item.name);}}
							style={{flexDirection:"row",alignItems:"center",gap:12,minHeight:52,paddingHorizontal:16,borderBottomWidth:0.5,borderColor:colors.border}}>
							<Text style={{flex:1,color:dir?colors.accent:colors.foreground,fontWeight:dir?"600":"400"}}>{item.name.slice(folder.length)}</Text>
							<Text style={[muted,{maxWidth:"42%"}]}>{dir?"":size(item.size)+"  "}{labels[item.kind]}</Text>
						</Pressable>;
					}}/>
			</>}
	</View>;
}
