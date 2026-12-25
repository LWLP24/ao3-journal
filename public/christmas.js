"use strict";

(() => {
  const scene = document.querySelector(".snow-scene");
  const bank = scene.querySelector(".snow-bank");
  const drift = scene.querySelector(".snow-drift path");
  const man = scene.querySelector(".snowman");
  const stack = man.querySelector(".snow-stack");
  const face = man.querySelector(".snow-face");
  const nose = man.querySelector(".snow-nose");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const balls = [];
  let stage = 1, drag = null, animating = false, refill;

  // The snowbank has 100 sections. Rolling clears a track; falling snow slowly fills it in.
  const depth = Array(100).fill(1);
  function drawDrift() {
    let path = "M0 22";
    depth.forEach((amount, i) => {
      const height = 18 - amount * (9 + 2.8 * Math.cos(i * .24) + 1.4 * Math.sin(i * .6));
      path += ` Q${i * 10} ${height} ${i * 10 + 5} ${height}`;
    });
    drift.setAttribute("d", path + " Q1000 17 1000 22 Q985 19 960 19 H40 Q15 19 0 22Z");
  }
  function replenish() {
    for (let i = 0; i < depth.length; i++) depth[i] = Math.min(1, depth[i] + .05);
    drawDrift();
    if (depth.some(n => n < 1)) refill = setTimeout(replenish, 500);
  }
  function collectSnow(from, to) {
    let collected = 0;
    for (let i = 0; i < depth.length; i++) {
      const overlap = Math.min(i + 1, Math.max(from, to) * 100) - Math.max(i, Math.min(from, to) * 100);
      if (overlap <= 0) continue;
      const taken = Math.min(depth[i], overlap);
      depth[i] -= taken;
      collected += taken;
    }
    if (collected) {
      drawDrift();
      clearTimeout(refill);
      refill = setTimeout(replenish, 1500);
    }
    return collected;
  }
  drawDrift();

  function drawBall(ball) {
    ball.element.style.setProperty("--x", `${ball.x * 100}%`);
    ball.element.style.setProperty("--radius", `${ball.radius}px`);
  }
  function makeBall(x, radius) {
    const element = document.createElement("span");
    element.className = "snowball";
    element.setAttribute("aria-hidden", "true");
    bank.append(element);
    const ball = { element, x, radius };
    balls.push(ball);
    drawBall(ball);
    return ball;
  }
  makeBall(.77, 16);

  const snowfall = scene.querySelector(".snowfall");
  for (let i = 0; i < 50; i++) {
    const flake = document.createElement("i");
    flake.style.left = `${Math.random() * 100}%`;
    flake.style.opacity = 0.25 + Math.random() * 0.5;
    flake.style.width = flake.style.height = `${1.5 + Math.random() * 3}px`;
    flake.style.animationDuration = `${4 + Math.random() * 6}s`;
    flake.style.animationDelay = `${-Math.random() * 10}s`;
    snowfall.append(flake);
  }

  function puff(x, y, count) {
    if (reduced.matches) return;
    const bounds = scene.getBoundingClientRect();
    for (let i = 0; i < count; i++) {
      const dot = document.createElement("i");
      dot.className = "snow-puff";
      dot.style.left = `${x - bounds.left}px`;
      dot.style.top = `${y - bounds.top}px`;
      scene.append(dot);
      const dx = (Math.random() - 0.5) * 112;
      dot.animate([
        { transform: "scale(1.6)" },
        { transform: `translate(${dx / 2}px, -${12 + Math.random() * 32}px)` },
        { transform: `translate(${dx}px, 9px)`, opacity: 0 }
      ], 350 + Math.random() * 250).onfinish = () => dot.remove();
    }
  }

  async function build() {
    const bounds = man.getBoundingClientRect();
    const x = bounds.left + bounds.width / 2;
    if (stage === 3) {
      puff(x, bounds.bottom - 12, 32);
      if (!reduced.matches) {
        await stack.animate([
          { transform: "rotate(-5deg)" }, { transform: "rotate(6deg)" },
          { transform: "scale(1.45, .14)", opacity: 0.5 }
        ], { duration: 370, easing: "ease-in" }).finished;
      }
      stage = 1;
    } else {
      stage++;
      puff(x, bounds.bottom - bounds.height * (stage === 2 ? 0.3 : 0.58), 12);
    }
    scene.dataset.stage = stage;
    bank.setAttribute("aria-label", stage === 3 ? "Vierte Kugel stapeln und neu anfangen" : "Schneekugel stapeln");
    if (!reduced.matches) {
      stack.animate([{ transform: "scale(1.12, .85)" }, { transform: "scale(.96, 1.06)" }, { transform: "none" }], 300);
    }
  }

  // Horizontal positions are fractions of the bank so they survive viewport changes.
  function rest(ball, width) {
    const others = balls.filter(other => other !== ball);
    const gap = other => (ball.radius + other.radius + 3) / width;
    const positions = [ball.x, ...others.flatMap(other => [other.x - gap(other), other.x + gap(other)])];
    positions.sort((a, b) => Math.abs(a - ball.x) - Math.abs(b - ball.x));
    const free = positions.find(x => x * width >= ball.radius && (1 - x) * width >= ball.radius &&
      others.every(other => Math.abs(x - other.x) >= gap(other) - .001));
    ball.x = free ?? ball.x;
    drawBall(ball);
  }

  async function stackBall(ball, toss) {
    animating = true;
    bank.classList.add("busy");
    const bounds = man.getBoundingClientRect();
    const rect = bank.getBoundingClientRect();
    const dx = bounds.left + bounds.width / 2 - (rect.left + ball.x * rect.width);
    const dy = bounds.top + bounds.height * [0, 84, 39, 5][stage] / 160 - (rect.bottom - 9 - ball.radius);
    try {
      if (!reduced.matches) {
        const frames = [{ transform: ball.element.style.transform || "none" }];
        if (toss) frames.push({ transform: `translate(${dx / 2}px, ${dy - 38}px)` });
        frames.push({ transform: `translate(${dx}px, ${dy}px)` });
        await ball.element.animate(frames, { duration: toss ? 500 : 180, easing: "ease-in-out" }).finished;
      }
      balls.splice(balls.indexOf(ball), 1);
      ball.element.remove();
      await build();
      if (!balls.length) {
        const next = makeBall(.77, 16);
        if (!reduced.matches) next.element.animate([{ transform: "scale(0)" }, { transform: "scale(1)" }], 320);
      }
    } finally {
      bank.classList.remove("busy");
      animating = false;
    }
  }

  bank.addEventListener("pointerdown", event => {
    if (animating || drag || event.button !== 0 || !event.isPrimary) return;
    const rect = bank.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const ball = balls.find(item => item.element === event.target);
    if (!ball && balls.length >= Math.floor(rect.width / 38)) return;
    bank.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, rect, ball, startX: event.clientX, startY: event.clientY, x, rotation: 0 };
  });
  bank.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5) return;
    drag.moved = true;
    bank.classList.add("busy");
    const { rect } = drag;
    const ball = drag.ball ??= makeBall(drag.x, 7);
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const lift = Math.max(0, rect.bottom - 9 - ball.radius - Math.max(24, event.clientY));
    const rolling = lift <= 20 && event.clientY <= rect.bottom + 24;
    if (rolling) {
      if (ball.radius < 29) {
        const snow = collectSnow(drag.x, x) * rect.width / 100;
        ball.radius = Math.min(29, Math.sqrt(ball.radius ** 2 + snow * 3.8));
      }
      drag.rotation += (x - drag.x) * rect.width / ball.radius;
    }
    drag.x = x;
    ball.x = Math.max(ball.radius / rect.width, Math.min(1 - ball.radius / rect.width, x));
    ball.element.style.zIndex = "1";
    ball.element.style.transform = `translateY(${rolling ? 0 : -lift}px) rotate(${drag.rotation}rad)`;
    drawBall(ball);
  });
  function release(event) {
    if (drag?.id !== event.pointerId) return;
    const { ball, moved, rect, x } = drag;
    drag = null;
    bank.classList.remove("busy");
    const bounds = man.getBoundingClientRect();
    const overMan = event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY <= bounds.bottom + 24;
    if (event.type === "pointerup" && (overMan || (ball && !moved))) {
      stackBall(ball || balls.at(-1), !moved);
      return;
    }
    if (!ball && event.type !== "pointerup") return;
    const loose = ball || makeBall(x, 10);
    const before = loose.element.getBoundingClientRect();
    rest(loose, rect.width);
    loose.element.style.transform = loose.element.style.zIndex = "";
    if (!reduced.matches) {
      const after = loose.element.getBoundingClientRect();
      loose.element.animate([
        { transform: `translate(${before.x - after.x}px,${before.y - after.y}px)` }, { transform: "none" }
      ], { duration: 180, easing: "ease-in" });
    }
  }
  bank.addEventListener("pointerup", release);
  bank.addEventListener("lostpointercapture", release);
  // Keyboard activation and assistive technologies do not send pointer events.
  bank.addEventListener("click", event => {
    if (!event.detail && !animating && !drag) stackBall(balls.at(-1), true);
  });
  document.addEventListener("pointermove", event => {
    if (stage === 1 || reduced.matches || !scene.offsetWidth) return;
    const bounds = man.getBoundingClientRect();
    const dx = event.clientX - bounds.left - bounds.width / 2;
    const dy = event.clientY - bounds.top - bounds.height * (stage === 2 ? 84 : 39) / 160;
    const length = Math.max(65, Math.hypot(dx, dy));
    face.setAttribute("transform", `translate(${dx / length * 6} ${dy / length * 5})`);
    const direction = (dx < 0 ? -1 : 1) * Math.max(0.25, Math.abs(dx) / length);
    nose.setAttribute("transform", `translate(60 41) scale(${direction} 1) translate(-60 -41)`);
  });

  scene.closest(".pagehead").classList.add("snowy");
})();
