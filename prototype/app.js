import {resolveFrame,actorPose,spriteFrame,validateRuntime,solveTwoBoneIK,walkFootTargets} from "./engine.js";
import {measureFootContact} from "./locomotion.js";
const $=id=>document.getElementById(id),svg=$("stage"),seek=$("seek"),clock=$("clock"),subtitle=$("subtitle"),status=$("status"),title=$("project-title");
let story,current=0,playing=false,raf=0,last=0;
const characters=new Map(),backgrounds=new Map();
function assetUrl(path,basePath="./story.json"){return new URL(path,new URL(basePath,location.href)).href;}
async function readJson(url,label){const r=await fetch(url);if(!r.ok)throw new Error(`${label}: خطای دریافت ${r.status}`);return r.json();}
function safeSvgMarkup(source,label){
 const doc=new DOMParser().parseFromString(source,"image/svg+xml"),root=doc.documentElement;
 if(root.localName!=="svg"||doc.querySelector("parsererror"))throw new Error(`${label}: فایل SVG معتبر نیست.`);
 for(const n of [...root.querySelectorAll("script,style,foreignObject,iframe,object,embed,audio,video")])n.remove();
 for(const n of [root,...root.querySelectorAll("*")])for(const a of [...n.attributes]){
  const name=a.name.toLowerCase(),value=a.value.trim();
  if(name.startsWith("on"))n.removeAttribute(a.name);
  if((name==="href"||name.endsWith(":href"))&&value&&!value.startsWith("#")&&!value.startsWith("data:image/"))n.removeAttribute(a.name);
  if(name==="style"&&/url\s*\(/i.test(value))n.removeAttribute(a.name);
 }
 return{viewBox:root.getAttribute("viewBox")||"0 0 1080 1920",markup:root.innerHTML};
}
async function loadSvg(path,label,base){const r=await fetch(assetUrl(path,base));if(!r.ok)throw new Error(`${label}: دریافت فایل ناموفق بود (${r.status})`);return safeSvgMarkup(await r.text(),label);}
async function loadAssets(baseUrl){
 characters.clear();backgrounds.clear();
 for(const item of story.assets.characters){
  const m=await readJson(assetUrl(item.manifest),`شخصیت ${item.id}`);
  if(m.format!=="nameh-character-1"||!m.type)throw new Error(`مانیفست شخصیت ${item.id} پشتیبانی نمی‌شود.`);
  if(m.type==="vector-svg"){if(!m.src||!m.viewBox)throw new Error(`تعریف SVG شخصیت ${item.id} ناقص است.`);m.vector=await loadSvg(m.src,`شخصیت ${item.id}`,item.manifest);}
  else if(m.type==="sprite-sheet"){const s=m.spriteSheet;if(!s?.src||!(s.frameWidth>0)||!(s.frameHeight>0)||!(s.columns>0)||!(s.rows>0))throw new Error(`تعریف شیت حرکتی ${item.id} ناقص است.`);m.spriteUrl=assetUrl(s.src,item.manifest);const check=await fetch(m.spriteUrl,{method:"HEAD"});if(!check.ok)throw new Error(`فایل شیت حرکتی ${item.id} پیدا نشد.`);}
  else throw new Error(`نوع دارایی شخصیت ${item.id} ناشناخته است.`);
  if(m.views?.profile?.src){m.profileVector=await loadSvg(m.views.profile.src,`نمای نیم‌رخ شخصیت ${item.id}`,item.manifest);}
  characters.set(item.id,m);
 }
 for(const item of story.assets.backgrounds)backgrounds.set(item.id,await loadSvg(item.src,`پس‌زمینه ${item.id}`,baseUrl));
}
function spriteMarkup(m,action,elapsed){
 const s=m.spriteSheet,a=m.animations?.[action]??m.animations?.idle;if(!a)throw new Error(`حرکت ${action} در شیت تعریف نشده است.`);
 const index=spriteFrame(a,elapsed),total=s.columns*s.rows;if(index>=total)throw new Error("شماره فریم شیت حرکتی خارج از محدوده است.");
 const col=index%s.columns,row=Math.floor(index/s.columns),width=s.columns*s.frameWidth,height=s.rows*s.frameHeight;
 return `<svg x="0" y="0" width="${m.width}" height="${m.height}" viewBox="${col*s.frameWidth} ${row*s.frameHeight} ${s.frameWidth} ${s.frameHeight}" preserveAspectRatio="none"><image href="${m.spriteUrl}" width="${width}" height="${height}"/></svg>`;
}
function constrainActorTravel(actor,manifest,camera){
 // Gait geometry is character data, never compressed to hide a framing error.
 // Keep this compatibility hook as a no-op; preflight must reject out-of-frame motion.
 return actor;
}
function actorMarkup(actor,index,camera={x:0,y:0,scale:1}){
 const m=characters.get(actor.character);if(!m)throw new Error(`دارایی شخصیت ${actor.character} بارگذاری نشده است.`);
 actor=constrainActorTravel(actor,m,camera);
 const width=m.width||360,height=m.height||420,pose=actorPose(actor,0,m.orientation);
 const useProfile=Boolean(m.views?.profile&&m.profileVector&&Math.abs(pose.facingAngle)>=80);
 const vector=useProfile?m.profileVector:m.vector;
 const profileLocomotion=useProfile&&actor.action==="walk"?walkFootTargets(actor,m.views.profile.locomotion.legs,actor.walkStepRatio??m.views.profile.locomotion.stepRatio??.7,actor.walkPelvisLiftRatio??m.views.profile.locomotion.pelvisLiftRatio??0):null;
 if(profileLocomotion)pose.bodyY=profileLocomotion.bodyDrop;
 const content=m.type==="vector-svg"?`<svg x="${-width/2}" y="${-height/2}" width="${width}" height="${height}" viewBox="${useProfile?(m.views.profile.viewBox||m.viewBox):m.viewBox}">${useProfile?vector.markup:m.vector.markup}</svg>`:`<g transform="translate(${-width/2} ${-height/2})">${spriteMarkup(m,actor.action,actor.actionElapsed)}</g>`;
 const groundAnchor=camera.y+960+(actor.y-960)/camera.scale,viewGroundAnchor=useProfile?(m.views.profile.groundAnchorY??m.groundAnchorY):m.groundAnchorY;
 return `<g data-actor="${index}" transform="translate(${actor.x+actor.travelX*actor.scale} ${groundAnchor-(viewGroundAnchor-height/2)*actor.scale+pose.bodyY*actor.scale}) scale(${actor.scale})">${content}</g>`;
}
function setJoint(actorNode,name,angle,definition){
 const svgName=name.replace(/[A-Z]/g,letter=>`-${letter.toLowerCase()}`);
 const node=actorNode.querySelector(`[data-rig="${svgName}"]`);if(!node)return;
 const [x,y]=definition.pivot,clamped=Math.max(definition.min??-180,Math.min(definition.max??180,angle));
 node.setAttribute("transform",`rotate(${clamped} ${x} ${y})`);
}
const handClearanceOffsets=[0,-15,15,-30,30,-45,45,-60,60,-90,90,-120,120,180,-180];
const handClearancePairs=handClearanceOffsets.flatMap(armOffset=>handClearanceOffsets.map(foreOffset=>({armOffset,foreOffset,cost:armOffset*armOffset+foreOffset*foreOffset}))).sort((a,b)=>a.cost-b.cost);
function keepHandClearOfFace(node,manifest,pose){
 const head=node.querySelector('[data-rig="head"]'),hand=node.querySelector('[data-rig="forearm"]');
 if(!head||!hand)return;
 const overlaps=()=>intersects(rectInStage(head),rectInStage(hand));
 if(!overlaps())return;
 const armBase=pose.armFront??0,foreBase=pose.forearm??0,limits=manifest.rig;
 for(const candidate of handClearancePairs){
  setJoint(node,"armFront",armBase+candidate.armOffset,limits.armFront);
  setJoint(node,"forearm",foreBase+candidate.foreOffset,limits.forearm);
  if(!overlaps())return;
 }
 setJoint(node,"armFront",armBase,limits.armFront);setJoint(node,"forearm",foreBase,limits.forearm);
}
function applyProfileIK(node,actor,manifest,pose){
 const locomotion=manifest.views?.profile?.locomotion;
 if(!locomotion?.legs||actor.action!=="walk")return;
 const legs=locomotion.legs,targets=walkFootTargets(actor,legs,actor.walkStepRatio??locomotion.stepRatio??.7,actor.walkPelvisLiftRatio??locomotion.pelvisLiftRatio??0);
 pose.bodyY=targets.bodyDrop;
 for(const side of ["near","far"]){
  const leg=legs[side],target=targets[side],solution=solveTwoBoneIK(leg.hip,leg.knee,leg.ankle,target,leg.bendDirection??-1);
  const thigh="profile-thigh-"+side,shin="profile-shin-"+side,ankle="profile-ankle-"+side;
  setJoint(node,thigh,solution.hipRotation,locomotion.joints[side].thigh);
  setJoint(node,shin,solution.kneeRotation,locomotion.joints[side].shin);
  setJoint(node,ankle,-(solution.hipRotation+solution.kneeRotation)+(targets.anklePitch?.[side]??0),locomotion.joints[side].ankle);
  if(!node.querySelector('[data-rig="'+ankle+'"]'))throw new Error("Missing ankle pivot "+ankle);
  if(!solution.reachable)throw new Error("IK target outside reach for "+side+" leg");
 }
}
function cameraForFrame(frame){
 const camera=frame.shot?.camera??{x:0,y:0,scale:1},follow= camera.follow;
 if(!follow)return camera;
 const actor=frame.actors.find(item=>item.character===follow);
 if(!actor)throw new Error(`Camera follow target ${follow} is not present in the active shot`);
 const scale=camera.scale??1,worldX=actor.x+(actor.travelX??0)*actor.scale;
 return {...camera,x:(worldX-540)*scale+540-(camera.anchorX??540)};
}
function draw(frame){
 const camera=cameraForFrame(frame),bg=frame.scene?backgrounds.get(frame.scene.background):null;
 const background=bg?`<svg x="0" y="0" width="1080" height="1920" viewBox="${bg.viewBox}" preserveAspectRatio="xMidY slice">${bg.markup}</svg>`:`<rect width="1080" height="1920" fill="#dce8e7"/>`;
 const ground=frame.scene?story.assets.backgrounds.find(item=>item.id===frame.scene.background)?.ground:null;
 const floor=ground?`<path data-ground-surface="true" d="M0 ${ground.y} L1080 ${ground.y} L1080 ${Math.min(1920,ground.y+(ground.depth??470))} L0 ${Math.min(1920,ground.y+(ground.depth??470))} Z" fill="${ground.color??"#9b8068"}" opacity="${ground.opacity??0.72}"/><path d="M0 ${ground.y} H1080" stroke="${ground.edgeColor??"#5f5146"}" stroke-width="8"/>`:"";
 const targets=(frame.scene?.targets??[]).map(target=>`<g data-target="${target.id}"><rect x="${target.x}" y="${target.y}" width="${target.width}" height="${target.height}" rx="${target.radius??5}" fill="${target.color??"#e0b04b"}" stroke="${target.stroke??"#493a2b"}" stroke-width="${target.strokeWidth??8}"/><path d="M${target.x+target.width/2} ${target.y+target.height*.2}V${target.y+target.height*.8} M${target.x+target.width*.2} ${target.y+target.height/2}H${target.x+target.width*.8}" stroke="${target.markColor??"#493a2b"}" stroke-width="4"/></g>`).join("");
 svg.innerHTML=`<rect width="1080" height="1920" fill="#dce8e7"/>${background}${floor}<g transform="translate(${-camera.x} ${-camera.y}) translate(540 960) scale(${camera.scale}) translate(-540 -960)">${targets}${frame.actors.map((actor,index)=>actorMarkup(actor,index,camera)).join("")}</g>`;
 frame.actors.forEach((actor,index)=>{
  const m=characters.get(actor.character);if(m?.type!=="vector-svg"||!m.rig)return;
  actor=constrainActorTravel(actor,m,camera);
  const node=svg.querySelector(`[data-actor="${index}"]`),pose=actorPose(actor,frame.time,m.orientation);
  const profile=Boolean(m.views?.profile&&m.profileVector&&Math.abs(pose.facingAngle)>=80);
  if(profile){
   const rig=m.views.profile.rig||{};
   for(const [joint,channel] of Object.entries(rig))setJoint(node,joint,pose[channel.pose]??0,channel);
   applyProfileIK(node,actor,m,pose);
  }else{
   if(node.querySelector('[data-rig="torso"]'))setJoint(node,"torso",0,m.rig.torso);
   for(const joint of ["head","armFront","forearm","armBack","legFront","legBack"])if(m.rig[joint])setJoint(node,joint,pose[joint]??0,m.rig[joint]);
   if(m.rig.head&&m.rig.armFront&&m.rig.forearm)keepHandClearOfFace(node,m,pose);
  }
 });
 subtitle.textContent=frame.subtitle?.text??"";subtitle.hidden=!frame.subtitle;
}
function render(time){current=Math.max(0,Math.min(time,story.project.duration));draw(resolveFrame(story,current,characters));seek.value=String(current);clock.textContent=current.toFixed(2)+" / "+story.project.duration.toFixed(2)+" ثانیه";}
function rectInStage(element){
 const r=element.getBoundingClientRect(),s=svg.getBoundingClientRect(),sx=1080/s.width,sy=1920/s.height;
 return{x:(r.left-s.left)*sx,y:(r.top-s.top)*sy,width:r.width*sx,height:r.height*sy};
}
function intersects(a,b){return a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y;}
function withinStage(r){return r.x>=-1&&r.y>=-1&&r.x+r.width<=1081&&r.y+r.height<=1921;}
function preflightError(scene,time,message){return "داستان «"+story.project.title+"»، صحنه «"+(scene?.id??"نامشخص")+"»، زمان "+time.toFixed(3)+"s: "+message;}
function preflightAllFrames(){
 const fps=story.project.fps,total=Math.ceil(story.project.duration*fps),targetHits=new Set(),targetMisses=new Map(),requiredTargets=[],footSamples=new Map();
 for(const scene of story.scenes)for(const shot of scene.shots)for(const actor of shot.actors)for(const action of actor.actions)if(action.target)requiredTargets.push({scene:scene.id,shot:shot.id,character:actor.character,start:action.start,target:action.target});
 for(let i=0;i<total;i++){
  const time=i/fps,frame=resolveFrame(story,time,characters),scene=frame.scene;
  draw(frame);
  if(!scene)continue;
  const background=story.assets.backgrounds.find(item=>item.id===scene.background);
  if(background?.ground&&!svg.querySelector("[data-ground-surface]"))throw new Error(preflightError(scene,time,"سطح ایستادن پس‌زمینه رسم نشده است."));
  for(let index=0;index<frame.actors.length;index++){
   const actor=frame.actors[index],node=svg.querySelector('[data-actor="'+index+'"]');
   if(!node)throw new Error(preflightError(scene,time,"شخصیت «"+actor.character+"» در DOM رندر نشد."));
   const tools=node.querySelectorAll('[data-role="tool"],[data-rig$="tool"]');
   for(const tool of tools)if(!withinStage(rectInStage(tool)))throw new Error(preflightError(scene,time,"ابزار شخصیت «"+actor.character+"» از کادر خارج شده است."));
   if(actor.target){
    const target=svg.querySelector('[data-target="'+actor.target+'"]'),tool=node.querySelector("[data-contact-point]")??node.querySelector('[data-role="tool"],[data-rig$="tool"]');
    if(!target)throw new Error(preflightError(scene,time,"هدف تعریف‌شده «"+actor.target+"» پیدا نشد."));
    if(!tool)throw new Error(preflightError(scene,time,"ابزار برخورد با هدف برای شخصیت «"+actor.character+"» تعریف نشده است."));
    const key=[scene.id,frame.shot.id,actor.character,actor.actionStart,actor.target].join("|"),toolRect=rectInStage(tool),targetRect=rectInStage(target);
    if(intersects(toolRect,targetRect))targetHits.add(key);
    else{
     const dx=Math.max(targetRect.x-toolRect.x-toolRect.width,toolRect.x-targetRect.x-targetRect.width,0);
     const dy=Math.max(targetRect.y-toolRect.y-toolRect.height,toolRect.y-targetRect.y-targetRect.height,0);
     const gap=Math.hypot(dx,dy),previous=targetMisses.get(key);
     if(!previous||gap<previous.gap)targetMisses.set(key,{gap,tool:{x:toolRect.x,y:toolRect.y,width:toolRect.width,height:toolRect.height},target:{x:targetRect.x,y:targetRect.y,width:targetRect.width,height:targetRect.height}});
    }
   }
   const actorBounds=rectInStage(node);
   if(!withinStage(actorBounds))throw new Error(preflightError(scene,time,"شخصیت «"+actor.character+"» از کادر خارج شده است؛ محدوده="+JSON.stringify(Object.fromEntries(Object.entries(actorBounds).map(([key,value])=>[key,Number(value.toFixed(2))])))+"، موقعیت="+JSON.stringify({x:actor.x,travelX:Number((actor.travelX??0).toFixed(2)),scale:actor.scale,camera:cameraForFrame(frame)})));
   if(Number.isFinite(background?.ground?.y)&&Math.abs(actor.y-background.ground.y)>0.5)throw new Error(preflightError(scene,time,"پای شخصیت «"+actor.character+"» روی سطح ایستادن پس‌زمینه «"+background.id+"» نیست."));
   const manifest=characters.get(actor.character),profileWalk=actor.action==="walk"&&manifest?.views?.profile&&Math.abs(actor.facingAngle??0)>=80;
   if(profileWalk){
    const groundY=background?.ground?.y;
    for(const shoeSide of ["near","far"]){
     const shoe=node.querySelector('[data-rig="profile-shoe-'+shoeSide+'"]');
     if(!shoe)throw new Error(preflightError(scene,time,"کفش پای "+shoeSide+" برای آزمون تماس زمین پیدا نشد."));
     const contact=shoe.querySelector("[data-foot-contact]")??shoe,shoeRect=rectInStage(contact),shoeBounds=rectInStage(shoe),shoeBottom=shoeBounds.y+shoeBounds.height;
     if(Number.isFinite(groundY)&&shoeBottom>groundY+0.5)throw new Error(preflightError(scene,time,"کفش پای "+shoeSide+" به اندازه "+(shoeBottom-groundY).toFixed(2)+"px زیر groundY نفوذ کرده است."));
     if(Number.isFinite(groundY)){
      const key=[scene.id,frame.shot.id,actor.character,actor.actionStart,shoeSide].join("|");
      let record=footSamples.get(key);
      if(!record){record={scene:scene.id,groundY,samples:[]};footSamples.set(key,record);}
      record.samples.push({time,x:shoeRect.x+shoeRect.width/2,y:shoeBottom});
     }
    }
   }
   const head=node.querySelector('[data-rig="head"]'),hand=node.querySelector('[data-rig="forearm"]');
   if(head&&hand&&intersects(rectInStage(head),rectInStage(hand)))throw new Error(preflightError(scene,time,"دست شخصیت «"+actor.character+"» از محدوده صورت عبور کرده است."));
  }
  if(!subtitle.hidden){
   const subtitleRect=rectInStage(subtitle);
   for(const textNode of svg.querySelectorAll("text,[data-scene-text]"))if(intersects(subtitleRect,rectInStage(textNode)))throw new Error(preflightError(scene,time,"متن صحنه با زیرنویس همپوشانی دارد."));
  }
 }
 for(const record of footSamples.values()){
  const contact=measureFootContact(record.samples,{groundY:record.groundY,tolerance:0.5});
  if(contact.maxSlide>1.0)throw new Error(preflightError({id:record.scene},record.samples[0].time,"لغزش تجمعی کف پا در فاز تماس "+contact.maxSlide.toFixed(2)+"px است؛ حد مجاز 1px است."));
 }
 for(const required of requiredTargets){
  const key=[required.scene,required.shot,required.character,required.start,required.target].join("|");
  if(!targetHits.has(key)){
   const miss=targetMisses.get(key);
   throw new Error(preflightError({id:required.scene},required.start,"ابزار شخصیت «"+required.character+"» به هدف «"+required.target+"» برخورد نکرد؛ کمترین فاصله "+(miss?.gap?.toFixed(1)??"نامشخص")+"px، ابزار="+JSON.stringify(miss?.tool??null)+"، هدف="+JSON.stringify(miss?.target??null)));
  }
 }
 render(0);
}
function tick(now){if(!playing)return;if(!last)last=now;const delta=Math.min((now-last)/1000,.1);last=now;const next=current+delta;if(next>=story.project.duration){setPlaying(false);render(story.project.duration);return;}render(next);raf=requestAnimationFrame(tick);}
function setPlaying(value){playing=value;$("play").textContent=playing?"مکث":"پخش";last=0;if(playing)raf=requestAnimationFrame(tick);else cancelAnimationFrame(raf);}
async function start(){
 try{
  const requestedStory=new URLSearchParams(location.search).get("story");
  const storyUrl=requestedStory?new URL(requestedStory,location.origin).href:"./story.json";
  story=await readJson(storyUrl,"پروژه");const errors=validateRuntime(story);if(errors.length)throw new Error(errors.join("\n"));
  await loadAssets(storyUrl);title.textContent=story.project.title;seek.max=String(story.project.duration);render(0);preflightAllFrames();
  status.textContent=`آماده اجرا · ${characters.size} شخصیت · ${backgrounds.size} پس‌زمینه · ریگ چندبخشی`;
  $("play").addEventListener("click",()=>setPlaying(!playing));$("restart").addEventListener("click",()=>{setPlaying(false);render(0);});
  seek.addEventListener("input",()=>{setPlaying(false);render(Number(seek.value));});
  $("step").addEventListener("click",()=>{setPlaying(false);render(Math.min(current+1/story.project.fps,story.project.duration));});
  // Deterministic frame access for offline/CI MP4 rendering.
  window.__NAMEH_FILM_RENDER__=Object.freeze({duration:story.project.duration,fps:story.project.fps,preflight(){preflightAllFrames();return true;},renderAt(time){setPlaying(false);render(time);}});
 }catch(error){status.textContent=error.message;status.classList.add("error");console.error(error);}
}
start();
