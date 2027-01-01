import { useEffect, useRef, type ReactNode } from "react";
import { Platform, ScrollView, View } from "react-native";

type Wheel = {deltaMode:number;deltaY:number;deltaX:number;ctrlKey:boolean;metaKey:boolean;altKey:boolean;shiftKey:boolean;cancelable:boolean;preventDefault():void};
type Host = {addEventListener?:(name:string,fn:(e:Wheel)=>void,opts:object)=>void;removeEventListener?:(name:string,fn:(e:Wheel)=>void)=>void};

// Only the title region owns this gesture. The document and its controls
// keep their native vertical/horizontal scrolling, including at the edges.
export function PullTitle({children,close}:{children:ReactNode;close:()=>void}){
 const ref=useRef<View>(null);
 const latest=useRef(close);
 latest.current=close;
 const cooldown=useRef(0);
 function commit(){
  if(Date.now()<cooldown.current)return;
  cooldown.current=Date.now()+600;
  latest.current();
 }
 useEffect(()=>{
  if(Platform.OS!=="web")return;
  const host=ref.current as unknown as Host|null;
  let x=0,y=0,n=0,last=0,skip=false;
  function wheel(e:Wheel){
   const now=Date.now();
   if(now-last>280){x=y=n=0;skip=false}
   last=now;
   if(e.deltaMode!==0||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||!e.cancelable)skip=true;
   if(skip)return;
   x+=Math.abs(e.deltaX);y-=e.deltaY;n++;
   if(x>20&&x>Math.abs(y)||y< -12)skip=true;
   if(!skip&&y>0)e.preventDefault();
   if(!skip&&n>=3&&y>=145&&y>2*x){skip=true;commit()}
  }
  host?.addEventListener?.("wheel",wheel,{passive:false});
  return ()=>host?.removeEventListener?.("wheel",wheel);
 },[]);
 // UIKit routes indirect two-finger scrolling to a UIScrollView even
 // when it doesn't deliver touch events to the JS responder.
 if(Platform.OS==="ios")return <ScrollView style={{flex:1,height:44,minWidth:0}}
  showsVerticalScrollIndicator={false} alwaysBounceVertical scrollsToTop={false}
  contentInsetAdjustmentBehavior="never" directionalLockEnabled
  onScrollEndDrag={e=>{if(e.nativeEvent.contentOffset.y<=-24)commit()}}>
  {children}
 </ScrollView>;
 return <View ref={ref} style={{flex:1,minWidth:0,justifyContent:"center"}}>{children}</View>;
}
