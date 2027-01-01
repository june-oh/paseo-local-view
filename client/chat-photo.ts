import type { PluginWorkspaceLayoutState as Layout } from "@getpaseo/plugin/client";
import { cleanPath, HTML, IMAGE, OFFICE, PDF, AUDIO, VIDEO } from "../shared/links";

// A link opens a fresh sheet over the chat. Never claim existing tabs, the
// Explorer's files, line targets, or another agent's sheet.
export function chatPreview(prev: Layout, next: Layout, agentId: string, inspectTabs = false) {
	if (!prev.focusedTabId) return;
	const chat = prev.tabs.find(t => t.id === prev.focusedTabId);
	if (chat?.panelId !== "paseo/agent" || chat.params.agentId !== agentId) return;
	const active = next.panes.find(p => p.id === next.focusedPaneId)?.activeTabId;
	if (prev.tabs.some(t => t.id === next.focusedTabId)) return;
	const tab = next.tabs.find(t => t.id === next.focusedTabId);
	if (!tab || tab.panelId !== "paseo/file" || tab.modified || tab.params.lineStart != null) return;
	const sheet = tab.paneId === null && active === chat.id;
	const opened = inspectTabs && tab.paneId !== null && active === tab.id && tab.paneId === chat.paneId;
	if (!sheet && !opened) return;
	const path = tab.params.path;
	if (typeof path !== "string") return;
	// Even when another plugin renders the message, we see the actual file sheet.
	if (/(?:^|[\\/])(?:[\u200b\u2060\ufeff]|%e2%80%8b|%e2%81%a0|%ef%bb%bf)|(?:[\u200b\u2060\ufeff]|%e2%80%8b|%e2%81%a0|%ef%bb%bf)$/i.test(path))
		return {id:tab.id,path,kind:"repair" as const};
	const local = cleanPath(path);
	if (!local) return;
	if (inspectTabs && !prev.explorer.visible && !next.explorer.visible && (IMAGE.test(local)||AUDIO.test(local)||VIDEO.test(local)||OFFICE.test(local)||HTML.test(local)||PDF.test(local)))
		return {id:tab.id,path,kind:"repair" as const};
	if (prev.explorer.visible || next.explorer.visible || !sheet) return;
	if (IMAGE.test(path)) return {id: tab.id, path, kind:"photo" as const};
	if (HTML.test(local)) return {id: tab.id, path:local, kind:"html" as const};
}

// Remember the origin, but let Paseo choose the file handler. Only a mounted
// Lobi file panel may hand its own newly opened video back to the chat.
export function videoOrigin(prev:Layout,next:Layout,agentId:string){
 const preview=chatPreview(prev,next,agentId,true);
 if(!preview || prev.explorer.visible || next.explorer.visible || !VIDEO.test(preview.path) ||
    !cleanPath(preview.path) || !prev.focusedTabId)return;
 return {id:preview.id,chat:prev.focusedTabId,agentId,path:preview.path};
}

export function canOverlayVideo(state:Layout,origin:NonNullable<ReturnType<typeof videoOrigin>>){
 const tab=state.tabs.find(t=>t.id===origin.id);
 const chat=state.tabs.find(t=>t.id===origin.chat);
 return state.focusedTabId===origin.id && !state.explorer.visible &&
  tab?.panelId==="paseo/file" && !tab.modified && tab.params.lineStart==null && tab.params.path===origin.path &&
  chat?.panelId==="paseo/agent" && chat.params.agentId===origin.agentId &&
  chat.paneId===state.focusedPaneId && (tab.paneId===null || tab.paneId===chat.paneId);
}
