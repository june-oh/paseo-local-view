import { readerScript } from "./reader-bundle";
import type { PluginFilePanelProps } from "@getpaseo/plugin/client";

export { textExtensions as readerExtensions } from "../shared/documents";
export function readerHtml(data: {
	position?:Record<string,string|number>; text: string; ext: string; ko: boolean; readOnly?: boolean; revision?: string; colors: PluginFilePanelProps["theme"]["colors"]; line?: number; end?: number;
}) {
	const payload = JSON.stringify(data).replace(/</g, "\\u003c");
	return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{box-sizing:border-box}body{margin:0;height:100dvh;display:flex;flex-direction:column;background:var(--surface0);color:var(--foreground);font:16px/1.7 system-ui}
header{display:flex;align-items:center;padding:4px 8px;gap:2px;border-bottom:1px solid var(--border);background:var(--surface1)}
header input,button{color:inherit;background:none;font:inherit;border:none}header input{min-width:0;width:0;flex:1;padding:5px}input::placeholder,output,aside{color:var(--foregroundMuted)}
output{font-size:11px}button{min-width:36px;height:38px;padding:0 7px;font-size:13px;font-weight:600;border-radius:8px}
button[aria-pressed=true],button:active{background:var(--surface2);color:var(--accent)}
main{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;tab-size:4}
article [role=link]{color:var(--accent);text-decoration:underline;cursor:pointer}article img{display:block;max-width:100%;height:auto;border-radius:6px}
article{max-width:740px;margin:auto;padding:12px 20px 60px;overflow-wrap:anywhere}
h1,h2,h3{line-height:1.3;letter-spacing:-.025em}h1{font-size:1.65em}h2{font-size:1.3em;margin-top:1.6em}
blockquote{border-left:3px solid var(--accent);padding-left:14px;margin:1em 0;color:var(--foregroundMuted)}
#notice{position:fixed;bottom:14px;left:50%;transform:translateX(-50%);width:max-content;max-width:90%;border:1px solid var(--border);border-radius:12px;z-index:5;pointer-events:none;padding:5px 12px;background:var(--surface1);color:var(--foregroundMuted);font-size:12px}
li:has(>label>input[type=checkbox]){list-style:none}li label{cursor:pointer;display:block;padding:8px 0;min-height:44px;touch-action:manipulation}li input[type=checkbox]{appearance:auto;vertical-align:middle;accent-color:var(--accent);width:20px;height:20px;margin:0 6px 3px -26px}hr,th,td{border:1px solid var(--border)}th,td{padding:6px 12px}th,article code,article pre{background:var(--surface1)}
.table,article pre{overflow:auto}table{border-collapse:collapse;min-width:100%;white-space:nowrap;font-size:14px}
.table{max-width:100%;overscroll-behavior-x:contain;border:1px solid var(--border);border-radius:9px;scrollbar-width:thin;scrollbar-color:var(--foregroundMuted) transparent}
.table:focus-visible{outline:2px solid var(--accent)}
.table table{border-collapse:separate;border-spacing:0}
.table :is(th,td){border-width:0 1px 1px 0;vertical-align:top;padding:9px 11px;line-height:1.55}
.table tr>:last-child{border-right:0}.table tbody tr:last-child td{border-bottom:0}
.wrap .table table{white-space:normal;width:100%}
.wrap .table :is(th,td){min-width:min(6em,28vw);overflow-wrap:anywhere}
.wrap .table :is(th,td):only-child{min-width:0}
.wrap .table td code{white-space:normal}
article :not(pre)>code{border-radius:4px;padding:2px 4px}article pre{padding:14px;border-radius:10px}pre code{padding:0}
pre,code{font:14px/1.65 ui-monospace,Menlo,Consolas,monospace}
.source{margin:14px 0 60px;display:flex;width:max-content;min-width:100%;padding:0 14px}
aside{position:sticky;left:0;background:var(--surface0);user-select:none;-webkit-user-select:none;min-width:2em;text-align:right;padding-right:10px;margin-right:12px;border-right:1px solid var(--border)}
.wrap pre,.wrap pre code{white-space:pre-wrap;overflow-wrap:anywhere;min-width:0;width:100%}.wrap aside{display:none}
mark{background:#ffde76;color:#261f00}mark.active{background:#ff904f;color:#1a0d00}
.hljs-keyword,.hljs-literal,.hljs-tag,u{color:var(--accent)}.hljs-string,.hljs-attr{color:var(--statusSuccess)}
.hljs-comment{color:var(--foregroundMuted);font-style:italic}.hljs-title,.hljs-number{color:var(--statusWarning)}
.data{display:flex;flex-direction:column}.controls,.pager{display:flex;align-items:center;justify-content:space-between;gap:4px}.controls{padding:4px 10px;border-bottom:1px solid var(--border);font-size:13px}.pager button{font-size:24px}.pager span{font-variant-numeric:tabular-nums}.pager button:disabled{opacity:.3}
.grid,.tree{flex:1;min-height:0;overflow:auto}.grid{overflow-anchor:none}.grid .windowed th:first-child{width:64px}.grid .windowed tbody :is(th,td){height:var(--row-height);padding-block:0;line-height:20px}.grid .windowed td.spacer{padding:0;border:0;pointer-events:none}.grid table{border-spacing:0;border-collapse:separate}.grid td,.grid th{border-width:0 1px 1px 0;max-width:230px;overflow:hidden;text-overflow:ellipsis;height:39px;text-align:left}.grid th{position:sticky;background:var(--surface1);z-index:1}.grid thead th{top:0;padding:0 6px}.grid tr>:first-child{left:0;text-align:center;color:var(--foregroundMuted)}.grid thead th:first-child{z-index:2}.grid td{cursor:pointer}.grid th button{max-width:215px;overflow:hidden;text-overflow:ellipsis;text-align:left;font-weight:650}.grid .hit,.grid .selected{background:var(--surface2);color:var(--accent)}.grid .selected{outline:2px solid var(--accent);outline-offset:-2px}.detail:not(:empty){max-height:120px;overflow:auto;padding:10px 14px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px;border-top:1px solid var(--border)}
.tree{padding:8px 14px 40px;font:14px/1.65 ui-monospace,monospace;overflow-wrap:anywhere}.tree details>*:not(summary){margin-left:14px}.tree details{border-left:1px solid var(--border)}.tree summary,.pair{padding:9px 6px;border-bottom:1px solid var(--border)}.tree summary{cursor:pointer}.tree summary::marker,.tree button{color:var(--accent)}.key{font-weight:600}.val{margin-left:12px;color:var(--foregroundMuted)}.string{color:var(--statusSuccess)}.boolean,.number{color:var(--statusWarning)}
@media(min-width:760px){
 article:has(.table,pre){max-width:1160px;padding-inline:28px}
 article>p{max-width:78ch}
 header{padding-inline:16px;gap:6px}
}
@media(pointer:coarse){header button,.pager button{min-width:44px;height:44px}.grid td,.grid th{height:44px}header input{height:44px}}
@media(max-width:420px){
 header{flex-wrap:wrap}
 header input{flex-basis:104px}
 header output{max-width:72px;overflow-wrap:anywhere}
 article{padding-inline:14px}
}
</style></head><body>
<header><input type="search" maxlength="128" aria-label="${data.ko?"찾기":"Find"}"><output></output>
<button id="prev" aria-label="${data.ko?"이전":"Previous"}">↑</button><button id="next" aria-label="${data.ko?"다음":"Next"}">↓</button>
<button id="wrap"></button><button id="mode"></button></header><main></main>
<script type="application/json" id="payload">${payload}</script><script>${readerScript}</script></body></html>`;
}
