import { registerPhotoHost } from "./client/photo-host";
import {registerEscape,registerPhotoCopy,registerPhotoArrow} from "./client/viewer-escape";
import type { PluginClientContext, PluginFilePanelProps, PluginScreenProps, PluginWorkspacePanelProps } from "@getpaseo/plugin/client";
import { chatPreview, videoOrigin, canOverlayVideo } from "./client/chat-photo";
import { repairLink } from "./shared/rpc";
import { useRpc, useAgent, useWorkspaceLayout, type PluginChatFooterItemProps } from "@getpaseo/plugin/client";
import { useEffect, useMemo, useState } from "react";
import { Platform, Modal, View as NativeView } from "react-native";
import { Gallery, useGallery, usePreviewLoader } from "./client/gallery";
import { imageOnly, runs } from "./client/gallery-runs";
import { photoParts, repairFileLinks } from "./client/inline-photo";
import { chatParts } from "./client/chat-markdown";
import { splitTables } from "./client/chat-table";
import { ChatDocument } from "./client/chat-document";
import { ChatFull } from "./client/chat-full";
import { z } from "zod";
import { AUDIO, HTML, IMAGE, OFFICE, PDF, VIDEO } from "./shared/links";
import { messages, useLabels } from "./client/i18n";
import { defineSettings } from "@getpaseo/plugin";
import { useSettings, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsCard, SettingsSection, SettingsSwitch } from "@getpaseo/plugin/client/ui";
import { Text } from "react-native";

const preferences=defineSettings({
	id:"preferences", scope:"device", version:1,
	schema:z.object({gallery:z.boolean().default(true)}),
});

function PhotoSettings({theme}:PluginSurfaceProps){
	const t=useLabels();
	const state=useSettings(preferences);
	if(state.status==="loading")return null;
	if(state.status!=="ready")return <Text style={{color:theme.colors.statusDanger}}>{state.error}</Text>;
	return <SettingsSection title={t("chatPhotos")}>
		<SettingsCard>
			<SettingsSwitch label={t("gallery")} hint={t("galleryHint")} value={state.values.gallery}
				disabled={state.saving} error={state.saveError}
				onValueChange={gallery=>{void state.save({...state.values,gallery},state.revision);}}/>
		</SettingsCard>
	</SettingsSection>;
}
import { catchTaps } from "./client/taps";
import { Archive } from "./client/archive";
import { DocumentShell } from "./client/document-shell";
import {afterPhotoDismiss} from "./client/photo-focus";
import { closePage } from "./client/close-page";
import {documentGroup} from "./shared/documents";
import { Reader } from "./client/reader";
import { readerExtensions } from "./client/reader-html";
import { Viewer } from "./client/viewer";

// The Lobi mark: a phone in front of a laptop.
const MARK = { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="30 24 212 206"><rect x="84" y="104" width="126" height="106" rx="20" fill="#A9B4CC"/><rect x="70" y="198" width="164" height="22" rx="11" fill="#8492B2"/><rect x="38" y="34" width="84" height="186" rx="26" fill="#FF5A52"/></svg>' };

const PAGE = z.object({ path: z.string().min(1).max(4000), agentId: z.string().max(200).optional() });

export default function contribute(client: PluginClientContext) {
	// A file tab lives in Paseo's opaque sheet. Keep the media modal in the
	// underlying chat when available, so closing that tab reveals the real workspace.
	type Selection={paths:string[];index:number};
	const hosts = new Map<string, (path:string,album?:Selection) => void>();
	const photoOrigins=new Map<string,{id:string;agentId:string;chat:string}>();
	const origins = new Map<string, NonNullable<ReturnType<typeof videoOrigin>>>();
	const MediaHost = (props: PluginChatFooterItemProps) => {
		const { agentId, layout } = props;
		// GenUI owns mixed replies. Offer only their Markdown image runs,
		// scoped to this mounted chat and its gallery preference.
		const pref=useSettings(preferences);
		const loadPreview=usePreviewLoader();
		const grouped=pref.status==="ready" && pref.values.gallery;
		const cwd=useAgent(agentId,a=>a.cwd);
		const workspace = useAgent(agentId, a => a.workspaceId);
		const [file, setFile] = useState<{path:string;album?:Selection}>();
		const repair = useRpc(repairLink);
		useEffect(() => {
			if (!workspace) return;
			const inspectTabs = !layout.compact || layout.platform === "web";
			const tabs = client.workspaceLayout(workspace);
			let prev = tabs.get();
			let live = true;
			const stop = tabs.subscribe(() => {
				const next = tabs.get();
				if(layout.platform!=="web" && next.focusedTabId!==prev.focusedTabId){
					if(Platform.OS==="ios"){
						const photo=chatPreview(prev,next,agentId,true);
						if(photo&&prev.focusedTabId&&IMAGE.test(photo.path)&&!prev.explorer.visible&&!next.explorer.visible){
							photoOrigins.set(workspace,{id:photo.id,agentId,chat:prev.focusedTabId});
						}else if(photoOrigins.get(workspace)?.id!==next.focusedTabId)photoOrigins.delete(workspace);
					}
					const origin=videoOrigin(prev,next,agentId);
					if(origin)origins.set(workspace,origin);
					else if(origins.get(workspace)?.id!==next.focusedTabId)origins.delete(workspace);
				}
				const preview = chatPreview(prev, next, agentId, inspectTabs);
				prev = next;
				if (!preview || (inspectTabs && preview.kind !== "repair")) return;
				if (preview.kind === "repair") {
					void repair({path:preview.path,agentId}).then(path => {
						if (!live || !path) return;
						const current = tabs.get();
						const sheet = current.tabs.find(t => t.id === preview.id);
						if (current.focusedTabId !== preview.id || !sheet || sheet.modified ||
							sheet.params.path !== preview.path || sheet.panelId !== "paseo/file" || sheet.params.lineStart != null) return;
						if (inspectTabs && (IMAGE.test(path) || VIDEO.test(path) || AUDIO.test(path) || HTML.test(path) || PDF.test(path) || OFFICE.test(path))) {
							const dest = tabs.open({panelId:"local-view/page",params:{path,agentId}});
							if (dest.tabId !== preview.id) tabs.close(preview.id);
						} else if (IMAGE.test(path) || VIDEO.test(path) || AUDIO.test(path)) {
							tabs.close(preview.id);
							setFile({path});
						} else {
							const dest = HTML.test(path)
								? {panelId:"local-view/page",params:{path,agentId}}
								: {panelId:"paseo/file",params:{path}};
							if (tabs.open(dest).tabId !== preview.id) tabs.close(preview.id);
						}
					}).catch(() => { /* Leave Paseo's retry action available. */ });
					return;
				}
				if (preview.kind === "html") {
					// Keep the built-in sheet if this host lacks workspace panels.
					try {
						const target = tabs.open({ panelId: "local-view/page", params: { path:preview.path, agentId } });
						if (target.tabId !== preview.id) tabs.close(preview.id);
					} catch { /* The original file remains available. */ }
					return;
				}
				tabs.close(preview.id);
				setFile({path:preview.path});
			});
			return () => { live = false; stop(); };
		}, [workspace, agentId, layout.compact, layout.platform, repair]);
		useEffect(() => {
			const show = (path:string,album?:Selection) => setFile({path,album});
			hosts.set(agentId, show);
			const unregister = registerPhotoHost(agentId, show);
			return () => { unregister(); if (hosts.get(agentId) === show) hosts.delete(agentId); };
		}, [agentId]);
		useEffect(()=>{
			if(!grouped)return;
			const key=Symbol.for("paseo.markdown-gallery.v1:"+agentId);
			const shared=globalThis as Record<symbol,unknown>;
			const notify=()=>{const listeners=shared[Symbol.for("paseo.markdown-gallery.listeners.v1:"+agentId)] as Set<()=>void>|undefined;
				listeners?.forEach(fn=>fn());};
			const render=(value:string,theme:PluginChatFooterItemProps["theme"],markdown:(s:string)=>React.ReactNode)=>{
				const parts=photoParts(repairFileLinks(value),true);
				if(!parts)return null;
				const rows=runs(parts);
				if(!rows.some(row=>typeof row!=="string"&&row.length>1))return null;
				return <NativeView style={{gap:8}}>{rows.map((row,i)=>typeof row==="string"||row.length===1?
					<NativeView key={i}>{markdown(typeof row==="string"?row:row[0].markdown)}</NativeView>:
					<Gallery loadPreview={loadPreview} key={i} agent={agentId} pictures={row} theme={theme} cwd={cwd}
						open={(path,album)=>hosts.get(agentId)?.(path,album)}/>)}</NativeView>;
			};
			shared[key]=render;
			notify();
			return ()=>{if(shared[key]===render){delete shared[key];notify();}};
		},[agentId,cwd,grouped,loadPreview]);
		if (!file) return null;
		const content = <Viewer {...props} chatAlbum={file.album} params={{ u: file.path, a: agentId }} subscribe={client.subscribe.bind(client)}
			exit={{ overlay: true, shown: () => true, go: () => setFile(undefined),
				copiedClose:()=>{if(workspace)afterPhotoDismiss(client,client.workspaceLayout(workspace),{agentId})} }} />;
		return Platform.OS === "web" ? <Modal visible transparent={IMAGE.test(file.path)} onRequestClose={()=>setFile(undefined)}>{content}</Modal> : content;
	};
	const title = messages.message("title");
	const View = (props: PluginScreenProps) => <Viewer {...props} subscribe={client.subscribe.bind(client)} />;
	const TextPanel = (props:PluginFilePanelProps) =>
		<DocumentShell {...props} key={props.file.path} path={props.file.path}>{label=><>
			<NativeView style={{height:44,flexDirection:"row",paddingHorizontal:4,backgroundColor:props.theme.colors.surface0}}>{label}</NativeView>
			<NativeView style={{flex:1,minHeight:0}}>{props.file.extension==="zip"?
				<Archive {...props} subscribe={client.subscribe.bind(client)}/>:<Reader {...props}/>}</NativeView>
		</>}</DocumentShell>;
	const Panel = (props: PluginFilePanelProps) => {
		const tabs = useWorkspaceLayout(props.workspaceId);
		const id = props.tab.id;
		const exit = useMemo(() => IMAGE.test(props.file.path) || AUDIO.test(props.file.path) || VIDEO.test(props.file.path) ? {
			shown: () => tabs.get().focusedTabId === id,
			go: () => {
				const s=tabs.get();
				if(s.focusedTabId===id&&s.tabs.some(t=>t.id===id&&!t.modified))tabs.close(id);
			},
			copiedClose:()=>{
				const origin=photoOrigins.get(props.workspaceId);
				if(origin?.id===id)afterPhotoDismiss(client,tabs,origin);
			},
		} : undefined, [tabs, id, props.file.path, props.layout.platform,props.workspaceId]);
		const pdfExit = useMemo(() => PDF.test(props.file.path) || Platform.OS==="ios" ? {
			shown: () => tabs.get().focusedTabId === id,
			go: () => {
				const state = tabs.get();
				if (state.focusedTabId === id && state.tabs.some(t => t.id === id && !t.modified)) tabs.close(id);
			},
		} : undefined, [tabs, id, props.file.path]);
		const [mobileMedia] = useState(() => !!exit && props.layout.platform !== "web" &&
			(props.layout.compact || VIDEO.test(props.file.path)));
		const [inline, setInline] = useState(false);
		useEffect(() => {
			if (!mobileMedia) return;
			const layout = tabs.get();
			const origin = origins.get(props.workspaceId);
			if(origin?.id===id && VIDEO.test(props.file.path) && canOverlayVideo(layout,origin)){
				const show=hosts.get(origin.agentId);
				if(show){
					origins.delete(props.workspaceId);
					if(layout.tabs.find(t=>t.id===id)?.paneId!==null)tabs.focus(origin.chat);
					tabs.close(id);
					show(props.file.path);
					return;
				}
			}
			const active = layout.panes.find(p => p.id === layout.focusedPaneId)?.activeTabId;
			const chat = layout.tabs.find(t => t.id === active && t.panelId === "paseo/agent");
			const host = chat && hosts.get(String(chat.params.agentId));
			if (host && layout.focusedTabId === id && layout.tabs.some(t => t.id === id && t.paneId === null)) {
				tabs.close(id);
				host(props.file.path);
			} else setInline(true);
		}, [mobileMedia, tabs, id, props.file.path, props.workspaceId]);
		if (mobileMedia && !inline) return null;
		if(documentGroup(props.file.path))return <DocumentShell {...props} key={props.file.path} path={props.file.path}>
			{label=><Viewer {...props} documentTitle={label} exit={pdfExit} params={{u:props.file.path}} subscribe={client.subscribe.bind(client)}/>}
		</DocumentShell>;
		return <Viewer {...props} exit={exit??pdfExit} params={{ u: props.file.path }} subscribe={client.subscribe.bind(client)} />;
	};
	const Page = ({ params, ...props }: PluginWorkspacePanelProps<z.output<typeof PAGE>>) => {
		const { setTitle } = props.tab;
		useEffect(() => { setTitle(params.path.split(/[\\/]/).pop() || null); }, [params.path, setTitle]);
		const tabs = useWorkspaceLayout(props.workspaceId), tabId = props.tab.id;
		const [openedCompact] = useState(props.layout.compact);
		const compact = (AUDIO.test(params.path) || VIDEO.test(params.path) || IMAGE.test(params.path)) && props.layout.platform !== "web"
			? openedCompact : props.layout.compact;
		const exit = useMemo(() => Platform.OS==="ios" || compact || /^https?:/i.test(params.path) || PDF.test(params.path) || AUDIO.test(params.path) || VIDEO.test(params.path) || IMAGE.test(params.path) ? {
			shown: () => tabs.get().focusedTabId === tabId,
			go: () => closePage(tabs,tabId,params.agentId),
			copiedClose:()=>{if(params.agentId)afterPhotoDismiss(client,tabs,{agentId:params.agentId})},
		} : undefined, [compact, tabs, tabId, params.agentId, params.path]);
		const render=(label?:React.ReactNode)=><Viewer {...props} documentTitle={label} exit={exit} params={{ u: params.path, ...(params.agentId ? { a: params.agentId } : {}) }} subscribe={client.subscribe.bind(client)} />;
		return documentGroup(params.path)&&!/^https?:/i.test(params.path)?
			<DocumentShell {...props} key={params.path} path={params.path} agentId={params.agentId} dismiss={exit?.go}>{render}</DocumentShell>:render();
	};
	const addPage = () => {
		// The other ways to open a page must keep working if a Paseo version refuses this one.
		try { return client.addWorkspacePanel({ id: "page", title, icon: MARK, params: PAGE, identity: params => params.path, Component: Page }); }
		catch (error) { console.warn("[Lobi] The page panel is not available:", error); }
	};
	const photos = [
		client.addSettingsScreen({id:"preferences",title:"Lobi",icon:"Images",Component:PhotoSettings}),
		client.addTimelineRenderer({
			kind: "inline-picture", version: 1, schema: z.object({ text: z.string(), original: z.string().optional(), messageId:z.string().optional() }),
			Component: ({ agentId, item, theme, timestamp }) => {
				const text = item.data.text;
				const sections = useMemo(() => Platform.OS==="web" ? undefined : chatParts(text), [text]);
				const settings=useSettings(preferences);
				const enabled=settings.status!=="ready"||settings.values.gallery;
				const loadPreview=usePreviewLoader();
				const group = useGallery(agentId, timestamp.getTime(), item.data.messageId, enabled?text:"");
				const cwd = useAgent(agentId, a=>a.cwd);
				const open = (path:string,album?:Selection) => {
					const show=hosts.get(agentId);
					if(show) show(path,album);
					else client.openScreen({screenId:"view",params:{a:agentId,u:path}});
				};
				if(group) return group.length ? <Gallery loadPreview={loadPreview} agent={agentId} pictures={group} open={open} theme={theme} cwd={cwd}/> : null;
				const render = (value:string) => {
					const parts=photoParts(value,true);
					if(!parts)return <ChatDocument theme={theme} text={value}/>;
					return <NativeView style={{gap:8}}>
						{runs(parts,enabled).map((part,i)=>typeof part==="string"?
							<ChatDocument key={i} theme={theme} text={part}/> :
							<Gallery loadPreview={loadPreview} agent={agentId} key={enabled?"g"+i:"s"+i} pictures={part} open={open} theme={theme} cwd={cwd}/>)}
					</NativeView>;
				};
				if (!sections) return render(text);
				if (sections.length === 1 && !sections[0].block)
					return <ChatFull theme={theme} source={item.data.original ?? text} preview={() => render(text)}>{render(text)}</ChatFull>;
				return <NativeView style={{gap:8}}>
					{sections.map((section,index) => section.block ?
						<ChatFull key={index} theme={theme} source={section.text} plain={section.plain} language={section.language} preview={() => render(section.text)} /> :
						/^[ |:]*-{3,}:? *\|/m.test(section.text) ? <ChatFull key={index} theme={theme} source={section.text} preview={()=>render(section.text)}>{render(section.text)}</ChatFull> :
						<NativeView key={index}>{render(section.text)}</NativeView>)}
				</NativeView>;
			},
		}),
		client.addTimelineTransformer({
			id: "inline-picture", query: { itemType: "assistant_message" },
			transform({ item, phase }) {
				const text = phase === "complete" ? repairFileLinks(item.text) : item.text;
				const pictures = photoParts(text,true);
				if(Platform.OS==="web"){
					const table=phase==="complete" && text.includes("|") && chatParts(text) && splitTables(text);
					if(!table && (!pictures || (!imageOnly(pictures) && !runs(pictures).some(p=>typeof p!=="string" && p.length>1))))return;
				} else if (!pictures && !chatParts(text) && (phase !== "complete" || text===item.text)) return;
				const data: Record<string,string> = {text};
				if(item.messageId)data.messageId=item.messageId;
				if (text !== item.text) data.original = item.text;
				return {items:[{type:"plugin",kind:"inline-picture",version:1,data}]};
			},
		}),
	];
	const stops = [
		...photos,
		registerEscape(client,messages.message("close")),
		registerPhotoCopy(client,messages.message("copy")),
		registerPhotoArrow(client,"ArrowLeft",messages.message("prevPhoto")),
		registerPhotoArrow(client,"ArrowRight",messages.message("nextPhoto")),
		client.addChatFooterItem?.({ id: "media", Component: MediaHost }),
		client.addScreen({ id: "view", title: params => params.t || title, Component: View }),
		catchTaps(url => client.openScreen({ screenId: "view", params: { u: url } })),
		client.addSlashCommand({
			name: "view", description: messages.message("slash"), argumentHint: messages.message("slashHint"), context: "agent",
			onSubmit: ctx => ctx.openScreen({ screenId: "view", params: { a: ctx.agent.id, ...(ctx.args.trim() ? { u: ctx.args.trim() } : {}) } }),
		}),
		client.addFilePanel?.({ id: "archive", title, icon: MARK, files: { extensions: ["zip"] }, Component: TextPanel }),
		client.addFilePanel?.({ id: "reader", title, icon: MARK, files: { extensions: readerExtensions }, Component: TextPanel }),
		client.addFilePanel?.({ id: "file", title, icon: MARK, files: { extensions: ["html", "htm", "xhtml", "pdf", "docx", "pptx", "xlsx", "mp4", "m4v", "mov", "webm", "png", "jpg", "jpeg", "webp", "gif", "avif", "bmp", "ico", "svg", "heic", "heif", "tif", "tiff", "mp3", "m4a", "wav", "flac"] }, Component: Panel }),
		// For other plugins: workspace.open({ panelId: "local-view/page", params: { path } }) always shows the page
		// here. "paseo/file" follows the "Open .html files with" choice saved on each device instead.
		addPage(),
	];
	return async () => { for (const stop of stops.reverse()) await stop?.(); };
}
