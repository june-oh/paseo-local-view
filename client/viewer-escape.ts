import {useActionHandler,useActionScope,type PluginClientContext} from "@getpaseo/plugin/client";
import {Platform} from "react-native";

const copyId="viewer-copy-picture";
export function registerPhotoCopy(client:PluginClientContext,title:Parameters<typeof client.addAction>[0]["title"]){
 if(Platform.OS!=="ios"||!client.addAction||!client.addKeybinding||!useActionScope||!useActionHandler)return;
 const remove=client.addAction({id:copyId,title,context:"global"});
 try{
  const unbind=client.addKeybinding({action:copyId,combo:"Mod+C",when:{scope:copyId}});
  return ()=>{unbind();remove()};
 }catch{remove()}
}
export function usePhotoCopy(run:()=>boolean,active:boolean){
 if(Platform.OS!=="ios"||!useActionScope||!useActionHandler)return;
 const scope=useActionScope(copyId,{active});
 useActionHandler(copyId,()=>{if(!active||!run())return {handled:false}},{scope,enabled:active});
}

const arrows = {ArrowLeft:"viewer-prev-picture",ArrowRight:"viewer-next-picture"} as const;
type Arrow = keyof typeof arrows;
export function registerPhotoArrow(client:PluginClientContext,key:Arrow,title:Parameters<typeof client.addAction>[0]["title"]){
	if(!client.addAction||!client.addKeybinding||!useActionScope||!useActionHandler)return;
	const action=arrows[key];
	const remove=client.addAction({id:action,title,context:"global"});
	try{
		const unbind=client.addKeybinding({action,combo:key,when:{scope:action}});
		return ()=>{unbind();remove()};
	}catch{remove()}
}
export function usePhotoArrow(key:Arrow,run:()=>boolean,active:boolean){
	if(!useActionScope||!useActionHandler)return;
	const action=arrows[key];
	const scope=useActionScope(action,{active});
	useActionHandler(action,()=>{if(!active||!run())return {handled:false}},{scope,enabled:active});
}

const id="viewer-escape";
export function registerEscape(client:PluginClientContext,title:Parameters<typeof client.addAction>[0]["title"]){
	if(!client.addAction||!client.addKeybinding||!useActionScope||!useActionHandler)return;
	const remove=client.addAction({id,title,context:"global"});
	try{
		const unbind=client.addKeybinding({action:id,combo:"Escape",when:{scope:id}});
		return ()=>{unbind();remove();};
	}catch{remove();}
}

export function useViewerEscape(run:()=>boolean,active=true){
	if(!useActionScope||!useActionHandler)return;
	const scope=useActionScope(id,{active});
	useActionHandler(id,()=>{if(!active||!run())return {handled:false};},{scope,enabled:active});
}

// WKWebView can own keyboard focus. Only install this in Lobi-generated documents.
export function frameEscape(html:string){
	if(Platform.OS==="web")return html;
	return html+`<script>window.addEventListener("keydown",function(e){
		if(!e.isTrusted||e.key!=="Escape"||e.defaultPrevented||e.isComposing||e.repeat||
			e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||document.fullscreenElement)return;
		e.preventDefault();
		if(e.target.matches?.("input,textarea,[contenteditable=true]")){e.target.blur();return}
		parent.postMessage({localView:1,op:"viewerEscape"},"*");
	});</script>`;
}
