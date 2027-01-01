import {useViewerEscape} from "./viewer-escape";
import { PullTitle } from "./pull-title";
import { useState, type ReactNode } from "react";
import { Modal, Platform, Pressable, SafeAreaView, ScrollView, StatusBar, Text, View } from "react-native";
import type { PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { Icon, copyText } from "@getpaseo/plugin/client/ui";
import { useLabels } from "./i18n";

export function ChatFull({ theme, children, preview, source, plain, language }: {
	theme: PluginTimelineItemProps<unknown>["theme"];
	children?: ReactNode;
	source: string;
	plain?: boolean;
	language?: string;
	preview: () => ReactNode;
}) {
	const [wrap, setWrap] = useState(true);
	const [mode, setMode] = useState<"preview"|"source"|null>(null);
	const [copy, setCopy] = useState<"copy"|"copied"|"copyFailed">("copy");
	const t = useLabels();
	const c = theme.colors;
	const close = () => { setMode(null); setWrap(true); setCopy("copy"); };
	useViewerEscape(()=>{close();return true;},!!mode);
	const copyButton = <Pressable accessibilityRole="button" accessibilityLabel={t("copy")}
		onPress={async()=>{try { await copyText(source); setCopy("copied"); } catch { setCopy("copyFailed"); }}}
		style={{minHeight:44,justifyContent:"center",paddingHorizontal:10}}>
		<Text style={{color:c.foreground,fontSize:14}}>{t(copy)}</Text>
	</Pressable>;
	const raw = <Text selectable style={{fontFamily:Platform.OS==="ios"?"Menlo":"monospace",fontSize:14,
		lineHeight:21,color:c.foreground}}>{source}</Text>;
	return <View style={!children ? {backgroundColor:c.surface1,borderRadius:10} : undefined}>
		<View style={{flexDirection:"row",alignItems:"center",justifyContent:"flex-end",paddingHorizontal:4}}>
		{!children && <Text numberOfLines={1} style={{flex:1,color:c.foregroundMuted,fontSize:12,paddingLeft:8}}>{language ?? (plain ? t("plainText") : "Markdown")}</Text>}
		<Pressable accessibilityRole="button" accessibilityLabel={t("readFull")} onPress={() => setMode(plain || language ? "source" : "preview")}
			style={{ alignSelf:"flex-end", flexDirection:"row", gap:6, alignItems:"center", minHeight:44, paddingHorizontal:8 }}>
			<Icon name="Maximize2" color={c.foregroundMuted} size={16}/>
			<Text style={{color:c.foreground,fontSize:14,fontWeight:"600"}}>{t("readFull")}</Text>
		</Pressable>
		{children ? <Pressable accessibilityRole="button" onPress={()=>setMode("source")}
			style={{minHeight:44,justifyContent:"center",paddingHorizontal:10}}>
			<Text style={{color:c.foreground,fontSize:14}}>{t("source")}</Text>
		</Pressable> : copyButton}
		</View>
		{children ?? <View style={{paddingHorizontal:12,paddingBottom:12}}>{raw}</View>}
		{mode && <Modal visible presentationStyle="fullScreen" animationType="none"
			supportedOrientations={["portrait","portrait-upside-down","landscape-left","landscape-right"]} onRequestClose={close}>
			<SafeAreaView style={{flex:1,backgroundColor:c.surface0}}>
				<View style={{marginTop:Platform.OS === "android" ? StatusBar.currentHeight ?? 32 : 0,
					flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:16}}>
					<View style={{flexDirection:"row",flex:1}}>
						{language ? <Pressable accessibilityRole="button" accessibilityState={{selected:wrap}} accessibilityLabel={t("wrapCode")} onPress={()=>setWrap(!wrap)} style={{minHeight:44,justifyContent:"center",paddingHorizontal:10}}>
							<Text style={{color:c.foreground,backgroundColor:wrap?c.surface2:"transparent",paddingHorizontal:9,paddingVertical:6,borderRadius:8,fontWeight:"600"}}>{t("wrapCode")}</Text>
						</Pressable> : !plain && (["preview","source"] as const).map(key=>
							<Pressable key={key} accessibilityRole="tab" accessibilityState={{selected:mode===key}}
								accessibilityLabel={t(key)} onPress={()=>setMode(key)}
								style={{minHeight:44,justifyContent:"center",paddingHorizontal:10,borderBottomWidth:2,
									borderBottomColor:mode===key?c.foreground:"transparent"}}>
								<Text style={{fontWeight:"600",color:mode===key?c.foreground:c.foregroundMuted}}>{t(key)}</Text>
							</Pressable>)}
						<PullTitle close={close}><View style={{height:44}} /></PullTitle>
					</View>
					{copyButton}
					<Pressable accessibilityRole="button" accessibilityLabel={t("close")} onPress={close}
						style={{width:44,height:44,alignItems:"center",justifyContent:"center"}}>
						<Icon name="X" size={21} color={c.foreground}/>
					</Pressable>
				</View>
				<ScrollView key={mode} contentContainerStyle={{paddingHorizontal:18,paddingTop:12,paddingBottom:48}}>
					{language && !wrap ? <ScrollView horizontal directionalLockEnabled>{raw}</ScrollView> : plain || mode==="source" ? raw : preview()}
				</ScrollView>
			</SafeAreaView>
		</Modal>}
	</View>;
}
