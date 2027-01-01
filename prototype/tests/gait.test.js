import test from "node:test";
import assert from "node:assert/strict";
import {swingOffset,gaitCycles} from "../locomotion.js";

test("swing foot has zero world speed at toe-off and landing",()=>{
 const step=100,e=1e-5,world=u=>swingOffset(u,step)+step*u;
 assert.equal(swingOffset(0,step),-50);
 assert.equal(swingOffset(1,step),50);
 assert.ok(Math.abs((world(e)-world(0))/e)<.01);
 assert.ok(Math.abs((world(1)-world(1-e))/e)<.01);
});

test("gait clock integrates a cadence change continuously",()=>{
 const clock={cadence:1.6,fromCadence:1,ramp:.4};
 assert.equal(gaitCycles(0,clock),0);
 assert.ok(Math.abs(gaitCycles(1,clock)-1.48)<1e-9);
 assert.ok(Math.abs(gaitCycles(.400001,clock)-gaitCycles(.399999,clock)-.0000032)<1e-9);
 assert.ok(Math.abs(gaitCycles(2,{cadence:1.2})-2.4)<1e-9);
 assert.throws(()=>gaitCycles(1,{cadence:0}),TypeError);
});
