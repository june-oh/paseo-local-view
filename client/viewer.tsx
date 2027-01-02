// The frame, the message loop between the page and the host, and reload by key follow Paseo Portal,
// client/web-viewer.tsx. https://github.com/zwpride/paseo-portal @ 968c6c3
// Copyright 2026 zwpride, Apache License 2.0. See LICENSE and licenses/paseo-portal-NOTICE.txt.
import {imageClipboard,writePhoto} from "./photo-clipboard";
import {useViewerEscape,frameEscape,usePhotoCopy,usePhotoArrow} from "./viewer-escape";
import { type PluginScreenProps, type PluginSubscriptionHandle, type PluginClientContext, useRpc } from "@getpaseo/plugin/client";

import { copyText, HtmlFrame, type HtmlFrameHandle, Icon, TextInput } from "@getpaseo/plugin/client/ui";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Linking, Modal, SafeAreaView, StatusBar, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { PullTitle } from "./pull-title";
import { MediaSurface } from "./media-surface";
import { AUDIO, FILE_HOST, HTML, IMAGE, PDF, VIDEO } from "../shared/links";
import { lastPosition, rememberPosition } from "./positions";
import { pdfFind, live, liveSend, more, openPage, pageFetch, videoPart, videoTiming } from "../shared/rpc";
import { useLabels } from "./i18n";
import { isFile, reopens } from "./reload";

type Theme = PluginScreenProps["theme"];
type Page = { office?: boolean; photo?: boolean; pdf?: boolean; video?: boolean; key: number; session: string; url: string; title: string; html: string; csp: { resourceDomains: string[]; connectDomains: string[] } };
type Message = { localView?: 1; id?: string; op?: string; data?: any };

function shown(url: string) {
	try {
		const at = new URL(url);
		return at.host === FILE_HOST ? decodeURIComponent(at.pathname).replace(/^\/(?=[A-Za-z]:)/, "") : at.host + (at.pathname === "/" ? "" : at.pathname) + at.search;
	} catch { return url; }
}

/** The way out of a page that is a tab on a phone, where nothing else on the screen closes it. */
export interface Exit { overlay?: boolean; shown(): boolean; go(): void; copiedClose?():void }

type ArchivePhoto = {path:string;version:string};
export function Viewer({ theme, params, subscribe, exit, navigation, archivePhoto, chatAlbum, documentTitle }: PluginScreenProps & { documentTitle?: ReactNode; archivePhoto?: ArchivePhoto; chatAlbum?: {paths:string[];index:number}; subscribe: PluginClientContext["subscribe"]; exit?: Exit }) {
	const [target, setTarget] = useState(params.u ?? "");
	useEffect(() => { if (params.u) setTarget(params.u); }, [params.u]);
	const agentId = params.a;
	const localMedia = Platform.OS !== "web" && (IMAGE.test(target) || VIDEO.test(target) || AUDIO.test(target)) && !/^https?:/i.test(target);
	const mediaExit = exit ?? (localMedia && navigation && agentId
		? { shown: () => false, go: () => navigation.openAgent({ agentId }) }
		: localMedia && !params.u ? { shown: () => true, go: () => setTarget("") } : undefined);
	return target ? <PageView documentTitle={documentTitle} key={target} chatAlbum={chatAlbum} archivePhoto={archivePhoto} target={target} agentId={params.a} theme={theme} subscribe={subscribe} exit={mediaExit} /> : <Ask theme={theme} open={setTarget} />;
}

function Ask({ theme, open }: { theme: Theme; open: (target: string) => void }) {
	const t = useLabels();
	const [text, setText] = useState("");
	const { colors } = theme;
	const go = () => { const value = text.trim(); if (value) open(/^[\w.-]+:\d+/.test(value) && !/^[A-Za-z]:[\\/]/.test(value) ? "http://" + value : value); };
	return <View style={{ flex: 1, padding: 16, gap: 10, backgroundColor: colors.surface0 }}>
		<Text style={{ color: colors.foregroundMuted, fontSize: 14, lineHeight: 20 }}>{t("hint")}</Text>
		<TextInput value={text} onChangeText={setText} onSubmitEditing={go} autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="go"
			accessibilityLabel={t("home")} placeholder="localhost:3000" placeholderTextColor={colors.foregroundMuted}
			style={{ minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, fontSize: 16, color: colors.foreground, backgroundColor: colors.surface1 }} />
		<Pressable accessibilityRole="button" onPress={go} style={{ minHeight: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.accent }}>
			<Text style={{ color: colors.accentForeground, fontSize: 15, fontWeight: "600" }}>{t("open")}</Text>
		</Pressable>
	</View>;
}

function PageView({ target, agentId, theme, subscribe, exit, archivePhoto, chatAlbum, documentTitle }: { documentTitle?: ReactNode; archivePhoto?: ArchivePhoto; chatAlbum?: {paths:string[];index:number}; target: string; agentId?: string; theme: Theme; subscribe: PluginClientContext["subscribe"]; exit?: Exit }) {
	const t = useLabels();
	const { colors } = theme;
	const segment = useRpc(videoPart);
	const timing = useRpc(videoTiming);
	const searchPdf=useRpc(pdfFind);
	// Pin the presentation choice on first open. A rotation can change Paseo's compact layout.
	const [media] = useState(() => !!exit && Platform.OS !== "web" && !/^https?:/i.test(target) &&
		(IMAGE.test(target) || VIDEO.test(target) || AUDIO.test(target)));
	const [full, setFull] = useState(media);
	const pending = useRef<(() => void) | null>(null);
	const restore = useRef<{ key: number; data: unknown } | null>(null);
	const [shade, setShade] = useState(1);
	const [playerOwnsGesture, setPlayerOwnsGesture] = useState(false);
	const [mountedVideo,setMountedVideo]=useState<number>();
	const [leaving, setLeaving] = useState(false);

	const read = useRpc(openPage), rest = useRpc(more), get = useRpc(pageFetch), send = useRpc(liveSend);
	const [page, setPage] = useState<Page | null>(null);
	const [busy, setBusy] = useState(true);
	const [missingPath,setMissingPath] = useState<string|null>(null);
	const [copyLabel,setCopyLabel] = useState<"copyPath"|"copied"|"copyFailed">("copyPath");
	const [failure, setFailure] = useState<string | null>(null);
	const [address, setAddress] = useState(target);
	const [errors, setErrors] = useState<string[]>([]);
	const [listing, setListing] = useState(false);
	const [trail, setTrail] = useState<string[]>([]);
	const frame = useRef<HtmlFrameHandle>(null);
	const channels = useRef(new Map<string, PluginSubscriptionHandle>());
	// A full-screen WebView remount can reuse recently viewed PDF pages and embedded photos.
	const recent = useRef(new Map<string, ReturnType<typeof get>>());
	// A continuation advances a server cursor. Replay the same response if the
	// WebView missed a message, never consume another chunk for the same ID.
	const photoReplies = useRef(new Map<string, {result?:object}>());
	const turn = useRef(0);
	const session = useRef<string | undefined>(undefined);
	const current = useRef(target);
	// The made-up address of the file this viewer was asked to open.
	const opened = useRef<string | undefined>(undefined);
	const sending = useRef<Promise<unknown>>(Promise.resolve());

	const hangUp = useCallback(() => { for (const handle of channels.current.values()) handle(); channels.current.clear(); }, []);
	const load = useCallback(async (to: string, step: "new" | "replace" | "back" = "replace", form?: { type: string; body: string }) => {
		pending.current = null; restore.current = null;
		const mine = ++turn.current, from = current.current;
		setBusy(true); setMissingPath(null); setCopyLabel("copyPath"); setFailure(null); setAddress(to);
		try {
			const got = await read({ target: archivePhoto ? target : to, archivePhoto, chatAlbum, agentId, session: session.current, form });
			if ("missingPath" in got) {
				if (mine === turn.current) { setMissingPath(got.missingPath); setFailure("missing"); }
				return;
			}
			let html = got.text;
			for (let next = got.more; next;) { const part = await rest({ more: next }); html += part.text; next = part.more; }
			if (mine !== turn.current) return;
			hangUp();
			recent.current.clear();
			photoReplies.current.clear();
			// Overlap the first large image read with mounting the WebView.
			if(got.photo&&got.warmPhoto){
				const url=got.warmPhoto;
				const job=get({session:got.session,url,from:url,method:"GET",headers:{},body:null,gzip:false});
				recent.current.set(url,job);
				void job.catch(()=>{if(recent.current.get(url)===job)recent.current.delete(url)});
			}
			session.current = got.session; current.current = got.url;
			if (to === target) opened.current = got.url;
			setErrors([]); setListing(false); setAddress(got.url);
			if (step === "new") setTrail(old => [...old, from]);
			if (step === "back") setTrail(old => old.slice(0, -1));
			setShade(1);
			setPage({ office: got.office, photo: got.photo, pdf: got.pdf, video: got.video, key: mine, session: got.session, url: got.url, title: got.title, html:got.photo||got.video||got.pdf||got.office?frameEscape(html):html, csp: got.csp });
		} catch (error) {
			if (mine !== turn.current) return;
			// Keep the way back from a link that does not open.
			if (step === "new") setTrail(old => [...old, from]);
			setFailure(error instanceof Error ? error.message : String(error));
		} finally {
			if (mine === turn.current) setBusy(false);
		}
	}, [agentId, hangUp, read, rest, get, archivePhoto, chatAlbum, target]);
	useEffect(() => { void load(target); }, [target]);
	useEffect(() => () => { turn.current++; hangUp(); }, [hangUp]);

	// Native media stays mounted. Other pages still need a state handoff
	// when moving between the sheet and a modal.
	const htmlPage = !!page && !media && !page.video && !page.photo && !page.pdf && !page.office;
	const resize = (next: boolean) => {
		if (media) {
			setFull(next);
			if (page?.photo) frame.current?.postMessage({ localView: 1, op: "photoLayout", full: next });
			return;
		}
		if (pending.current) return;
		const finish = () => {
			if (pending.current !== finish) return;
			pending.current = null;
			hangUp();
			setListing(false); setFull(next);
		};
		pending.current = finish;
		if (!page || failure || busy) return finish();
		setTimeout(finish, 300);
		frame.current?.postMessage({ localView: 1, op: "captureView" });
	};
	useEffect(() => () => { pending.current = null; restore.current = null; }, []);
	const reload = () => {
		if (!reopens(address, opened.current, !!failure)) return void load(address);
		session.current = undefined;
		void load(target);
	};
	const back = () => { const to = trail.at(-1); if (to) void load(to, "back"); };
	// Android's back gesture first walks back through the pages, then leaves the viewer.
	useEffect(() => {
		if (full || media || Platform.OS !== "android" || !trail.length && !exit) return;
		const hold = BackHandler.addEventListener("hardwareBackPress", () => {
			// A tab behind another one stays mounted, and the gesture is not for it.
			if (exit && !exit.shown()) return false;
			if (trail.length) back(); else exit?.go();
			return true;
		});
		return () => hold.remove();
	}, [trail, exit, full]);
	const copiedPhoto=useRef<number|undefined>(undefined);
	// Keep the iOS modal mounted until UIKit has released its first responder.
	const [dismissing,setDismissing]=useState(false);
	const dismissal=useRef(false);
	function completeDismissal(){
		if(!dismissal.current)return;
		dismissal.current=false;
		if(!exit?.shown()){setDismissing(false);return}
		if(copiedPhoto.current===turn.current)exit.copiedClose?.();
		copiedPhoto.current=undefined;
		exit.go();
	}
	useEffect(()=>{
		if(!dismissing)return;
		// If UIKit never acknowledges dismissal, close without claiming focus.
		const timer=setTimeout(()=>{
			copiedPhoto.current=undefined;
			completeDismissal();
		},700);
		return ()=>clearTimeout(timer);
	},[dismissing]);
	function closeViewer(){
		if(!exit?.shown()||dismissal.current)return;
		if(media&&page?.photo&&copiedPhoto.current===turn.current&&exit.copiedClose){
			dismissal.current=true;
			setDismissing(true);
			return;
		}
		if(media)setLeaving(true);
		exit.go();
	}
	function escapeViewer(){
		if(exit&&!exit.shown())return false;
		if(listing)setListing(false);
		else if(full&&!media)resize(false);
		else if(exit)closeViewer();
		else return false;
		return true;
	}
	useViewerEscape(escapeViewer,!dismissing&&!leaving&&(!!exit||full||listing));
	const photoReady=!!page?.photo&&!dismissing&&!leaving&&!failure&&!busy&&!listing;
	const activePhoto=Platform.OS==="ios"&&photoReady;
	const arrowActive=photoReady&&!!(full||exit?.shown());
	function photoStep(delta:-1|1){
		if(!frame.current||page?.key!==turn.current||(exit&&!exit.shown()))return false;
		frame.current.postMessage({localView:1,op:"photoStep",delta});
		return true;
	}
	usePhotoArrow("ArrowLeft",()=>photoStep(-1),arrowActive);
	usePhotoArrow("ArrowRight",()=>photoStep(1),arrowActive);
	usePhotoCopy(()=>{
		if(!frame.current||page?.key!==turn.current||(exit&&!exit.shown()))return false;
		frame.current.postMessage({localView:1,op:"copyCurrentPhoto"});
		return true;
	},activePhoto&&!!(full||exit?.shown()));
	const onMessage = (raw: unknown) => {
		const m = raw as Message;
		if (!page || m?.localView !== 1) return;
		const key = page.key;
		const post = (body:object) => {
			if(key===turn.current)frame.current?.postMessage({localView:1,id:m.id,...body});
		};
		let delivery:{result?:object}|undefined;
		if(page.photo&&m.id){
			if(key!==turn.current)return;
			const replies=photoReplies.current;
			if(m.op==="photoAck"){replies.delete(m.id);return}
			if(m.op==="fetch"||m.op==="more"){
				const existing=replies.get(m.id);
				if(existing){if(existing.result)post(existing.result);return}
				if(replies.size>=8)replies.delete(replies.keys().next().value!);
				delivery={};
				replies.set(m.id,delivery);
			}
		}
		const reply = (body:object) => {
			if(delivery)delivery.result=body;
			post(body);
		};
		const answer = (job: Promise<unknown>) => void job.then(data => reply({ data }), error => reply({ error: error instanceof Error ? error.message : String(error) }));
		if(m.op==="viewerEscape"&&key===turn.current&&(page.photo||page.video||page.pdf||page.office)){
			escapeViewer();return;
		}
		if (page.office && !["position","fetch", "more", "viewState", "viewReady"].includes(m.op ?? "")) return;
		switch (m.op) {
			case "pdfFind":
				if(page.pdf && typeof m.data==="string")return answer(searchPdf({session:page.session,query:m.data}));
				return;
			case "position":
				if(page.pdf||page.office||page.video)rememberPosition(page.url,m.data);
				return;
			case "videoMounted":
				if (media && page.video && VIDEO.test(target) && key === turn.current) setMountedVideo(key);
				return;
			case "videoClose":
				if (page.video && (VIDEO.test(target)||AUDIO.test(target)) && key===turn.current && exit?.shown()) { if(media)setLeaving(true); exit.go(); }
				return;
			case "videoExpand":
				if(page.video && VIDEO.test(target) && !media && !full && key===turn.current && exit?.shown())resize(true);
				return;
			case "playerGesture":
				if (page.video && key === turn.current && typeof m.data === "boolean") setPlayerOwnsGesture(m.data);
				return;
			case "photoShade":
			case "videoShade":
				if (exit?.overlay && (m.op==="photoShade"?page.photo:page.video) && key === turn.current && typeof m.data === "number" && m.data >= 0 && m.data <= 1) setShade(m.data);
				return;
			case "copyPhoto":
				if(activePhoto&&key===turn.current&&(!exit||exit.shown())&&m.id){
					copiedPhoto.current=undefined;
					void writePhoto(imageClipboard(),m.data).then(verified=>{
						if(verified&&key===turn.current&&exit?.shown()){
							copiedPhoto.current=key;
						}
						reply({data:verified});
					},()=>reply({error:"Copy failed"}));
				}
				return;
			case "photoClose":
				if (page.photo && key === turn.current) {
					if (exit?.shown()) closeViewer();
					else if (full) resize(false);
				}
				return;
			case "photoFull":
				if (page.photo && key === turn.current) resize(!full);
				return;
			case "videoTiming":
				if (key === turn.current && page.video) void timing({ ...m.data, session: page.session }).catch(()=>{});
				return;
			case "videoPart":
				if (key !== turn.current || !page.video || !Number.isSafeInteger(m.data?.index) || m.data.index < 0) return;
				return answer(segment({ session: page.session, index: m.data.index, start: m.data.start, stream: m.data.stream, original: m.data.original }));
			case "viewState":
				if (pending.current && page.key === turn.current) {
					restore.current = { key, data: m.data };
					pending.current();
				}
				return;
			case "pageFullscreen":
				if (htmlPage && key === turn.current && typeof m.data === "boolean" && m.data !== full
					&& !leaving && !listing && (!exit || exit.shown())) resize(m.data);
				return;
			case "viewReady":
				if (htmlPage && key === turn.current) post({op:"pageLayout",data:full});
				if(page.video)frame.current?.postMessage({localView:1,op:"padConfig",data:!!exit});
				if (media && page.video && VIDEO.test(target)) frame.current?.postMessage({
					localView:1, op:"videoLayout", data:{overlay:!!exit?.overlay,title:page.title,close:t("close"),full:t("full"),shrink:t("shrink")},
				});
				if (page.photo) frame.current?.postMessage({ localView: 1, op: "config", ios:Platform.OS==="ios", nativeCopy:Platform.OS==="ios"&&!!imageClipboard(), overlay: !!exit?.overlay, full, restoring: restore.current?.key === key, close: !!exit || full, mobile: Platform.OS !== "web" });
				if (restore.current?.key === key) {
					frame.current?.postMessage({ localView: 1, op: "restoreView", data: restore.current.data });
					restore.current = null;
				} else if(page.pdf||page.office||page.video){
					const data=lastPosition(page.url);
					if(data)frame.current?.postMessage({localView:1,op:page.pdf?"pdfPosition":page.video?"resumeMedia":"restoreView",data});
				}
				return;
			case "fetch": {
				const request = { ...m.data, session: page.session };
				if (request.method !== "GET" || !/\/\.lobi\/[a-f0-9-]{36}\/\d+(?:\.jpg)?$/.test(request.url)) return answer(get(request));
				const cache = recent.current, url = request.url;
				const hit = cache.get(url);
				if (hit) {
					// A prefetched multipart response owns a one-use continuation.
					if(page.photo)cache.delete(url);
					return answer(hit);
				}
				const task = get(request);
				if (cache.size >= (page.photo ? 3 : 8)) cache.delete(cache.keys().next().value!);
				cache.set(url,task);
				const discard = () => { if (cache.get(url) === task) cache.delete(url); };
				void task.then(r => { if (r.more || r.status !== 200) discard(); }, discard);
				return answer(task);
			}
			case "more": return answer(rest(m.data));
			case "go": return void load(m.data.url, m.data.replace ? "replace" : "new", m.data.form);
			case "at": current.current = m.data.url; return setAddress(m.data.url);
			case "back": return back();
			case "outside": return void Linking.openURL(m.data).catch(() => {});
			case "error": return setErrors(old => old.length < 50 && !old.includes(m.data) ? [...old, m.data] : old);
			case "send": sending.current = send({ session: page.session, ...m.data }).catch(() => {}); return;
			case "end": {
				const handle = channels.current.get(m.id!);
				channels.current.delete(m.id!);
				// The last message goes out before its socket closes.
				if (handle) void sending.current.then(() => handle());
				return;
			}
			case "live": {
				const event = (event: { type: string; [key: string]: unknown }) => {
					reply({ op: "live", event });
					if (event.type !== "close") return;
					// A page that reconnects must not leave one subscription behind per try.
					const handle = channels.current.get(m.id!);
					channels.current.delete(m.id!);
					handle?.();
				};
				const handle = subscribe(live, { session: page.session, ...m.data }, event, { onClosed: () => event({ type: "close", code: 1006 }) });
				handle.ready.catch(() => { event({ type: "error" }); event({ type: "close", code: 1006 }); });
				channels.current.set(m.id!, handle);
			}
		}
	};

	const tool = (icon: string, label: string, press: () => void) =>
		<Pressable accessibilityRole="button" accessibilityLabel={label} onPress={press} hitSlop={2}
			style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: pressed ? colors.surface2 : "transparent" })}>
			<Icon name={icon} size={20} color={colors.foreground} />
		</Pressable>;
	const videoSheet = !!page && mountedVideo === page.key && !failure;
	const photoBackground = !exit?.overlay ? "#050506" : media ? "transparent" : `rgba(5,5,6,${shade})`;

	const failedPath = missingPath ?? (isFile(address) ? shown(address) :
		/^https?:/i.test(address) ? null : address);
	const content = (
		<View style={{ flex: 1, minHeight: 0, backgroundColor: !failure && (page?.photo || videoSheet) ? photoBackground : page && !failure ? "#fff" : colors.surface0 }}>
			{failure ? <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 }}>
				<Icon name="FileX" size={28} color={colors.foregroundMuted} />
				<Text style={{ color: colors.foreground, fontSize: 16, fontWeight: "600" }}>{t(missingPath ? "missing" : "failed")}</Text>
				{!missingPath && <Text selectable style={{ color: colors.foregroundMuted, fontSize: 14, lineHeight: 20, textAlign: "center" }}>{failure}</Text>}
				{failedPath && <View style={{ width:"100%", maxWidth:540, borderRadius:12, backgroundColor:colors.surface1, paddingHorizontal:14, paddingTop:12 }}>
					<Text selectable style={{ color:colors.foreground,fontSize:14,lineHeight:21,...(Platform.OS==="web"?{overflowWrap:"anywhere"}:{}) }}>{failedPath}</Text>
					<Pressable accessibilityRole="button" style={{alignSelf:"flex-end",minHeight:44,justifyContent:"center"}}
						onPress={async()=>{try{await copyText(failedPath);setCopyLabel("copied")}catch{setCopyLabel("copyFailed")}}}>
						<Text style={{color:colors.foreground,fontWeight:"600"}}>{t(copyLabel)}</Text>
					</Pressable>
				</View>}
				<Pressable accessibilityRole="button" onPress={reload} style={{ minHeight: 44, paddingHorizontal: 20, borderRadius: 10, justifyContent: "center", backgroundColor: colors.surface2 }}>
					<Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "600" }}>{t("retry")}</Text>
				</Pressable>
			</ScrollView> : page ? <HtmlFrame key={page.key} ref={frame} html={page.html} csp={page.csp} fill scrollEnabled={Platform.OS==="ios" || (!page.photo && !page.video)} onMessage={onMessage} />
				: <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Text style={{ color: colors.foregroundMuted, fontSize: 14 }}>{t("loading")}</Text></View>}
		</View>
	);
	if (leaving) return null;
	if (media || (full && page?.video)) return <MediaSurface
		dismissing={dismissing} onDismiss={completeDismissal}
		showBar={!videoSheet && (!page?.photo || !!failure)} title={page?.title ?? ""} full={full}
		overlay={!!exit?.overlay} shade={shade} playerOwnsGesture={playerOwnsGesture}
		close={() => {
			if (exit?.shown()) closeViewer();
			else resize(false);
		}}
		seek={media && page?.video && VIDEO.test(target) ? (phase,fraction)=>frame.current?.postMessage({
			localView:1,op:"scrub",data:{phase,fraction},
		}) : undefined}
		toggle={media && page?.video ? () => resize(!full) : undefined}>
		{content}
	</MediaSurface>;
	const addressLabel = <Text numberOfLines={1} ellipsizeMode="middle" style={{ lineHeight: 44, minWidth: 0, paddingLeft: trail.length || exit ? 4 : 16, color: colors.foregroundMuted, fontSize: 13 }}>{shown(address)}</Text>;
	const pdfClose = exit && PDF.test(target) ? (
		<Pressable accessibilityRole="button" accessibilityLabel={t("close") + " PDF"} onPress={exit.go}
			style={({pressed})=>({height:44,minWidth:44,maxWidth:"32%",paddingHorizontal:8,gap:4,flexDirection:"row",alignItems:"center",
				justifyContent:"center",borderRadius:10,backgroundColor:pressed?colors.surface2:"transparent"})}>
			<Icon name="X" size={18} color={colors.foreground}/>
			<Text numberOfLines={1} style={{fontWeight:"600",fontSize:13,flexShrink:1,color:colors.foreground}}>{t("close")}</Text>
		</Pressable>
	) : null;
	if (full) return <Modal visible presentationStyle="fullScreen" animationType="none"
		supportedOrientations={["portrait","portrait-upside-down","landscape-left","landscape-right"]} onRequestClose={() => resize(false)}>
		<SafeAreaView style={{ flex: 1, backgroundColor: colors.surface0 }}>
			<View style={{ flex: 1, marginTop: Platform.OS === "android" ? StatusBar.currentHeight ?? 32 : 0,
				marginBottom: Platform.OS === "android" ? 24 : 0 }}>
				{htmlPage && <View style={{flexDirection:"row",alignItems:"center",height:44,paddingHorizontal:4}}>
					<View style={{flex:1}}>{addressLabel}</View>
					{tool("Minimize",t("shrink"),()=>resize(false))}
				</View>}
				{pdfClose && <View style={{flexDirection:"row",alignItems:"center",height:44,paddingHorizontal:4}}>
					{pdfClose}
					<PullTitle close={()=>exit?.go()}>
						<Text numberOfLines={1} ellipsizeMode="middle" style={{lineHeight:44,textAlign:"center",fontSize:13,color:colors.foregroundMuted}}>{page?.title}</Text>
					</PullTitle>
					{tool("Minimize",t("shrink"),()=>resize(false))}
				</View>}
				{content}
				{!htmlPage && !pdfClose && (!page?.photo || failure) && <Pressable accessibilityRole="button" accessibilityLabel={t("shrink")} onPress={() => resize(false)}
					style={{ position: "absolute", top: 6, right: 8, width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: "rgba(20,24,33,0.76)" }}>
					<Icon name={page?.pdf ? "Minimize" : "X"} size={20} color="#fff" />
				</Pressable>}
			</View>
		</SafeAreaView>
	</Modal>;
	if (page?.photo && !failure) return content;
	return <View style={{ flex: 1, backgroundColor: colors.surface0 }}>
		<View style={{ flexDirection: "row", alignItems: "center", height: 44, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: colors.border }}>
			{exit && (pdfClose ?? tool("X", t("close"), exit.go))}
			{trail.length > 0 && tool("ChevronLeft", t("back"), back)}
			{documentTitle && !trail.length ? documentTitle : exit ? <PullTitle close={exit.go}>{addressLabel}</PullTitle> : <View style={{flex:1,minWidth:0}}>{addressLabel}</View>}
			{errors.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel={t("errors") + " " + errors.length} accessibilityState={{ expanded: listing }} onPress={() => setListing(!listing)}
				style={{ minWidth: 44, height: 44, flexDirection: "row", gap: 4, alignItems: "center", justifyContent: "center" }}>
				<Icon name="TriangleAlert" size={16} color="#c98a2b" /><Text style={{ color: colors.foregroundMuted, fontSize: 13 }}>{errors.length}</Text>
			</Pressable>}
			{page && !busy && !failure && (Platform.OS !== "web" || HTML.test(target) || !!pdfClose) &&
				<Pressable accessibilityRole="button" onPress={() => resize(true)} accessibilityLabel={t("full")}
					style={{ flexShrink: 0, minHeight: 44, paddingHorizontal: 8, justifyContent: "center" }}>
					<Text numberOfLines={1} style={{ fontSize: 13, fontWeight: "600", color: colors.foreground }}>{t("full")}</Text>
				</Pressable>}
			{busy ? <View style={{ width: 44, alignItems: "center" }}><ActivityIndicator size="small" color={colors.foregroundMuted} /></View> : tool("RotateCw", t("reload"), reload)}
		</View>
		{listing && <ScrollView style={{ maxHeight: 180, flexGrow: 0, borderBottomWidth: 1, borderBottomColor: colors.border }} contentContainerStyle={{ padding: 12, gap: 8 }}>
			{errors.map(text => <Text key={text} selectable style={{ color: colors.foreground, fontSize: 13, lineHeight: 18 }}>{text}</Text>)}
		</ScrollView>}
		{content}
	</View>;
}
