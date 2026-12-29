import type { PluginClientContext, PluginFilePanelProps, PluginScreenProps, PluginWorkspacePanelProps } from "@getpaseo/plugin/client";
import { chatPreview } from "./client/chat-photo";
import { repairLink } from "./shared/rpc";
import { useRpc, useAgent, useWorkspaceLayout, type PluginChatFooterItemProps } from "@getpaseo/plugin/client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Platform, Pressable, View as NativeView } from "react-native";
import { Markdown } from "@getpaseo/plugin/client/ui";
import { photoParts, repairFileLinks } from "./client/inline-photo";
import { z } from "zod";
import { AUDIO, HTML, IMAGE, VIDEO } from "./shared/links";
import { messages } from "./client/i18n";
import { catchTaps } from "./client/taps";
import { Archive } from "./client/archive";
import { DocumentShell } from "./client/document-shell";
import { HTTP_PAGE, pageTitle } from "./client/tab-title";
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
	const hosts = new Map<string, (path: string) => void>();
	const MediaHost = (props: PluginChatFooterItemProps) => {
		const { agentId, layout } = props;
		const workspace = useAgent(agentId, a => a.workspaceId);
		const [file, setFile] = useState<string>();
		const repair = useRpc(repairLink);
		useEffect(() => {
			if (!workspace || !layout.compact || layout.platform === "web") return;
			const tabs = client.workspaceLayout(workspace);
			let prev = tabs.get();
			let live = true;
			const stop = tabs.subscribe(() => {
				const next = tabs.get();
				const preview = chatPreview(prev, next, agentId);
				prev = next;
				if (!preview) return;
				if (preview.kind === "repair") {
					void repair({path:preview.path,agentId}).then(path => {
						if (!live || !path) return;
						const current = tabs.get();
						const sheet = current.tabs.find(t => t.id === preview.id);
						if (current.focusedTabId !== preview.id || !sheet || sheet.modified ||
							sheet.params.path !== preview.path || current.explorer.visible) return;
						if (IMAGE.test(path) || VIDEO.test(path) || AUDIO.test(path)) {
							tabs.close(preview.id);
							setFile(path);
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
				setFile(preview.path);
			});
			return () => { live = false; stop(); };
		}, [workspace, agentId, layout.compact, layout.platform, repair]);
		useEffect(() => {
			const show = (path: string) => setFile(path);
			hosts.set(agentId, show);
			return () => { if (hosts.get(agentId) === show) hosts.delete(agentId); };
		}, [agentId]);
		if (!file) return null;
		return <Viewer {...props} params={{ u: file, a: agentId }} subscribe={client.subscribe.bind(client)}
			exit={{ overlay: true, shown: () => true, go: () => setFile(undefined) }} />;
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
		const exit = useMemo(() => IMAGE.test(props.file.path) || (props.layout.platform !== "web" && (AUDIO.test(props.file.path) || VIDEO.test(props.file.path))) ? {
			shown: () => tabs.get().focusedTabId === id,
			go: () => tabs.close(id),
		} : undefined, [tabs, id, props.file.path, props.layout.platform]);
		const [mobileMedia] = useState(() => !!exit && props.layout.compact && props.layout.platform !== "web");
		const [inline, setInline] = useState(false);
		useEffect(() => {
			if (!mobileMedia) return;
			const layout = tabs.get();
			const active = layout.panes.find(p => p.id === layout.focusedPaneId)?.activeTabId;
			const chat = layout.tabs.find(t => t.id === active && t.panelId === "paseo/agent");
			const host = chat && hosts.get(String(chat.params.agentId));
			if (host && layout.focusedTabId === id && layout.tabs.some(t => t.id === id && t.paneId === null)) {
				tabs.close(id);
				host(props.file.path);
			} else setInline(true);
		}, [mobileMedia, tabs, id, props.file.path]);
		if (mobileMedia && !inline) return null;
		if(documentGroup(props.file.path))return <DocumentShell {...props} key={props.file.path} path={props.file.path}>
			{label=><Viewer {...props} documentTitle={label} params={{u:props.file.path}} subscribe={client.subscribe.bind(client)}/>}
		</DocumentShell>;
		return <Viewer {...props} exit={exit} params={{ u: props.file.path }} subscribe={client.subscribe.bind(client)} />;
	};
	const Page = ({ params, ...props }: PluginWorkspacePanelProps<z.output<typeof PAGE>>) => {
		const { setTitle } = props.tab;
		const [loaded, setLoaded] = useState<{path:string; title:string}>();
		const onPageTitle = useCallback((title: string) => setLoaded({path: params.path, title}), [params.path]);
		const isWebPage = HTTP_PAGE.test(params.path);
		const tabTitle = pageTitle(params.path, loaded?.path === params.path ? loaded.title : undefined);
		useEffect(() => { setTitle(tabTitle); }, [tabTitle, setTitle]);
		const tabs = useWorkspaceLayout(props.workspaceId), tabId = props.tab.id;
		const [openedCompact] = useState(props.layout.compact);
		const compact = (AUDIO.test(params.path) || VIDEO.test(params.path) || IMAGE.test(params.path)) && props.layout.platform !== "web"
			? openedCompact : props.layout.compact;
		const exit = useMemo(() => compact ? {
			shown: () => tabs.get().focusedTabId === tabId,
			go: () => closePage(tabs,tabId,params.agentId),
		} : undefined, [compact, tabs, tabId, params.agentId]);
		const render=(label?:React.ReactNode)=><Viewer {...props} documentTitle={label} exit={exit}
			onPageTitle={isWebPage ? onPageTitle : undefined}
			params={{ u: params.path, ...(params.agentId ? { a: params.agentId } : {}) }} subscribe={client.subscribe.bind(client)} />;
		return documentGroup(params.path)&&!isWebPage?
			<DocumentShell {...props} key={params.path} path={params.path} agentId={params.agentId} dismiss={exit?.go}>{render}</DocumentShell>:render();
	};
	const addPage = () => {
		// The other ways to open a page must keep working if a Paseo version refuses this one.
		try { return client.addWorkspacePanel({ id: "page", title, icon: MARK, params: PAGE, identity: params => params.path, Component: Page }); }
		catch (error) { console.warn("[Lobi] The page panel is not available:", error); }
	};
	const photos = Platform.OS === "web" ? [] : [
		client.addTimelineRenderer({
			kind: "inline-picture", version: 1, schema: z.object({ text: z.string() }),
			Component: ({ agentId, item }) => {
				const text = item.data.text;
				const parts = useMemo(() => photoParts(text), [text]);
				if (!parts) return <Markdown>{text}</Markdown>;
				return <NativeView style={{ gap: 8 }}>
					{parts.map(({ markdown, path, label }, index) => path ?
						<Pressable key={index} accessibilityRole="imagebutton" accessibilityLabel={label}
							onPress={() => {
								const show = hosts.get(agentId);
								if (show) show(path);
								else client.openScreen({screenId: "view", params:{a:agentId, u:path}});
							}}>
							<NativeView pointerEvents="none"><Markdown>{markdown}</Markdown></NativeView>
						</Pressable> : <Markdown key={index}>{markdown}</Markdown>)}
				</NativeView>;
			},
		}),
		client.addTimelineTransformer({
			id: "inline-picture", query: { itemType: "assistant_message" },
			transform({ item, phase }) {
				if (phase !== "complete") return;
				const text = repairFileLinks(item.text);
				if (text === item.text && !photoParts(text)) return;
				return {items:[{type:"plugin",kind:"inline-picture",version:1,data:{text}}]};
			},
		}),
	];
	const stops = [
		...photos,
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
