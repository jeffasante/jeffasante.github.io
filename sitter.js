(() => {
  const sitter = document.querySelector(".sitter");
  if (!sitter) return;

  const svg = sitter.querySelector("svg");
  const says = sitter.querySelector(".sitter-says");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const STORE_KEY = "sitter-interests";
  const IDLE_LABEL = "Suggest something to look at";

  const TOPICS = {
    audio: "audio sound voice speech track music recording ultrasound transcription song melody tapes",
    vision: "vision image video handwritten digit camera spectrogram ar",
    "on-device ai": "device llm llms vlm vlms ram kv offline",
    "fast kernels": "webgpu metal shader triton kernel jax transpiler attention primitive",
    "how models think": "symbolic interpretability reasoning reverse arc explanation",
    agents: "agent agents autonomous rl coding",
    games: "game minigolf puzzle volleyball",
    productivity: "notes focus distraction reminder clipboard finance inventory",
  };
  const STOP_WORDS = new Set("the and for with that this from your you into using use uses its are can not how what why who them they one two any more demo building running researching browser wasm compiled engine tool open source".split(" "));
  const topicOf = new Map(Object.entries(TOPICS).flatMap(([topic, words]) => words.split(" ").map((word) => [word, topic])));

  /* What each entry is about */
  const entries = [...document.querySelectorAll("#lite-content .lite-section")]
    .filter((section) => ["now", "was", "projects"].includes(section.querySelector(".lite-label")?.textContent.trim()))
    .flatMap((section) => [...section.querySelectorAll(".lite-item")])
    .map((el) => {
      const text = el.textContent.toLowerCase().replace(/\s+/g, " ").trim();
      const name = el.querySelector("a:not(.demo-toggle)")?.textContent.trim().toLowerCase().replace(/\.$/, "");
      const terms = new Map();
      for (const word of text.match(/[a-z]{2,}/g) || []) {
        const topic = topicOf.get(word) || topicOf.get(word.replace(/s$/, ""));
        if (topic) terms.set(topic, (terms.get(topic) || 0) + 2);
        if (word.length > 2 && !STOP_WORDS.has(word)) terms.set(word, (terms.get(word) || 0) + 1);
      }
      return { el, name, key: name || text.slice(0, 40), terms };
    });

  const spread = new Map();
  entries.forEach(({ terms }) => terms.forEach((_, term) => spread.set(term, (spread.get(term) || 0) + 1)));
  entries.forEach((entry) => {
    entry.terms.forEach((count, term) => entry.terms.set(term, (1 + Math.log(count)) * Math.log(1 + entries.length / spread.get(term))));
    const length = Math.hypot(...entry.terms.values()) || 1;
    entry.terms.forEach((value, term) => entry.terms.set(term, value / length));
  });

  /* What this visitor has shown interest in; kept only in their browser */
  let memory = { seen: {}, last: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (saved && typeof saved.seen === "object" && saved.seen) memory = { seen: saved.seen, last: Number(saved.last) || 0 };
  } catch {}
  const remember = () => {
    memory.last = Date.now();
    try { localStorage.setItem(STORE_KEY, JSON.stringify(memory)); } catch {}
  };

  const suggest = () => {
    const interest = new Map();
    for (const entry of entries) {
      const weight = Number(memory.seen[entry.key]) || 0;
      if (weight) entry.terms.forEach((value, term) => interest.set(term, (interest.get(term) || 0) + value * weight));
    }
    let best = null;
    for (const entry of entries) {
      if (!entry.name || memory.seen[entry.key]) continue;
      let score = 0, topic = null, topicScore = 0;
      entry.terms.forEach((value, term) => {
        const part = value * (interest.get(term) || 0);
        score += part;
        if (TOPICS[term] && part > topicScore) [topic, topicScore] = [term, part];
      });
      if (!best || score > best.score) best = { entry, score, topic };
    }
    return best;
  };

  /* Speaking */
  let offered = null, hushTimer, offerTimer, fresh = 0, ignored = 0;

  const face = sitter.querySelector(".head circle");
  const inView = () => {
    const box = face.getBoundingClientRect();
    return sitter.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  };
  const hush = () => {
    clearTimeout(hushTimer);
    offered = null;
    says.textContent = "";
    sitter.classList.remove("speaking");
    sitter.setAttribute("aria-label", IDLE_LABEL);
  };
  const offer = (greeting) => {
    const pick = suggest();
    const line = !pick ? "you've seen it all" : `${greeting || (pick.topic ? `into ${pick.topic}?` : "")} try ${pick.entry.name}`.trim();
    offered = pick?.entry || null;
    says.textContent = line;
    sitter.setAttribute("aria-label", line);
    sitter.classList.add("speaking");
    placeWords();
    fresh = 0;
    clearTimeout(hushTimer);
    hushTimer = setTimeout(() => {
      ignored++;
      hush();
    }, 9000);
  };

  const engaged = (el, weight) => {
    const entry = entries.find((candidate) => candidate.el === el?.closest(".lite-item"));
    if (!entry) return;
    memory.seen[entry.key] = Math.min((Number(memory.seen[entry.key]) || 0) + weight, 8);
    remember();
    if (offered === entry) hush();
    if (++fresh < 2 || ignored >= 2) return;
    clearTimeout(offerTimer);
    offerTimer = setTimeout(() => { if (inView() && !offered) offer(); }, 1500);
  };

  sitter.addEventListener("click", () => {
    ignored = 0;
    if (!offered) return offer();
    const { el } = offered;
    goal = el;
    hush();
    if (!el.offsetParent) el.parentElement.nextElementSibling?.click();
    if (el.matches("details")) el.open = true;
    else engaged(el, 1);
    el.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth", block: "center" });
    el.classList.add("sitter-pick");
    setTimeout(() => el.classList.remove("sitter-pick"), 2500);
  });

  const openedAt = new WeakMap();
  document.addEventListener("toggle", ({ target }) => {
    if (!target.matches?.(".lite-fold")) return;
    if (target.open) {
      openedAt.set(target, Date.now());
      engaged(target, 1);
      lookAt(target);
    } else if (Date.now() - openedAt.get(target) > 8000) {
      engaged(target, 1);
    }
  }, true);
  document.addEventListener("click", ({ target }) => {
    const link = target.closest?.("#lite-content .lite-item a");
    if (link) engaged(link, link.matches(".demo-toggle") ? 3 : 2);
  }, true);

  /* Looking, fidgeting and dozing off */
  let restTimer, sleepTimer;
  const pace = (rate) => svg.getAnimations({ subtree: true }).forEach((animation) => animation.updatePlaybackRate(rate));
  const look = (x, y) => {
    if (calm.matches) return;
    const box = face.getBoundingClientRect();
    const dx = x - (box.x + box.width / 2), dy = y - (box.y + box.height / 2);
    const reach = Math.hypot(dx, dy) || 1;
    const pull = Math.min(reach / 60, 1) / reach;
    svg.style.setProperty("--look-x", `${(dx * pull * 1.6).toFixed(2)}px`);
    svg.style.setProperty("--look-y", `${(dy * pull * 1.8).toFixed(2)}px`);
    svg.style.setProperty("--tilt", `${(dx * pull * 9).toFixed(1)}deg`);
  };
  const lookAt = (el) => {
    const box = el.getBoundingClientRect();
    look(box.x + box.width / 3, box.y + box.height / 2);
  };
  const isNight = () => new Date().getHours() < 5;
  const drowse = () => {
    clearTimeout(sleepTimer);
    sleepTimer = setTimeout(() => {
      if (!offered && !trip) sitter.classList.add("asleep");
    }, isNight() ? 12000 : 30000);
  };
  const stir = () => {
    sitter.classList.remove("asleep");
    clearTimeout(restTimer);
    restTimer = setTimeout(() => pace(0.45), 4000);
    drowse();
    planTrip();
  };

  let frame;
  const pointer = { x: -999, y: -999 };
  const follow = ({ clientX, clientY }) => {
    pointer.x = clientX;
    pointer.y = clientY;
    stir();
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => look(clientX, clientY));
  };
  addEventListener("pointermove", (event) => { pace(1); follow(event); }, { passive: true });
  addEventListener("pointerdown", follow, { passive: true });
  addEventListener("keydown", stir);

  /* Climbing down to explore the text */
  const S = 0.55;
  const HANG = 55;
  const WALK = 36, CRAWL = 17, GRAVITY = 520;
  const MORE_WIDTH = 39;
  const neck = svg.querySelector(".neck"), ledge = svg.querySelector(".ledge"), walker = svg.querySelector(".walker");
  walker.innerHTML = ['class="gear"', 'class="rope"', 'class="line"', 'class="limb"', 'class="limb-fill"', 'class="limb trunk"', 'class="limb-fill trunk"', 'class="limb"', 'class="limb-fill"', 'class="line"'].map((kind) => `<path ${kind} />`).join("");
  const [gearShape, ropeLine, farArm, farLeg, farLegFill, trunk, trunkFill, nearLeg, nearLegFill, nearArm] = walker.children;
  const GEAR = {
    chute: "M-5 0L-24-26M-5 0L-8-26M5 0L8-26M5 0L24-26M-24-26Q-22-48 0-48T24-26Q16-31 8-26Q0-31-8-26Q-16-31-24-26Z",
    balloon: "M0 0V-20M0-20C-15-28-13-46 0-46S15-28 0-20Z",
  };
  const me = {};
  const used = new Map();
  let rope = 0, gear = null, ledgeShown = 1, goal = null, landing = null, chasing = false;
  let trip = null, tripTimer = 0, tripFrame, lastTrip = -Infinity, shown, drift, poseName;

  const homeSpot = () => {
    const box = sitter.parentElement.getBoundingClientRect();
    return { x: box.left + scrollX + sitter.offsetLeft, y: box.top + scrollY + sitter.offsetTop };
  };

  /* The top of each entry; up to `low` there is only room to crawl, up to `roof` only to crouch */
  const readLands = () => {
    const range = document.createRange();
    const lands = [];
    let above = null;
    for (const el of document.querySelectorAll("#lite-content .lite-label, #lite-content .lite-item")) {
      if (!el.offsetParent) continue;
      const isLabel = el.matches(".lite-label");
      const rows = [];
      const parts = isLabel ? [el.firstChild] : el.matches(".lite-fold") ? [...el.children].slice(0, el.open ? undefined : 1) : [el];
      for (const part of parts) {
        range.selectNodeContents(part);
        const first = rows.length;
        for (const box of range.getClientRects()) {
          if (box.width < 2 || box.height > 26) continue;
          const row = rows.slice(first).find(({ top }) => Math.abs(top - box.top) < 8);
          if (row) {
            row.left = Math.min(row.left, box.left);
            row.right = Math.max(row.right, box.right);
          } else rows.push({ top: box.top, bottom: box.bottom, left: box.left, right: box.right });
        }
        if (part.matches?.("summary") && rows.length) rows[rows.length - 1].right += MORE_WIDTH;
      }
      if (!rows.length) continue;
      const [row] = rows;
      if (!isLabel && row.right - row.left > 60) {
        const covered = above && row.top - above[above.length - 1].bottom < 26;
        lands.push({
          el,
          l: row.left + scrollX,
          r: row.right + scrollX,
          y: row.top + scrollY + 5,
          low: covered ? above[above.length - 1].right + scrollX + 13 : -Infinity,
          roof: covered ? Math.max(...above.map(({ right }) => right)) + scrollX + 6 : -Infinity,
        });
      }
      above = rows;
    }
    return lands;
  };

  /* Poses: head, shoulder, hip, hands, feet, measured from where the feet touch */
  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = (n) => Math.min(Math.max(n, 0), 1);
  const ease = (n) => clamp(n) ** 2 * (3 - 2 * clamp(n));
  const pose = (name, points, toe = 4) => ({
    name,
    toe: toe * me.face,
    bend: me.face,
    points: points.map(([x, y]) => [me.x + x * me.face * S, me.y + y * S]),
  });
  /* Half the cycle a limb stays planted while the body passes over it, then it lifts forward */
  const step = (phase, reach, lift) => {
    const p = phase - Math.floor(phase);
    if (p < 0.5) return [reach * (1 - 4 * p), 0];
    const u = p * 2 - 1;
    return [reach * (u * u * (6 - 4 * u) - 1), -lift * Math.sin(Math.PI * u)];
  };
  const reachOf = () => (me.down ? 0.5 + 4 * (me.v / CRAWL) : 1 + 8 * (me.v / WALK));
  const upright = (name = "upright") => {
    const pace = me.v / WALK, h = me.crouch;
    const [ax, ay] = step(me.phase, reachOf(), 5 * pace), [bx, by] = step(me.phase + 0.5, reachOf(), 5 * pace);
    const bob = Math.cos(me.phase * 4 * Math.PI) * 0.8 * pace;
    const arm = Math.cos(me.phase * 2 * Math.PI) * 6 * pace;
    const at = (x, y, lowX, lowY) => [mix(x, lowX, h), mix(y, lowY, h) + bob];
    const [handX, handY] = at(1, -20, 9, -10);
    return pose(name, [at(1 + 2 * pace, -44, 11, -29), at(pace, -35, 6, -22), at(0, -18.6, -3, -11.5), [handX - 2 - arm, handY], [handX + 2 + arm, handY], [ax - 1.5, ay], [bx + 1.5, by]]);
  };
  const crawling = () => {
    const [ax, ay] = step(me.phase, reachOf(), 3), [bx, by] = step(me.phase + 0.5, reachOf(), 3);
    return pose("crawl", [[15, -16], [7, -14], [-9, -11], [9 + ax, ay], [9 + bx, by], [-19 + bx, -1 + by / 2], [-19 + ax, -1 + ay / 2]], -3);
  };
  const greeting = (t) => {
    const next = upright("greet");
    next.points[4] = [me.x + (11 + Math.sin(t * 8) * 2.5) * me.face * S, me.y - 47 * S];
    return next;
  };
  const flying = (fall) => {
    const at = (x, y, downX, downY) => [mix(x, downX, fall), mix(y, downY, fall)];
    return pose("air", [[1, -44], [0, -35], [-1, -19], at(5, -50, -6, -37), at(8, -49, 8, -38), at(-5, -1, -2, -3), at(1, 0, 4, -1)]);
  };
  const climbing = (gap, limit) => {
    const [a, awayA] = step(me.phase, 6, 3), [b, awayB] = step(me.phase + 0.5, 6, 3);
    const next = pose("climb", [[-1, -44], [-1, -35], [-2, -19], [gap + awayA, -41 - a], [gap + awayB, -41 - b], [gap - 1 + awayB, -4 - b], [gap - 1 + awayA, -4 - a]], 3);
    [3, 4].forEach((hand) => { next.points[hand][1] = Math.max(next.points[hand][1], limit); });
    return next;
  };
  const hanging = (grip, angle) => {
    const at = (length, lean = 1) => [grip.x + Math.sin(angle * lean) * length * S, grip.y + Math.cos(angle * lean) * length * S];
    const [footX, footY] = at(HANG, 1.35);
    me.x = footX;
    me.y = footY;
    return { name: "hang", toe: me.face * 3, bend: me.face, points: [at(13.5), at(20.5), at(36), [grip.x - 1.5, grip.y], [grip.x + 1.5, grip.y], [footX - 1, footY - 2], [footX + 1, footY]] };
  };
  const sitting = ({ x, y } = homeSpot(), kick = 0) => {
    return { name: "sit", toe: 4, bend: 1, points: [[15, 8.5], [15, 18], [16, 33], [21, 31], [22, 31], [29 + kick, 46], [31 - kick, 47]].map(([px, py]) => [x + px * S, y + py * S]) };
  };
  const turned = (next, angle, px, py) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    next.points = next.points.map(([x, y]) => [px + (x - px) * c - (y - py) * s, py + (x - px) * s + (y - py) * c]);
    next.turn = angle;
    return next;
  };
  const tumbling = (u, angle) => {
    const tuck = Math.sin(Math.PI * u);
    const next = flying(0);
    const ball = pose("air", [[4, -36], [2, -29], [-3, -18], [8, -18], [9, -17], [5, -12], [6, -11]]);
    next.points = next.points.map(([x, y], i) => [mix(x, ball.points[i][0], tuck), mix(y, ball.points[i][1], tuck)]);
    return turned(next, angle * ease(u), me.x, me.y - 23 * S);
  };
  const wheeling = (angle) => {
    const next = pose("wheel", [[0, -42], [0, -33], [0, -19], [-6, -48.5], [6, -48.5], [-6, 0], [6, 0]]);
    return turned(next, angle, me.x, me.y - 24 * S);
  };
  const floating = (kind, open, angle, t) => {
    const { x, y } = me;
    const grip = { x: x - Math.sin(angle) * HANG * S, y: y - Math.cos(angle) * HANG * S };
    const next = hanging(grip, angle);
    Object.assign(me, { x, y });
    const spread = kind === "chute" ? 2 : 0, kick = Math.sin(t * 3.2) * 1.6 * open;
    next.name = "float";
    next.points[3][0] -= spread;
    next.points[4][0] += spread;
    next.points[5][0] -= kick;
    next.points[6][0] += kick;
    next.gear = { kind, open, angle, ...grip };
    return next;
  };

  const joint = ([ax, ay], [bx, by], length, bend) => {
    const dx = bx - ax, dy = by - ay;
    const reach = Math.hypot(dx, dy) || 1;
    const out = Math.sqrt(Math.max(length * length - (reach * reach) / 4, 0)) * bend;
    return [(ax + bx) / 2 + (dy / reach) * out, (ay + by) / 2 - (dx / reach) * out];
  };
  const draw = (next, dt) => {
    if (next.name !== poseName) {
      drift = next.points.map((point, i) => point.map((n, axis) => ({ off: shown ? shown[i][axis] - n : 0, speed: 0 })));
      poseName = next.name;
    }
    const fade = Math.exp(-15 * dt);
    drift.flat().forEach((part) => {
      const push = (part.speed + 15 * part.off) * dt;
      part.off = (part.off + push) * fade;
      part.speed = (part.speed - 15 * push) * fade;
    });
    shown = next.points.map((point, i) => point.map((n, axis) => n + drift[i][axis].off));
    me.face += Math.min(Math.max(me.dir - me.face, -dt * 8), dt * 8);
    if (!me.roping) rope = Math.max(0, rope - 220 * dt);
    ledgeShown = Math.min(1, ledgeShown + dt * 1.5);
    if (next.gear) gear = { ...next.gear, fade: 1 };
    else if (gear?.kind === "balloon") {
      gear.y -= 75 * dt;
      gear.x += 10 * dt;
      gear.fade -= dt / 1.4;
    } else if (gear) gear.open = gear.fade = gear.open - dt * 3;
    if (gear?.fade <= 0) gear = null;

    const home = homeSpot();
    const left = (shown[1][0] + shown[2][0]) / 2 - 11, top = (shown[0][1] + shown[2][1]) / 2 - 11;
    const [head, shoulder, hip, handA, handB, footA, footB] = shown.map(([x, y]) => [(x - left) / S, (y - top) / S]);
    const line = (...points) => `M${points.map((point) => point.map((n) => n.toFixed(1)).join(" ")).join("L")}`;
    const turn = next.turn || 0;
    const arm = (hand) => line(shoulder, joint(shoulder, hand, 8.5, -next.bend), hand);
    const leg = (foot) => line(hip, joint(hip, foot, 10, next.bend), foot, [foot[0] + next.toe * Math.cos(turn), foot[1] + next.toe * Math.sin(turn)]);
    sitter.style.transform = `translate(${(left - home.x).toFixed(2)}px, ${(top - home.y).toFixed(2)}px)`;
    [ledge, ropeLine].forEach((path) => path.setAttribute("transform", `translate(${((home.x - left) / S).toFixed(2)} ${((home.y - top) / S).toFixed(2)})`));
    ropeLine.setAttribute("d", `M37 36.5v${(rope / S).toFixed(1)}`);
    ledge.style.opacity = 0.45 * ledgeShown;
    gearShape.setAttribute("d", gear ? GEAR[gear.kind] : "");
    if (gear) {
      gearShape.style.opacity = gear.fade;
      gearShape.setAttribute("transform", `translate(${((gear.x - left) / S).toFixed(2)} ${((gear.y - top) / S).toFixed(2)}) rotate(${(-gear.angle * 180 / Math.PI).toFixed(1)}) scale(${Math.max(gear.open, 0.05).toFixed(3)} ${mix(0.4, 1, gear.open).toFixed(3)})`);
    }
    neck.setAttribute("transform", `translate(${(head[0] - 15).toFixed(2)} ${(head[1] - 8.5).toFixed(2)}) rotate(${(turn * 180 / Math.PI).toFixed(1)} 15 8.5)`);
    farArm.setAttribute("d", arm(handA));
    nearArm.setAttribute("d", arm(handB));
    [farLeg, farLegFill].forEach((path) => path.setAttribute("d", leg(footA)));
    [nearLeg, nearLegFill].forEach((path) => path.setAttribute("d", leg(footB)));
    [trunk, trunkFill].forEach((path) => path.setAttribute("d", line(shoulder, hip)));
  };

  /* Moves: each yields one pose a frame and receives the seconds since the last */
  function* hold(seconds, make) {
    for (let t = 0; t < seconds;) t += yield make(t);
  }
  const pointerNear = () => {
    const box = face.getBoundingClientRect();
    return Math.hypot(pointer.x - box.x, pointer.y - box.y) < 45;
  };
  const gaze = (x, y) => look(x - scrollX, y - scrollY);
  function* settle(seconds, crouch) {
    for (let t = 0; t < seconds;) {
      const dt = yield upright();
      t += dt;
      me.crouch += (crouch - me.crouch) * (1 - Math.exp(-dt * 12));
      me.v *= Math.exp(-dt * 12);
    }
  }
  /* Stops while it talks or a cursor is beside it, until its patience runs out */
  function* attend(patience) {
    for (let t = 0; sitter.classList.contains("speaking") || (patience > 0 && pointerNear());) {
      const dt = yield sitter.classList.contains("speaking") ? greeting(t) : upright();
      t += dt;
      me.v *= Math.exp(-dt * 12);
      if (!offered) patience -= dt;
    }
    return patience;
  }
  function* walkTo(land, x) {
    let patience = 4;
    me.y = land.y;
    me.dir = Math.sign(x - me.x) || me.dir;
    gaze(x, land.y - 12);
    while (Math.abs(x - me.x) > 0.5) {
      const down = me.x < land.low;
      if (down !== me.down) {
        if (down) yield* settle(0.25, 1);
        me.v = 0;
        me.down = down;
        me.crouch = 1;
        yield* hold(0.3, () => (down ? crawling() : upright()));
      }
      if (!down) patience = yield* attend(patience);
      const dt = yield down ? crawling() : upright();
      const left = Math.abs(x - me.x);
      const clear = !down && me.dir < 0 && x < land.low ? me.x - land.low : left;
      const top = down ? CRAWL : mix(WALK, WALK * 0.55, me.crouch);
      const wanted = Math.min(top, 5 + Math.sqrt(180 * Math.max(clear, 0)));
      me.v += Math.min(Math.max(wanted - me.v, -120 * dt), 90 * dt);
      const move = Math.min(me.v * dt, left);
      me.phase += move / S / (4 * reachOf());
      me.x += move * me.dir;
      const crouch = Math.max(me.x < land.roof ? 0.55 : 0, clamp(1 - (me.x - land.low) / 24));
      me.crouch += (crouch - me.crouch) * (1 - Math.exp(-dt * 7));
    }
    if (!me.down) yield* settle(0.15, me.crouch);
  }
  function* leap(x, y, rise, flips = 0) {
    const from = { ...me };
    const height = Math.max(from.y - y, 0) + rise;
    const up = Math.sqrt(2 * GRAVITY * height);
    const seconds = up / GRAVITY + Math.sqrt((2 * (height + y - from.y)) / GRAVITY);
    me.v = me.crouch = 0;
    for (let t = 0; t < seconds;) {
      t = Math.min(t + (yield flips ? tumbling(t / seconds, flips * me.dir * 2 * Math.PI) : flying(clamp((GRAVITY * t - up) / 90 + 0.5))), seconds);
      me.x = mix(from.x, x, t / seconds);
      me.y = from.y - up * t + (GRAVITY * t * t) / 2;
    }
    return GRAVITY * seconds - up;
  }
  function* land(speed) {
    const depth = Math.min(speed / 200, 1);
    yield* hold(0.5, (t) => {
      me.crouch = depth * (t / 0.11) * Math.exp(1 - t / 0.11);
      return upright();
    });
  }
  const gripOf = (land) => ({ x: land.r + 2, y: land.y + 2 });
  /* Between hanging off a corner (0) and crouching on top of it (1), with the hands staying put */
  function* haul(grip, hung, land, up) {
    const seconds = 1.1;
    yield* hold(seconds, (t) => {
      const u = up ? t / seconds : 1 - t / seconds;
      const pull = ease(u / 0.65), over = ease((u - 0.5) / 0.5);
      me.x = mix(hung.x, grip.x + me.dir * 8, over);
      me.y = mix(mix(hung.y, land.y + 16 * S, pull), land.y, over);
      me.crouch = pull;
      const next = upright("haul");
      const knee = Math.sin(Math.PI * over) * 7 * S;
      const release = ease((over - 0.25) / 0.5);
      [3, 4].forEach((hand) => {
        const [x, y] = next.points[hand];
        next.points[hand] = [mix(grip.x + hand * 2 - 7, x, release), mix(grip.y, y, release)];
      });
      next.points[6][0] += knee * me.dir;
      next.points[6][1] -= knee;
      return next;
    });
    if (!up) return;
    me.x = grip.x + me.dir * 8;
    me.y = land.y;
    me.crouch = 1;
    me.down = false;
  }
  const dropSpot = (from, to) => (to.r >= from.r + 10 ? from.r + 6 : to.r - 7);
  function* swingDown(from, to) {
    const grip = gripOf(from), spot = dropSpot(from, to);
    yield* walkTo(from, from.r - 6);
    gaze(spot, to.y);
    yield* settle(0.4, 0.3);
    me.dir = -1;
    yield* settle(0.35, 1);
    yield* haul(grip, { x: grip.x, y: grip.y + HANG * S }, from, false);
    yield* hold((Math.PI * 3) / 6, (t) => hanging(grip, Math.sin(t * 6) * (spot < from.r ? 0.42 : 0.16) * ease(t / 1.2)));
    yield* land(yield* leap(spot, to.y, 1));
  }
  function* jumpUp(from, to) {
    const grip = gripOf(to);
    const hung = { x: grip.x, y: Math.min(grip.y + HANG * S, from.y) };
    yield* walkTo(from, to.r + 7);
    me.dir = -1;
    gaze(to.r - 10, to.y - 30);
    yield* settle(0.6, 0);
    yield* settle(0.28, 0.9);
    yield* leap(hung.x, hung.y, 3);
    if (hung.y < from.y - 6) yield* hold(1.05, (t) => hanging(grip, -0.3 * Math.sin(t * 6) * Math.exp(-t * 1.6)));
    yield* haul(grip, hung, to, true);
    yield* settle(0.3, 0.5);
  }
  function* climbTo(y, speed, gap, limit) {
    const way = Math.sign(y - me.y);
    while (Math.abs(y - me.y) > 0.5) {
      const move = Math.min(speed * (yield climbing(gap, limit)), Math.abs(y - me.y));
      me.y += move * way;
      me.phase -= (move * way) / S / 24;
    }
  }
  function* climbEdge(from, to) {
    const grip = { x: to.l, y: to.y + 2 };
    yield* walkTo(from, from.l + 8);
    me.dir = 1;
    me.v = 0;
    me.x = from.l - 5;
    gaze(to.l, to.y - 30);
    yield* hold(0.45, () => climbing(9, grip.y));
    yield* climbTo(grip.y + 46 * S, 26, 9, grip.y);
    yield* haul(grip, { ...me }, to, true);
  }
  /* Down by parachute, up by balloon; swaps between them if the aim moves past */
  function* glide(aim, kind, kick = 0, haste = 1) {
    let vx = 0, vy = -kick, open = 0;
    me.v = me.crouch = 0;
    me.down = false;
    for (let t = 0; ;) {
      const to = aim();
      const x = within(to.x, 24, document.documentElement.clientWidth - 24);
      const dx = x - me.x, dy = to.y - (to.final && kind === "balloon" ? 12 : 0) - me.y;
      if (kind === "chute" ? dy < -40 : dy > 40) {
        kind = kind === "chute" ? "balloon" : "chute";
        open = 0;
      }
      if (to.final && Math.abs(dx) < 10 && (kind === "chute" ? dy < 1 : Math.abs(dy) < 3)) return;
      const drop = 62 * haste + Math.max(Math.abs(dy) - 200, 0) * 1.4, across = 70 * haste + Math.max(Math.abs(dx) - 200, 0);
      const seconds = Math.max(Math.abs(dy) / drop, Math.abs(dx) / across, 0.15);
      gaze(x, to.y);
      const dt = yield floating(kind, open, 0.15 * Math.sin(t * 2.3) * open - within(vx * 0.004, -0.4, 0.4), t);
      t += dt;
      open = Math.min(1, open + dt * (kind === "chute" ? 2.6 : 1.5));
      const grab = 1 - Math.exp(-dt * (1 + 3 * open));
      const lift = kind === "balloon" ? open : 1;
      vx += ((dx / seconds) * lift - vx) * grab;
      vy += ((dy / seconds) * lift - vy) * grab + (kind === "chute" ? GRAVITY * 0.4 * (1 - open) * dt : 0);
      me.x += vx * dt;
      me.y += vy * dt;
      if (Math.abs(vx) > 10) me.dir = Math.sign(vx);
    }
  }
  function* alight(x, y) {
    if (me.y < y - 3) yield* leap(x, y, 0.5);
    me.y = y;
  }
  function* flyTo(x, y, haste) {
    const up = y < me.y;
    yield* glide(() => ({ x, y, final: true }), up ? "balloon" : "chute", up ? 0 : 90, haste);
    yield* alight(x, y);
  }

  const within = (n, low, high) => Math.max(low, Math.min(n, high));
  const any = (list) => list[Math.floor(Math.random() * list.length)];
  /* Whatever it did lately becomes less likely */
  const choose = (options) => {
    const weights = options.map(({ name, weight }) => weight / (1 + 3 * (used.get(name) || 0)));
    let left = Math.random() * weights.reduce((sum, weight) => sum + weight, 0);
    const pick = options[Math.max(weights.findIndex((weight) => (left -= weight) < 0), 0)];
    used.forEach((count, name) => used.set(name, count * 0.8));
    used.set(pick.name, (used.get(pick.name) || 0) + 1);
    return pick;
  };
  const roomOn = ({ l, r, low, roof }) => [Math.max(l + 14, low + 12, roof + 10), r - 6];
  const isOpen = (land) => {
    const [from, to] = roomOn(land);
    return to - from > 8;
  };
  const spotOn = (land, x) => {
    const [from, to] = roomOn(land);
    return within(x, Math.min(from, to), to);
  };
  const landsInView = () => readLands().filter(({ y }) => y > scrollY + 60 && y < scrollY + innerHeight - 20);
  const wanted = () => {
    if (goal) return goal;
    const pick = suggest();
    return pick?.score ? pick.entry.el : null;
  };
  const seatFeet = () => {
    const { x, y } = homeSpot();
    return [x + 29 * S, y + 47 * S];
  };
  const keepsSeat = () => sitter.matches(":focus-visible");
  const pickSeat = () => {
    const open = keepsSeat() ? [] : seats.filter((seat) => onScreen(seat) && seat.getBoundingClientRect().top > 90);
    const away = (seat) => Math.abs(seat.getBoundingClientRect().top + scrollY - me.y);
    if (open.length) return choose(open.map((seat) => ({ name: seat, weight: 1 / (1 + away(seat) / 200) }))).name;
    return keepsSeat() ? sitter.parentElement : seats.filter((seat) => seat.offsetParent).sort((a, b) => away(a) - away(b))[0];
  };
  const takeSeat = (seat) => {
    if (seat === sitter.parentElement) return;
    seat.append(sitter);
    rope = ledgeShown = 0;
  };

  function* sitDown() {
    me.dir = 1;
    yield* hold(1, (t) => sitting(undefined, Math.sin(t * 5)));
  }
  function* goHome(quick) {
    if (!quick || !onScreen(sitter.parentElement)) takeSeat(pickSeat());
    const [x, y] = seatFeet();
    const dx = x - me.x, dy = y - me.y;
    const close = Math.abs(dx) < 130 && dy > -120 && dy < 60;
    if (close || (quick && Math.hypot(dx, dy) < 260)) {
      me.dir = Math.sign(dx) || 1;
      gaze(x, y - 20);
      if (!quick) {
        yield* settle(0.4, 0);
        yield* settle(0.25, 0.9);
      }
      yield* leap(x, y, 14, !quick && Math.random() < 0.35 ? 1 : 0);
    } else yield* flyTo(x, y, quick ? 2.5 : 1);
    yield* sitDown();
  }
  function* startle() {
    if (!gear) yield* settle(0.15, 1);
    yield* goHome(true);
  }

  function* cartwheel(land) {
    const [from, to] = roomOn(land);
    yield* walkTo(land, spotOn(land, me.x));
    const start = me.x, way = to - start > start - from ? 1 : -1;
    const length = Math.min(62, way > 0 ? to - start : start - from);
    me.dir = way;
    yield* settle(0.3, 0.3);
    yield* hold(1, (t) => {
      const u = ease(t);
      me.x = start + way * length * u;
      me.y = land.y - 3 * Math.sin(Math.PI * u);
      return wheeling(way * 2 * Math.PI * u);
    });
    me.y = land.y;
    yield* settle(0.4, 0);
  }
  function* moonwalk(land) {
    const [from, to] = roomOn(land);
    yield* walkTo(land, spotOn(land, me.x));
    const way = to - me.x > me.x - from ? 1 : -1;
    const end = within(me.x + way * 80, from, to);
    me.dir = -way;
    yield* settle(0.4, 0);
    let patience = 4;
    while (Math.abs(end - me.x) > 0.5) {
      patience = yield* attend(patience);
      const dt = yield upright();
      me.v += (24 - me.v) * (1 - Math.exp(-dt * 6));
      const move = Math.min(me.v * dt, Math.abs(end - me.x));
      me.phase -= move / S / (4 * reachOf());
      me.x += move * way;
    }
    yield* settle(0.4, 0);
  }
  function* rest(land) {
    yield* walkTo(land, land.r - 7);
    me.dir = 1;
    yield* settle(0.4, 0.8);
    const spot = { x: land.r + 1 - 34 * S, y: land.y - 36.5 * S };
    gaze(land.r + 60, land.y + 60);
    yield* hold(1.5 + Math.random() * 3.5, (t) => sitting(spot, Math.sin(t * 4) * 2.5));
    yield* settle(0.4, 0.8);
  }
  function* hopDown(from, to, flips) {
    const [low, high] = roomOn(to);
    const spot = mix(Math.max(from.r + 8, low), Math.min(from.r + 75, high), Math.random());
    yield* walkTo(from, from.r - 4);
    me.dir = 1;
    gaze(spot, to.y);
    yield* settle(0.25, 0.8);
    yield* land(yield* leap(spot, to.y, 12, flips));
  }
  function* flyOff(from, to) {
    yield* walkTo(from, spotOn(from, me.x));
    gaze(me.x, to.y);
    yield* settle(0.45, 0);
    if (to.y > from.y) yield* settle(0.22, 0.9);
    yield* flyTo(spotOn(to, me.x + (Math.random() - 0.5) * 260), to.y);
    yield* land(110);
  }

  const movesFrom = (lands, here) => {
    const from = lands[here], above = lands[here - 1], below = lands[here + 1], want = wanted();
    const options = [];
    const add = (name, weight, go, to = from) => options.push({ name, weight: to.el === want ? weight * 3 : weight, go, to });
    const near = (a, b) => a && b && b.y - a.y < 90;
    const [low, high] = roomOn(from);
    const crawlable = ({ low: end, l }) => end - l < 150;

    add("stroll", 2, () => walkTo(from, spotOn(from, mix(low, high, Math.random()))));
    add("rest", 1.2, () => rest(from));
    if (from.low - from.l > 50) add("crawl", 2, function* () {
      yield* walkTo(from, Math.max(from.low - 25 - Math.random() * 50, from.l + 16));
      yield* hold(0.6, crawling);
    });
    if (high - low > 80) {
      add("cartwheel", 1.2, () => cartwheel(from));
      add("moonwalk", 1, () => moonwalk(from));
    }
    if (near(from, below)) {
      const spot = dropSpot(from, below);
      if (from.r - spot < 45 && spot > below.low + 4) add("swing", 2, () => swingDown(from, below), below);
      if (isOpen(below) && below.r > from.r + 16) {
        add("hop", 2, () => hopDown(from, below, 0), below);
        add("flip", 1.5, () => hopDown(from, below, 1), below);
      }
    }
    if (near(above, from)) {
      if (from.r >= above.r + 10 && from.low < above.r) add("jump", 3, () => jumpUp(from, above), above);
      if (crawlable(from) && crawlable(above)) add("edge", 1.5, () => climbEdge(from, above), above);
    }
    const lower = any(lands.slice(here + 2).filter(isOpen)), higher = any(lands.slice(0, Math.max(here - 1, 0)).filter(isOpen));
    if (lower) add("chute", 2, () => flyOff(from, lower), lower);
    if (higher) add("balloon", 1.5, () => flyOff(from, higher), higher);
    return options;
  };
  function* wander(lands, here) {
    for (let acts = 2 + Math.floor(Math.random() * 5); acts > 0; acts--) {
      if (!me.down) yield* attend(4);
      const { go, to } = choose(movesFrom(lands, here));
      yield* go();
      here = lands.indexOf(to);
      if (to.el === goal) goal = null;
    }
    yield* walkTo(lands[here], spotOn(lands[here], me.x));
    yield* goHome();
  }

  const atSeat = () => {
    const [x, y] = seatFeet();
    Object.assign(me, { x, y, dir: 1, face: 1, v: 0, phase: 0, crouch: 0, down: false, roping: false });
  };
  function* slideDown(land) {
    const home = homeSpot();
    const ledgeY = home.y + 36.5 * S;
    Object.assign(me, { x: home.x + 42 * S, y: home.y + 50 * S, dir: -1, roping: true });
    gaze(me.x, land.y);
    yield* hold(0.6, (t) => {
      rope = (land.y - ledgeY - 2) * ease(t / 0.5);
      return sitting();
    });
    yield* climbTo(land.y, 60, 5, ledgeY);
    me.roping = false;
    yield* settle(0.3, 0);
  }
  function* explore() {
    atSeat();
    const { x, y } = me;
    const lands = landsInView(), open = lands.filter(isOpen);
    const options = [];
    const add = (name, weight, to, go) => to && options.push({ name, weight, to, go });
    const side = homeSpot().x + 42 * S;
    const next = open.find((land) => land.y > y + 10 && land.r > x - 30);
    const under = lands.find((land) => land.y > y + 10 && land.r > side + 2);
    const jumpable = next && next.y - y < 120 && spotOn(next, x + 12) < x + 90;
    const jump = (flips) => function* () {
      yield* land(yield* leap(spotOn(next, x + 12 + Math.random() * 40), next.y, 12, flips));
    };
    const fly = (to) => function* () {
      yield* flyTo(spotOn(to, x + (Math.random() - 0.5) * 260), to.y);
      yield* land(110);
    };
    const lower = any(open.filter((land) => land.y > y + 80)), higher = any(open.filter((land) => land.y < y - 40));
    if (jumpable) {
      add("hop", 2, next, jump(0));
      add("flip", 1.5, next, jump(1));
    }
    if (under && under.low + 12 < side) add("rope", 0.8, under, () => slideDown(under));
    if (lower) add("chute", 2.5, lower, fly(lower));
    if (higher) add("balloon", 1.5, higher, fly(higher));
    if (!options.length) return;
    const { to, go } = choose(options);
    gaze(to.r, to.y);
    yield* hold(0.5, () => sitting());
    yield* go();
    yield* wander(lands, lands.indexOf(to));
  }

  /* Stays with the reader while the page scrolls, then comes down on something in view */
  const pickLanding = () => {
    const lands = landsInView(), open = lands.filter(isOpen), want = wanted();
    const to = open.find(({ el }) => el === want) || (Math.random() < 0.65 && any(open.filter(({ y }) => y > me.y)));
    if (to) return { x: spotOn(to, me.x + (Math.random() - 0.5) * 200), y: to.y, final: true, lands, to };
    takeSeat(pickSeat());
    const [x, y] = seatFeet();
    return { x, y, final: true };
  };
  function* chase(down) {
    landing = null;
    me.roping = false;
    yield* glide(() => {
      if (performance.now() - lastScroll < 220) {
        landing = null;
        me.y = within(me.y, scrollY + 95, scrollY + innerHeight - 10);
        return { x: me.x, y: scrollY + innerHeight * 0.35 };
      }
      return (landing ??= pickLanding());
    }, down ? "chute" : "balloon", down ? 60 : 0);
    const { x, y, lands, to } = landing;
    yield* alight(x, y);
    chasing = false;
    if (!to) return yield* sitDown();
    yield* land(110);
    if (to.el === goal) goal = null;
    else if (fresh >= 2 && ignored < 2) offer();
    yield* wander(lands, lands.indexOf(to));
  }

  const placeWords = () => {
    says.removeAttribute("style");
    if (!trip) return;
    const box = sitter.getBoundingClientRect();
    const width = says.offsetWidth;
    let left = box.right + 12, top = 0;
    if (left + width > innerWidth - 8) left = box.left - 12 - width;
    if (left < 8) {
      left = Math.min(Math.max(box.left + 11 - width / 2, 8), innerWidth - 8 - width);
      top = -24;
    }
    says.style.cssText = `right:auto;left:${left - box.left}px;top:${top}px`;
  };
  const endTrip = () => {
    cancelAnimationFrame(tripFrame);
    trip = shown = poseName = gear = null;
    chasing = false;
    rope = 0;
    lastTrip = performance.now();
    sitter.classList.remove("roaming");
    sitter.style.transform = ledge.style.opacity = "";
    ledge.removeAttribute("transform");
    neck.removeAttribute("transform");
    placeWords();
    drowse();
  };
  const setOff = (route) => {
    cancelAnimationFrame(tripFrame);
    trip = route;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(Math.max(now - last, 0) / 1000, 0.05);
      last = now;
      const step = trip.next(dt);
      if (step.done) return endTrip();
      sitter.classList.add("roaming");
      draw(step.value, dt);
      tripFrame = requestAnimationFrame(tick);
    };
    tripFrame = requestAnimationFrame(tick);
  };
  const startTrip = () => {
    tripTimer = 0;
    if (trip || offered || calm.matches || isNight() || sitter.classList.contains("asleep") || !inView()) return;
    setOff(explore());
  };
  const planTrip = () => {
    if (trip || tripTimer || calm.matches) return;
    tripTimer = setTimeout(startTrip, Math.max(3500 + Math.random() * 5000, lastTrip + 10000 + Math.random() * 15000 - performance.now()));
  };
  const follows = () => !calm.matches && !isNight() && !keepsSeat() && sitter.offsetParent;
  const startChase = (down) => {
    hush();
    if (!trip || !shown) atSeat();
    chasing = true;
    setOff(chase(down));
  };
  const disturb = () => {
    if (chasing) landing = null;
    else if (trip && shown) trip = startle();
  };
  new ResizeObserver(disturb).observe(document.querySelector("#lite-content"));
  let pageWidth = innerWidth;
  addEventListener("resize", () => {
    if (innerWidth !== pageWidth) disturb();
    pageWidth = innerWidth;
  });

  /* Moves to the heading of whichever section is being read */
  const seats = [sitter.parentElement, ...document.querySelectorAll("#lite-content .lite-label")];
  const onScreen = (el) => {
    const { top, bottom } = el.getBoundingClientRect();
    return top > 24 && bottom < innerHeight - 24;
  };
  let settleTimer, lastY = scrollY, lastScroll = performance.now();
  addEventListener("scroll", () => {
    const now = performance.now(), moved = scrollY - lastY;
    const speed = Math.abs(moved) / Math.max(now - lastScroll, 8);
    lastY = scrollY;
    lastScroll = now;
    stir();
    const { top, bottom } = face.getBoundingClientRect();
    if (!chasing && follows() && (moved > 0 ? top < 70 : moved < 0 && bottom > innerHeight - 40)) startChase(moved > 0);
    pace(speed > 2 ? 2.4 : 1);
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      pace(1);
      if (chasing || onScreen(trip ? face : sitter.parentElement) || sitter.contains(document.activeElement)) return;
      const seat = seats.find(onScreen);
      if (!seat) return;
      hush();
      if (trip) endTrip();
      seat.append(sitter);
      if (fresh >= 2 && ignored < 2) offer();
    }, 250);
  }, { passive: true });

  stir();
  if (Object.keys(memory.seen).length && Date.now() - memory.last > 30 * 60 * 1000) {
    setTimeout(() => { if (inView() && !offered) offer("welcome back,"); }, 1800);
  }
})();
