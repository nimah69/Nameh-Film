import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdir, stat, readFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const port=8765, output="rendered-frames";
function storyArgument(args){
 let value="prototype/story.json";
 for(let i=0;i<args.length;i++){
  if(args[i]==="--story"){
   if(!args[i+1]||args[i+1].startsWith("--"))throw new Error("Usage: node tools/render_prototype.mjs [--story path/to/story.json]");
   value=args[++i];
  }else if(args[i].startsWith("--story="))value=args[i].slice("--story=".length);
  else throw new Error("Unknown option: "+args[i]);
 }
 return value;
}
const root=process.cwd(),storyPath=path.resolve(root,storyArgument(process.argv.slice(2)));
const relativeStory=path.relative(root,storyPath);
if(relativeStory.startsWith("..")||path.isAbsolute(relativeStory))throw new Error("--story must point to a file inside the repository.");
if(!(await stat(storyPath)).isFile())throw new Error("Story file not found: "+storyPath);
const story=JSON.parse(await readFile(storyPath,"utf8"));
const duration=story?.project?.duration,fps=story?.project?.fps;
if(!Number.isFinite(duration)||duration<=0||!Number.isFinite(fps)||fps<=0||fps>60)throw new Error("Story project.duration and project.fps must be valid positive numbers (fps <= 60).");
const frameCount=Math.ceil(duration*fps);
if(frameCount<1||frameCount>3600)throw new Error("Render frame count must be between 1 and 3600.");
const storyUrl="/"+relativeStory.split(path.sep).map(encodeURIComponent).join("/");
const server=spawn("python3",["-m","http.server",String(port),"--bind","127.0.0.1"],{stdio:"ignore"});
let browser;
try {
 await mkdir(output,{recursive:true});
 browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 const page=await browser.newPage({viewport:{width:560,height:1000},deviceScaleFactor:1});
 await page.goto(`http://127.0.0.1:${port}/prototype/?story=${encodeURIComponent(storyUrl)}`,{waitUntil:"networkidle"});
 await page.waitForFunction(()=>window.__NAMEH_FILM_RENDER__ || document.querySelector("#status")?.classList.contains("error"),{timeout:60000});
 const ready=await page.evaluate(()=>Boolean(window.__NAMEH_FILM_RENDER__));
 if(!ready)throw new Error("Animation app failed to load: "+(await page.locator("#status").innerText()));
 await page.addStyleTag({content:".app{width:560px!important;padding:0!important;display:block!important}.app>header,.controls,footer{display:none!important}.viewer{width:540px!important;height:960px!important;max-height:none!important;aspect-ratio:auto!important;margin:0!important;border:0!important;border-radius:0!important}body{margin:0!important;background:#000!important}"});
 await page.evaluate("() => window.__NAMEH_FILM_RENDER__.preflight()");
 const viewer=page.locator(".viewer");
 for(let i=0;i<frameCount;i++){
  const t=i/fps;
  await page.locator("#seek").evaluate((el,time)=>{el.step="any";el.value=String(time);el.dispatchEvent(new Event("input",{bubbles:true}));},t);
  await viewer.screenshot({path:`${output}/frame_${String(i).padStart(4,"0")}.jpg`,type:"jpeg",quality:88,animations:"disabled"});
 }
 console.log(`Rendered ${frameCount} frames at ${fps} fps (${duration}s).`);
} finally {
 if(browser) await browser.close();
 server.kill("SIGTERM");
}
