import type {PluginClientContext, PluginWorkspaceLayout} from "@getpaseo/plugin/client";

type Source = {agentId:string; chat?:string};

// composer.focus() can navigate to a hidden agent. Never call it based on
// a remembered ID alone, even if that agent still has a mounted composer.
export function focusVisibleChat(client:Pick<PluginClientContext,"composers">,tabs:PluginWorkspaceLayout,source:Source){
 const state=tabs.get();
 if(!state.focusedTabId||state.explorer.visible||!state.focusedPaneId)return;
 if(source.chat&&state.focusedTabId!==source.chat)return;
 const pane=state.panes.find(p=>p.id===state.focusedPaneId);
 if(pane?.activeTabId!==state.focusedTabId)return;
 const chat=state.tabs.find(t=>t.id===state.focusedTabId);
 if(chat?.panelId!=="paseo/agent"||chat.paneId!==state.focusedPaneId||chat.params.agentId!==source.agentId)return;
 const visible=client.composers?.({focused:true})[0];
 if(!visible||visible.context!=="agent"||client.composers({agentId:source.agentId})[0]!==visible)return;
 return visible.focus();
}

export function afterPhotoDismiss(client:PluginClientContext,tabs:PluginWorkspaceLayout,source?:Source){
 if(!source)return;
 // The modal has dismissed. Allow the file tab to close, then check the
 // actual visible composer. Recheck all guards if native focus was refused.
 const attempt=(retry:boolean)=>{
  try{
   void focusVisibleChat(client,tabs,source)?.catch(()=>{
    if(retry)requestAnimationFrame(()=>attempt(false));
   });
  }catch{/* workspace closed */}
 };
 requestAnimationFrame(()=>attempt(true));
}
