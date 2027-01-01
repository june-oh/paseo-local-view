import { Icon } from "@getpaseo/plugin/client/ui";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Modal, type GestureResponderEvent, Platform, Pressable, SafeAreaView, StatusBar, Text, View } from "react-native";
import { dragIntent, expandRelease, mediaRelease } from "./media-drag";
import { AUDIO } from "../shared/links";
import { useLabels } from "./i18n";

type Props = {
	children: ReactNode;
	showBar: boolean;
	title: string;
	full: boolean;
	overlay: boolean;
	shade: number;
	playerOwnsGesture: boolean;
	seek?: (phase:"preview"|"commit"|"cancel",fraction:number)=>void;
	close: () => void;
	dismissing?: boolean;
	onDismiss?: () => void;
	toggle?: () => void;
};

// Keep the same native modal and WebView for the entire viewing session.
// In particular, changing axes must never move children to a different parent.
export function MediaSurface({ children, showBar, title, full, overlay, shade, playerOwnsGesture, seek, close, toggle, dismissing, onDismiss }: Props) {
	const t = useLabels();
	const [size, setSize] = useState({ width: 0, height: 0 });
	const wide = size.width > size.height;
	const [drop] = useState(() => new Animated.Value(0));
	const actions = useRef({close,toggle,full,playerOwnsGesture,seek});
	actions.current = {close,toggle,full,playerOwnsGesture,seek};
	const closing = useRef(false);
	const soundOnly = AUDIO.test(title);
	const android = Platform.OS === "android";
	const top = android ? StatusBar.currentHeight ?? 32 : 0;
	const travel = Math.max(0, Math.min(112,size.height*.16,size.width*.22)-top);
	useLayoutEffect(()=>{
		drop.setValue(0);
		closing.current=false;
	},[full,drop,size,playerOwnsGesture]);
	const pan = useMemo(() => {
		let mode: "wait" | "pull" | "expand" | "seek" | "ignore" = "ignore";
		let x=0,y=0,last=0,distance=0,speed=0,lastPreview=0;
		const fraction=(pageX:number)=>Math.max(-1,Math.min(1,(pageX-x)/Math.min(size.width,600)));
		const cancel=()=>{
			if(mode==="seek")actions.current.seek?.("cancel",0);
			if(mode==="pull"||mode==="expand")Animated.spring(drop,{
				toValue:0,stiffness:540,damping:46,overshootClamping:true,useNativeDriver:true,
			}).start();
			mode="ignore";
		};
		return {
			onTouchStart: ({ nativeEvent: e }: GestureResponderEvent) => {
				if(closing.current||actions.current.playerOwnsGesture||e.touches.length!==1)return cancel();
				x=e.pageX;y=e.pageY;last=e.timestamp;distance=speed=lastPreview=0;
				mode="wait";
			},
			onTouchMove: ({ nativeEvent: e }: GestureResponderEvent) => {
				if(mode==="ignore")return;
				const a=actions.current;
				if(closing.current||a.playerOwnsGesture||e.touches.length!==1)return cancel();
				const dy=e.pageY-y;
				if(mode==="wait")mode=dragIntent(x,y,e.pageX-x,dy,size.width,size.height,soundOnly,
					a.seek?(a.full?"full":"normal"):null);
				if(mode==="seek"){
					if(!lastPreview||e.timestamp-lastPreview>=48){
						a.seek?.("preview",fraction(e.pageX));lastPreview=e.timestamp;
					}
					return;
				}
				if(mode!=="pull"&&mode!=="expand")return;
				const dt=e.timestamp-last;
				if(dt>=8){speed=(dy-distance)/dt;last=e.timestamp;distance=dy;}
				drop.setValue(mode==="expand"?Math.max(-travel,Math.min(0,dy)):Math.max(0,dy));
			},
			onTouchEnd: ({ nativeEvent: e }: GestureResponderEvent) => {
				const a=actions.current;
				if(a.playerOwnsGesture||closing.current)return cancel();
				if(mode==="seek"){
					mode="ignore";a.seek?.("commit",fraction(e.pageX));return;
				}
				if(mode!=="pull"&&mode!=="expand")return cancel();
				const dy=e.pageY-y,v=e.timestamp-last<90?speed:0;
				const action=mode==="expand"?(expandRelease(dy,v,size.height)?"expand":"return"):
					mediaRelease(dy,v,size.height,a.full&&!!a.seek);
				if(action==="return")return cancel();
				mode="ignore";closing.current=true;
				// Finish moving first, then commit the layout once at the destination.
				// Moving and resizing the live WebView in the same frame causes a jump.
				const target=action==="close"?size.height:action==="expand"?-travel:travel;
				Animated.timing(drop,{toValue:target,duration:Math.max(65,Math.min(185,Math.abs(target-dy)/Math.max(1,Math.abs(v)))),useNativeDriver:true})
					.start(({finished})=>{
						closing.current=false;
						if(!finished)return;
						if(action==="close")actions.current.close();
						else actions.current.toggle?.();
					});
			},
			onTouchCancel:cancel,
		};
	},[drop,size,soundOnly,travel,full,playerOwnsGesture]);
	const dim = useMemo(() => drop.interpolate({
		inputRange: [-Math.max(1,travel),0, Math.max(1, size.height * .28)], outputRange: [1,full ? 1 : .65, 0], extrapolate: "clamp",
	}), [drop, size.height, full,travel]);
	const radius=drop.interpolate({inputRange:[-Math.max(1,travel),0,72],outputRange:[0,full?0:24,26],extrapolate:"clamp"});
	const rail = full && wide && size.height < 500;
	const button = (name: string, label: string, onPress: () => void) => (
		<Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
			style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? .55 : 1 })}>
			<Icon name={name} size={21} color="#fff" />
		</Pressable>
	);
	return <Modal visible={!dismissing} onDismiss={onDismiss} transparent={overlay} presentationStyle={overlay ? "overFullScreen" : "fullScreen"}
		animationType="none" supportedOrientations={["portrait","portrait-upside-down","landscape-left","landscape-right"]}
		onRequestClose={close}>
		<SafeAreaView onLayout={e => {
			const { width, height } = e.nativeEvent.layout;
			if (width && height && (width !== size.width || height !== size.height)) {
				drop.setValue(0);
				setSize({ width, height });
			}
		}} style={{ flex: 1, backgroundColor: overlay && showBar ? "transparent" : overlay ? `rgba(5,5,6,${full ? shade : shade * .65})` : "#050506" }}>
			{overlay && showBar && <Animated.View pointerEvents="none" style={{ position: "absolute", inset: 0, backgroundColor: "#050506", opacity: dim }} />}
			<Animated.View {...(showBar ? pan : {})} style={{ flex: 1, transform: [{ translateY: drop }], flexDirection: rail ? "row" : "column",
				marginTop: !full && (!wide || !!seek) ? top+travel : top,
				marginBottom: android ? 24 : 0, backgroundColor: "transparent" }}>
				{showBar && <Animated.View style={{ borderTopLeftRadius:radius,borderTopRightRadius:rail?0:radius,overflow:"hidden",flexDirection: rail ? "column" : "row", flexShrink: 0,
					alignItems: "center", justifyContent: "space-between", backgroundColor: full ? "#000" : "#151519" }}>
					{button("X", t("close"), close)}
					{!full && <Text numberOfLines={1} style={{ flex: 1, textAlign: "center", fontWeight: "600", color: "#fff" }}>{title}</Text>}
					{toggle && button(full ? "Minimize" : "Maximize", t(full ? "shrink" : "full"), toggle)}
				</Animated.View>}
				{children}
			</Animated.View>
		</SafeAreaView>
	</Modal>;
}
