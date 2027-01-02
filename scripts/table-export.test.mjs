import "./ts.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {tableTSV,tableFrame} from "../client/table-export.ts";
import {splitTables} from "../client/chat-table.ts";
const theme={surface0:"#282c35",surface1:"#30343d",foreground:"#fafafa",border:"rgba(255,255,255,0.1)"};

test("spreadsheet copy uses just the selected table and all columns",()=>{
 const [table,,second]=splitTables("| A | B | C |\n|---|---|---|\n| **한글** | [text](https://example.org) | x\\|y |\n\nmore\n\n| A | B |\n|---|---|\n| 1 | 2 |");
 assert.equal(tableTSV(table.rows),"A\tB\tC\n한글\ttext\tx|y");
 assert.equal(tableTSV(second.rows),"A\tB\n1\t2");
 assert.equal(tableTSV([["=HYPERLINK(1)","-32","a<br>b","@cmd"]]),"'=HYPERLINK(1)\t-32\ta b\t'@cmd");
});

test("the export frame treats cell HTML as text",()=>{
 const html=tableFrame([["</script><script>alert(1)</script>","hello"]],["left","right"],theme);
 assert.equal(html.match(/<script>/g).length,1);
 assert.equal(html.match(/<\/script>/g).length,1);
 assert.throws(()=>tableFrame([["a".repeat(130000)]],["left"],theme));
});

test("copy snapshots the active table colors and whole-cell emphasis",()=>{
 const html=tableFrame([["Name","Note"],["Item","**마지막 칸**"]],["left","left"],theme);
 const data=JSON.parse(html.split("const input=")[1].split(";\n")[0]);
 for(const [key,color] of Object.entries(theme))assert.equal(data[key],color);
 assert.deepEqual(data.bold[1],[false,true]);
 assert.equal(data.rows[1][1],"마지막 칸");
});

test("bold and mixed cells retain column alignment and use visible width",async()=>{
 const {cellRuns,widths}=await import("../client/chat-table.ts");
 const [t]=splitTables("| A | B | C |\n|---|:---:|---:|\n| **Apple** pie | __15__ | **123456** |");
 assert.deepEqual(t.align,["left","center","right"]);
 assert.deepEqual(cellRuns(t.rows[1][0]),[{text:"Apple",bold:true},{text:" pie",bold:false}]);
 assert.deepEqual(cellRuns(t.rows[1][1]),[{text:"15",bold:true}]);
 assert.deepEqual(widths(t.rows,0),widths([t.rows[0],["Apple pie","15","123456"]],0));
 assert.equal(cellRuns("[**link**](https://example.org)"),undefined);
 assert.equal(cellRuns("**unclosed"),undefined);
});

test("line breaks in a cell show as lines, and plain numbers stay numbers",async()=>{
 const {cellRuns,widths}=await import("../client/chat-table.ts");
 assert.deepEqual(cellRuns("one<br/>two"),[{text:"one\ntwo",bold:false}]);
 assert.deepEqual(widths([["x"],["long words here<br>short"]],0),widths([["x"],["long words here"]],0));
 assert.equal(tableTSV([["-1,234.5","+3%","-.5","-A1","-1+2"]]),"-1,234.5\t+3%\t-.5\t'-A1\t'-1+2");
 for(const s of ["-","+","-%","+%","-."])assert.equal(tableTSV([[s]]),"'"+s);
});
