import {useViewerEscape,frameEscape} from "./viewer-escape";
import { useRef, useMemo, useSyncExternalStore, useCallback } from "react";
import { Text } from "react-native";
import { openExternalUrl, useWorkspaceLayout, useRpc, useTranslation, useFileText, type PluginFilePanelProps } from "@getpaseo/plugin/client";
import { HtmlFrame, type HtmlFrameHandle } from "@getpaseo/plugin/client/ui";
import { messages, useLabels } from "./i18n";
import { writeTask } from "./task-write";
import { readerHtml } from "./reader-html";

import { loopback } from "../shared/links";
import { markdownAsset, more } from "../shared/rpc";
import { lastPosition, rememberPosition } from "./positions";

const limit = 2 * 1024 * 1024;
const csp = { resourceDomains: [], connectDomains: [] };

export function Reader(props: PluginFilePanelProps) {
	const { file, theme } = props;
	const t = useLabels();
	const watch = useCallback((notify: () => void) => file.watch(notify), [file]);
	const large = useSyncExternalStore(watch, () => file.size > limit);
	return large ? <Text style={{ color: theme.colors.foreground, padding: 16 }}>{t("readerLimit")}</Text> : <Document {...props} />;
}

function Document({file,theme,params,workspaceId,layout,tab}: PluginFilePanelProps) {
	const tabs=useWorkspaceLayout(workspaceId);
	const read=useRpc(markdownAsset), rest=useRpc(more);
	const { locale, t } = useTranslation(messages);
	const data = useFileText(file);
	const text = data.status === "ready" ? data.text : undefined;
	const ko = /^ko(-|$)/i.test(locale);
	const frame = useRef<HtmlFrameHandle>(null);
	const session = useMemo(() => ({ revision: Math.random().toString(36), text, saving: false }), [file, text]);
	function escapeReader(){
		const state=tabs.get();
		if(session.saving||state.focusedTabId!==tab.id||!state.tabs.some(t=>t.id===tab.id&&!t.modified))return false;
		tabs.close(tab.id);return true;
	}
	useViewerEscape(escapeReader);
	const onMessage = async (value: unknown) => {
		const m = value as { op?: string; revision?: string; offset?: number; checked?: boolean; id?: number; target?:string; data?:unknown };
		if(m?.op==="viewerEscape"){escapeReader();return;}
		if(m?.revision!==session.revision)return;
		if(m.op==="position")return rememberPosition(file.path,m.data);
		if((m.op==="mdImage"||m.op==="mdOpen")&&typeof m.target==="string"&&/\.m(?:d|arkdown)$/i.test(file.path)){
			const reply=(result:object)=>frame.current?.postMessage({op:"mdResult",id:m.id,revision:session.revision,...result});
			try{
				const image=m.op==="mdImage";
				if(!image&&layout.compact&&layout.platform!=="web"&&loopback(m.target)){
					const state=tabs.get();
					if(state.focusedTabId!==tab.id)return;
					const sheet=state.tabs.find(t=>t.id===tab.id);
					const dest=tabs.open({panelId:"local-view/page",params:{path:m.target}});
					if(sheet?.paneId===null&&!sheet.modified&&dest.tabId!==tab.id)tabs.close(tab.id);
					return;
				}
				if(!image&&/^https?:\/\//i.test(m.target))return await openExternalUrl(m.target);
				const asset=await read({document:file.path,target:m.target,image});
				if(!image){
					tabs.open({panelId:"paseo/file",params:{path:asset.path}});
					return;
				}
				let data=asset.text??"";
				for(let next=asset.more;next;){
					const part=await rest({more:next});
					data+=part.text;next=part.more;
				}
				reply({url:"data:"+asset.mime+";base64,"+data});
			}catch{reply({error:true});}
			return;
		}
		if (m?.op !== "task" || m.revision !== session.revision || session.saving ||
			typeof m.offset !== "number" || typeof m.checked !== "boolean" || !session.text) return;
		session.saving = true;
		let ok = false;
		try {
			session.text = await writeTask(file, session.text, m.offset, m.checked);
			ok = true;
		} catch { /* Keep the last confirmed version. Never retry with force. */ }
		finally {
			session.saving = false;
			frame.current?.postMessage({ op: "taskResult", id: m.id, revision: session.revision, ok });
		}
	};
	const html = useMemo(() => text === undefined || text.includes("\0") ? null :
		readerHtml({ position:params.lineStart?undefined:lastPosition(file.path), text: session.text ?? text, revision: session.revision, ext: file.extension, colors: theme.colors, ko, line: params.lineStart, end: params.lineEnd }),
		[session, text, file.extension, theme.colors, ko, params.lineStart, params.lineEnd]);
	if (!html) return <Text selectable style={{ color: theme.colors.foreground, padding: 16 }}>
		{data.status === "loading" ? t("loading") : data.status === "error" ? data.error.message+"\n"+file.path : t("readerBinary")}
	</Text>;
	return <HtmlFrame ref={frame} onMessage={onMessage} fill scrollEnabled html={frameEscape(html)} csp={csp} />;
}
