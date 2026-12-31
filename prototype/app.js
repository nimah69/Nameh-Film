import { resolveFrame, actorPose, validateRuntime } from "./engine.js";

const $ = id => document.getElementById(id);
const svg = $("stage"), playBtn = $("play"), seek = $("seek"), clock = $("clock");
const subtitle = $("subtitle"), status = $("status"), title = $("project-title");
let story, current = 0, playing = false, raf = 0, last = 0;

function esc(value) {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function draw(frame) {
  const camera = frame.shot?.camera ?? {x:0,y:0,scale:1};
  const bg = `<rect width="1080" height="1920" fill="#dce8e7"/><path d="M0 1390 L1080 1390 L1080 1920 L0 1920Z" fill="#c6a77d"/><path d="M0 1390H1080" stroke="#8c7358" stroke-width="8"/><g opacity=".7" fill="#9b8062"><rect x="110" y="1030" width="70" height="360"/><rect x="900" y="950" width="70" height="440"/><path d="M80 1030H1000" stroke="#8c7358" stroke-width="24"/></g><g fill="#e8c66b"><circle cx="170" cy="260" r="85"/></g><g stroke="#8c7358" stroke-width="12" fill="none"><path d="M80 1390L270 1180L450 1390M700 1390L850 1160L1040 1390"/></g>`;
  const actors = frame.actors.map(actor => {
    const pose = actorPose(actor, frame.time);
    const x = actor.x, y = actor.y + pose.bodyY, s = actor.scale;
    const hammer = pose.tool ? `<g transform="translate(95 -120) rotate(${pose.arm*57})"><path d="M0 0L0 -190" stroke="#795548" stroke-width="22" stroke-linecap="round"/><path d="M-65 -205H65V-165H-65Z" fill="#59616b" stroke="#343a40" stroke-width="9" rx="8"/></g>` : "";
    return `<g transform="translate(${x} ${y}) scale(${s})">
      <ellipse cx="0" cy="230" rx="160" ry="25" fill="#5b5146" opacity=".22"/>
      <g fill="#687f91" stroke="#354958" stroke-width="12" stroke-linejoin="round">
        <path d="M-100 35Q-150 120 -120 220L-65 220L-45 100L45 100L65 220L120 220Q150 110 95 25Z"/>
        <path d="M-110 -65Q-170 -120 -175 -45Q-180 25 -110 45Z"/>
        <path d="M-105 -120Q-85 -250 30 -245Q145 -235 135 -95Q125 5 35 25L-75 0Z"/>
        <path d="M85 -90Q145 -40 120 25Q105 80 80 100Q65 120 80 145Q100 165 118 140Q145 105 145 65Q185 -20 145 -100Z"/>
      </g>
      <path d="M-100 220L-100 275L-25 275L-20 220M40 220L45 275L120 275L110 220" fill="#465b6b" stroke="#354958" stroke-width="12"/>
      <path d="M-115 275H-15M35 275H130" stroke="#3b4148" stroke-width="22" stroke-linecap="round"/>
      <path d="M-35 -165Q-10 -190 15 -165" stroke="#f4e7d0" stroke-width="12" fill="none"/>
      <circle cx="52" cy="-155" r="13" fill="#fff"/><circle cx="56" cy="-155" r="6" fill="#202830"/>
      <path d="M-8 -90Q28 -75 70 -90" stroke="#354958" stroke-width="8" fill="none"/>
      <g transform="translate(60 -75) rotate(${pose.arm*57})"><path d="M0 0Q70 20 95 -35" stroke="#687f91" stroke-width="42" stroke-linecap="round" fill="none"/><circle cx="95" cy="-35" r="22" fill="#8298a7" stroke="#354958" stroke-width="8"/></g>
      ${hammer}
      <path d="M-125 -15Q-165 15 -140 55" stroke="#354958" stroke-width="8" fill="none"/>
    </g>`;
  }).join("");
  svg.innerHTML = `<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#b7d7e4"/><stop offset="1" stop-color="#f0dfbd"/></linearGradient></defs><rect width="1080" height="1920" fill="url(#sky)"/>${bg}<g transform="translate(${-camera.x} ${-camera.y}) translate(540 960) scale(${camera.scale}) translate(-540 -960)">${actors}</g>`;
  subtitle.textContent = frame.subtitle?.text ?? "";
  subtitle.hidden = !frame.subtitle;
}
function render(time) {
  current = Math.max(0, Math.min(time, story.project.duration));
  const frame = resolveFrame(story, current);
  draw(frame);
  seek.value = String(current);
  clock.textContent = `${current.toFixed(2)} / ${story.project.duration.toFixed(2)} ثانیه`;
}
function tick(now) {
  if (!playing) return;
  if (!last) last = now;
  const delta = Math.min((now-last)/1000, .1);
  last = now;
  const next = current + delta;
  if (next >= story.project.duration) { playing = false; last = 0; $("play").textContent = "پخش"; render(story.project.duration); return; }
  render(next);
  raf = requestAnimationFrame(tick);
}
function setPlaying(value) {
  playing = value; $("play").textContent = playing ? "مکث" : "پخش"; last = 0;
  if (playing) raf = requestAnimationFrame(tick); else cancelAnimationFrame(raf);
}
async function start() {
  try {
    const response = await fetch("./story.json", {cache:"no-cache"});
    if (!response.ok) throw new Error(`بارگذاری story.json ناموفق بود (${response.status})`);
    story = await response.json();
    const errors = validateRuntime(story);
    if (errors.length) throw new Error(errors.join("\\n"));
    title.textContent = story.project.title;
    seek.max = String(story.project.duration);
    render(0);
    status.textContent = "آماده اجرا · موتور زمان‌محور فعال";
    $("play").addEventListener("click", () => setPlaying(!playing));
    $("restart").addEventListener("click", () => { setPlaying(false); render(0); });
    seek.addEventListener("input", () => { setPlaying(false); render(Number(seek.value)); });
    $("step").addEventListener("click", () => { setPlaying(false); render(Math.min(current + 1/story.project.fps, story.project.duration)); });
  } catch (error) {
    status.textContent = error.message;
    status.classList.add("error");
    console.error(error);
  }
}
start();