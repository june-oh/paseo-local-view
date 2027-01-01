type Clipboard = {
 setImageAsync(data:string):Promise<void>;
 hasImageAsync():Promise<boolean>;
 getImageAsync(options:{format:"png"}):Promise<{data:string;size:{width:number;height:number}}|null>;
};

// Paseo bundles ExpoClipboard on iOS. The plugin SDK exposes only copyText.
// Read back only after a successful user-initiated write, never on viewer open.
export function imageClipboard():Clipboard|undefined {
 try {
  const host=globalThis as typeof globalThis & {expo?:{modules?:{ExpoClipboard?:Clipboard}}};
  const api=host.expo?.modules?.ExpoClipboard;
  if(typeof api?.setImageAsync==="function" && typeof api.hasImageAsync==="function" && typeof api.getImageAsync==="function")return api;
 }catch{}
}

export async function writePhoto(api:Clipboard|undefined,payload:unknown){
 if(!payload||typeof payload!=="object")throw Error("Invalid picture");
 const {data,width,height}=payload as {data:unknown;width:number;height:number};
 if(!Number.isSafeInteger(width)||width<1||!Number.isSafeInteger(height)||height<1)throw Error("Invalid dimensions");
 if(!api||typeof data!=="string"||data.length>32*1024*1024||
    !(data.startsWith("iVBORw0KGgo")||data.startsWith("/9j/")))throw Error("Invalid picture");
 await api.setImageAsync(data);
 if(!await api.hasImageAsync())throw Error("No image on clipboard");
 // Use the same PNG read path as Paseo's "Paste image" command.
 // Only the pass/fail result goes back to the frame.
 const picture=await api.getImageAsync({format:"png"});
 return !!picture?.data?.startsWith("data:image/png;base64,iVBORw0KGgo") &&
  picture.size?.width===width && picture.size?.height===height;
}
