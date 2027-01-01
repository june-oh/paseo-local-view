import {useViewerEscape} from "./viewer-escape";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Modal, PanResponder, Platform, Pressable, ScrollView, Share, Text, View } from "react-native";
import { useRpc, useTranslation, useWorkspaceLayout, type PluginFile, type PluginFilePanelProps } from "@getpaseo/plugin/client";
import { copyText, Icon } from "@getpaseo/plugin/client/ui";
import { documentInfo } from "../shared/rpc";

import { PullTitle } from "./pull-title";
import { messages } from "./i18n";
import { shouldDismiss } from "./media-drag";

type Props=Pick<PluginFilePanelProps,"theme"|"workspaceId"|"tab"|"layout"> & {
	path:string; agentId?:string; file?:PluginFile; dismiss?:()=>void; children:(title:ReactNode)=>ReactNode;
};
const leaf=(path:string)=>path.split(/[\\/]/).pop()||path;
function size(n:number){
	if(n<1024)return n+" B";
	const i=Math.min(3,Math.floor(Math.log(n)/Math.log(1024)));
	return (n/1024**i).toFixed(1)+" "+["B","KiB","MiB","GiB"][i];
}

export function DocumentShell({theme,workspaceId,tab,layout,path,agentId,file,dismiss,children}:Props){
	const tabs=useWorkspaceLayout(workspaceId);
	const {locale}=useTranslation(messages), ko=/^ko\b/i.test(locale);
	const colors=theme.colors, read=useRpc(documentInfo);
	const [visible,setVisible]=useState(false),[note,setNote]=useState(""),[busy,setBusy]=useState(false);
	const [info,setInfo]=useState<Awaited<ReturnType<typeof read>>>();
	const ticket=useRef(0), mounted=useRef(true);
	const [drop]=useState(()=>new Animated.Value(0));
	const mobile=layout.compact&&Platform.OS!=="web";
	// file.url() reads the entire file into the client. Let the built-in
	// download manager handle larger documents and Android file URIs.
	const directShare=!!file&&Platform.OS==="ios"&&!!info&&info.size<=20*1024*1024;
	useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;ticket.current++;};},[]);
	const pan=useMemo(()=>{
		const reset=()=>Animated.spring(drop,{toValue:0,stiffness:520,damping:44,useNativeDriver:true}).start();
		return PanResponder.create({
			onMoveShouldSetPanResponderCapture:(_,g)=>mobile && g.numberActiveTouches===1 && g.dy>10 && g.dy>1.4*Math.abs(g.dx),
			onPanResponderMove:(_,g)=>drop.setValue(Math.max(0,g.dy)),
			onPanResponderRelease:(_,g)=>{
				const state=tabs.get();
				if(shouldDismiss(g.dy,g.vy,640)&&state.focusedTabId===tab.id&&
					state.tabs.some(t=>t.id===tab.id&&(t.paneId===null||!!dismiss)&&!t.modified)){
					if(dismiss)dismiss();else tabs.close(tab.id);
				}
				reset();
			},
			onPanResponderTerminate:reset,
		}).panHandlers;
	},[mobile,tabs,tab.id,drop,dismiss]);
	const close=()=>{ticket.current++;setVisible(false);};
	useViewerEscape(()=>{close();return true;},visible);
	async function show(){
		const id=++ticket.current;
		setNote("");setInfo(undefined);setVisible(true);
		try{
			const result=await read({path,agentId});
			if(ticket.current===id)setInfo(result);
		}catch{if(ticket.current===id)setNote(ko?"파일 정보를 읽지 못했어요.":"Cannot read file information.");}
	}
	function openOriginal(target:string){
		try{
			if(tabs.get().focusedTabId!==tab.id)return;
			tabs.open({panelId:"paseo/file",params:{path:target}});
			close();
		}catch{setNote(ko?"파일을 열지 못했어요.":"Unable to open the file.");}
	}
	const hint=ko?"파일 상단의 ⋯ → 다운로드에서 원본을 저장하거나 공유하세요.":"Use ⋯ → Download in the file header to save or share the original.";
	async function share(){
		if(!directShare||busy||!file)return;
		const id=ticket.current;
		setBusy(true);setNote(ko?"원본 준비 중…":"Preparing original…");
		try{
			const url=await file.url();
			if(id!==ticket.current)return;
			if(!url.startsWith("file://"))throw Error();
			setNote("");
			await Share.share({url,title:file.name});
		}catch{if(id===ticket.current)setNote(hint);}
		finally{if(mounted.current)setBusy(false);}
	}
	const label=ko?"파일 정보 및 이동":"File information and navigation";
	const closeTitle=()=>{
		const state=tabs.get();
		if(visible||state.focusedTabId!==tab.id||!state.tabs.some(t=>t.id===tab.id&&!t.modified))return;
		if(dismiss)dismiss();else tabs.close(tab.id);
	};
	const title=<PullTitle close={closeTitle}><View {...pan}>
		<Pressable accessibilityRole="button" accessibilityLabel={label} onPress={()=>void show()}
			style={{height:44,alignItems:"center",paddingHorizontal:8,flexDirection:"row",gap:6}}>
			<Icon name="Info" size={16} color={colors.foregroundMuted}/>
			<Text numberOfLines={1} ellipsizeMode="middle" style={{flexShrink:1,fontSize:13,color:colors.foreground}}>{leaf(path)}</Text>
		</Pressable>
	</View></PullTitle>;
	function action(icon:string,text:string,press:()=>void){
		return <Pressable accessibilityRole="button" onPress={press} disabled={busy}
			style={({pressed})=>({flexDirection:"row",gap:12,alignItems:"center",paddingHorizontal:12,minHeight:48,borderRadius:10,backgroundColor:pressed?colors.surface2:colors.surface1})}>
			<Icon name={icon} size={18} color={colors.foreground}/>
			<Text style={{fontSize:15,color:colors.foreground}}>{text}</Text>

		</Pressable>;
	}
	return <Animated.View style={{flex:1,minHeight:0,transform:[{translateY:drop}]}}>
		{children(title)}
		{visible&&<Modal visible transparent animationType="fade" onRequestClose={close} supportedOrientations={["portrait","portrait-upside-down","landscape-left","landscape-right"]}>
			<View style={{flex:1,backgroundColor:"#0007",alignItems:"center",justifyContent:"center",padding:18}}>
				<Pressable accessibilityLabel={ko?"닫기":"Close"} onPress={close} style={{position:"absolute",inset:0}}/>
				<View style={{width:"100%",maxWidth:460,maxHeight:"88%",backgroundColor:colors.surface0,borderRadius:20}}>
					<ScrollView contentContainerStyle={{padding:18,gap:9}}>
						<View style={{flexDirection:"row",alignItems:"center"}}>
							<Text selectable style={{flex:1,color:colors.foreground,fontSize:18,fontWeight:"600"}}>{info?.name||leaf(path)}</Text>
							<Pressable accessibilityRole="button" accessibilityLabel={ko?"닫기":"Close"} onPress={close} style={{padding:12}}>
								<Icon name="X" size={20} color={colors.foreground}/>
							</Pressable>
						</View>
						{info?<><Text style={{fontSize:13,color:colors.foregroundMuted}}>{size(info.size)} · {new Date(info.modified).toLocaleString()}</Text>
							<Text selectable style={{fontSize:13,color:colors.foregroundMuted,marginBottom:6}}>{info.path}</Text>
							{action("Copy",ko?"경로 복사":"Copy path",()=>void copyText(info.path).then(()=>setNote(ko?"복사했어요.":"Copied."),()=>setNote(ko?"경로를 길게 눌러 복사하세요.":"Press and hold the path to copy.")))}
							{!file?action("File",ko?"원본 파일 열기":"Open original file",()=>openOriginal(info.path)):
								directShare? action("Share",ko?"원본 저장·공유":"Save or share original",()=>void share()):null}
							{!directShare&&<Text style={{fontSize:13,color:colors.foregroundMuted}}>{hint}</Text>}
						</>:!note&&<Text style={{color:colors.foregroundMuted}}>{ko?"불러오는 중…":"Loading…"}</Text>}
						{!!note&&<Text accessibilityLiveRegion="polite" style={{color:colors.foreground}}>{note}</Text>}
					</ScrollView>
				</View>
			</View>
		</Modal>}
	</Animated.View>;
}
