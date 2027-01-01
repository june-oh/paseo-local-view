import "./ts.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Script } from "node:vm";
import { trackpad } from "../server/trackpad.ts";

function harness(pan = false, port = null, photo = false, gallery = false) {
  const events = {}, ends = [], moves = [];
  let time=0;
  let timer, delay, frame, cancelled = 0;
  const listen = (type, fn) => { events[type] = fn };
  const bind = new Script(trackpad + ";bindPad").runInNewContext({
    window: { addEventListener: listen, visualViewport: { scale: 1 } },
    document: { addEventListener: listen, getElementById: () => port },
    performance:{now:()=>time},
    innerWidth: 390, innerHeight: 850,
    requestAnimationFrame(fn) { frame = fn; return 1 },
    cancelAnimationFrame() { frame = null },
    setTimeout(fn,ms) { delay=ms;timer = fn; return 1 },
    clearTimeout() { timer = null },
  });
  bind({ addEventListener: listen }, () => ({
    pan, dropAt:gallery?240:0, move(...a) { moves.push(a) }, end(...a) { ends.push(photo?a:a.slice(0,4));return gallery&&a[0]==="x" }, cancel() { cancelled++ },
  }), photo);
  return { events, ends, moves, cancelled: () => cancelled,
    delay:()=>delay, advance: ms=>{time+=ms}, paint: () => frame?.(), tick: () => timer?.(),
    wheel(deltaX, deltaY, props = {}) {
      let handled = false;
      (port?.wheel ?? events.wheel)({deltaX, deltaY, deltaMode:0, target: {}, cancelable: true, preventDefault() { handled = true }, ...props});
      return handled;
    },
  };
}

test("a burst locks its axis, coalesces paints and drains momentum once", () => {
  const h = harness();
  h.wheel(12, 1);
  h.wheel(32, 70);
  h.paint();
  assert.deepEqual(h.moves, [["x", -44, -71]]);
  h.tick();
  assert.equal(h.wheel(80, 0), false);
  h.tick();
  assert.deepEqual(h.ends, [["x", -44, -71, 2]]);
  h.wheel(0, -2, {deltaMode: 1});
  h.tick();
  assert.deepEqual(h.ends[1], ["y", 0, 32, 1]);
});

test("interrupted pulls and ambiguous diagonals never commit", () => {
  for (const key of ["pointerdown","touchstart","blur","resize","visibilitychange","pagehide","keydown"]) {
    const h = harness();
    h.wheel(1, -155);
    h.events[key]();
    h.tick();
    assert.equal(h.cancelled(), 1);
    assert.equal(h.ends.length, 0);
  }
  const h = harness();
  h.wheel(80, 80);
  h.tick();
  assert.equal(h.ends.length, 0);
});

test("zoom pans freely and controls, pinch and native defaults are left alone", () => {
  const h = harness(true);
  for (const props of [{ctrlKey:true},{metaKey:true},{shiftKey:true},{altKey:true},
    {cancelable:false},{defaultPrevented:true},{target:{closest:()=>true}}]) {
    assert.equal(h.wheel(0,-40,props),false);
  }
  h.wheel(40,-60);
  h.tick();
  assert.deepEqual(h.ends, [["pan",-40,60,1]]);
});

test("native scroll without wheel works, recenters and never doubles wheel input", () => {
  const port = {addEventListener(type, callback) { this[type] = callback }};
  const h = harness(false, port);
  assert.equal(h.wheel(0,-40,{cancelable:false}),false);
  for(let i=0;i<6;i++){port.scrollTop-=30;port.scroll()}
  h.tick();
  assert.deepEqual(h.ends,[["y",0,180,6]]);
  port.scrollTop-=30;port.scroll();
  h.tick();
  assert.equal(port.scrollTop,4096);
  port.scroll();
  h.wheel(112,0);
  port.scrollLeft+=112;port.scroll();
  h.tick();
  assert.deepEqual(h.ends[1],["x",-112,0,1]);
});

test("photo follows distance before release and accepts repeated swipes without a click", () => {
  const h = harness(false, null, true);
  for (const dir of [1,1,1,-1,-1,-1]) {
    const old = h.ends.length;
    for (const step of [40,40,40,20,10,5,2,1]) {
      h.advance(16);
      h.wheel(dir*step,0);
      h.paint();
      assert.equal(h.ends.length,old);
    }
    assert.deepEqual(h.moves.at(-1), ["x",-158*dir,0]);
    h.tick();
    assert.equal(h.ends.length,old+1);
  }
});

test("photo release uses signed speed and resets it between gestures", () => {
  const h = harness(false,null,true);
  for (const [dt,delta] of [[40,12],[10,12],[10,-12]]) {
    h.wheel(60,0);
    h.advance(dt);
    h.wheel(delta,0);
    h.tick();
  }
  assert.deepEqual(h.ends.map(e=>e[4]),[-300,-1200,1200]);
});

test("changing direction midway resets the partial photo drag", () => {
  const h = harness(false, null, true);
  h.wheel(34, 1);
  h.paint();
  h.wheel(1,-8);
  h.wheel(1,-9);
  h.wheel(0,-90);
  h.wheel(1,-95);
  h.tick();
  assert.equal(h.cancelled(),1);
  assert.deepEqual(h.ends, [["y", -1, 202, 3, 0, 0]]);
});


test("a WebView switching to native scroll retains the first delta and counts each offset once", () => {
  const port={addEventListener(k,f){this[k]=f}};
  const h=harness(false,port,true);
  h.wheel(0,-32);
  h.advance(24);
  h.wheel(0,-108,{cancelable:false});
  port.scrollTop-=108;
  port.scroll();
  h.tick();
  assert.deepEqual(h.ends,[["y",0,140,2,0,4500]]);
});

test("photo release preserves vertical reversal and ignores line wheel", () => {
  const h=harness(false,null,true);
  h.wheel(0,-5,{deltaMode:1});
  h.tick();
  assert.equal(h.ends.length,0);
  h.wheel(0,-225);
  h.advance(40);
  h.wheel(0,40);
  h.tick();
  assert.deepEqual(h.ends,[["y",0,185,2,0,-1000]]);
});


function swipe(h,steps) {
  for (const dx of steps) { h.advance(16); h.wheel(dx,0); h.paint(); }
}
const decaying=[24,58,90,72,50,31,21,13,8,4];

test("late momentum is not another photo, even after an idle gap",()=>{
  const h=harness(false,null,true,true);
  swipe(h,decaying);
  h.tick();
  h.advance(110);
  swipe(h,[32,26,20,16,12,9,6,4,3,2,1]);
  assert.equal(h.ends.length,1);
  h.advance(20);
  swipe(h,[15,50,62,38,4]);
  h.tick();
  assert.equal(h.ends.length,2);
});

test("new acceleration before idle and immediate reverse both rearm without a click",()=>{
  const h=harness(false,null,true,true);
  swipe(h,decaying);
  h.advance(36);
  swipe(h,[21,54,85,62,45,22,8,2]);
  h.tick();
  swipe(h,[-48,-58,-46]);
  h.tick();
  assert.deepEqual(h.ends.map(e=>Math.sign(e[1])),[-1,-1,1]);
});

test("a committed down pull does not wait for momentum to stop",()=>{
  const h=harness(false,null,true,true);
  for(const y of [-38,-60,-81,-112]){h.advance(16);h.wheel(0,y)}
  assert.equal(h.ends.length,1);
  assert.equal(h.ends[0][0],"y");
});

test("a slower steady swipe after a flick cannot be permanently swallowed",()=>{
  const h=harness(false,null,true,true);
  swipe(h,decaying);
  h.tick();
  h.advance(105);
  swipe(h,Array(14).fill(12));
  h.tick();
  assert.equal(h.ends.length,2);
  assert.ok(Math.abs(h.ends[1][1])>=112);
});


test("sparse native photo input stays in one swipe without slowing down a pull",()=>{
  const port={addEventListener(k,f){this[k]=f}};
  const h=harness(false,port,true,true);
  for(const ms of [0,48,59,91,50,100,42,54]){
    if(ms)assert.ok(ms<h.delay());
    h.advance(ms);
    port.scrollLeft+=30;
    port.scroll();
  }
  h.tick();
  assert.equal(h.ends.length,1);
  assert.equal(h.ends[0][1],-240);
  port.scrollTop-=70;
  port.scroll();
  assert.equal(h.delay(),86);
});
