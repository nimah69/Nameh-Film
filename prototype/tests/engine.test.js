import test from "node:test";
import assert from "node:assert/strict";
import {resolveFrame,actorPose,spriteFrame,validateRuntime,interpolateKeyframes,sampleTrack,composePose,solveTwoBoneIK,walkFootTargets} from "../engine.js";
import {smoothStep5,swingHeight,measureFootContact,measureTemporalPop} from "../locomotion.js";
const story={schemaVersion:"1.2",project:{duration:10,fps:30},assets:{characters:[{id:"c1",manifest:"assets/c1/character.json"}],backgrounds:[{id:"bg1",src:"assets/bg.svg",ground:{y:0,depth:1920,color:"#999999"}}]},scenes:[{id:"s1",start:0,end:10,background:"bg1",shots:[{id:"sh1",start:0,end:10,camera:{x:0,y:0,scale:1},actors:[{character:"c1",x:0,y:0,scale:1,actions:[{type:"idle",start:0,end:2},{type:"hammer",start:2,end:8}]}]}]}],subtitles:[{start:1,end:3,text:"test",position:"bottom"}]};
const testManifests=new Map([["c1",{locomotion:{cycleDuration:.9},views:{profile:{locomotion:{stepRatio:.7,footLiftRatio:.2,pelvisLiftRatio:.02,legs:{near:{hip:{x:0,y:0},knee:{x:0,y:61.6},ankle:{x:0,y:112}},far:{hip:{x:-10,y:0},knee:{x:-10,y:61.6},ankle:{x:-10,y:112}}},arms:{near:{shoulder:{x:0,y:0},elbow:{x:35,y:0},wrist:{x:80,y:0}},far:{shoulder:{x:-10,y:0},elbow:{x:-45,y:0},wrist:{x:-90,y:0}}}}}}}]]);
test("resolves active scene, shot, action and subtitle",()=>{const f=resolveFrame(story,2.5);assert.equal(f.scene.id,"s1");assert.equal(f.shot.id,"sh1");assert.equal(f.actors[0].action,"hammer");assert.equal(f.actors[0].actionElapsed,.5);assert.equal(f.subtitle.text,"test");});
test("clamps timeline to project bounds",()=>{assert.equal(resolveFrame(story,-4).time,0);assert.equal(resolveFrame(story,40).time,10);});
test("keeps the final scene visible at project end",()=>assert.equal(resolveFrame(story,10).scene.id,"s1"));
test("sprite-sheet frame selection supports looping and one-shot clips",()=>{assert.equal(spriteFrame({start:4,count:4,fps:2,loop:true},2.5),5);assert.equal(spriteFrame({start:8,count:3,fps:2,loop:false},20),10);});
test("runtime validation checks schema, assets and references",()=>{assert.equal(validateRuntime(story).length,0);assert.ok(validateRuntime({schemaVersion:"2.0",project:{duration:0},scenes:[]}).length>=3);const broken=structuredClone(story);broken.scenes[0].background="missing";assert.ok(validateRuntime(broken).some(e=>e.includes("پس‌زمینه")));});
test("runtime validation rejects actor feet away from the background ground line",()=>{const broken=structuredClone(story);broken.scenes[0].shots[0].actors[0].y=12;assert.ok(validateRuntime(broken).some(error=>error.includes("سطح ایستادن")&&error.includes("s1")&&error.includes("0.000s")));});
test("walk cycle locks the stance foot while the body advances",()=>{
 const moving=structuredClone(story);moving.scenes[0].shots[0].actors[0].actions=[{type:"walk",start:0,end:1.8}];
 const first=resolveFrame(moving,.225,testManifests).actors[0],firstPose=actorPose(first);
 const firstFoot=first.travelX-112*Math.sin(firstPose.legFront*Math.PI/180);
 assert.ok(Math.abs(firstFoot)<.01);
 const second=resolveFrame(moving,.675,testManifests).actors[0],secondPose=actorPose(second);
 const secondFoot=second.travelX+112*Math.sin(Math.abs(secondPose.legBack)*Math.PI/180);
 assert.ok(Math.abs(secondFoot-156.8)<.01);
});
test("turn action interpolates through three-quarter and profile directions",()=>{
 const turning=structuredClone(story);turning.scenes[0].shots[0].actors[0].actions=[{type:"turn",start:0,end:2,facing:"profile-right"}];
 const halfway=actorPose(resolveFrame(turning,1).actors[0]);
 const end=actorPose(resolveFrame(turning,1.99).actors[0]);
 assert.equal(halfway.facingAngle,45);assert.ok(halfway.facingScaleX>.71&&halfway.facingScaleX<.73);
 assert.ok(end.facingScaleX>.41&&end.facingScaleX<.43);const after=actorPose(resolveFrame(turning,2.5).actors[0]);assert.ok(after.facingAngle>89);const left=structuredClone(turning);left.scenes[0].shots[0].actors[0].actions=[{type:"turn",start:0,end:2,facing:"profile-left"}];assert.ok(actorPose(resolveFrame(left,1.99).actors[0]).facingScaleX<-.41);
});
test("runtime validation rejects actions with missing scene targets",()=>{
 const broken=structuredClone(story);broken.scenes[0].shots[0].actors[0].actions[1].target="missing-target";
 assert.ok(validateRuntime(broken).some(error=>error.includes("هدف")&&error.includes("missing-target")));
});
test("keyframe interpolation uses eased values and clamps progress",()=>{const track=[{t:0,value:0},{t:1,value:100}];assert.equal(sampleTrack(track,.5),50);assert.equal(sampleTrack(track,-1),0);assert.equal(sampleTrack(track,2),100);});
test("multi-joint pose samples independent channels",()=>{const actor={action:"walk",actionProgress:.125,previousAction:null,walkLegLength:100,walkStride:140,walkStepRatio:.7,walkArmLength:80};const pose=actorPose(actor,1);assert.ok(Number.isFinite(pose.head));assert.notEqual(pose.legFront,pose.legBack);});
test("action changes blend from the previous clip without a pose jump",()=>{const actor={action:"hammer",actionProgress:0,previousAction:"idle",transitionProgress:0};const pose=composePose(actor);assert.equal(pose.armFront,2);const halfway=composePose({...actor,transitionProgress:.5});assert.ok(halfway.armFront<2&&halfway.armFront>-42);});
test("actor pose exposes stable joint angles and hammer state",()=>{const pose=actorPose({action:"hammer",actionProgress:.4,previousAction:null},4);assert.equal(pose.tool,true);assert.ok(Number.isFinite(pose.forearm));});

test("walking advances the actor and preserves the travelled distance after the walk clip",()=>{const moving=structuredClone(story);moving.scenes[0].shots[0].actors[0].actions=[{type:"idle",start:0,end:2},{type:"walk",start:2,end:4,cycleDuration:.9,strideLength:96},{type:"hammer",start:4,end:8}];assert.ok(Math.abs(resolveFrame(moving,3,testManifests).actors[0].travelX-106.6666666667)<.001);assert.ok(Math.abs(resolveFrame(moving,5,testManifests).actors[0].travelX-213.3333333333)<.001);});

test("walk cadence can be configured by action and actor cycle duration",()=>{
 const moving=structuredClone(story);
 moving.scenes[0].shots[0].actors[0].actions=[{type:"walk",start:0,end:1.8,cadence:2}];
 const actionCadence=resolveFrame(moving,1.8-1e-6,testManifests).actors[0];
 assert.ok(Math.abs(actionCadence.travelX-3.6*156.8)<.01);
 moving.scenes[0].shots[0].actors[0].actions=[{type:"walk",start:0,end:1.8}];
 moving.scenes[0].shots[0].actors[0].cycleDuration=.45;
 const actorCadence=resolveFrame(moving,1.8-1e-6,testManifests).actors[0];
 assert.ok(Math.abs(actorCadence.travelX-4*156.8)<.01);
});
test("actor and action stride and leg-length overrides drive walk geometry",()=>{
 const moving=structuredClone(story);
 moving.scenes[0].shots[0].actors[0].strideLength=98;
 moving.scenes[0].shots[0].actors[0].legLength=140;
 moving.scenes[0].shots[0].actors[0].actions=[{type:"walk",start:0,end:1.8}];
 const actorOverride=resolveFrame(moving,.45,testManifests).actors[0];
 assert.equal(actorOverride.walkLegLength,140);
 assert.equal(actorOverride.walkStride,98);
 assert.ok(Math.abs(actorOverride.walkStepRatio-.35)<1e-9);
 moving.scenes[0].shots[0].actors[0].actions=[{type:"walk",start:0,end:1.8,strideLength:84,legLength:120}];
 const actionOverride=resolveFrame(moving,.45,testManifests).actors[0];
 assert.equal(actionOverride.walkLegLength,120);
 assert.equal(actionOverride.walkStride,84);
 assert.ok(Math.abs(actionOverride.walkStepRatio-.35)<1e-9);
});
test("selects the active shot and its camera at cut boundaries",()=>{const cut=structuredClone(story);cut.scenes[0].shots=[{id:"wide",start:0,end:5,camera:{x:0,y:0,scale:1},actors:[]},{id:"close",start:5,end:10,camera:{x:0,y:0,scale:1.2},actors:[]}];assert.equal(resolveFrame(cut,4.99).shot.id,"wide");assert.equal(resolveFrame(cut,5).shot.id,"close");assert.equal(resolveFrame(cut,5).shot.camera.scale,1.2);});

test("hammer clip has two impact holds followed by physical recoil",()=>{
 const beforeFirst=composePose({action:"hammer",actionProgress:.22,previousAction:null});
 const firstImpact=composePose({action:"hammer",actionProgress:.32,previousAction:null});
 const firstHold=composePose({action:"hammer",actionProgress:.345,previousAction:null});
 const firstRecoil=composePose({action:"hammer",actionProgress:.40,previousAction:null});
 const beforeSecond=composePose({action:"hammer",actionProgress:.60,previousAction:null});
 const secondImpact=composePose({action:"hammer",actionProgress:.62,previousAction:null});
 const secondHold=composePose({action:"hammer",actionProgress:.645,previousAction:null});
 const secondRecoil=composePose({action:"hammer",actionProgress:.70,previousAction:null});
 for(const [impact,hold,recoil,before] of [[firstImpact,firstHold,firstRecoil,beforeFirst],[secondImpact,secondHold,secondRecoil,beforeSecond]]){
  assert.ok(impact.armFront>before.armFront);
  assert.ok(impact.forearm>before.forearm);
  assert.ok(impact.bodyY>0);
  assert.equal(hold.armFront,impact.armFront);
  assert.equal(hold.forearm,impact.forearm);
  assert.ok(recoil.armFront<impact.armFront);
  assert.ok(recoil.forearm<impact.forearm);
 }
});
test("keyframe easing supports accelerating and decelerating segments",()=>{
 const inTrack=[{t:0,bodyY:0},{t:1,ease:"in",bodyY:100}];
 assert.equal(interpolateKeyframes(inTrack,.5).bodyY,25);
 const outTrack=[{t:0,bodyY:0},{t:1,ease:"out",bodyY:100}];
 assert.equal(interpolateKeyframes(outTrack,.5).bodyY,75);
});

test("two-bone IK reaches the requested ankle and returns stable joint rotations",()=>{
 const leg={hip:{x:0,y:0},knee:{x:10,y:40},ankle:{x:20,y:70}};
 const solved=solveTwoBoneIK(leg.hip,leg.knee,leg.ankle,{x:30,y:65},-1);
 assert.equal(solved.reachable,true);
 assert.ok(Number.isFinite(solved.hipRotation));
 assert.ok(Number.isFinite(solved.kneeRotation));
 assert.ok(Math.abs(Math.hypot(solved.knee.x-leg.hip.x,solved.knee.y-leg.hip.y)-Math.hypot(leg.knee.x-leg.hip.x,leg.knee.y-leg.hip.y))<.01);
 assert.ok(Math.abs(Math.hypot(solved.target.x-solved.knee.x,solved.target.y-solved.knee.y)-Math.hypot(leg.ankle.x-leg.knee.x,leg.ankle.y-leg.knee.y))<.01);
});
test("walk IK stays reachable across different limb lengths, stride ratios and gait phases",()=>{
 const lengths=[80,100,130,180];
 for(const legLength of lengths)for(const ratio of [.6,.65,.72,.8]){
  const upper=legLength*.55,lower=legLength*.45;
  const makeLeg=(x)=>({hip:{x,y:0},knee:{x,y:upper},ankle:{x,y:upper+lower},bendDirection:1});
  const legs={near:makeLeg(210),far:makeLeg(185)};
  const actor={walkLegLength:legLength,walkStride:legLength*ratio*2,walkFootLiftRatio:.2,walkPelvisLiftRatio:.02};
  for(let frame=0;frame<120;frame++){
   const targets=walkFootTargets({...actor,walkPhase:frame/120},legs,ratio,.02);
   for(const side of ["near","far"]){
    const leg=legs[side],solved=solveTwoBoneIK(leg.hip,leg.knee,leg.ankle,targets[side],leg.bendDirection);
    assert.equal(solved.reachable,true,`unreachable ${side} leg length=${legLength} ratio=${ratio} phase=${frame/120}`);
    assert.ok(solved.requestedReach<upper+lower);
   }
  }
 }
});
test("stance foot travels from +step/2 to -step/2 while the swing foot moves oppositely",()=>{
 const legs={near:{hip:{x:175,y:286},knee:{x:175,y:350},ankle:{x:175,y:383},bendDirection:1},far:{hip:{x:175,y:286},knee:{x:175,y:350},ankle:{x:175,y:383},bendDirection:1}};
 const actor={walkLegLength:112,walkStride:156.8,walkFootLiftRatio:.2,walkPelvisLiftRatio:.02};
 const start=walkFootTargets({...actor,walkPhase:0},legs,.7);
 const mid=walkFootTargets({...actor,walkPhase:.25},legs,.7);
 const switchAt=walkFootTargets({...actor,walkPhase:.5},legs,.7);
 const end=walkFootTargets({...actor,walkPhase:.75},legs,.7);
 assert.ok(Math.abs(start.near.x-214.2)<.01);
 assert.ok(Math.abs(mid.near.x-175)<.01);
 assert.ok(Math.abs(switchAt.near.x-135.8)<.01);
 assert.ok(Math.abs(start.far.x-135.8)<.01);
 assert.ok(Math.abs(switchAt.far.x-214.2)<.01);
 assert.equal(start.phaseName,"heel-contact");
 assert.equal(mid.phaseName,"weight-acceptance");
 assert.equal(switchAt.phaseName,"pass-through");
 assert.equal(end.phaseName,"toe-off");
 assert.ok(start.stepLength>=.6*112&&start.stepLength<=.8*112);
});


test("manifest-derived gait adapts to short, long and large-head character rigs without story overrides",()=>{
 const makeManifest=(legScale,armScale)=>({locomotion:{cycleDuration:.9},views:{profile:{locomotion:{
  stepRatio:.7,footLiftRatio:.18,pelvisLiftRatio:.02,
  legs:{near:{hip:{x:0,y:0},knee:{x:0,y:legScale*.55},ankle:{x:0,y:legScale},bendDirection:1},far:{hip:{x:-8,y:0},knee:{x:-8,y:legScale*.55},ankle:{x:-8,y:legScale},bendDirection:1}},
  arms:{near:{shoulder:{x:0,y:0},elbow:{x:armScale*.5,y:0},wrist:{x:armScale,y:0}},far:{shoulder:{x:0,y:0},elbow:{x:-armScale*.5,y:0},wrist:{x:-armScale,y:0}}}
 }}}});
 const rigs=new Map([["short",makeManifest(82,62)],["tall",makeManifest(154,118)],["large-head",makeManifest(112,96)]]);
 for(const [id,manifest] of rigs){
  const local=structuredClone(story);local.scenes[0].shots[0].actors[0].character=id;
  local.scenes[0].shots[0].actors[0].actions=[{type:"walk",start:0,end:1.8}];
  const frame=resolveFrame(local,.225,rigs).actors[0];
  const legLength=manifest.views.profile.locomotion.legs.near.ankle.y;
  const armLength=manifest.views.profile.locomotion.arms.near.wrist.x;
  assert.ok(Math.abs(frame.walkLegLength-legLength)<1e-6);
  assert.ok(Math.abs(frame.walkArmLength-armLength)<1e-6);
  assert.ok(Math.abs(frame.walkStride-legLength*manifest.views.profile.locomotion.stepRatio*2)<1e-6);
  assert.ok(Math.abs(frame.walkFootLiftRatio-.18)<1e-6);
  const targets=walkFootTargets(frame,manifest.views.profile.locomotion.legs,frame.walkStepRatio,frame.walkPelvisLiftRatio);
  for(const side of ["near","far"]){
   const leg=manifest.views.profile.locomotion.legs[side];
   const solved=solveTwoBoneIK(leg.hip,leg.knee,leg.ankle,targets[side],leg.bendDirection);
   assert.equal(solved.reachable,true,id+" "+side);
  }
  assert.ok(Number.isFinite(actorPose(frame).armFront));
  for(const side of ["near","far"]){
   const phases=side==="near"?[.05,.25,.45]:[.55,.75,.95];
   const world=[];
   for(const phase of phases){
    const sample=resolveFrame(local,phase*.9,rigs).actors[0];
    const feet=walkFootTargets(sample,manifest.views.profile.locomotion.legs,sample.walkStepRatio,sample.walkPelvisLiftRatio);
    world.push(feet[side].x+sample.travelX);
   }
   const tolerance=legLength*1e-4;
   assert.ok(Math.max(...world)-Math.min(...world)<=tolerance,id+" "+side+" stance-foot slip");
  }
 }
});
test("walk action can animate in place without translating the actor",()=>{
 const inPlace=structuredClone(story);
 inPlace.scenes[0].shots[0].actors[0].actions=[{type:"walk",start:0,end:2,cycleDuration:.9,strideLength:156.8,travel:false}];
 const first=resolveFrame(inPlace,.2,testManifests).actors[0],later=resolveFrame(inPlace,1.1,testManifests).actors[0];
 assert.equal(first.travelX,0);assert.equal(later.travelX,0);
 assert.notEqual(first.walkPhase,later.walkPhase);
});


test("quintic gait curves have zero lift at contact and a symmetric peak",()=>{
 assert.equal(swingHeight(0),0);
 assert.equal(swingHeight(1),0);
 assert.equal(swingHeight(.5),1);
 assert.equal(swingHeight(.25),swingHeight(.75));
 assert.equal(smoothStep5(0),0);
 assert.equal(smoothStep5(1),1);
 assert.ok(smoothStep5(.25)<.2);
 assert.ok(smoothStep5(.75)>.8);
});

test("foot contact diagnostics report stance slide and ground penetration",()=>{
 const report=measureFootContact([
  {time:0,x:0,y:100},{time:1,x:0,y:100},{time:2,x:2,y:100},
  {time:3,x:5,y:104},{time:4,x:5,y:80}
 ],{groundY:100,tolerance:2});
 assert.equal(report.contacts.length,1);
 assert.equal(report.contacts[0].start,0);
 assert.equal(report.contacts[0].end,3);
 assert.equal(report.maxSlide,5);
 assert.equal(report.maxPenetration,4);
});

test("temporal-pop diagnostic stays near zero for linear motion and detects a spike",()=>{
 const smooth=Array.from({length:7},(_,i)=>({x:i*3,y:i*2}));
 assert.ok(measureTemporalPop(smooth).value<1e-12);
 const spiky=[0,1,2,20,4,5,6].map((x,i)=>({x,y:0,time:i/30}));
 const pop=measureTemporalPop(spiky);
 assert.ok(pop.value>10);
 assert.equal(pop.index,3);
 assert.equal(pop.time,.1);
});

test("two-bone IK rejects targets inside the minimum reachable radius",()=>{
 const leg={hip:{x:0,y:0},knee:{x:0,y:40},ankle:{x:0,y:70}};
 const solved=solveTwoBoneIK(leg.hip,leg.knee,leg.ankle,{x:0,y:0},-1);
 assert.equal(solved.reachable,false);
 assert.ok(solved.requestedReach<Math.abs(40-30));
});
