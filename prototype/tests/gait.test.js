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


import {footContactPose} from "../locomotion.js";

test("heel, ball and toe contacts keep the active sole point on the ground",()=>{
 const foot={groundOffset:14,heel:{x:-29,y:10},ball:{x:20,y:14},toe:{x:44,y:14}};
 const cases=[[0,"heel"],[.1,"heel"],[.2,"ball"],[.5,"ball"],[.78,"toe"],[1,"toe"]];
 for(const [phase,contact] of cases){
  const pose=footContactPose(phase,foot,true),point=foot[contact];
  const y=Math.sin(pose.pitch)*point.x+Math.cos(pose.pitch)*point.y;
  assert.equal(pose.contact,contact);
  assert.ok(Math.abs(pose.ankleY+y-foot.groundOffset)<1e-9);
 }
});

test("foot rocker is smooth at heel-to-flat and flat-to-toe transitions",()=>{
 const foot={groundOffset:14,heel:{x:-29,y:10},ball:{x:20,y:14},toe:{x:44,y:14}};
 const e=1e-5;
 const a=footContactPose(.2-e,foot,true).pitch,b=footContactPose(.2+e,foot,true).pitch;
 const c=footContactPose(.78-e,foot,true).pitch,d=footContactPose(.78+e,foot,true).pitch;
 assert.ok(Math.abs(a-b)<1e-4);
 assert.ok(Math.abs(c-d)<1e-4);
 const swing=footContactPose(.5,foot,false);
 assert.equal(swing.contact,null);
 assert.equal(swing.ankleY,null);
});


import {solveTwoBoneIK} from "../engine.js";

test("two-bone IK follows the bend direction declared by the rig",()=>{
 const hip={x:0,y:0},knee={x:0,y:1},ankle={x:0,y:2},target={x:1,y:0};
 const positive=solveTwoBoneIK(hip,knee,ankle,target,1);
 const negative=solveTwoBoneIK(hip,knee,ankle,target,-1);
 assert.ok(positive.knee.y>0,"positive bend direction should keep the knee on the positive side");
 assert.ok(negative.knee.y<0,"negative bend direction should keep the knee on the negative side");
});
