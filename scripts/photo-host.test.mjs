import "./ts.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
const { registerPhotoHost } = await import("../client/photo-host.ts");

test("card images open only in their agent, preserving selection and cleanup", () => {
 const key = Symbol.for("june-oh.lobi.open-photo.v1:sample");
 const calls = [];
 const old = registerPhotoHost("sample", () => assert.fail("stale handler"));
 const stop = registerPhotoHost("sample", (...args) => calls.push(args));
 old();
 try {
  const paths=["F:/demo/noon.png","dusk.JPG"];
  assert.equal(globalThis[key](paths,1),true);
  assert.deepEqual(calls,[["dusk.JPG",{paths,index:1}]]);
  for(const path of ["https://host/x.png","data:image/png,x.png","//host/x.png","file:///x.png","other.md","$BB_THREAD_STORAGE/p.png"]) {
   assert.equal(globalThis[key]([path],0),false);
  }
  assert.equal(globalThis[key](paths,2),false);
  assert.equal(globalThis[key]([],0),false);
  assert.equal(calls.length,1);
 } finally { stop(); }
 assert.equal(globalThis[key],undefined);
});
