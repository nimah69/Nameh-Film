import test from "node:test";
import assert from "node:assert/strict";
import { resolveFrame, hammerPose, actorPose, validateRuntime } from "../engine.js";

const story = {
  schemaVersion:"1.0", project:{duration:10,fps:30},
  scenes:[{id:"s1",start:0,end:10,shots:[{id:"sh1",start:0,end:10,camera:{x:0,y:0,scale:1},actors:[{character:"c1",x:0,y:0,scale:1,actions:[{type:"idle",start:0,end:2},{type:"hammer",start:2,end:8}]}]}]}],
  subtitles:[{start:1,end:3,text:"test",position:"bottom"}]
};
test("resolves active scene, shot, action and subtitle",()=>{
 const f=resolveFrame(story,2.5);
 assert.equal(f.scene.id,"s1"); assert.equal(f.shot.id,"sh1");
 assert.equal(f.actors[0].action,"hammer"); assert.equal(f.subtitle.text,"test");
});
test("clamps timeline to project bounds",()=>{
 assert.equal(resolveFrame(story,-4).time,0); assert.equal(resolveFrame(story,40).time,10);
});
test("keeps the final scene visible at project end",()=>assert.equal(resolveFrame(story,10).scene.id,"s1"));
test("hammer pose is deterministic and bounded",()=>{
 const a=hammerPose(.31), b=hammerPose(.31);
 assert.equal(a,b); assert.ok(a>=-1.1 && a<=.7);
});
test("actor pose depends on action and time",()=>{
 const f=resolveFrame(story,4), pose=actorPose(f.actors[0],4);
 assert.equal(pose.tool,true); assert.ok(Number.isFinite(pose.arm));
});
test("runtime validation catches unsupported schema and empty scenes",()=>{
 assert.equal(validateRuntime(story).length,0);
 assert.ok(validateRuntime({schemaVersion:"2.0",project:{duration:0},scenes:[]}).length>=3);
});