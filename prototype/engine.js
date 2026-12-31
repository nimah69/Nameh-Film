// Deterministic timeline engine: no DOM and no external dependencies.
export function activeAt(items, time) {
  return items.find(item => time >= item.start && time < item.end) ?? null;
}
export function resolveFrame(story, time) {
  const duration = story?.project?.duration;
  if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0) {
    throw new TypeError("Invalid timeline time or project duration");
  }
  const t = Math.max(0, Math.min(time, duration));
  const sampleTime = Math.min(t, duration - 1e-6);
  const scene = activeAt(story.scenes ?? [], sampleTime);
  if (!scene) return { time: t, scene: null, shot: null, actors: [], subtitle: null };
  const shot = activeAt(scene.shots ?? [], sampleTime);
  const actors = (shot?.actors ?? []).map(actor => {
    const action = activeAt(actor.actions ?? [], sampleTime);
    const local = action ? (sampleTime - action.start) / (action.end - action.start) : 0;
    return { ...actor, action: action?.type ?? "idle", actionProgress: Math.max(0, Math.min(1, local)) };
  });
  return { time: t, scene, shot, actors, subtitle: activeAt(story.subtitles ?? [], sampleTime) };
}
export function hammerPose(progress) {
  // One repeatable strike cycle: lift, impact, recover.
  const phase = (progress * 3) % 1;
  if (phase < 0.38) return -Math.sin((phase / 0.38) * Math.PI / 2) * 1.05;
  if (phase < 0.52) return -1.05 + ((phase - 0.38) / 0.14) * 1.65;
  return 0.6 - ((phase - 0.52) / 0.48) * 0.6;
}
export function actorPose(actor, time) {
  const p = actor.actionProgress ?? 0;
  if (actor.action === "hammer") return { arm: hammerPose(p), bodyY: Math.sin(p * Math.PI * 6) * 5, tool: true };
  if (actor.action === "walk") return { arm: Math.sin(time * 8) * 0.45, bodyY: Math.abs(Math.sin(time * 8)) * -9, tool: false };
  if (actor.action === "react") return { arm: -0.65 * Math.sin(p * Math.PI), bodyY: -8 * Math.sin(p * Math.PI), tool: false };
  return { arm: Math.sin(time * 2) * 0.06, bodyY: Math.sin(time * 2) * -3, tool: false };
}
export function validateRuntime(story) {
  const errors = [];
  if (!story || story.schemaVersion !== "1.0") errors.push("نسخه story.json پشتیبانی نمی‌شود.");
  if (!story?.project || !(story.project.duration > 0)) errors.push("مدت پروژه معتبر نیست.");
  if (!Array.isArray(story?.scenes) || !story.scenes.length) errors.push("هیچ صحنه‌ای تعریف نشده است.");
  if (!story?.project || !(story.project.duration > 0) || !Array.isArray(story?.scenes)) return errors;
  for (const scene of story.scenes) {
    if (!(scene.start < scene.end) || scene.end > story.project.duration) errors.push(`بازه صحنه ${scene.id} نامعتبر است.`);
    if (!Array.isArray(scene.shots)) errors.push(`نماهای صحنه ${scene.id} معتبر نیستند.`);
  }
  return errors;
}