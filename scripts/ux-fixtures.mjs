import "./ts.mjs";
const {readerHtml} = await import("../client/reader-html.ts");

const themes = {
  light: ["#222","#fff","#f3f5f7","#566","#ccd","#1467bb","#e0ebff"],
  midnight: ["#eef2ff","#171921","#242832","#b1b9c9","#434953","#82b7ff","#373d49"],
};
const keys = ["foreground","surface0","surface1","foregroundMuted","border","accent","surface2"];
const headers = Array.from({length:18}, (_,i) => "월별 집계 " + (i+1));
const row = headers.map((_,i) => i === headers.length-1 ? "마지막 열" : "값 " + i);
const long = "화면을 옆으로 밀지 않고 문장 전체를 읽을 수 있는지 확인합니다. ".repeat(5);
const table = (head, cells) => [head,head.map(()=>"---"),cells].map(a=>"| "+a.join(" | ")+" |").join("\n");
const samples = {
  md: ["## 월별 집계", table(headers,row), "## 검토 의견", table(["항목","설명"],["안내",long]),
       "## 코드", "```js\n// "+long+"\n```"].join("\n\n"),
  csv: [headers,row].map(a=>a.join(",")).join("\n"),
  txt: long,
};
const pages = {};
for (const [theme,palette] of Object.entries(themes)) {
  const colors = Object.fromEntries(keys.map((key,i)=>[key,palette[i]]));
  pages[theme] = {};
  for (const [ext,text] of Object.entries(samples))
    pages[theme][ext] = readerHtml({ext,text,ko:true,colors});
}
process.stdout.write(JSON.stringify({pages,samples}));
