import { smoothStep5, swingHeight, swingOffset, gaitCycles, footContactPose } from "./locomotion.js";
// Deterministic timeline, keyframe sampling and 2D rig pose composition.
export function activeAt(items,time){return items.find(item=>time>=item.start&&time<item.end)??null;}
export function resolveFrame(story,time,characterManifests){
 const duration=story?.project?.duration;
 if(!Number.isFinite(time)||!Number.isFinite(duration)||duration<=0)throw new TypeError("Invalid timeline time or project duration");
 const t=Math.max(0,Math.min(time,duration)),sampleTime=Math.min(t,duration-1e-6);
 const scene=activeAt(story.scenes??[],sampleTime);
 if(!scene)return{time:t,scene:null,shot:null,actors:[],subtitle:null};
 const shot=activeAt(scene.shots??[],sampleTime);
 const actors=(shot?.actors??[]).map(actor=>{
  const action=activeAt(actor.actions??[],sampleTime),elapsed=action?sampleTime-action.start:0,duration=action?action.end-action.start:0;
  const manifest=characterManifests?.get?.(actor.character),gait=manifest?.views?.profile?.locomotion,limbs=gait?.legs;
  const segmentLength=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
  const limbLength=leg=>segmentLength(leg.hip,leg.knee)+segmentLength(leg.knee,leg.ankle);
  const armLength=arm=>segmentLength(arm.shoulder,arm.elbow)+segmentLength(arm.elbow,arm.wrist);
  const measuredLeg=limbs?.near&&limbs?.far?(limbLength(limbs.near)+limbLength(limbs.far))/2:undefined;
  const measuredArm=gait?.arms?.near&&gait?.arms?.far?(armLength(gait.arms.near)+armLength(gait.arms.far))/2:undefined;
  const characterLegLength=actor.legLength??measuredLeg;
  const characterStepRatio=gait?.stepRatio??manifest?.locomotion?.stepRatio??.7;
  if(action?.type==="walk"&&(!(characterLegLength>0)||!(measuredArm>0)||!(characterStepRatio>0)||!(gait?.footLiftRatio>0)))throw new Error(`Character ${actor.character} is missing valid limb proportions in its manifest`);
  const characterCycle=actor.cycleDuration??manifest?.locomotion?.cycleDuration??.9;
  const previous=action?(actor.actions??[]).find(item=>Math.abs(item.end-action.start)<1e-6):null;
  const transitionDuration=Math.min(.2,duration*.25),actionProgress=duration>0?Math.max(0,Math.min(1,elapsed/duration)):0;
  let travelX=0,walkPhase=0,walkTravelTotal=0,walkLegLength=characterLegLength,walkStepRatio=characterStepRatio;
  let walkStride=actor.strideLength??walkLegLength*walkStepRatio*2;
  // Back-to-back walk actions share one phase clock, so a cadence change never resets the feet.
  const walks=(actor.actions??[]).filter(item=>item.type==="walk").sort((a,b)=>a.start-b.start);
  let carry=null;
  for(const item of walks){
   const isCurrent=item===action;
   if(!isCurrent&&!(item.end<=sampleTime))continue;
   const itemLegLength=item.legLength??characterLegLength;
   const itemStride=item.strideLength??actor.strideLength??itemLegLength*characterStepRatio*2;
   const itemStepRatio=itemStride/(itemLegLength*2);
   if(!(itemLegLength>0)||!(itemStride>0)||!(itemStepRatio>0)||itemStepRatio>1)throw new Error(`Character ${actor.character} has invalid walk stride or leg length`);
   const joined=carry!==null&&Math.abs(carry.end-item.start)<1e-6,cadence=item.cadence??1/(item.cycleDuration??characterCycle);
   const clock={cadence,fromCadence:joined?carry.cadence:cadence,ramp:Math.min(.4,item.end-item.start)};
   const startPhase=joined?carry.phase:0,cycles=gaitCycles(isCurrent?elapsed:item.end-item.start,clock);
   if(isCurrent){
    walkPhase=(startPhase+cycles)%1;
    walkLegLength=itemLegLength;walkStride=itemStride;walkStepRatio=itemStepRatio;
    if(item.travel!==false){walkTravelTotal=travelX+gaitCycles(duration,clock)*itemStride;travelX+=cycles*itemStride;}
   }else if(item.travel!==false)travelX+=cycles*itemStride;
   carry={end:item.end,cadence,phase:(startPhase+cycles)%1};
  }
  const facingNames={front:0,"three-quarter-left":-45,"profile-left":-90,"three-quarter-right":45,"profile-right":90};
  const completedTurn=[...(actor.actions??[])].filter(item=>item.type==="turn"&&item.end<=sampleTime).at(-1);
  const baseFacing=completedTurn?.facing??actor.facing??"front";
  const fromFacing=facingNames[baseFacing]??0,toFacing=facingNames[action?.facing??baseFacing]??fromFacing;
  const facingAngle=action?.type==="turn"?fromFacing+(toFacing-fromFacing)*actionProgress:fromFacing;
  return {...actor,action:action?.type??"idle",actionProgress,travelX,walkPhase,walkStride,walkLegLength,walkStepRatio,walkTravelTotal,walkArmLength:measuredArm??manifest?.locomotion?.armLength??null,walkFootLiftRatio:gait?.footLiftRatio,walkPelvisLiftRatio:gait?.pelvisLiftRatio??0,facingAngle,target:action?.target??null,actionStart:action?.start??null,actionElapsed:elapsed,actionDuration:duration,previousAction:previous?.type??null,transitionProgress:previous&&transitionDuration>0?Math.max(0,Math.min(1,elapsed/transitionDuration)):1};
 });
 return{time:t,scene,shot,actors,subtitle:activeAt(story.subtitles??[],sampleTime)};
}
export function spriteFrame(animation,elapsedSeconds){
 if(!animation||!Number.isInteger(animation.start)||!Number.isInteger(animation.count)||animation.count<1||!(animation.fps>0))throw new TypeError("Invalid sprite animation definition");
 const n=Math.max(0,Math.floor(Math.max(0,elapsedSeconds)*animation.fps));
 return animation.start+(animation.loop?n%animation.count:Math.min(animation.count-1,n));
}
const CLIPS={
 idle:[{t:0,bodyY:0,head:0,armFront:2,forearm:0,armBack:-3,legFront:0,legBack:0},{t:.5,bodyY:-3,head:-1,armFront:1,forearm:1,armBack:-2,legFront:0,legBack:0},{t:1,bodyY:0,head:0,armFront:2,forearm:0,armBack:-3,legFront:0,legBack:0}],
 walk:[{t:0,bodyY:0,head:0,armFront:-24,forearm:8,armBack:24,legFront:28,legBack:-28},{t:.25,bodyY:-7,head:2,armFront:0,forearm:3,armBack:0,legFront:0,legBack:0},{t:.5,bodyY:0,head:0,armFront:24,forearm:8,armBack:-24,legFront:-28,legBack:28},{t:.75,bodyY:-7,head:2,armFront:0,forearm:3,armBack:0,legFront:0,legBack:0},{t:1,bodyY:0,head:0,armFront:-24,forearm:8,armBack:24,legFront:28,legBack:-28}],
 hammer:[
  {t:0,bodyY:0,head:0,armFront:-30,forearm:20,armBack:8,legFront:0,legBack:0},
  {t:.12,bodyY:-4,head:-3,armFront:-30,forearm:20,armBack:10,legFront:-2,legBack:1},
  {t:.22,bodyY:-6,head:-5,armFront:-30,forearm:20,armBack:12,legFront:-3,legBack:2},
  {t:.30,ease:"in",bodyY:3,head:3,armFront:8,forearm:24,armBack:-5,legFront:2,legBack:-1},
  {t:.32,ease:"out",bodyY:7,head:6,armFront:36,forearm:48,armBack:-8,legFront:4,legBack:-3},
  {t:.345,bodyY:7,head:6,armFront:36,forearm:48,armBack:-8,legFront:4,legBack:-3},
  {t:.385,ease:"out",bodyY:2,head:1,armFront:-20,forearm:12,armBack:2,legFront:1,legBack:0},
  {t:.44,bodyY:0,head:0,armFront:-30,forearm:20,armBack:8,legFront:0,legBack:0},
  {t:.52,bodyY:-4,head:-3,armFront:-30,forearm:20,armBack:10,legFront:-2,legBack:1},
  {t:.60,bodyY:-6,head:-5,armFront:-30,forearm:20,armBack:12,legFront:-3,legBack:2},
  {t:.62,ease:"in",bodyY:7,head:6,armFront:36,forearm:48,armBack:-8,legFront:4,legBack:-3},
  {t:.645,bodyY:7,head:6,armFront:36,forearm:48,armBack:-8,legFront:4,legBack:-3},
  {t:.685,ease:"out",bodyY:2,head:1,armFront:-20,forearm:12,armBack:2,legFront:1,legBack:0},
  {t:.76,bodyY:0,head:0,armFront:-30,forearm:20,armBack:8,legFront:0,legBack:0},
  {t:.88,bodyY:-2,head:-1,armFront:-25,forearm:15,armBack:7,legFront:0,legBack:0},
  {t:1,bodyY:0,head:0,armFront:-30,forearm:20,armBack:8,legFront:0,legBack:0}
 ],
 react:[{t:0,bodyY:0,head:0,armFront:0,forearm:0,armBack:0,legFront:0,legBack:0},{t:.22,bodyY:-10,head:-18,armFront:-55,forearm:-24,armBack:35,legFront:-5,legBack:5},{t:.55,bodyY:-7,head:-10,armFront:-42,forearm:-15,armBack:25,legFront:-3,legBack:3},{t:1,bodyY:0,head:0,armFront:0,forearm:0,armBack:0,legFront:0,legBack:0}]
};
const CHANNELS=["bodyY","torsoLean","head","armFront","forearm","armBack","legFront","legBack","kneeFront","kneeBack"];
export function sampleTrack(keyframes,progress){
 if(!Array.isArray(keyframes)||!keyframes.length)return 0;
 const p=Math.max(0,Math.min(1,progress));
 if(p<=keyframes[0].t)return keyframes[0].value??0;
 for(let i=1;i<keyframes.length;i++)if(p<=keyframes[i].t){
  const a=keyframes[i-1],b=keyframes[i],span=b.t-a.t,u=span>0?(p-a.t)/span:1;
  const eased=u*u*(3-2*u);
  return (a.value??0)+((b.value??0)-(a.value??0))*eased;
 }
 return keyframes[keyframes.length-1].value??0;
}
export function interpolateKeyframes(keyframes,progress){
 if(!Array.isArray(keyframes)||!keyframes.length)return{};
 const p=Math.max(0,Math.min(1,progress));
 let a=keyframes[0],b=keyframes[keyframes.length-1];
 for(let i=1;i<keyframes.length;i++)if(p<=keyframes[i].t){a=keyframes[i-1];b=keyframes[i];break;}
 const span=b.t-a.t,u=span>0?(p-a.t)/span:1,linear=Math.max(0,Math.min(1,u)),e=b.ease==="in"?linear*linear:b.ease==="out"?1-(1-linear)*(1-linear):linear*linear*(3-2*linear),out={};
 for(const key of CHANNELS){const av=a[key]??0,bv=b[key]??av;out[key]=av+(bv-av)*e;}
 return out;
}
function clipPose(action,progress){
 const frames=CLIPS[action]??CLIPS.idle;
 if(action==="idle"||action==="walk")progress=progress%1;
 return interpolateKeyframes(frames,progress);
}
export function composePose(actor){
 const current=clipPose(actor.action,actor.actionProgress??0);
 if(!actor.previousAction||actor.transitionProgress>=1)return current;
 const previous=clipPose(actor.previousAction,1),rawBlend=Math.max(0,Math.min(1,actor.transitionProgress)),blend=rawBlend*rawBlend,out={};
 for(const key of CHANNELS)out[key]=(previous[key]??0)+((current[key]??0)-(previous[key]??0))*blend;
 return out;
}
export function actorPose(actor,time=0,orientation={}){
 const pose=composePose(actor);
 const facingAngle=actor.facingAngle??0;
 if(actor.action==="walk"){
  const phase=actor.walkPhase??0,legLength=actor.walkLegLength;
  if(!(legLength>0))throw new Error("Walking pose requires manifest-derived leg length");
  const stride=actor.walkStride,stepLength=stride/2;
  if(!(stride>0))throw new Error("Walking pose requires manifest-derived stride length");
  let supportAngle=0,swingAngle=0;
  if(phase<.5){
   const progress=phase*stride;
   supportAngle=Math.asin(Math.min(.95,progress/legLength));
   swingAngle=-Math.sin(phase*Math.PI)*Math.atan2(stepLength,legLength);
   pose.legFront=supportAngle*180/Math.PI;pose.legBack=swingAngle*180/Math.PI;
  }else{
   const progress=(phase-.5)*stride,localFoot=Math.max(0,stepLength-progress);
   supportAngle=Math.asin(Math.min(.95,localFoot/legLength));
   swingAngle=Math.sin((phase-.5)*Math.PI*2)*Math.atan2(stepLength,legLength);
   pose.legBack=-supportAngle*180/Math.PI;pose.legFront=swingAngle*180/Math.PI;
  }
  pose.bodyY=-legLength*(1-Math.cos(supportAngle));pose.torsoLean=-Math.atan2(stepLength*.05,legLength)*180/Math.PI;
  const armLength=actor.walkArmLength;
  if(!(armLength>0))throw new Error("Walking pose requires manifest-derived arm length");
  const armSwing=Math.atan2(armLength*.22,legLength)*180/Math.PI;
  pose.armFront=Math.cos(phase*Math.PI*2)*armSwing;pose.armBack=-pose.armFront;pose.forearm=-armSwing*.4;
 }
 const direction=facingAngle<0?-1:1,angle=Math.min(90,Math.abs(facingAngle)),threeQuarter=orientation.threeQuarterScale??.72,profile=orientation.profileScale??.42,profileScale=angle<=45?1+(threeQuarter-1)*(angle/45):threeQuarter+(profile-threeQuarter)*((angle-45)/45);
 return {...pose,arm:pose.armFront*Math.PI/180,tool:actor.action==="hammer",facingAngle,facingScaleX:direction*profileScale,time};
}
export function validateRuntime(story){
 const errors=[];
 if(!story||story.schemaVersion!=="1.2")errors.push("نسخه story.json پشتیبانی نمی‌شود.");
 if(!story?.project||!(story.project.duration>0))errors.push("مدت پروژه معتبر نیست.");
 if(!Array.isArray(story?.scenes)||!story.scenes.length)errors.push("هیچ صحنه‌ای تعریف نشده است.");
 if(!story?.assets||!Array.isArray(story.assets.characters)||!Array.isArray(story.assets.backgrounds))errors.push("فهرست دارایی‌های پروژه معتبر نیست.");
 if(!story?.project||!(story.project.duration>0)||!Array.isArray(story?.scenes))return errors;
 const characterIds=new Set((story.assets?.characters??[]).map(x=>x.id)),backgroundIds=new Set((story.assets?.backgrounds??[]).map(x=>x.id));
 for(const background of story.assets?.backgrounds??[])if(!background.ground||!Number.isFinite(background.ground.y)||!Number.isFinite(background.ground.depth)||background.ground.y<0||background.ground.y>story.project.height)errors.push(`پس‌زمینه ${background.id}: سطح ایستادن معتبر نیست.`);
 for(const scene of story.scenes){
  if(!(scene.start<scene.end)||scene.end>story.project.duration)errors.push(`بازه صحنه ${scene.id} نامعتبر است.`);
  if(!Array.isArray(scene.shots))errors.push(`نماهای صحنه ${scene.id} معتبر نیستند.`);
  if(!backgroundIds.has(scene.background))errors.push(`پس‌زمینه ${scene.background} تعریف نشده است.`);
  const background=story.assets.backgrounds.find(item=>item.id===scene.background);
  const targetIds=new Set((scene.targets??[]).map(target=>target.id));
  for(const shot of scene.shots??[])for(const actor of shot.actors??[]){
   if(!characterIds.has(actor.character))errors.push(`شخصیت ${actor.character} تعریف نشده است.`);
   if(background?.ground&&Math.abs(actor.y-background.ground.y)>0.5)errors.push(`داستان «${story.project.title}»، صحنه «${scene.id}»، زمان ${shot.start.toFixed(3)}s: پای شخصیت «${actor.character}» روی سطح ایستادن پس‌زمینه «${background.id}» نیست.`);
   for(const action of actor.actions??[])if(action.target&&!targetIds.has(action.target))errors.push(`داستان «${story.project.title}»، صحنه «${scene.id}»، زمان ${action.start.toFixed(3)}s: هدف «${action.target}» تعریف نشده است.`);
  }
 }
 return errors;
}

export function solveTwoBoneIK(hip,kneeRest,ankleRest,target,bendDirection=1){
 const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y),l1=distance(hip,kneeRest),l2=distance(kneeRest,ankleRest);
 if(!(l1>0&&l2>0))throw new TypeError("IK limb segments must have positive lengths");
 const dx=target.x-hip.x,dy=target.y-hip.y,raw=Math.hypot(dx,dy),minReach=Math.abs(l1-l2)+1e-6,maxReach=l1+l2-1e-6,d=Math.max(minReach,Math.min(maxReach,raw));
 const phi=Math.atan2(dy,dx),cosA=Math.max(-1,Math.min(1,(l1*l1+d*d-l2*l2)/(2*l1*d))),theta1=phi+(bendDirection>=0?1:-1)*Math.acos(cosA);
 const knee={x:hip.x+l1*Math.cos(theta1),y:hip.y+l1*Math.sin(theta1)},theta2=Math.atan2(target.y-knee.y,target.x-knee.x);
 const base1=Math.atan2(kneeRest.y-hip.y,kneeRest.x-hip.x),base2=Math.atan2(ankleRest.y-kneeRest.y,ankleRest.x-kneeRest.x);
 const wrapRadians=value=>Math.atan2(Math.sin(value),Math.cos(value));
 const hipRotation=wrapRadians(theta1-base1)*180/Math.PI,kneeRotation=wrapRadians(theta2-base2)*180/Math.PI-hipRotation;
 return {hipRotation,kneeRotation,knee,target:{x:hip.x+d*Math.cos(phi),y:hip.y+d*Math.sin(phi)},requestedReach:raw,reachable:raw>=minReach-1e-6&&raw<=maxReach+1e-6};
}
export function walkFootTargets(actor,legs,stepRatio,pelvisLift=0){
 const phase=((actor.walkPhase??0)%1+1)%1;
 const legLength=actor.walkLegLength??Math.max(
  Math.hypot(legs.near.knee.x-legs.near.hip.x,legs.near.knee.y-legs.near.hip.y)+Math.hypot(legs.near.ankle.x-legs.near.knee.x,legs.near.ankle.y-legs.near.knee.y),
  Math.hypot(legs.far.knee.x-legs.far.hip.x,legs.far.knee.y-legs.far.hip.y)+Math.hypot(legs.far.ankle.x-legs.far.knee.x,legs.far.ankle.y-legs.far.knee.y)
 );
 if(!(stepRatio>0&&stepRatio<1))throw new TypeError("Character step ratio must be between zero and one");
 const step=legLength*stepRatio,stride=step*2,centerX=(legs.near.hip.x+legs.far.hip.x)/2;
 if(!(actor.walkFootLiftRatio>0))throw new TypeError("Character foot-lift ratio is missing");
 const liftHeight=legLength*actor.walkFootLiftRatio;
 const nearStance=phase<.5,stanceProgress=nearStance?phase*2:(phase-.5)*2,swingProgress=stanceProgress;
 const stanceTargetX=centerX+step/2-stanceProgress*step;
 const swingTargetX=centerX+swingOffset(swingProgress,step);
 const swingY=-liftHeight*swingHeight(swingProgress);
 const nearFoot=legs.near.foot?footContactPose(swingProgress,legs.near.foot,nearStance):{pitchDegrees:0,contact:null,ankleY:0};
 const farFoot=legs.far.foot?footContactPose(swingProgress,legs.far.foot,!nearStance):{pitchDegrees:0,contact:null,ankleY:0};
 const nearTarget=nearStance?{x:stanceTargetX,y:legs.near.ankle.y+nearFoot.ankleY}:{x:swingTargetX,y:legs.near.ankle.y+swingY};
 const farTarget=nearStance?{x:swingTargetX,y:legs.far.ankle.y+swingY}:{x:stanceTargetX,y:legs.far.ankle.y+farFoot.ankleY};
 const phaseName=phase<.125?"heel-contact":phase<.375?"weight-acceptance":phase<.625?"pass-through":"toe-off";
 const anklePitch={near:nearFoot.pitchDegrees,far:farFoot.pitchDegrees};
 const reachBounds=(geometry,target)=>{
  const dx=target.x-geometry.hip.x,dy=target.y-geometry.hip.y;
  const upperLength=Math.hypot(geometry.knee.x-geometry.hip.x,geometry.knee.y-geometry.hip.y);
  const lowerLength=Math.hypot(geometry.ankle.x-geometry.knee.x,geometry.ankle.y-geometry.knee.y);
  const maxReach=upperLength+lowerLength-Math.max(1e-6,(upperLength+lowerLength)*1e-4);
  if(Math.abs(dx)>=maxReach)throw new Error("Walk foot target exceeds two-bone horizontal reach");
  const verticalReach=Math.sqrt(maxReach*maxReach-dx*dx);
  return {minRootY:dy-verticalReach,maxRootY:dy+verticalReach};
 };
 const nearBounds=reachBounds(legs.near,nearTarget),farBounds=reachBounds(legs.far,farTarget);
 const minRootY=Math.max(nearBounds.minRootY,farBounds.minRootY),maxRootY=Math.min(nearBounds.maxRootY,farBounds.maxRootY);
 if(minRootY>maxRootY)throw new Error("Walk feet have no shared reachable pelvis height");
 const stanceLeg=nearStance?legs.near:legs.far,stanceTarget=nearStance?nearTarget:farTarget,reachX=stanceTarget.x-stanceLeg.hip.x;
 const straight=legLength*.985,stanceDrop=stanceTarget.y-stanceLeg.hip.y-Math.sqrt(Math.max(0,straight*straight-reachX*reachX));
 const bodyDrop=Math.max(minRootY,stanceDrop);
 if(bodyDrop>maxRootY)throw new Error("Walk pelvis height cannot keep both feet within IK reach");
 nearTarget.y-=bodyDrop;farTarget.y-=bodyDrop;
 return {near:nearTarget,far:farTarget,stance:nearStance?"near":"far",bodyDrop,stepLength:step,strideLength:stride,phaseName,anklePitch,footContact:{near:nearFoot.contact,far:farFoot.contact}};
}
