import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const port=8765, output="rendered-frames";
const server=spawn("python3",["-m","http.server",String(port),"--bind","127.0.0.1"],{stdio:"ignore"});
let browser;
try {
 await mkdir(output,{recursive:true});
 browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 const page=await browser.newPage({viewport:{width:560,height:1000},deviceScaleFactor:1});
 await page.goto(`http://127.0.0.1:${port}/prototype/`,{waitUntil:"networkidle"});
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
