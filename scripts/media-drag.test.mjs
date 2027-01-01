import { test } from "node:test";
import assert from "node:assert/strict";
import { expandRelease, dragIntent, shouldDismiss, mediaRelease } from "../client/media-drag.ts";

for (const [w, h] of [[390, 844], [844, 390]]) {
	test(`video ${w}x${h}: controls, horizontal seeks and small movements stay with the player`, () => {
		assert.equal(dragIntent(w / 2, h * .6, 0, 40, w, h, true), "ignore");
		assert.equal(dragIntent(w / 2, h * .3, 0, 40, w, h, true), "pull");
		const move = (x, y, dx, dy) => dragIntent(x, y, dx, dy, w, h);
		assert.equal(move(w - 30, 75, 0, 60), "ignore");
		assert.equal(move(24, 60, 0, 60), "ignore");
		assert.equal(move(w / 2, h - 40, 0, 40), "ignore");
		assert.equal(move(w / 2, h / 2, 90, 20), "ignore");
		assert.equal(move(w / 2, h / 2, 0, -40), "ignore");
		assert.equal(move(w / 2, h / 2, 3, 5), "wait");
	});
	test(`video ${w}x${h}: long pull or quick flick dismisses, short pull or reversal returns`, () => {
		assert.equal(dragIntent(w / 2, h / 2, 6, 32, w, h), "pull");
		assert.equal(shouldDismiss(h * .3, 0, h), true);
		assert.equal(shouldDismiss(50, .9, h), true);
		assert.equal(shouldDismiss(50, 0, h), false);
		assert.equal(shouldDismiss(20, 2, h), false);
		assert.equal(shouldDismiss(h * .3, -.5, h), false);
	});
}

test("only full video takes two downward gestures; a reversal cancels",()=>{
 assert.equal(mediaRelease(225,0,844,true),"shrink");
 assert.equal(mediaRelease(225,0,844,false),"close");
 assert.equal(mediaRelease(60,1,844,true),"shrink");
 assert.equal(mediaRelease(60,0,844,true),"return");
 assert.equal(mediaRelease(225,-.4,844,false),"return");
 assert.equal(mediaRelease(20,3,844,false),"return");
});

test("vertical expansion is confined to normal video and horizontal seeks avoid controls",()=>{
 const gesture=(dx,dy,view="normal",x=180,y=380)=>dragIntent(x,y,dx,dy,390,844,false,view);
 assert.equal(gesture(4,-42),"expand");
 assert.equal(gesture(4,-42,"full"),"ignore");
 assert.equal(gesture(-80,5),"seek");
 assert.equal(gesture(80,-10,"full"),"seek");
 assert.equal(gesture(24,-23),"ignore");
 assert.equal(gesture(80,0,"normal",8),"ignore");
 assert.equal(gesture(80,0,"full",170,780),"ignore");
 assert.equal(gesture(10,50),"pull");
 assert.ok(expandRelease(-95,0,844));
 assert.ok(expandRelease(-41,-.9,844));
 assert.ok(!expandRelease(-41,0,844));
 assert.ok(!expandRelease(-110,.8,844));
});
