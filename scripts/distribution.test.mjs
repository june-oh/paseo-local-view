import test from "node:test";
import assert from "node:assert/strict";
import {isBuiltin} from "node:module";
import {build} from "esbuild";
import {readFileSync, existsSync} from "node:fs";
import {readdir} from "node:fs/promises";

test("Paseo server loads without an npm install, including type dependencies",async()=>{
 const bundle=await build({entryPoints:["index.server.ts"],platform:"node",bundle:true,write:false,packages:"external",metafile:true});
 for(const out of Object.values(bundle.metafile.outputs))for(const {path} of out.imports)
  assert.ok(isBuiltin(path)||/^(@getpaseo\/plugin(\/server)?|zod)$/.test(path),path);
 for(const dir of ["server","shared"])for(const file of await readdir(dir)){
  if(!/\.(ts|cts)$/.test(file))continue;
  const src=readFileSync(dir+"/"+file,"utf8");
  assert.doesNotMatch(src,/(?:from\s+|import\()["'](?:yauzl|fflate)["']/);
 }
});
test("release gallery and notices ship with the source",async()=>{
 const meta=JSON.parse(readFileSync("paseo-plugin.json"));
 const pkg=JSON.parse(readFileSync("package.json"));
 assert.ok(readFileSync("CHANGELOG.md","utf8").split("\n").some(line=>line.trim()==="## "+pkg.version));
 assert.equal(meta.translations,undefined);
 assert.deepEqual((await readdir(".")).filter(name=>/^OVERVIEW\..+\.md$/.test(name)),[]);
 assert.ok(readFileSync("OVERVIEW.md","utf8").trim());
 assert.ok(readFileSync("docs/ko/overview.md","utf8").trim());
 for(const locale of ["",".ko"]){
  const media=["hero","local","media","table"].map(name=>"assets/"+name+locale+(name==="local"?".gif":".png"));
  if(!locale)assert.deepEqual(meta.media,media);
  const film="Lobi"+locale+".mp4";
  const readme=readFileSync("README"+locale+".md","utf8");
  for(const f of [...media,film]){
   assert.ok(existsSync(f),f);
   assert.ok(readme.includes("("+f+")")||readme.includes("(./"+f+")"),f);
  }
  assert.ok(pkg.files.includes(film));
 }
 for(const f of [meta.icon,"licenses/zip.txt","licenses/reader.txt","licenses/office.txt"])assert.ok(existsSync(f),f);
});
