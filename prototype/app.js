import {resolveFrame,actorPose,spriteFrame,validateRuntime} from "./engine.js";
const $=id=>document.getElementById(id);
const svg=$("stage"),seek=$("seek"),clock=$("clock"),subtitle=$("subtitle"),status=$("status"),title=$("project-title");
let story,current=0,playing=false,raf=0,last=0;
const characters=new Map(),backgrounds=new Map();
function assetUrl(path,basePath="./story.json"){return new URL(path,new URL(basePath,location.href)).href;}
async function readJson(url,label){const response=await fetch(url);if(!response.ok)throw new Error(`${label}: خطای دریافت ${response.status}`);return response.json();}
function safeSvgMarkup(source,label){
 const doc=new DOMParser().parseFromString(source,"image/svg+xml"),root=doc.documentElement;
 if(root.localName!=="svg"||doc.querySelector("parsererror"))throw new Error(`${label}: فایل SVG معتبر نیست.`);
 for(const node of [...root.querySelectorAll("script,style,foreignObject,iframe,object,embed,audio,video")])node.remove();
 for(const node of [root,...root.querySelectorAll("*")])for(const attr of [...node.attributes]){
  const name=attr.name.toLowerCase(),value=attr.value.trim();
  if(name.startsWith("on"))node.removeAttribute(attr.name);
  if((name==="href"||name.endsWith(":href"))&&value&&!value.startsWith("#")&&!value.startsWith("data:image/"))node.removeAttribute(attr.name);
  if(name==="style"&&/url\s*\(/i.test(value))node.removeAttribute(attr.name);
 }
 return {viewBox:root.getAttribute("viewBox")||"0 0 1080 1920",markup:root.innerHTML};
}
async function loadSvg(path,label,basePath){const response=await fetch(assetUrl(path,basePath));if(!response.ok)throw new Error(`${label}: دریافت فایل ناموفق بود (${response.status})`);return safeSvgMarkup(await response.text(),label);}
async function loadAssets(){
 characters.clear();backgrounds.clear();
 for(const item of story.assets.characters){
  const manifest=await readJson(assetUrl(item.manifest),`شخصیت ${item.id}`);
  if(manifest.format!=="nameh-character-1"||!manifest.type)throw new Error(`مانیفست شخصیت ${item.id} پشتیبانی نمی‌شود.`);
  if(manifest.type==="vector-svg"){
   if(!manifest.src||!manifest.viewBox)throw new Error(`تعریف SVG شخصیت ${item.id} ناقص است.`);
   manifest.vector=await loadSvg(manifest.src,`شخصیت ${item.id}`,item.manifest);
  }else if(manifest.type==="sprite-sheet"){
   const s=manifest.spriteSheet;
   if(!s?.src||!(s.frameWidth>0)||!(s.frameHeight>0)||!(s.columns>0)||!(s.rows>0))throw new Error(`تعریف شیت حرکتی ${item.id} ناقص است.`);
   manifest.spriteUrl=assetUrl(s.src,item.manifest);
   const check=await fetch(manifest.spriteUrl,{method:"HEAD"});
   if(!check.ok)throw new Error(`فایل شیت حرکتی ${item.id} پیدا نشد.`);
  }else throw new Error(`نوع دارایی شخصیت ${item.id} ناشناخته است.`);
  characters.set(item.id,manifest);
 }
 for(const item of story.assets.backgrounds)backgrounds.set(item.id,await loadSvg(item.src,`پس‌زمینه ${item.id}`));
}
function spriteMarkup(manifest,action,elapsed){
 const sheet=manifest.spriteSheet,anim=manifest.animations?.[action]??manifest.animations?.idle;
 if(!anim)throw new Error(`حرکت ${action} در شیت تعریف نشده است.`);
 const index=spriteFrame(anim,elapsed),total=sheet.columns*sheet.rows;
 if(index>=total)throw new Error("شماره فریم شیت حرکتی خارج از محدوده است.");
 const col=index%sheet.columns,row=Math.floor(index/sheet.columns),width=sheet.columns*sheet.frameWidth,height=sheet.rows*sheet.frameHeight;
 return `<svg x="0" y="0" width="${manifest.width}" height="${manifest.height}" viewBox="${col*sheet.frameWidth} ${row*sheet.frameHeight} ${sheet.frameWidth} ${sheet.frameHeight}" preserveAspectRatio="none"><image href="${manifest.spriteUrl}" width="${width}" height="${height}"/></svg>`;
}
function actorMarkup(actor,index,time){
 const manifest=characters.get(actor.character);if(!manifest)throw new Error(`دارایی شخصیت ${actor.character} بارگذاری نشده است.`);
 const pose=actorPose(actor,time),width=manifest.width||360,height=manifest.height||420;
 const content=manifest.type==="vector-svg"?`<svg x="${-width/2}" y="${-height/2}" width="${width}" height="${height}" viewBox="${manifest.viewBox}">${manifest.vector.markup}</svg>`:`<g transform="translate(${-width/2} ${-height/2})">${spriteMarkup(manifest,actor.action,actor.actionElapsed)}</g>`;
 return `<g data-actor="${index}" transform="translate(${actor.x} ${actor.y+pose.bodyY}) scale(${actor.scale})">${content}</g>`;
}
function draw(frame){
 const camera=frame.shot?.camera??{x:0,y:0,scale:1},bg=frame.scene?backgrounds.get(frame.scene.background):null;
 const background=bg?`<svg x="0" y="0" width="1080" height="1920" viewBox="${bg.viewBox}" preserveAspectRatio="xMidYMid slice">${bg.markup}</svg>`:`<rect width="1080" height="1920" fill="#dce8e7"/>`;
 const actors=frame.actors.map((actor,index)=>actorMarkup(actor,index,frame.time)).join("");
 svg.innerHTML=`<rect width="1080" height="1920" fill="#dce8e7"/>${background}<g transform="translate(${-camera.x} ${-camera.y}) translate(540 960) scale(${camera.scale}) translate(-540 -960)">${actors}</g>`;
 frame.actors.forEach((actor,index)=>{
  const manifest=characters.get(actor.character);if(manifest?.type!=="vector-svg"||!manifest.rig?.armFront)return;
  const node=svg.querySelector(`[data-actor="${index}"] [data-rig="arm-front"]`);
  if(node){const [px,py]=manifest.rig.armFront.pivot,angle=actorPose(actor,frame.time).arm*(manifest.rig.armFront.multiplier??57);node.setAttribute("transform",`rotate(${angle} ${px} ${py})`);}
 });
 subtitle.textContent=frame.subtitle?.text??"";subtitle.hidden=!frame.subtitle;
}
function render(time){current=Math.max(0,Math.min(time,story.project.duration));const frame=resolveFrame(story,current);draw(frame);seek.value=String(current);clock.textContent=`${current.toFixed(2)} / ${story.project.duration.toFixed(2)} ثانیه`;}
function tick(now){if(!playing)return;if(!last)last=now;const delta=Math.min((now-last)/1000,.1);last=now;const next=current+delta;if(next>=story.project.duration){setPlaying(false);render(story.project.duration);return;}render(next);raf=requestAnimationFrame(tick);}
function setPlaying(value){playing=value;$("play").textContent=playing?"مکث":"پخش";last=0;if(playing)raf=requestAnimationFrame(tick);else cancelAnimationFrame(raf);}
async function start(){
 try{
  story=await readJson("./story.json","پروژه");const errors=validateRuntime(story);if(errors.length)throw new Error(errors.join("\n"));
  await loadAssets();title.textContent=story.project.title;seek.max=String(story.project.duration);render(0);
  status.textContent=`آماده اجرا · ${characters.size} شخصیت · ${backgrounds.size} پس‌زمینه بارگذاری شد`;
  $("play").addEventListener("click",()=>setPlaying(!playing));
  $("restart").addEventListener("click",()=>{setPlaying(false);render(0);});
  seek.addEventListener("input",()=>{setPlaying(false);render(Number(seek.value));});
  $("step").addEventListener("click",()=>{setPlaying(false);render(Math.min(current+1/story.project.fps,story.project.duration));});
 }catch(error){status.textContent=error.message;status.classList.add("error");console.error(error);}
}
start();
