const tau = 2 * Math.PI;
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const random = (low, high) => low + Math.random() * (high - low);
const pick = items => items[Math.floor(Math.random() * items.length)];
const paths = new Map();

// Only fixed outlines are cached. Positions, rotations and colours change each frame.
function shape(c, outline, color, stroke, width = 1) {
  if (!paths.has(outline)) paths.set(outline, new Path2D(outline));
  const path = paths.get(outline);
  if (color) { c.fillStyle = color; c.fill(path); }
  if (stroke) { c.lineWidth = width; c.strokeStyle = stroke; c.stroke(path); }
}

function oval(c, x, y, rx, ry, color, angle = 0) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, angle, 0, tau);
  c.fillStyle = color;
  c.fill();
}

function glow(c, x, y, radius, color) {
  const light = c.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, color);
  light.addColorStop(1, "transparent");
  oval(c, x, y, radius, radius, light);
}

function ridge(c, w, h, color, offset, phase, amplitude) {
  c.beginPath();
  c.moveTo(0, h);
  for (let x = 0; x <= w + 4; x += 4) {
    const wave = Math.sin(x / 28 + phase) + .55 * Math.cos(x / 15 + phase * .7);
    c.lineTo(x, h - offset + wave * amplitude);
  }
  c.lineTo(w, h);
  c.fillStyle = color;
  c.fill();
}

// Softly follow the pointer. Integrate in short steps so a slow frame can't launch the actor.
function follow(actor, x, y, dt, stiffness, damping, still) {
  if (still) {
    Object.assign(actor, { x, y, vx: 0, vy: 0 });
    return;
  }
  while (dt > 0) {
    const step = Math.min(dt, 1 / 90);
    actor.vx += ((x - actor.x) * stiffness - actor.vx * damping) * step;
    actor.vy += ((y - actor.y) * stiffness - actor.vy * damping) * step;
    actor.x += actor.vx * step;
    actor.y += actor.vy * step;
    dt -= step;
  }
}

const leaves = ["#9e4827", "#bd6032", "#86442d", "#e59340", "#b5733f", "#da6933", "#f0ac51"];
const petals = ["#ffb1c8", "#fff1ea", "#f484ae", "#ffd4db"];

function leaf(c, x, y, angle, scale, color, maple, turn = 1) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(scale, scale * turn);
  shape(c, maple
    ? "M-6 0L-8-4 -4-3 -5-8 0-5 2-8 3-4 9 0 3 4 2 8 0 5 -5 8 -4 3 -8 4Z"
    : "M-7 0Q-3-9 9 0Q-2 10-7 0Z", color);
  shape(c, "M-10 1Q-3-1 6 0M-2 0L-4-3M1 0L-2 4", null, "#71391f99", .9);
  c.restore();
}

function drifting(c, w, h, autumn) {
  const pieces = Array.from({ length: Math.ceil(w / (autumn ? 50 : 34)) }, () => ({
    x: random(0, w), y: random(0, h), phase: random(0, tau), speed: random(.6, 1.3),
    color: pick(autumn ? leaves : petals), maple: Math.random() > .5
  }));
  return (time, dt, wind) => {
    for (const p of pieces) {
      const phase = p.phase + time * p.speed * 2;
      p.x += (wind * p.speed + Math.sin(phase) * 21) * dt;
      p.y += (autumn ? 31 : 21) * p.speed * dt + Math.cos(phase) * dt * 13;
      if (p.y > h + 8) { p.y = -10; p.x = random(0, w); }
      if (p.x > w + 12) p.x = -12;
      // Keep the text legible even as the leaves cross it.
      const overText = p.y < h - 70 && p.x > w * .12 && p.x < Math.min(w, 755);
      c.globalAlpha = overText ? .25 : .85;
      if (autumn) leaf(c, p.x, p.y, phase, p.speed * .84, p.color, p.maple, .16 + .84 * Math.abs(Math.cos(phase)));
      else oval(c, p.x, p.y, 3.6 * p.speed, 1.6, p.color, phase);
    }
    c.globalAlpha = 1;
  };
}

function butterfly(c, actor, time, still) {
  c.save();
  c.translate(actor.x, actor.y);
  c.rotate(clamp(actor.vx * .0018, -.65, .65) + Math.sin(time * 2) * .1);
  const spread = still ? 1 : .73 + .27 * Math.sin(time * 15);
  const ink = "#56354d";
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side * spread, 1);
    shape(c, "M1 1C9-6 27-1 20 12C14 23 3 17 1 4Z", "#ed7793", ink, 2);
    shape(c, "M3 5Q15 1 16 10Q11 18 3 5", "#ffba9a");
    shape(c, "M1 3C3-12 17-26 28-23Q35-22 28-7Q24 6 1 3Z", "#ff99be", ink, 2.5);
    shape(c, "M2 2Q10-13 25-18Q22-6 2 2", "#ffcdab");
    shape(c, "M1 3Q10-6 28-7M1 3Q19-1 21-4M2-4Q2-13 8-16", null, ink, 1.2);
    for (const [x, y] of [[27, -19], [27, -14], [24, -10], [18, 8], [14, 14]]) oval(c, x, y, 1.5, 1.5, "#fff8db");
    c.restore();
  }
  oval(c, 0, 1, 2.8, 11, ink);
  oval(c, 0, -8, 3.2, 3.2, ink);
  c.restore();
}

function spring(c, w, h, home) {
  const fall = drifting(c, w, h, false);
  const flowers = [];
  const actor = { ...home, vx: 0, vy: 0 };
  let target = home;
  function plant(x, grown) {
    flowers.push({
      x, height: random(17, 41), color: pick([...petals, "#c8acfc", "#ffe394"]),
      phase: random(0, tau), size: random(4, 8), growth: grown ? 1 : 0
    });
  }
  for (let x = 9; x < w - 5; x += random(18, 42)) plant(x, true);
  const limit = flowers.length + 36;
  return {
    actor,
    move(x, y, start) {
      target = { x, y: Math.min(h - 46, y) };
      if (start || Math.abs(flowers.at(-1).x - x) > 24) {
        plant(x, false);
        if (flowers.length > limit) flowers.shift();
      }
    },
    draw(t, dt, still, held) {
      if (!held && target.x > home.x + 14) target.y = h - 42;
      fall(t, dt, 12);
      ridge(c, w, h, "#42765f", 10, 0, 2.6);
      for (const f of flowers) {
        f.growth = still ? 1 : Math.min(1, f.growth + dt * 2.8);
        const sway = Math.sin(t * 2 + f.phase) * 2 + Math.sin(f.x / 47 + t) * 2;
        const y = h - 4 - f.height * f.growth;
        const x = f.x + sway;
        c.strokeStyle = "#69a271"; c.lineWidth = 1.7;
        c.beginPath(); c.moveTo(f.x, h); c.quadraticCurveTo(f.x - sway, y + 10, x, y); c.stroke();
        oval(c, f.x - 4, h - 11, 6, 2.6, "#85b779", .6);
        oval(c, f.x + 4, h - 15, 6, 2.4, "#5e9960", -.65);
        const distance = Math.hypot(actor.x - x, actor.y - y);
        const r = f.size * f.growth * (1 + Math.max(0, 1 - distance / 56) * .4);
        for (let i = 0; i < 6; i++) {
          const a = i * tau / 6 + f.phase + sway * .05;
          oval(c, x + Math.cos(a) * r * .64, y + Math.sin(a) * r * .64, r * .65, r * .4, f.color, a);
        }
        oval(c, x, y, r * .45, r * .45, "#efae39");
      }
      ridge(c, w, h, "#7ca96d", 5, 2, 1.7);
      follow(actor, target.x + Math.sin(t * 2) * 7, target.y + Math.sin(t * 3) * 5, dt, 112, 17, still);
      butterfly(c, actor, t, still);
    }
  };
}

function sailboat(c, actor, t) {
  c.save();
  c.translate(actor.x, actor.y);
  c.rotate(Math.sin(t * 2.8) * .052 + clamp(actor.vx * .00028, -.16, .16));
  shape(c, "M0 17V-30M-24 13H21", null, "#86504a", 2);
  shape(c, "M0-29L-15-26 0-22Z", "#eb6854");
  shape(c, "M-3-21Q-13-1-26 10H-3Z", "#ffedc2", "#e0ae78");
  shape(c, "M-3-7Q-9 2-15 6H-3Z", "#ffc470");
  shape(c, "M3-24Q24-6 23 10H3Z", "#ff9573", "#c56452");
  shape(c, "M3-15Q14-7 18 0H3Z", "#ffdb95");
  shape(c, "M-34 14Q-2 17 34 12L24 25H-22Z", "#a14b40", "#713f44");
  shape(c, "M-32 15Q-2 18 32 13L29 17Q0 21-28 18Z", "#ffe1ae");
  for (const x of [-14, -5, 4, 13]) oval(c, x, 21, 1.3, 1.3, "#ffd89e");
  c.restore();
}

function summer(c, w, h, home) {
  const actor = { x: w * .61, y: h - 37, vx: 0, vy: 0 };
  const fish = [];
  let destination = actor.x;
  return {
    actor,
    move(x, y, start) {
      destination = x;
      if (start) {
        fish.push({ x, side: x > actor.x ? 1 : -1, progress: 0 });
        if (fish.length > 6) fish.shift();
      }
    },
    draw(t, dt, still) {
      const { x, y } = home;
      glow(c, x, y, 53, "#ffd97855");
      for (let i = 0; i < 12; i++) {
        const a = i * tau / 12 + t * .1;
        oval(c, x + 26 * Math.cos(a), y + 26 * Math.sin(a), i % 2 ? 3 : 5, 1.3, "#ffbd58", a);
      }
      oval(c, x, y, 18, 18, "#ffbb5d");
      oval(c, x - 1, y - 2, 16, 15, "#ffdc83");
      c.save();
      c.translate(x - 18 + Math.sin(t * .6) * 8, y + 10);
      shape(c, "M-20 8C-26 6-21-2-14 0C-14-10 1-11 5-4C12-9 19-4 19 1Q29 0 26 8Z", "#fff7e5", "#f0ceaa");
      c.restore();
      ridge(c, w, h, "#367f92", 16, t * 1.3, 2.4);
      for (let i = fish.length - 1; i >= 0; i--) {
        const f = fish[i];
        f.progress += still ? 1 : dt * 1.3;
        if (f.progress >= 1) { fish.splice(i, 1); continue; }
        c.save();
        c.translate(f.x + (f.progress - .5) * 72 * f.side, h - 8 - Math.sin(Math.PI * f.progress) * 44);
        c.scale(f.side, 1); c.rotate((f.progress - .5) * 2.6);
        shape(c, "M-4 0L-12-5V5Z", "#f59355");
        oval(c, 0, 0, 8, 4.4, "#ffd080"); oval(c, 4, -1, 1, 1, "#683841");
        c.restore();
      }
      follow(actor, destination, h - 37 + Math.sin(t * 2.8) * 2, dt, 28, 10, still);
      sailboat(c, actor, t);
      ridge(c, w, h, "#43adbb", 11, -t * 1.6, 2.2);
      ridge(c, w, h, "#72d3cd", 6, t * 1.9, 2);
      for (let i = 0; i < w / 20; i++) {
        const px = (i * 47 + t * 15) % w;
        oval(c, px, h - 6 - (i * 5) % 8, 4 + 3 * Math.sin(i + t * 2), .85, "#fff8d6c9");
      }
      for (let i = 0; i < Math.min(14, Math.abs(actor.vx) / 10); i++) {
        const a = (t * 2.2 + i * .12) % 1;
        oval(c, actor.x - Math.sign(actor.vx) * (22 + 39 * a), h - 13 - Math.sin(a * Math.PI) * (i % 5 + 6), 1.8, 1.4, "#d5ffff");
      }
    }
  };
}

function kite(c, actor, tail, wind, dt, still) {
  const angle = clamp(.18 + wind / 900 - actor.vx * .0014, -.6, .75);
  const root = { x: actor.x - Math.sin(angle) * 28, y: actor.y + Math.cos(angle) * 28 };
  // The tail is a chain of loose segments. Each one trails the previous segment
  // under gravity and wind; it can bend but can't stretch past its length.
  let prev = root;
  for (const point of tail) {
    const dx = (point.x - point.lastX) * .85;
    const dy = (point.y - point.lastY) * .85;
    point.lastX = point.x; point.lastY = point.y;
    point.x += dx + wind * 5 * dt * dt;
    point.y += dy + 700 * dt * dt;
    if (still) { point.x = prev.x + 2; point.y = prev.y + 6; }
    const length = Math.max(1, Math.hypot(point.x - prev.x, point.y - prev.y) / 7);
    point.x = prev.x + (point.x - prev.x) / length;
    point.y = prev.y + (point.y - prev.y) / length;
    prev = point;
  }
  c.strokeStyle = "#e79a50"; c.lineWidth = 1.4;
  c.beginPath(); c.moveTo(root.x, root.y);
  for (const point of tail) c.lineTo(point.x, point.y);
  c.stroke();
  for (const i of [1, 4, 7]) {
    c.save();
    c.translate(tail[i].x, tail[i].y);
    c.rotate(Math.atan2(tail[i].y - tail[i - 1].y, tail[i].x - tail[i - 1].x) - Math.PI / 2);
    shape(c, "M-6-3L6 3V-3L-6 3Z", i === 4 ? "#ffce62" : "#e36945");
    c.restore();
  }
  c.save();
  c.translate(actor.x, actor.y);
  c.rotate(angle);
  shape(c, "M0-29L23-8 0 29-23-8Z", "#ffcb6b", "#9d462c", 1.5);
  shape(c, "M0-29L-23-8H0ZM0-8H23L0 29Z", "#ec7042");
  shape(c, "M-20-8L0-25 20-8 0 24Z", null, "#fff3c799", 1.2);
  shape(c, "M0-29V29M-23-8Q0-12 23-8", null, "#994e3a", 1.3);
  shape(c, "M0-16Q1-10 7-9Q1-8 0-2Q-1-8-7-9Q-1-10 0-16", "#fff3d4");
  c.restore();
}

function autumn(c, w, h, home) {
  const fall = drifting(c, w, h, true);
  const ground = Array.from({ length: Math.floor(w / 8) }, (_, i) => ({
    x: i * 8 + random(0, 6), y: h - random(2, 10), angle: random(-.6, .6),
    color: pick(leaves), maple: Math.random() > .5, scale: random(.6, 1.2),
    lift: Math.random() < .24 ? random(14, 54) : 0, delay: random(0, .35) + .55 * i * 8 / w
  }));
  const actor = { ...home, vx: 0, vy: 0 };
  const tail = Array.from({ length: 9 }, (_, i) => ({
    x: home.x, lastX: home.x, y: home.y + 28 + i * 7, lastY: home.y + 28 + i * 7
  }));
  let target = home, nextGust = 4, gustLength = 2.8, released = 0;
  return {
    actor,
    move(x, y) { target = { x, y }; released = 0; },
    draw(t, dt, still, held) {
      if (t > nextGust + gustLength) {
        for (const p of ground) {
          p.x = (p.x + p.lift * 2.6) % w;
          p.lift = Math.random() < .24 ? random(14, 54) : 0;
          p.delay = random(0, .35) + .55 * p.x / w;
        }
        nextGust = t + random(5, 10);
        gustLength = random(2.2, 3.6);
      }
      const gust = Math.sin(Math.PI * clamp((t - nextGust) / gustLength, 0, 1)) ** 2;
      const wind = 33 + Math.sin(t * 1.5) * 16 + gust * 235;
      fall(t, dt, wind);
      ridge(c, w, h, "#804731", 8, 0, 3);
      ground.forEach(p => {
        const progress = clamp((t - nextGust - p.delay) / (gustLength - .9), 0, 1);
        const lift = p.lift * Math.sin(progress * Math.PI);
        // A gust carries each loose leaf downwind before it lands in its new spot.
        const x = (p.x + progress * p.lift * 2.6) % w;
        leaf(c, x, p.y - lift, p.angle + lift * .14, p.scale, p.color, p.maple);
      });

      // A held kite follows the hand more tightly. Released, it rises with the
      // same gusts as the leaves and returns to a safe spot clear of the text.
      released = held ? 0 : released + dt;
      if (released > 1.2) target = home;
      const force = held || still ? 0 : 1;
      const x = target.x + force * (Math.sin(t * 1.7) * 8 + gust * (home.x < 60 ? 16 : 32));
      const y = target.y + force * (Math.sin(t * 2.3) * 5 - gust * 25);
      follow(actor, clamp(x, 35, w - 35), clamp(y, 32, h - 43), dt, held ? 145 : 37, held ? 18 : 9, still);
      actor.x = clamp(actor.x, 33, w - 33);
      actor.y = clamp(actor.y, 30, h - 39);
      const anchor = Math.max(18, home.x - 39);
      const slack = (1 - gust) * Math.min(30, (h - actor.y) * .28);
      c.beginPath();
      c.moveTo(anchor, h - 7);
      c.quadraticCurveTo((anchor + actor.x) / 2 + slack, (h + actor.y) / 2 + slack, actor.x, actor.y);
      c.lineWidth = 1.2; c.strokeStyle = "#d9a270b0"; c.stroke();
      kite(c, actor, tail, wind, dt, still);
    }
  };
}

const scenes = {
  spring: [spring, "Schmetterling bewegen und Blumen pflanzen"],
  summer: [summer, "Segelboot steuern und Fische springen lassen"],
  autumn: [autumn, "Drachen im Wind lenken"]
};

export function mountScene(header, season) {
  const [create, label] = scenes[season];
  const button = document.createElement("button");
  button.className = "season-play";
  button.type = "button";
  button.setAttribute("aria-label", `${label}. Mit den Pfeiltasten bewegen oder mit der Leertaste spielen.`);
  button.innerHTML = '<canvas aria-hidden="true"></canvas><span class="shore"></span><span class="grip"></span>';
  const canvas = button.querySelector("canvas");
  const grip = button.querySelector(".grip");
  const c = canvas.getContext("2d");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let scene, w, h, pointer = null, frame, lastTime, time = 0, visible = false;
  header.append(button);

  function draw(dt = 0) {
    if (!scene) return;
    c.clearRect(0, 0, w, h);
    scene.draw(time, dt, reduced.matches, pointer !== null);
    grip.style.transform = `translate(${scene.actor.x - 34}px, ${scene.actor.y - 32}px)`;
  }
  function tick(now) {
    frame = null;
    if (!visible || document.hidden || reduced.matches || !scene) return;
    const dt = Math.min((now - lastTime) / 1000, .05);
    lastTime = now;
    time += dt;
    draw(dt);
    frame = requestAnimationFrame(tick);
  }
  function play() {
    if (!visible || document.hidden || !scene) return;
    draw();
    if (!reduced.matches && !frame) {
      lastTime = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }
  const visibility = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; play(); });
  const resize = new ResizeObserver(() => {
    if (!button.clientWidth || !button.clientHeight) { visible = false; play(); return; }
    if (w === button.clientWidth && h === button.clientHeight) return;
    w = button.clientWidth; h = button.clientHeight;
    const scale = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.lineJoin = c.lineCap = "round";
    const compact = matchMedia("(max-width: 650px)").matches;
    const home = compact ? { x: 45, y: h - 79 } : { x: clamp(w * .075, 65, 85), y: h - 104 };
    scene = create(c, w, h, home);
    time = 0;
    play();
  });
  visibility.observe(button);
  resize.observe(button);
  reduced.addEventListener("change", play);
  document.addEventListener("visibilitychange", play);

  function move(x, y, start) {
    scene.move(clamp(x, 36, w - 36), clamp(y, 32, h - 42), start);
    if (reduced.matches) draw();
  }
  function steer(event, start) {
    const bounds = button.getBoundingClientRect();
    move(event.clientX - bounds.left, event.clientY - bounds.top, start);
  }
  button.addEventListener("pointerdown", event => {
    if (!scene || !event.isPrimary || event.button !== 0) return;
    pointer = event.pointerId;
    button.setPointerCapture(pointer);
    button.classList.add("dragging");
    steer(event, true);
  });
  button.addEventListener("pointermove", event => {
    if (event.pointerId === pointer) steer(event, false);
  });
  button.addEventListener("lostpointercapture", () => {
    pointer = null;
    button.classList.remove("dragging");
    if (reduced.matches) draw();
  });
  const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  button.addEventListener("keydown", event => {
    if (!scene || !Object.hasOwn(directions, event.key)) return;
    event.preventDefault();
    const [dx, dy] = directions[event.key];
    move(scene.actor.x + dx * 40, scene.actor.y + dy * 25, true);
  });
  button.addEventListener("click", event => {
    if (scene && !event.detail) move(random(40, w - 40), h - 50, true);
  });
  return () => {
    cancelAnimationFrame(frame);
    visibility.disconnect();
    resize.disconnect();
    reduced.removeEventListener("change", play);
    document.removeEventListener("visibilitychange", play);
    button.remove();
  };
}
