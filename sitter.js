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

  const inView = () => {
    const box = svg.getBoundingClientRect();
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
    const box = svg.getBoundingClientRect();
    const dx = x - (box.x + 8), dy = y - (box.y + 5);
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
  const stir = () => {
    sitter.classList.remove("asleep");
    clearTimeout(restTimer);
    clearTimeout(sleepTimer);
    restTimer = setTimeout(() => pace(0.45), 4000);
    const night = new Date().getHours() < 5;
    sleepTimer = setTimeout(() => {
      if (!offered) sitter.classList.add("asleep");
    }, night ? 12000 : 30000);
  };

  let frame;
  const follow = ({ clientX, clientY }) => {
    stir();
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => look(clientX, clientY));
  };
  addEventListener("pointermove", (event) => { pace(1); follow(event); }, { passive: true });
  addEventListener("pointerdown", follow, { passive: true });
  addEventListener("keydown", stir);

  /* Moves to the heading of whichever section is being read */
  const seats = [sitter.parentElement, ...document.querySelectorAll("#lite-content .lite-label")];
  const onScreen = (el) => {
    const { top, bottom } = el.getBoundingClientRect();
    return top > 24 && bottom < innerHeight - 24;
  };
  let settleTimer, lastY = scrollY, lastScroll = performance.now();
  addEventListener("scroll", () => {
    const now = performance.now();
    const speed = Math.abs(scrollY - lastY) / Math.max(now - lastScroll, 8);
    lastY = scrollY;
    lastScroll = now;
    stir();
    pace(speed > 2 ? 2.4 : 1);
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      pace(1);
      if (onScreen(sitter.parentElement) || sitter.contains(document.activeElement)) return;
      const seat = seats.find(onScreen);
      if (!seat) return;
      hush();
      seat.append(sitter);
      if (fresh >= 2 && ignored < 2) offer();
    }, 250);
  }, { passive: true });

  stir();
  if (Object.keys(memory.seen).length && Date.now() - memory.last > 30 * 60 * 1000) {
    setTimeout(() => { if (inView() && !offered) offer("welcome back,"); }, 1800);
  }
})();
