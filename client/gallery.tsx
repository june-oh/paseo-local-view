import {useEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from "react";
import {Animated,Image,Platform,Pressable,ScrollView,Text,TextInput,View} from "react-native";
import {usePhotoArrow} from "./viewer-escape";
import {useAgent,useWorkspaceLayout,usePaseo,useRpc,type PluginPaseoApi,type PluginHostProps} from "@getpaseo/plugin/client";
import {galleryImage,more} from "../shared/rpc";
import {Markdown,Icon,ScrollView as HostScrollView} from "@getpaseo/plugin/client/ui";
import {photoParts} from "./inline-photo";
import {fitPreview,desktopGutter,desktopHeight,galleryLayout,galleryBound,galleryTarget,galleryIndex,identity,imageOnly,restingSlide,type Picture} from "./gallery-runs";
import {useLabels} from "./i18n";
import {cleanPath,GALLERY_PREVIEW} from "../shared/links";

const Filmstrip=Platform.OS==="web"?Animated.ScrollView:Animated.createAnimatedComponent(HostScrollView);

function createIndex(api:PluginPaseoApi,agent:string){
	const listeners=new Set<()=>void>();
	let groups=new Map<string,Picture[]>();
	let timer:ReturnType<typeof setTimeout>|undefined;
	const visible=new Map<symbol,{key:string;ms:number}>();
	let version=0,epoch:string|undefined;
	function request(attempt=0){
		clearTimeout(timer);
		const ticket=++version;
		timer=setTimeout(async()=>{
			if(!visible.size)return;
			try{
				const timeline=api.agents.ref(agent).timeline;
				const page=await timeline.refetch({direction:"tail",limit:80,projection:"projected"});
				if(ticket!==version)return;
				if(page.error)throw Error();
				const rows=[...page.entries];
				let cursor=page.hasOlder?page.startCursor:null;
				const oldest=Math.min(...Array.from(visible.values(),v=>v.ms));
				for(let n=0;cursor&&n<5&&rows.length&&Date.parse(rows[0].timestamp)>=oldest;n++){
					const prev=await timeline.refetch({direction:"before",cursor,limit:80,projection:"projected"});
					if(ticket!==version)return;
					if(prev.epoch!==page.epoch||prev.error||prev.staleCursor)throw Error();
					rows.unshift(...prev.entries);
					cursor=prev.hasOlder?prev.startCursor:null;
				}
				const next=galleryIndex(rows);
				// A fresh tail must not dismantle an older, still mounted strip.
				if(epoch===page.epoch&&cursor){
					for(const {key} of visible.values()){
						const old=groups.get(key);
						if(old&&!next.has(key))next.set(key,old);
					}
				}
				epoch=page.epoch;groups=next;
				listeners.forEach(fn=>fn());
				if(!Array.from(visible.values()).some(v=>!groups.has(v.key)))return;
			}catch{/* Preserve individual images while the projection catches up. */}
			if(ticket===version&&visible.size&&attempt<2)request(attempt+1);
		},[90,450,1400][attempt]);
	}
	return {
		get:()=>groups,
		subscribe(fn:()=>void){
			listeners.add(fn);
			return ()=>{listeners.delete(fn);};
		},
		watch(key:string,ms:number){
			const token=Symbol();
			visible.set(token,{key,ms});
			if(!groups.has(key))request();
			return ()=>{visible.delete(token);};
		}
	};
}
const cache=new WeakMap<PluginPaseoApi,Map<string,ReturnType<typeof createIndex>>>();
export function useGallery(agent:string,ms:number,id:string|undefined,text:string){
	const api=usePaseo();
	const key=useMemo(()=>text.trimStart().startsWith("![")&&imageOnly(photoParts(text,true))?identity(ms,id,text):"",[ms,id,text]);
	const store=useMemo(()=>{
		let stores=cache.get(api);
		if(!stores){stores=new Map();cache.set(api,stores);}
		let instance=stores.get(agent);
		if(!instance){
			if(stores.size>=24)stores.delete(stores.keys().next().value!);
			instance=createIndex(api,agent);
			stores.set(agent,instance);
		}
		return instance;
	},[api,agent]);
	const groups=useSyncExternalStore(store.subscribe,store.get);
	useEffect(()=>{if(key)return store.watch(key,ms);},[key,ms,store]);
	return groups.get(key);
}

// Keep image fitting independent of the pager's transforms and Markdown layout.
function NativeGalleryImage({path,md,width,height}:{path:string;md:string;width:number;height:number}){
	const read=useRpc(galleryImage),rest=useRpc(more);
	const [image,setImage]=useState<{uri:string;ratio?:number}|null>();
	useEffect(()=>{
		let active=true;
		async function load(){
			const first=await read({path});
			let data=first.text;
			for(let token=first.more;active&&token;){
				const piece=await rest({more:token});
				data+=piece.text;
				token=piece.more;
			}
			if(active)setImage({uri:"data:"+first.mime+";base64,"+data,ratio:first.ratio});
		}
		load().catch(()=>{if(active)setImage(null);});
		return ()=>{active=false;};
	},[path,read,rest]);
	if(image===null)return <Markdown>{md}</Markdown>;
	const size=fitPreview(width,height,image?.ratio);
	return <View style={{width,height,alignItems:"center",justifyContent:"center"}}>
		{image&&<View style={{...size,borderRadius:8,overflow:"hidden"}}>
			<Image source={{uri:image.uri}} resizeMode="contain" fadeDuration={0} style={size}
				onLoad={({nativeEvent:{source}})=>{
					if(!image.ratio&&source?.width>0&&source.height>0)
						setImage(prev=>prev===image?{...image,ratio:source.width/source.height}:prev);
				}} onError={()=>setImage(null)}/>
		</View>}
	</View>;
}

// Only the last explicitly selected strip may handle unmodified arrow keys.
declare const document:{
	activeElement?:{closest?:(selector:string)=>unknown};
	addEventListener:(name:string,fn:(e:{target?:{closest?:(selector:string)=>unknown}})=>void,capture:boolean)=>void;
	removeEventListener:(name:string,fn:(e:{target?:{closest?:(selector:string)=>unknown}})=>void,capture:boolean)=>void;
};
const editor='input,textarea,[contenteditable]:not([contenteditable=false]),[role=textbox]';
let releaseStrip:(()=>void)|undefined;
function StripKeys({agent,move,release}:{agent:string;move:(delta:number)=>void;release:()=>void}){
	const workspace=useAgent(agent,a=>a.workspaceId);
	return workspace?<FocusedStrip workspace={workspace} agent={agent} move={move} release={release}/>:null;
}
function FocusedStrip({workspace,agent,move,release}:{workspace:string;agent:string;move:(delta:number)=>void;release:()=>void}){
	const focused=useWorkspaceLayout(workspace,state=>state.tabs.some(tab=>tab.id===state.focusedTabId&&tab.params.agentId===agent));
	useEffect(()=>{if(!focused)release()},[focused,release]);
	function step(delta:number){
		if(!focused||releaseStrip!==release)return false;
		if(Platform.OS==="web"?document.activeElement?.closest?.(editor):TextInput.State?.currentlyFocusedInput?.())return false;
		move(delta);return true;
	}
	usePhotoArrow("ArrowLeft",()=>step(-1),focused);
	usePhotoArrow("ArrowRight",()=>step(1),focused);
	return null;
}

// Read the intrinsic size from the existing web preview. No second file request.
type PreviewNode={
	querySelector(selector:string):{naturalWidth:number;naturalHeight:number}|null;
	addEventListener(name:string,fn:()=>void,capture:boolean):void;
	removeEventListener(name:string,fn:()=>void,capture:boolean):void;
};
function MeasuredPreview({children,report}:{children:React.ReactNode;report:(ratio:number)=>void}){
	const ref=useRef<View>(null);
	useLayoutEffect(()=>{
		const node=ref.current as unknown as PreviewNode|null;
		if(!node?.querySelector)return;
		function measure(){
			const img=node?.querySelector("img");
			if(img?.naturalHeight)report(img.naturalWidth/img.naturalHeight);
		}
		node.addEventListener("load",measure,true);
		measure();
		return ()=>node.removeEventListener("load",measure,true);
	},[report]);
	return <View ref={ref}>{children}</View>;
}

export function Gallery({pictures,theme,cwd,open,agent}:{agent:string;pictures:Picture[];theme:PluginHostProps["theme"];cwd?:string|null;open:(path:string,album?:{paths:string[];index:number})=>void}){
	const [width,setWidth]=useState(0);
	const [selected,setSelected]=useState(false);
	const release=useMemo(()=>()=>{
		if(releaseStrip===release)releaseStrip=undefined;
		setSelected(false);
	},[]);
	useEffect(()=>()=>{
		if(releaseStrip===release)releaseStrip=undefined;
	},[release]);
	useEffect(()=>{
		if(!selected||Platform.OS!=="web")return;
		const outside=(e:{target?:{closest?:(selector:string)=>unknown}})=>{
			if(!e.target?.closest?.(editor))release();
		};
		document.addEventListener("pointerdown",outside,true);
		document.addEventListener("focusin",outside,true);
		return ()=>{document.removeEventListener("pointerdown",outside,true);document.removeEventListener("focusin",outside,true)};
	},[selected,release]);
	function selectStrip(){
		if(releaseStrip===release)return;
		releaseStrip?.();
		releaseStrip=release;
		setSelected(true);
	}
	const [page,setPage]=useState(0);
	const ref=useRef<ScrollView>(null);
	const [offset]=useState(()=>new Animated.Value(0));
	// Keep opacity on a separate layer. Native scroll transforms can keep
	// updating after the last JS event.
	const [fade]=useState(()=>new Animated.Value(0));
	const web=Platform.OS==="web";
	const desktop=web&&width>=600;
	const [ratios,setRatios]=useState<Record<string,number>>({});
	const {center,height:base,peek,sideScale,stride,interval}=galleryLayout(width,desktop);
	const single=pictures.length===1;
	const heights=useMemo(()=>pictures.map(p=>desktop
		?desktopHeight(single?width:center,ratios[p.path]||0,single)
		:base),[pictures,width,desktop,center,ratios,base,single]);
	const height=heights.reduce((a,b)=>Math.max(a,b),base);
	function preview(p:Picture,child:React.ReactNode){
		return desktop?<MeasuredPreview report={r=>{
			if(ratios[p.path]!==r)setRatios(prev=>({...prev,[p.path]:r}));
		}}>{child}</MeasuredPreview>:child;
	}
	const step=web?width:interval;
	const count=pictures.length;
	const c=theme.colors;
	const t=useLabels();
	const index=Math.min(page,count-1);
	// An interval snap alone still allows a long drag to cross several
	// intervals before release. Bound the native scroll range for each drag.
	const [anchor,setAnchor]=useState(0);
	const [moving,setMoving]=useState(false);
	const resting=!web&&!moving;
	const home=Math.min(anchor,count-1);
	const origin=useRef(0);
	const motion=useMemo(()=>{
		const cache=new Map<number,ReturnType<typeof build>>();
		function build(slot:number){
			const inputRange=[-2,-1,0,1,2].map(n=>(slot+n)*step);
			const interpolate=(outputRange:number[])=>offset.interpolate({inputRange,outputRange,extrapolate:"clamp"});
			// Bring narrow neighbours in by their unused side margin.
			const ratio=ratios[pictures[slot]?.path];
			const fitted=ratio?Math.min(center,heights[slot]*ratio):center;
			const dx=step-stride+(desktop?(center-fitted)*sideScale/2:0);
			return {
				scale:interpolate([sideScale,sideScale,1,sideScale,sideScale]),
				opacity:fade.interpolate({inputRange,outputRange:[0,.36,1,.36,0],extrapolate:"clamp"}),
				translateX:interpolate([-2*dx,-dx,0,dx,2*dx]),
			};
		}
		return (slot:number)=>{
			const value=cache.get(slot)??build(slot);
			cache.set(slot,value);
			return value;
		};
	},[step,stride,sideScale,offset,fade,desktop,center,ratios,pictures,heights]);
	const idle=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
	const dragging=useRef(false);
	const lastX=useRef(0);
	const destination=useRef<number|null>(null);
	useLayoutEffect(()=>{
		setMoving(false);
		destination.current=null;
		dragging.current=false;
		origin.current=index;
		const x=index*step;
		lastX.current=x;
		offset.setValue(x);
		fade.setValue(x);
		ref.current?.scrollTo({x,animated:false});
		return ()=>clearTimeout(idle.current);
	},[step,count,offset,fade]);
	function finish(x:number){
		if(web||!step)return;
		clearTimeout(idle.current);
		idle.current=setTimeout(()=>{
			if(dragging.current)return;
			const slot=destination.current??Math.round(galleryBound(origin.current,count,step,x)/step);
			destination.current=null;
			fade.setValue(slot*step);
			if(Math.abs(slot*step-x)>1)ref.current?.scrollTo({x:slot*step,animated:false});
			setPage(slot);
			origin.current=slot;
			setAnchor(slot);
			setMoving(false);
		},85);
	}
	const track=useMemo(()=>Animated.event([{nativeEvent:{contentOffset:{x:offset}}}],{
		useNativeDriver:!web,
		listener:(e:import("react-native").NativeSyntheticEvent<import("react-native").NativeScrollEvent>)=>{
			const raw=e.nativeEvent.contentOffset.x;
			// Web wheel and touch scrolling do not always emit onScrollBeginDrag.
			if(web&&Math.abs(raw-lastX.current)>1)selectStrip();
			lastX.current=raw;
			const x=web?raw:galleryBound(origin.current,count,step,raw);
			if(Math.abs(raw-x)>1)ref.current?.scrollTo({x,animated:false});
			fade.setValue(x);
			if(!web&&Math.abs(x-home*step)>1)setMoving(true);
			if(step>0)setPage(Math.max(0,Math.min(count-1,Math.round(x/step))));
			if(!dragging.current)finish(x);
		},
	}),[step,count,home,offset,fade,web]);
	function source(p:Picture){
		const path=cleanPath(p.path);
		if(!path)return {md:p.markdown,absolute:null};
		const absolute=cwd&&!/^(?:[a-z]:[\\/]|[\\/])/i.test(path)?cwd.replace(/\\/g,"/")+"/"+path:path;
		const md=absolute===path||!cwd||/^(file|sandbox):/i.test(p.path)?p.markdown:
			p.markdown.slice(0,p.markdown.indexOf("](")+2)+"<"+absolute.replace(/>/g,"%3E")+">)";
		return {md,absolute};
	}
	function show(p:Picture,at=0){
		const {md,absolute}=source(p);
		if(!absolute)return <Markdown>{md}</Markdown>;
		return <Pressable accessibilityRole="imagebutton" accessibilityLabel={p.label} onPress={()=>{
			releaseStrip?.();
			const paths=pictures.map(pic=>cleanPath(pic.path));
			if(count<=256 && paths.every((v):v is string=>!!v && v.length<=4000))
				open(absolute,{paths,index:at});
			else open(absolute,{paths:[absolute],index:0});
		}}>
			<View pointerEvents="none">
				{!web&&count>1&&GALLERY_PREVIEW.test(absolute)
					?<NativeGalleryImage key={absolute} path={absolute} md={md} width={center*320/height} height={320}/>
					:<Markdown>{md}</Markdown>}
			</View>
		</Pressable>;
	}
	if(count===1){
		if(!web)return show(pictures[0]);
		return <View style={{width:"100%"}} onLayout={e=>setWidth(e.nativeEvent.layout.width)}>
			<View style={desktop?{alignSelf:"center",width:width*320/height,height,justifyContent:"center"}:undefined}>
				<View style={desktop?{height:320,flexShrink:0,transform:[{scale:height/320}]}:undefined}>
					{preview(pictures[0],show(pictures[0]))}
				</View>
			</View>
		</View>;
	}
	function move(next:number){
		selectStrip();
		if(next<0||next>=count)return;
		origin.current=index;
		destination.current=null;
		clearTimeout(idle.current);
		ref.current?.scrollTo({x:next*step,animated:true});
	}
	// Keep the hit targets inside the scroll container so a drag can still
	// start on either edge. Never cover the selected image.
	function edgeTarget(delta:number){
		const enabled=!!pictures[index+delta];
		if(!peek||(!enabled&&!desktop))return null;
		const hit=desktop?desktopGutter(width,center,heights[index],ratios[pictures[index].path]||0)
			:Math.min((width-center)/2,Math.max(peek,width/2-center/2-8));
		return <Pressable accessible={false} focusable={false} tabIndex={-1}
			onPress={enabled?()=>move(index+delta):undefined}
			style={{position:"absolute",left:(web?0:index*step)+(delta<0?0:width-hit),
				top:desktop?0:height*(1-sideScale)/2,width:hit,height:desktop?height:height*sideScale}}/>;
	}
	function arrow(delta:number){
		const left=delta<0;
		if(!pictures[index+delta])return null;
		const inset=desktop?(width-center)/4-24:Math.max(0,Math.min((width-center)/2-48,width/2-stride+height*.45*sideScale/2-48));
		const visibility=resting?1:fade.interpolate({
			inputRange:[index-.42,index-.08,index,index+.08,index+.42].map(n=>n*step),
			outputRange:[0,1,1,1,0],extrapolate:"clamp",
		});
		return <Animated.View pointerEvents="box-none" style={{position:"absolute",opacity:visibility,
			top:peek?height/2-24:height,width:48,height:48,[left?"left":"right"]:peek?inset:width/2-85}}>
			<Pressable accessibilityRole="button" accessibilityLabel={left?t("prevPhoto"):t("nextPhoto")}
			onPress={()=>move(index+delta)}
			style={{width:48,height:48,alignItems:"center",justifyContent:"center"}}>
			<View pointerEvents="none" style={{width:26,height:26,borderRadius:13,alignItems:"center",justifyContent:"center",
				backgroundColor:"rgba(18,22,30,0.66)"}}>
				<Icon name={left?"ChevronLeft":"ChevronRight"} size={17} color="#fff"/>
			</View>
			</Pressable>
		</Animated.View>;
	}
	function slide(p:Picture,i:number){
		const {scale,opacity,translateX}=resting?restingSlide(i,index,step,stride,sideScale):motion(i);
		return <Animated.View pointerEvents={index===i?"auto":"none"}
			style={{width:center,height,transform:[{translateX},{scale}],justifyContent:"center",overflow:"hidden"}}>
			{/* Native Markdown retains its measured image width across a pane resize. */}
			<Animated.View key={width} style={{opacity,width:center*320/heights[i],alignSelf:"center",height:320,flexShrink:0,transform:[{scale:heights[i]/320}]}}>
				{preview(p,show(p,i))}
			</Animated.View>
		</Animated.View>;
	}
	// Web supports a true alpha mask. Native uses the scroll-driven image
	// opacity above, without a theme-colored rectangle behind the arrows.
	const edge=Math.max(0,(width-center)/2-8);
	const mask="linear-gradient(to right, transparent, black "+edge+"px, black calc(100% - "+edge+"px), transparent)";
	return <View style={{width:"100%"}} onLayout={e=>setWidth(e.nativeEvent.layout.width)}>
		{width>0&&<Filmstrip ref={ref} horizontal pagingEnabled={web} directionalLockEnabled nestedScrollEnabled
			style={{height,...(web&&peek?{maskImage:mask,WebkitMaskImage:mask}:{})}}
			snapToInterval={Platform.OS==="ios"?step:undefined} decelerationRate={Platform.OS==="android"?0:"fast"}
			removeClippedSubviews={false} showsHorizontalScrollIndicator={false}
			contentContainerStyle={{paddingHorizontal:(width-step)/2}}
			bounces={false}
			onScrollBeginDrag={()=>{selectStrip();origin.current=index;destination.current=null;dragging.current=true;clearTimeout(idle.current);if(!web)setMoving(true)}}
			onScrollEndDrag={e=>{
				dragging.current=false;
				const x=e.nativeEvent.contentOffset.x;
				// Android can fling all the way back after overshooting an edge.
				// Stop that fling once the user has already reached the next slot.
				const distance=x-origin.current*step;
				const slot=galleryTarget(origin.current,count,step,distance);
				if(Platform.OS==="android"){
					destination.current=slot;
					requestAnimationFrame(()=>{
						if(destination.current===slot)ref.current?.scrollTo({x:slot*step,animated:Math.abs(slot*step-x)>1});
					});
				}
				finish(x);
			}}
			onMomentumScrollEnd={e=>{dragging.current=false;finish(e.nativeEvent.contentOffset.x)}}
			scrollEventThrottle={16} onScroll={track}>
			{pictures.map((picture,i)=><View key={i} style={{width:step,height,alignItems:"center",justifyContent:"center",overflow:"visible",...(web?{scrollSnapStop:"always"}:{})}}
				accessibilityElementsHidden={index!==i} importantForAccessibility={index===i?"auto":"no-hide-descendants"}>
				{Math.abs(index-i)<=2&&slide(picture,i)}
				{web&&index===i&&edgeTarget(-1)}{web&&index===i&&edgeTarget(1)}
			</View>)}
			{!web&&edgeTarget(-1)}{!web&&edgeTarget(1)}
		</Filmstrip>}
		{selected&&<StripKeys agent={agent} move={delta=>move(index+delta)} release={release}/>}
		<View style={{alignItems:"center",justifyContent:"center",minHeight:peek?32:48}}>
			<Text style={{color:c.foregroundMuted,fontSize:13,fontVariant:["tabular-nums"]}}>{index+1} / {count}</Text>
		</View>
		{width>0&&arrow(-1)}{width>0&&arrow(1)}
	</View>;
}
