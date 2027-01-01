// Reusable 2D locomotion curves and diagnostics.
// The implementation is original to Nameh-Film and adapts general
// contact-aware motion-validation ideas; it does not bundle Ajian assets or weights.

const clamp01 = value => Math.max(0, Math.min(1, value));

export function smoothStep5(value) {
  const u = clamp01(value);
  return u * u * u * (u * (u * 6 - 15) + 10);
}

// Quintic bump: height and its first two derivatives are zero at both ends.
export function swingHeight(value) {
  const u = clamp01(value);
  const v = 1 - u;
  return 64 * u * u * u * v * v * v;
}

// Pelvis-relative swing-foot x, from -step/2 to +step/2. In world coordinates
// (pelvis advance added) the foot leaves and meets the ground at zero speed.
export function swingOffset(value, step) {
  const u = clamp01(value);
  return step * (2 * smoothStep5(u) - u - 0.5);
}

// Gait cycles completed after `elapsed` seconds: the integral of cadence
// (cycles per second) as it eases from `fromCadence` to `cadence` over `ramp`.
// Idea of integrating phase from cadence follows Ajian Motion's phase.py (MIT).
export function gaitCycles(elapsed, { cadence, fromCadence = cadence, ramp = 0 } = {}) {
  if (!(cadence > 0) || !(fromCadence > 0) || !(ramp >= 0)) {
    throw new TypeError("Gait cadence must be positive and ramp non-negative");
  }
  const t = Math.max(0, elapsed);
  let eased = t;
  if (ramp > 0) {
    const u = clamp01(t / ramp);
    eased = ramp * u * u * u * u * (u * (u - 3) + 2.5) + Math.max(0, t - ramp);
  }
  return fromCadence * t + (cadence - fromCadence) * eased;
}

export function measureFootContact(samples, { groundY = 0, tolerance = 2 } = {}) {
  if (!Array.isArray(samples) || samples.length < 2) {
    throw new TypeError("Foot contact measurement needs at least two samples");
  }
  if (!Number.isFinite(groundY) || !Number.isFinite(tolerance) || tolerance < 0) {
    throw new TypeError("Invalid ground or contact tolerance");
  }
  for (let i = 0; i < samples.length; i++) {
    const point = samples[i];
    if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) {
      throw new TypeError("Foot samples must contain finite x and y values");
    }
    if (i && Number.isFinite(point.time) && Number.isFinite(samples[i - 1].time)
      && point.time <= samples[i - 1].time) {
      throw new TypeError("Foot sample times must increase strictly");
    }
  }

  const contacts = [];
  let start = -1;
  const finish = end => {
    let slide = 0, penetration = 0;
    for (let i = start; i <= end; i++) {
      penetration = Math.max(penetration, samples[i].y - groundY, 0);
      if (i > start) slide += Math.abs(samples[i].x - samples[i - 1].x);
    }
    contacts.push({
      start: samples[start].time ?? start,
      end: samples[end].time ?? end,
      frames: end - start + 1,
      slide,
      penetration
    });
  };

  for (let i = 0; i < samples.length; i++) {
    const touching = samples[i].y >= groundY - tolerance;
    if (touching && start < 0) start = i;
    if (!touching && start >= 0) {
      finish(i - 1);
      start = -1;
    }
  }
  if (start >= 0) finish(samples.length - 1);

  return {
    contacts,
    maxSlide: Math.max(0, ...contacts.map(item => item.slide)),
    maxPenetration: Math.max(0, ...contacts.map(item => item.penetration))
  };
}

// Five-sample fourth finite difference, matching the useful temporal-pop
// diagnostic pattern used by Ajian's checker. Units remain those of the input.
export function measureTemporalPop(samples) {
  if (!Array.isArray(samples) || samples.length < 5) {
    throw new TypeError("Temporal-pop measurement needs at least five samples");
  }
  for (const point of samples) {
    if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) {
      throw new TypeError("Temporal samples must contain finite x and y values");
    }
  }

  let worst = { value: 0, index: 2, time: samples[2].time ?? 2 };
  for (let i = 2; i < samples.length - 2; i++) {
    const p0 = samples[i - 2], p1 = samples[i - 1], p2 = samples[i];
    const p3 = samples[i + 1], p4 = samples[i + 2];
    const dx = (-p0.x + 4 * p1.x - 6 * p2.x + 4 * p3.x - p4.x) / 6;
    const dy = (-p0.y + 4 * p1.y - 6 * p2.y + 4 * p3.y - p4.y) / 6;
    const value = Math.hypot(dx, dy);
    if (value > worst.value) {
      worst = { value, index: i, time: p2.time ?? i };
    }
  }
  return worst;
}


// Character-relative heel/ball/toe rocker. Geometry is supplied by the rig manifest.
// During stance the active contact point is kept on the local ground plane.
export function footContactPose(progress, foot, stance = true) {
  const u = clamp01(progress);
  if (!foot || ![foot.groundOffset, foot.heel?.x, foot.heel?.y,
    foot.ball?.x, foot.ball?.y, foot.toe?.x, foot.toe?.y].every(Number.isFinite)) {
    throw new TypeError("Foot contact requires manifest heel, ball, toe and groundOffset geometry");
  }
  const smooth = value => { const x = clamp01(value); return x * x * (3 - 2 * x); };
  if (!stance) {
    const pitch = -0.12 * Math.sin(Math.PI * u);
    return { pitch, pitchDegrees: pitch * 180 / Math.PI, contact: null, ankleY: null };
  }
  const pitch = u < 0.2
    ? -0.18 * (1 - smooth(u / 0.2))
    : u < 0.78 ? 0 : 0.28 * smooth((u - 0.78) / 0.22);
  const contact = u < 0.2 ? "heel" : u < 0.78 ? "ball" : "toe";
  const point = foot[contact];
  const rotatedY = Math.sin(pitch) * point.x + Math.cos(pitch) * point.y;
  return {
    pitch,
    pitchDegrees: pitch * 180 / Math.PI,
    contact,
    ankleY: foot.groundOffset - rotatedY
  };
}
