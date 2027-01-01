import {useMemo,useState} from "react";
import {ScrollView,Text,View} from "react-native";
import type {PluginTimelineItemProps} from "@getpaseo/plugin/client";
import {Markdown} from "@getpaseo/plugin/client/ui";
import {TableCopy} from "./table-copy";
import {cellRuns,splitTables,widths} from "./chat-table";

type Theme=PluginTimelineItemProps<unknown>["theme"];
export function ChatDocument({text,theme}:{text:string;theme:Theme}){
	const parts=useMemo(()=>splitTables(text),[text]);
	if(!parts)return <Markdown>{text}</Markdown>;
	return <View style={{gap:12}}>
		{parts.map((p,i)=>typeof p==="string"?<Markdown key={i}>{p}</Markdown>:<Table key={i} {...p} theme={theme}/>)}
	</View>;
}

function Table({rows,align,theme}:{rows:string[][];align:("left"|"right"|"center")[];theme:Theme}){
	const [space,setSpace]=useState(0);
	const sizes=useMemo(()=>widths(rows,space),[rows,space]);
	const c=theme.colors;
	const overflow=sizes.reduce((a,b)=>a+b,0)>space+1;
	const content=<View>
		{rows.map((row,r)=><View key={r} style={{flexDirection:"row",backgroundColor:r?c.surface0:c.surface1,
			borderTopWidth:r?1:0,borderColor:c.border}}>
			{row.map((v,i)=><View key={i} style={{width:sizes[i],paddingHorizontal:10,paddingVertical:9,
				borderLeftWidth:i?1:0,borderColor:c.border}}>
				<Cell value={v} align={align[i]} header={!r} color={c.foreground}/>
			</View>)}
		</View>)}
	</View>;
	return <View>
	<TableCopy rows={rows} align={align} theme={theme}/>
	<View onLayout={e=>setSpace(e.nativeEvent.layout.width-2)}
		style={{backgroundColor:c.surface0,borderColor:c.border,borderWidth:1,borderRadius:10,overflow:"hidden"}}>
		{overflow?<ScrollView horizontal directionalLockEnabled nestedScrollEnabled showsHorizontalScrollIndicator
			contentContainerStyle={{paddingBottom:5}}>{content}</ScrollView>:content}
	</View>
	</View>;
}

function Cell({value,align,header,color}:{value:string;align:"left"|"right"|"center";header:boolean;color:string}){
	const runs=cellRuns(value);
	if(!runs)return <View style={{alignItems:align==="right"?"flex-end":align==="center"?"center":"flex-start"}}>
		<Markdown>{value}</Markdown>
	</View>;
	return <Text selectable style={{fontSize:14,lineHeight:21,color,textAlign:align,fontWeight:header?"600":"400"}}>
		{runs.map((run,i)=>run.bold?<Text key={i} style={{fontWeight:"700"}}>{run.text}</Text>:run.text)}
	</Text>;
}
