import { useAgent, useSettings, type PluginClientContext } from "@getpaseo/plugin/client";
import { Markdown } from "@getpaseo/plugin/client/ui";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Linking, Platform, Pressable, View as NativeView } from "react-native";
import { z } from "zod";
import { photoParts, repairFileLinks } from "./inline-photo";
import { bindChatLinks, hasLocalLink } from "./chat-taps";
import { linksFor, openLink, type Mode, type OpenTab } from "./link-routing";
import { listenForLinks, webCandidate } from "./web";

function useLinkMode(hostId: string) {
	const definition = useMemo(() => linksFor(hostId), [hostId]);
	const settings = useSettings(definition);
	if (settings.status === "loading") return;
	return settings.status === "ready" ? settings.values.mode : "default";
}

export function chatLinks(client: PluginClientContext, hosts: Map<string, (path:string)=>void>, open: (url:string)=>void) {
	const web = Platform.OS === "web";
	const kind = web ? "local-links" : "inline-picture";
	let active = 0, remove: (() => void) | undefined;
	let pending: {owner: object; resume(mode: Mode): void; timer: ReturnType<typeof setTimeout>} | undefined;

	function finish(mode?: Mode) {
		if (!pending) return;
		const tap = pending;
		pending = undefined;
		clearTimeout(tap.timer);
		if (mode) tap.resume(mode);
	}

	// One installation per host, potentially several visible chats.
	function useChatLinks(hostId: string) {
		const mode = useLinkMode(hostId);
		const enabled = mode !== "default";
		useLayoutEffect(() => { if (mode) finish(mode); }, [mode]);
		useLayoutEffect(() => {
			if (!enabled) return;
			if (!active) remove = client.addTimelineTransformer({
				id:"local-links", query:{itemType:"assistant_message"},
				transform({item,phase}) {
					if (phase !== "complete" || !(web ? webCandidate : hasLocalLink)(item.text)) return;
					const text = web ? item.text : repairFileLinks(item.text);
					return {items:[{type:"plugin",kind,version:1,data:{text}}]};
				},
			});
			active++;
			return () => {
				if (--active === 0) {
					remove?.();
					remove = undefined;
				}
			};
		}, [enabled]);
	}
	function useLinkRoute(agentId: string, mode: Mode | undefined) {
		const workspace = useAgent(agentId, a => a.workspaceId);
		const tab = useRef<OpenTab | undefined>(undefined);
		useLayoutEffect(() => {
			tab.current = !workspace ? undefined : page => client.workspaceLayout(workspace).open({
				...page, params: { ...page.params, agentId },
			});
			if (mode && pending?.owner === tab) finish(mode);
		}, [workspace, agentId, mode]);
		useLayoutEffect(() => () => {
			if (pending?.owner === tab) finish();
		}, [agentId]);
		return useMemo(() => (url: string, replay?: () => void) => {
			if (mode) return openLink(mode,url,open,tab.current);
			// Offline settings reads can stay paused indefinitely.
			finish();
			pending = {
				owner:tab, timer:setTimeout(() => finish("default"),1500),
				resume(saved) {
					if (openLink(saved,url,open,tab.current)) return;
					if (replay) replay();
					else void Linking.openURL(url);
				},
			};
			return true;
		}, [mode,agentId]);
	}
	const stops = web ? [
		client.addTimelineRenderer({
			kind:"local-links", version:1, schema:z.object({text:z.string()}),
			Component: ({agentId,item,host}) => {
				const ref = useRef<NativeView>(null);
				const route = useLinkRoute(agentId,useLinkMode(host.id));
				useLayoutEffect(() => listenForLinks(ref.current,route), [route]);
				return <NativeView ref={ref} collapsable={false}><Markdown>{item.data.text}</Markdown></NativeView>;
			},
		}),
	] : [
		client.addTimelineRenderer({
			kind: "inline-picture", version: 1, schema: z.object({ text: z.string() }),
			Component: ({ agentId, item, host }) => {
				const text = item.data.text;
				const mode = useLinkMode(host.id);
				const route = useLinkRoute(agentId,mode);
				const local = useMemo(() => hasLocalLink(text), [text]);
				const enabled = local && mode !== "default";
				const [binding,setBinding] = useState<ReturnType<typeof bindChatLinks>>();
				useLayoutEffect(() => {
					if (!enabled) return;
					const reply = bindChatLinks(Linking,route);
					setBinding(reply);
					return reply.stop;
				}, [enabled,route]);
				const markdownFor = (source:string) => enabled && binding ? binding.markdown(source) : source;
				const parts = useMemo(() => photoParts(text), [text]);
				if (!parts) return <Markdown>{markdownFor(text)}</Markdown>;
				return <NativeView style={{ gap: 8 }}>
					{parts.map(({ markdown, path, label }, index) => path ?
						<Pressable key={index} accessibilityRole="imagebutton" accessibilityLabel={label}
							onPress={() => {
								const show = hosts.get(agentId);
								if (show) show(path);
								else client.openScreen({screenId: "view", params:{a:agentId, u:path}});
							}}>
							<NativeView pointerEvents="none"><Markdown>{markdown}</Markdown></NativeView>
						</Pressable> : <Markdown key={index}>{markdownFor(markdown)}</Markdown>)}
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
	stops.push(() => {
		finish();
		remove?.();
		remove = undefined;
	});
	return {stops, useChatLinks};
}
