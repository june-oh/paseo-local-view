import { fileSize, labels } from "../shared/i18n";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Modal, PanResponder, Platform, Pressable, ScrollView, Share, Text, View } from "react-native";
import { useRpc, useTranslation, useWorkspaceLayout, type PluginFile, type PluginFilePanelProps } from "@getpaseo/plugin/client";
import { copyText, Icon } from "@getpaseo/plugin/client/ui";
import { documentInfo } from "../shared/rpc";

import { messages } from "./i18n";
import { shouldDismiss } from "./media-drag";

type Props=Pick<PluginFilePanelProps,"theme"|"workspaceId"|"tab"|"layout"> & {
	path:string; agentId?:string; file?:PluginFile; dismiss?:()=>void; children:(title:ReactNode)=>ReactNode;
};
const leaf=(path:string)=>path.split(/[\\/]/).pop()||path;

export function DocumentShell({theme,workspaceId,tab,layout,path,agentId,file,dismiss,children}:Props){
	const tabs=useWorkspaceLayout(workspaceId);
	const {locale}=useTranslation(messages), ui=labels(locale);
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
	async function show(){
		const id=++ticket.current;
		setNote("");setInfo(undefined);setVisible(true);
		try{
			const result=await read({path,agentId});
			if(ticket.current===id)setInfo(result);
		}catch{if(ticket.current===id)setNote(ui.fileInfoError);}
	}
	function openOriginal(target:string){
		try{
			if(tabs.get().focusedTabId!==tab.id)return;
			tabs.open({panelId:"paseo/file",params:{path:target}});
			close();
		}catch{setNote(ui.openError);}
	}
	const hint=ui.downloadHint;
	async function share(){
		if(!directShare||busy||!file)return;
		const id=ticket.current;
		setBusy(true);setNote(ui.preparingOriginal);
		try{
			const url=await file.url();
			if(id!==ticket.current)return;
			if(!url.startsWith("file://"))throw Error();
			setNote("");
			await Share.share({url,title:file.name});
		}catch{if(id===ticket.current)setNote(hint);}
		finally{if(mounted.current)setBusy(false);}
	}
	const label=ui.fileInfo;
	const title=<View style={{flex:1,minWidth:0}} {...pan}>
		<Pressable accessibilityRole="button" accessibilityLabel={label} onPress={()=>void show()}
			style={{height:44,alignItems:"center",paddingHorizontal:8,flexDirection:"row",gap:6}}>
			<Icon name="Info" size={16} color={colors.foregroundMuted}/>
			<Text numberOfLines={1} ellipsizeMode="middle" style={{flexShrink:1,fontSize:13,color:colors.foreground}}>{leaf(path)}</Text>
		</Pressable>
	</View>;
	function action(icon:string,text:string,press:()=>void){
		return <Pressable accessibilityRole="button" onPress={press} disabled={busy}
			style={({pressed})=>({flexDirection:"row",gap:12,alignItems:"center",paddingHorizontal:12,minHeight:48,borderRadius:10,backgroundColor:pressed?colors.surface2:colors.surface1})}>
			<Icon name={icon} size={18} color={colors.foreground}/>
			<Text style={{fontSize:15,color:colors.foreground}}>{text}</Text>

		</Pressable>;
	}
	return <Animated.View style={{flex:1,minHeight:0,transform:[{translateY:drop}]}}>
		{children(title)}
		{visible&&<Modal visible transparent animationType="fade" onRequestClose={close} supportedOrientations={["portrait","landscape"]}>
			<View style={{flex:1,backgroundColor:"#0007",alignItems:"center",justifyContent:"center",padding:18}}>
				<Pressable accessibilityLabel={ui.close} onPress={close} style={{position:"absolute",inset:0}}/>
				<View style={{width:"100%",maxWidth:460,maxHeight:"88%",backgroundColor:colors.surface0,borderRadius:20}}>
					<ScrollView contentContainerStyle={{padding:18,gap:9}}>
						<View style={{flexDirection:"row",alignItems:"center"}}>
							<Text selectable style={{flex:1,color:colors.foreground,fontSize:18,fontWeight:"600"}}>{info?.name||leaf(path)}</Text>
							<Pressable accessibilityRole="button" accessibilityLabel={ui.close} onPress={close} style={{padding:12}}>
								<Icon name="X" size={20} color={colors.foreground}/>
							</Pressable>
						</View>
						{info?<><Text style={{fontSize:13,color:colors.foregroundMuted}}>{fileSize(info.size,locale,"file")} · {new Date(info.modified).toLocaleString()}</Text>
							<Text selectable style={{fontSize:13,color:colors.foregroundMuted,marginBottom:6}}>{info.path}</Text>
							{action("Copy",ui.copyPath,()=>void copyText(info.path).then(()=>setNote(ui.copied),()=>setNote(ui.holdCopy)))}
							{!file?action("File",ui.original,()=>openOriginal(info.path)):
								directShare? action("Share",ui.share,()=>void share()):null}
							{!directShare&&<Text style={{fontSize:13,color:colors.foregroundMuted}}>{hint}</Text>}
						</>:!note&&<Text style={{color:colors.foregroundMuted}}>{ui.loading}</Text>}
						{!!note&&<Text accessibilityLiveRegion="polite" style={{color:colors.foreground}}>{note}</Text>}
					</ScrollView>
				</View>
			</View>
		</Modal>}
	</Animated.View>;
}
