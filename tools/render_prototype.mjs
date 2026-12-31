import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdir, stat } from "node:fs/promises";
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
const storyUrl="/"+relativeStory.split(path.sep).map(encodeURIComponent).join("/");
const server=spawn("python3",["-m","http.server",String(port),"--bind","127.0.0.1"],{stdio:"ignore"});
let browser;
try {
 await mkdir(output,{recursive:true});
 browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 const page=await browser.newPage({viewport:{width:560,height:1000},deviceScaleFactor:1});
 await page.goto(`http://127.0.0.1:${port}/prototype/?story=${encodeURIComponent(storyUrl)}`,{waitUntil:"networkidle"});
 await page.waitForFunction(()=>document.querySelector("#status")?.textContent?.includes("آماده اجرا"),{timeout:30000});
 await page.addStyleTag({content:".app{width:560px!important;padding:0!important;display:block!important}.app>header,.controls,footer{display:none!important}.viewer{width:540px!important;height:960px!important;max-height:none!important;aspect-ratio:auto!important;margin:0!important;border:0!important;border-radius:0!important}body{margin:0!important;background:#000!important}"});
 const viewer=page.locator(".viewer");
 for(let i=0;i<300;i++){
  const t=i/30;
  await page.locator("#seek").evaluate((el,time)=>{el.step="any";el.value=String(time);el.dispatchEvent(new Event("input",{bubbles:true}));},t);
  await viewer.screenshot({path:`${output}/frame_${String(i).padStart(4,"0")}.jpg`,type:"jpeg",quality:88,animations:"disabled"});
 }
 console.log("Rendered 300 frames at 30 fps.");
} finally {
 if(browser) await browser.close();
 server.kill("SIGTERM");
}
