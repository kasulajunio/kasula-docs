(function () {
  "use strict";

  const M = window.EZMath;
  const B = window.EZBiomes;
  const sound = new window.EZAudio();

  const STORE_KEY = "eclipse_zero_save_v2";
  const MEDALS = [
    { id: "first", label: "✦ 1ª Órbita" },
    { id: "eclipse", label: "◈ Eclipse" },
    { id: "combo5", label: "▲ Hiper ×5" },
    { id: "ambar", label: "☀ Âmbar" },
    { id: "shield", label: "⬡ Escudo" },
    { id: "hardcore", label: "★ Sem Mira" },
    { id: "warp", label: "◎ Warp" },
    { id: "blackhole", label: "◉ Singularidade" }
  ];

  const SHIPS = [
    {
      id: "vesper",
      name: "Vesper",
      unlock: null,
      hint: "Desbloqueada · equilíbrio clássico",
      color: "#f2fbf9",
      accent: "#80d8a5",
      trail: "#a7f9ee"
    },
    {
      id: "solaris",
      name: "Solaris",
      unlock: "eclipse",
      hint: "Faça 1 ECLIPSE perfeito",
      color: "#fff5d6",
      accent: "#eab75b",
      trail: "#ffd97d"
    },
    {
      id: "cobalto",
      name: "Cobalto",
      unlock: "combo5",
      hint: "Atinja Combo ×5 (MODO HIPER)",
      color: "#e6f0ff",
      accent: "#6ea8ff",
      trail: "#8fb8ff"
    },
    {
      id: "fenix",
      name: "Fênix",
      unlock: "ambar",
      hint: "Chegue à Nebulosa Âmbar",
      color: "#ffe8ea",
      accent: "#f48a94",
      trail: "#ff9e7d"
    },
    {
      id: "espectro",
      name: "Espectro",
      unlock: "shield",
      hint: "Seja salvo pelo Escudo Orbital",
      color: "#d9fffb",
      accent: "#6ef7e8",
      trail: "#a7f9ee"
    },
    {
      id: "zero",
      name: "Zero",
      unlock: "hardcore",
      hint: "5 órbitas com a mira desligada",
      color: "#ffffff",
      accent: "#eab75b",
      trail: "#f2fbf9"
    }
  ];

  const $ = (id) => document.getElementById(id);

  const canvas = $("game");
  const ctx = canvas.getContext("2d");

  const ui = {
    hud: $("hud"),
    score: $("hud-score"),
    orbits: $("hud-orbits"),
    biome: $("hud-biome"),
    combo: $("hud-combo"),
    challenge: $("hud-challenge"),
    shieldMeter: $("shield-meter"),
    pips: [$("pip-0"), $("pip-1"), $("pip-2")],
    btnMute: $("btn-mute"),
    btnPause: $("btn-pause"),
    btnFocus: $("btn-focus"),
    focusFill: $("focus-fill"),
    tapHint: $("tap-hint"),
    biomeBanner: $("biome-banner"),
    screenTitle: $("screen-title"),
    screenHangar: $("screen-hangar"),
    screenRanks: $("screen-ranks"),
    screenPause: $("screen-pause"),
    screenOver: $("screen-over"),
    titleTagline: $("title-tagline"),
    titleChallenge: $("title-challenge"),
    modeEndless: $("mode-endless"),
    modeDaily: $("mode-daily"),
    bestEndless: $("best-endless"),
    bestDaily: $("best-daily"),
    btnPlay: $("btn-play"),
    btnOpenHangar: $("btn-open-hangar"),
    btnCloseHangar: $("btn-close-hangar"),
    hangarCount: $("hangar-count"),
    shipsGrid: $("ships-grid"),
    btnOpenRanks: $("btn-open-ranks"),
    btnCloseRanks: $("btn-close-ranks"),
    careerStrip: $("career-strip"),
    rankList: $("rank-list"),
    optAim: $("opt-aim"),
    optSound: $("opt-sound"),
    optGhost: $("opt-ghost"),
    medalsRow: $("medals-row"),
    btnResume: $("btn-resume"),
    btnPauseRestart: $("btn-pause-restart"),
    btnPauseMenu: $("btn-pause-menu"),
    overModeLabel: $("over-mode-label"),
    overReason: $("over-reason"),
    overScore: $("over-score"),
    overBest: $("over-best"),
    overOrbits: $("over-orbits"),
    overCombo: $("over-combo"),
    overEclipses: $("over-eclipses"),
    overBiome: $("over-biome"),
    overUnlock: $("over-unlock"),
    btnRetry: $("btn-retry"),
    btnShareText: $("btn-share-text"),
    btnShareCard: $("btn-share-card"),
    btnOverMenu: $("btn-over-menu"),
    toast: $("toast")
  };

  function loadSave() {
    const fallback = {
      bestEndless: 0,
      daily: {},
      medals: {},
      ship: "vesper",
      topRuns: [],
      career: { runs: 0, totalOrbits: 0, totalEclipses: 0 },
      ghostEndless: [],
      ghostDaily: {},
      opts: { aim: true, sound: true, ghost: true }
    };
    try {
      const raw = localStorage.getItem(STORE_KEY) || localStorage.getItem("eclipse_zero_save_v1");
      if (!raw) return fallback;
      const p = JSON.parse(raw);
      return {
        ...fallback,
        ...p,
        opts: { ...fallback.opts, ...(p.opts || {}) },
        career: { ...fallback.career, ...(p.career || {}) },
        daily: p.daily || {},
        medals: p.medals || {},
        topRuns: Array.isArray(p.topRuns) ? p.topRuns : [],
        ghostDaily: p.ghostDaily || {}
      };
    } catch {
      return fallback;
    }
  }

  let save = loadSave();

  function persistSave() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(save));
    } catch {
      // Storage indisponível.
    }
  }

  function isShipUnlocked(ship) {
    return !ship.unlock || Boolean(save.medals[ship.unlock]);
  }

  function getShip() {
    const found = SHIPS.find((s) => s.id === save.ship);
    return found && isShipUnlocked(found) ? found : SHIPS[0];
  }

  // Lê desafio opcional da URL (?seed=ABC123&target=5000)
  function parseChallengeFromUrl() {
    try {
      const params = new URLSearchParams(window.location.search || "");
      const rawSeed = (params.get("seed") || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 16);
      const target = Math.max(0, Math.min(9999999, parseInt(params.get("target") || "0", 10) || 0));
      if (rawSeed) {
        const prefix = /^\d{4}-\d{2}-\d{2}$/.test(rawSeed) ? "eclipse-zero-" : "ez-ch-";
        return { seedCode: rawSeed, seed: M.hashString(prefix + rawSeed), target };
      }
    } catch {
      // Ignora.
    }
    return null;
  }

  let activeChallenge = parseChallengeFromUrl();
  let currentSeedCode = "";

  // Estado global
  let viewW = 800;
  let viewH = 600;
  let dpr = 1;
  let gameState = "title"; // title | playing | paused | over
  let playMode = activeChallenge ? "challenge" : "endless"; // endless | daily | challenge
  let rng = M.mulberry32(1);
  let lastTime = 0;
  let elapsed = 0;
  let slowMo = 0;
  let hitStop = 0;
  let shake = 0;
  let chroma = 0;
  let flashAlpha = 0;
  let flashColor = "#a7f9ee";
  let biomeBannerTimer = 0;
  let toastTimer = null;
  let overCooldown = 0;

  // Foco temporal
  let focusEnergy = 1; // 0..1
  let focusHeld = false;

  // Estrelas e estrelas cadentes
  const stars = [];
  const meteors = [];
  let meteorTimer = 1.8;

  function initStars() {
    stars.length = 0;
    const srng = M.mulberry32(424242);
    const layers = [
      { count: 72, parallax: 0.08, rMin: 0.7, rMax: 1.5, aMin: 0.22, aMax: 0.5 },
      { count: 56, parallax: 0.18, rMin: 1.0, rMax: 2.1, aMin: 0.32, aMax: 0.7 },
      { count: 28, parallax: 0.34, rMin: 1.5, rMax: 2.8, aMin: 0.45, aMax: 0.9 }
    ];
    for (const L of layers) {
      for (let i = 0; i < L.count; i++) {
        stars.push({
          x: srng() * 2000,
          y: srng() * 2000,
          r: M.lerp(L.rMin, L.rMax, srng()),
          a: M.lerp(L.aMin, L.aMax, srng()),
          p: L.parallax,
          phase: srng() * Math.PI * 2,
          tint: srng() > 0.84 ? "#eab75b" : srng() > 0.55 ? "#a7f9ee" : "#f2fbf9"
        });
      }
    }
  }

  // Câmera
  const cam = { x: 0, y: 0, zoom: 1, tx: 0, ty: 0, tzoom: 1 };

  // Entidades
  let planets = [];
  let shards = [];
  let gates = [];
  let particles = [];
  let rings = [];
  let popups = [];
  let trail = [];
  let runGhost = [];
  let ghostPlayback = [];
  let ghostSampleTimer = 0;
  let runTime = 0;
  let autoJumpCooldown = 0;
  let historyIcons = [];

  let score = 0;
  let orbits = 0;
  let combo = 0;
  let maxCombo = 1;
  let eclipses = 0;
  let shardCount = 0;
  let hasShield = false;
  let currentBiomeId = "costa";
  let newlyUnlocked = [];
  let lastWarnBucket = 0;
  let wasHyper = false;

  const probe = {
    mode: "orbit",
    x: 0,
    y: 0,
    prevX: 0,
    prevY: 0,
    vx: 0,
    vy: 0,
    angle: -Math.PI / 2,
    displayR: 58,
    planetIdx: 0,
    lastPlanetIdx: 0,
    flyTime: 0,
    launchedPerfect: false,
    launchedTurbo: false,
    launchedAngle: 0
  };

  function showToast(msg) {
    ui.toast.textContent = msg;
    ui.toast.classList.add("is-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ui.toast.classList.remove("is-show"), 2200);
  }

  function resize() {
    viewW = Math.max(320, window.innerWidth || 800);
    viewH = Math.max(320, window.innerHeight || 600);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
  }

  function makePlanet(idx, x, y, prevDir) {
    const diff = M.clamp(idx / 28, 0, 1);
    const coreR = idx === 0 ? 28 : Math.round(M.lerp(20, 31, rng()) * M.lerp(1, 0.88, diff));
    const orbitR = coreR + Math.round(M.lerp(36, 28, diff) + rng() * 6);
    const captureR = orbitR + Math.round(M.lerp(30, 22, diff));

    let type = "normal";
    if (idx >= 2) {
      const roll = rng();
      if (idx >= 9 && roll < 0.14 + diff * 0.08) type = "blackhole";
      else if (roll < 0.36 + diff * 0.1) type = "eclipse";
      else if (idx >= 4 && roll < 0.54 + diff * 0.14) type = "unstable";
      else if (idx >= 6 && roll < 0.66 + diff * 0.1) type = "reverse";
    }

    const dir = type === "reverse" ? -prevDir : (idx === 0 ? 1 : (rng() > 0.5 ? 1 : -1));
    const speedBoost = type === "blackhole" ? 1.24 : 1;
    const baseSpeed = (M.lerp(2.05, 3.05, diff) + (rng() - 0.5) * 0.25) * speedBoost;
    const angVel = baseSpeed * (58 / orbitR) ** 0.55;

    const craters = [];
    const cCount = type === "blackhole" ? 0 : 2 + Math.floor(rng() * 3);
    for (let i = 0; i < cCount; i++) {
      const ca = rng() * Math.PI * 2;
      const cr = rng() * coreR * 0.48;
      craters.push({ dx: Math.cos(ca) * cr, dy: Math.sin(ca) * cr, r: M.lerp(2.2, coreR * 0.22, rng()) });
    }

    return {
      idx,
      x,
      y,
      coreR: type === "blackhole" ? Math.max(18, coreR - 2) : coreR,
      orbitR,
      captureR,
      type,
      dir,
      angVel,
      heat: 0,
      heatRate: 1 / (type === "blackhole" ? 2.15 : M.lerp(3.2, 2.25, diff)),
      visited: idx === 0,
      hasRing: type !== "blackhole" && idx > 0 && rng() > 0.62,
      ringTilt: (rng() - 0.5) * 0.9,
      craters,
      pulse: rng() * Math.PI * 2
    };
  }

  function idealLaunchAngle(from, to) {
    if (!from || !to) return null;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const d = Math.hypot(dx, dy);
    if (d <= from.orbitR + 12) return null;
    const phi = Math.atan2(dy, dx);
    const alpha = Math.acos(M.clamp(from.orbitR / d, -1, 1));
    return phi - from.dir * alpha;
  }

  function spawnNextPlanet() {
    const prev = planets[planets.length - 1];
    const idx = prev.idx + 1;
    const diff = M.clamp(idx / 30, 0, 1);

    let x = prev.x;
    let y = prev.y - 250;
    for (let tries = 0; tries < 10; tries++) {
      const dist = M.lerp(232, 330, diff) + (rng() - 0.35) * 55;
      const spread = idx === 1 ? 0.36 : 0.72;
      const heading = -Math.PI / 2 + (rng() * 2 - 1) * spread;
      const cx = prev.x + Math.cos(heading) * dist;
      const cy = prev.y + Math.sin(heading) * dist;
      const ok = planets.slice(-3).every((p) => M.dist(p.x, p.y, cx, cy) > p.captureR + 120);
      x = cx;
      y = cy;
      if (ok) break;
    }

    const p = makePlanet(idx, x, y, prev.dir);
    planets.push(p);

    const ang = idealLaunchAngle(prev, p);
    if (ang !== null) {
      const sx = prev.x + Math.cos(ang) * prev.orbitR;
      const sy = prev.y + Math.sin(ang) * prev.orbitR;
      // Portal de Warp a cada 8 órbitas
      if (idx >= 8 && idx % 8 === 0) {
        const gx = M.lerp(sx, p.x, 0.5);
        const gy = M.lerp(sy, p.y, 0.5);
        gates.push({
          x: gx,
          y: gy,
          angle: Math.atan2(p.y - sy, p.x - sx) + Math.PI / 2,
          used: false,
          planetIdx: idx,
          phase: rng() * Math.PI * 2
        });
      } else if (idx >= 1 && rng() < 0.65) {
        const t = M.lerp(0.42, 0.58, rng());
        shards.push({
          x: M.lerp(sx, p.x, t),
          y: M.lerp(sy, p.y, t),
          collected: false,
          phase: rng() * Math.PI * 2,
          planetIdx: idx
        });
      }
    }
  }

  function ensureWorldAhead(centerIdx) {
    while (planets.length <= centerIdx + 5) spawnNextPlanet();
    if (centerIdx > 4) {
      const minKeep = centerIdx - 3;
      shards = shards.filter((s) => !s.collected && s.planetIdx >= minKeep);
      gates = gates.filter((g) => !g.used && g.planetIdx >= minKeep);
    }
  }

  function resetWorld(seedValue, isTitle) {
    rng = M.mulberry32(seedValue);
    planets = [];
    shards = [];
    gates = [];
    particles = [];
    rings = [];
    popups = [];
    trail = [];
    runGhost = [];
    ghostSampleTimer = 0;
    runTime = 0;
    slowMo = 0;
    hitStop = 0;
    shake = 0;
    chroma = 0;
    flashAlpha = 0;
    biomeBannerTimer = 0;
    autoJumpCooldown = 1.2;
    historyIcons = [];
    focusEnergy = 1;
    focusHeld = false;
    sound.setFocus(false);

    score = 0;
    orbits = 0;
    combo = 0;
    maxCombo = 1;
    eclipses = 0;
    shardCount = 0;
    hasShield = false;
    currentBiomeId = "costa";
    newlyUnlocked = [];
    lastWarnBucket = 0;
    wasHyper = false;

    const first = makePlanet(0, 0, 0, 1);
    planets.push(first);
    ensureWorldAhead(0);

    probe.mode = "orbit";
    probe.planetIdx = 0;
    probe.lastPlanetIdx = 0;
    probe.angle = Math.PI * 0.25;
    probe.displayR = first.orbitR;
    probe.x = first.x + Math.cos(probe.angle) * first.orbitR;
    probe.y = first.y + Math.sin(probe.angle) * first.orbitR;
    probe.prevX = probe.x;
    probe.prevY = probe.y;
    probe.vx = 0;
    probe.vy = 0;
    probe.flyTime = 0;
    probe.launchedPerfect = false;
    probe.launchedTurbo = false;

    if (!isTitle) {
      const key = M.todayKey();
      ghostPlayback = playMode === "daily" ? (save.ghostDaily[key] || []) : (save.ghostEndless || []);
    } else {
      ghostPlayback = [];
    }

    updateCameraTarget(true);
    updateHud();
  }

  function spawnBurst(x, y, color, count, speedMin, speedMax, sizeMin = 1.8, sizeMax = 4.2) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = M.lerp(speedMin, speedMax, Math.random());
      particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: M.lerp(0.32, 0.8, Math.random()),
        r: M.lerp(sizeMin, sizeMax, Math.random()),
        color
      });
    }
  }

  function spawnRing(x, y, startR, endR, color, dur = 0.48, width = 2.6) {
    rings.push({ x, y, r: startR, startR, endR, color, t: 0, dur, width });
  }

  function spawnPopup(x, y, text, color, scale = 1) {
    popups.push({ x, y, text, color, scale, t: 0, dur: 1.0 });
  }

  function showBiomeBanner(name) {
    ui.biomeBanner.textContent = name;
    ui.biomeBanner.classList.add("is-visible");
    biomeBannerTimer = 2.2;
  }

  function unlockMedal(id) {
    if (gameState !== "playing") return;
    if (save.medals[id]) return;
    save.medals[id] = true;
    const def = MEDALS.find((m) => m.id === id);
    if (def) newlyUnlocked.push(def.label);
    const unlockedShip = SHIPS.find((s) => s.unlock === id);
    if (unlockedShip) {
      newlyUnlocked.push(`Nave ${unlockedShip.name}!`);
      sound.unlockChime();
      showToast(`Nova nave desbloqueada: ${unlockedShip.name}!`);
    }
    persistSave();
  }

  function addScore(pts) {
    const mult = save.opts.aim ? 1 : 1.25;
    score += Math.round(pts * mult);
  }

  function isInEclipseArc(planet, nextPlanet, angle) {
    if (!planet || planet.type !== "eclipse" || !nextPlanet) return false;
    const ideal = idealLaunchAngle(planet, nextPlanet);
    if (ideal === null) return false;
    return Math.abs(M.angleDiff(angle, ideal)) <= 0.28;
  }

  function rayHitsCircle(ox, oy, dx, dy, cx, cy, r) {
    const fx = cx - ox;
    const fy = cy - oy;
    const proj = fx * dx + fy * dy;
    if (proj <= 0 || proj > 740) return null;
    const cxp = ox + dx * proj;
    const cyp = oy + dy * proj;
    return (cx - cxp) ** 2 + (cy - cyp) ** 2 <= r * r ? proj : null;
  }

  function distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) return Math.hypot(px - x1, py - y1);
    const t = M.clamp(((px - x1) * dx + (py - y1) * dy) / len2, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function launchProbe(silent = false) {
    if (probe.mode !== "orbit") return;
    const p = planets[probe.planetIdx];
    const next = planets[probe.planetIdx + 1];

    const tx = -Math.sin(probe.angle) * p.dir;
    const ty = Math.cos(probe.angle) * p.dir;
    const perfect = isInEclipseArc(p, next, probe.angle);
    const turbo = p.type === "blackhole";
    const speed = Math.max(415, p.angVel * p.orbitR * 1.52) * (turbo ? 1.32 : perfect ? 1.12 : 1);

    probe.mode = "fly";
    probe.lastPlanetIdx = p.idx;
    probe.x = p.x + Math.cos(probe.angle) * p.orbitR;
    probe.y = p.y + Math.sin(probe.angle) * p.orbitR;
    probe.prevX = probe.x;
    probe.prevY = probe.y;
    probe.vx = tx * speed;
    probe.vy = ty * speed;
    probe.flyTime = 0;
    probe.launchedPerfect = perfect;
    probe.launchedTurbo = turbo;
    probe.launchedAngle = Math.atan2(ty, tx);

    const col = turbo ? "#ffffff" : perfect ? "#eab75b" : getShip().trail;
    spawnRing(probe.x, probe.y, 6, turbo ? 78 : perfect ? 58 : 34, col, 0.34, turbo || perfect ? 3.2 : 2);
    spawnBurst(probe.x, probe.y, col, turbo ? 22 : perfect ? 16 : 8, 55, turbo ? 260 : 195, 1.5, 3.6);

    if (!silent) {
      sound.launch(perfect, turbo);
      ui.tapHint.classList.remove("is-visible");
      if (turbo) {
        addScore(250);
        shake = Math.max(shake, 10);
        chroma = 7;
        slowMo = 0.09;
        flashAlpha = 0.16;
        flashColor = "#a7f9ee";
        spawnPopup(p.x, p.y - p.orbitR - 20, "SINGULARIDADE! +250", "#ffffff", 1.2);
        unlockMedal("blackhole");
        updateHud();
        if (navigator.vibrate) navigator.vibrate([16, 18, 22]);
      } else if (perfect) {
        shake = Math.max(shake, 6);
        chroma = 5;
        slowMo = 0.11;
        flashAlpha = 0.13;
        flashColor = "#eab75b";
        if (navigator.vibrate) navigator.vibrate(14);
      }
    }
  }

  function capturePlanet(target, distAtHit) {
    const skipped = target.idx - probe.lastPlanetIdx;
    probe.mode = "orbit";
    probe.planetIdx = target.idx;
    probe.angle = Math.atan2(probe.y - target.y, probe.x - target.x);
    probe.displayR = M.clamp(distAtHit, target.coreR + 14, target.captureR);
    probe.flyTime = 0;
    lastWarnBucket = 0;

    if (target.type !== "reverse") {
      const rx = probe.x - target.x;
      const ry = probe.y - target.y;
      const cross = rx * probe.vy - ry * probe.vx;
      target.dir = cross >= 0 ? 1 : -1;
    }

    const isNew = !target.visited;
    target.visited = true;

    const biome = B.getBiomeForOrbit(target.idx);
    spawnRing(target.x, target.y, target.orbitR * 0.85, target.orbitR + 58, biome.accentHex, 0.45, 2.8);
    spawnBurst(probe.x, probe.y, getShip().trail, 14, 55, 220, 1.6, 3.6);

    if (gameState !== "playing") {
      autoJumpCooldown = 0.9 + Math.random() * 0.8;
      if (target.idx >= 14) resetWorld(Math.floor(Math.random() * 99999), true);
      else ensureWorldAhead(target.idx);
      return;
    }

    if (isNew) {
      orbits = Math.max(orbits, target.idx);
      save.career.totalOrbits++;
      combo += probe.launchedPerfect ? 2 : 1;
      maxCombo = Math.max(maxCombo, combo);

      // Recarrega Foco Temporal
      focusEnergy = M.clamp(focusEnergy + (probe.launchedPerfect ? 0.36 : 0.18), 0, 1);

      let pts = 100 + combo * 20;
      const isGraze = distAtHit <= target.coreR + 24;

      if (probe.launchedPerfect) {
        eclipses++;
        save.career.totalEclipses++;
        pts += 120;
        hitStop = 0.045;
        shake = Math.max(shake, 8.5);
        chroma = 6;
        spawnRing(target.x, target.y, target.coreR, target.orbitR + 96, "#eab75b", 0.56, 3.6);
        spawnPopup(target.x, target.y - target.orbitR - 18, `ECLIPSE! +${Math.round(pts * (save.opts.aim ? 1 : 1.25))}`, "#eab75b", 1.25);
        sound.eclipse(combo);
        historyIcons.push("🟡");
        unlockMedal("eclipse");
        if (navigator.vibrate) navigator.vibrate([12, 20, 18]);
      } else {
        shake = Math.max(shake, 3.8);
        spawnPopup(target.x, target.y - target.orbitR - 14, `+${Math.round(pts * (save.opts.aim ? 1 : 1.25))}`, biome.secondary, 1.0);
        sound.capture(combo);
        historyIcons.push(target.type === "blackhole" ? "🟣" : target.type === "unstable" ? "🟠" : "🟢");
        if (navigator.vibrate) navigator.vibrate(8);
      }

      if (skipped >= 2) {
        addScore(300 * (skipped - 1));
        spawnPopup(target.x, target.y - target.orbitR - 46, "SALTO DUPLO! +300", "#a7f9ee", 1.15);
        historyIcons[historyIcons.length - 1] = "⚡";
      }

      if (isGraze) {
        addScore(75);
        spawnPopup(probe.x, probe.y - 26, "RASANTE +75", "#f2fbf9", 0.92);
        sound.graze();
      }

      addScore(pts);

      if (combo >= 5 && !wasHyper) {
        wasHyper = true;
        showBiomeBanner("MODO HIPER");
        flashAlpha = 0.14;
        flashColor = "#eab75b";
      }

      if (orbits >= 1) unlockMedal("first");
      if (combo >= 5) unlockMedal("combo5");
      if (!save.opts.aim && orbits >= 5) unlockMedal("hardcore");

      const nextBiome = B.getBiomeForOrbit(orbits);
      if (nextBiome.id !== currentBiomeId) {
        currentBiomeId = nextBiome.id;
        showBiomeBanner(nextBiome.name);
        if (nextBiome.id === "ambar") unlockMedal("ambar");
      }
    } else {
      combo = 0;
      wasHyper = false;
      sound.capture(0);
    }

    ensureWorldAhead(target.idx);
    updateHud();
  }

  function rescueWithShield(reason) {
    hasShield = false;
    shardCount = 0;
    sound.shieldBreak();
    shake = 11;
    chroma = 6;
    flashAlpha = 0.24;
    flashColor = "#a7f9ee";
    spawnRing(probe.x, probe.y, 12, 120, "#a7f9ee", 0.5, 4);
    spawnBurst(probe.x, probe.y, "#a7f9ee", 26, 95, 340, 2, 4.8);
    unlockMedal("shield");

    const anchor = reason === "collapse"
      ? planets[probe.planetIdx]
      : (planets[probe.lastPlanetIdx] || planets[probe.planetIdx]);
    anchor.heat = 0;
    if (reason === "collapse") {
      const next = planets[anchor.idx + 1];
      const ideal = idealLaunchAngle(anchor, next);
      if (ideal !== null) probe.angle = ideal;
      probe.planetIdx = anchor.idx;
      probe.mode = "orbit";
      launchProbe(false);
    } else {
      probe.mode = "orbit";
      probe.planetIdx = anchor.idx;
      probe.displayR = anchor.orbitR;
      probe.angle = Math.atan2(probe.y - anchor.y, probe.x - anchor.x);
      probe.x = anchor.x + Math.cos(probe.angle) * anchor.orbitR;
      probe.y = anchor.y + Math.sin(probe.angle) * anchor.orbitR;
      probe.flyTime = 0;
      trail.length = 0;
    }

    spawnPopup(probe.x, probe.y - 34, "ESCUDO SALVOU!", "#a7f9ee", 1.15);
    updateHud();
  }

  function triggerGameOver(reason) {
    if (gameState !== "playing") return;
    gameState = "over";
    overCooldown = 0.45;
    focusHeld = false;
    sound.setFocus(false);
    sound.gameOver();
    shake = 14;
    chroma = 9;
    flashAlpha = 0.28;
    flashColor = "#f48a94";
    spawnBurst(probe.x, probe.y, "#f48a94", 34, 80, 360, 2, 5.2);
    spawnRing(probe.x, probe.y, 10, 130, "#f48a94", 0.55, 3.2);
    if (navigator.vibrate) navigator.vibrate([25, 30, 40]);

    save.career.runs++;

    if (score > 0) {
      save.topRuns.push({
        score,
        orbits,
        mode: playMode === "daily" ? "Diário" : playMode === "challenge" ? "Desafio" : "Infinito",
        date: M.todayLabel()
      });
      save.topRuns.sort((a, b) => b.score - a.score);
      save.topRuns = save.topRuns.slice(0, 5);
    }

    let isRecord = false;
    let best = 0;
    const key = M.todayKey();
    if (playMode === "daily") {
      const prev = save.daily[key] || 0;
      if (score > prev) {
        save.daily[key] = score;
        save.ghostDaily[key] = runGhost.slice(0, 2400);
        isRecord = true;
      }
      best = save.daily[key] || 0;
    } else {
      if (score > (save.bestEndless || 0)) {
        save.bestEndless = score;
        save.ghostEndless = runGhost.slice(0, 2400);
        isRecord = true;
      }
      best = save.bestEndless || 0;
    }
    persistSave();

    const biome = B.getBiomeForOrbit(orbits);
    const beatChallenge = activeChallenge && activeChallenge.target > 0 && score > activeChallenge.target;

    ui.overModeLabel.textContent = playMode === "daily"
      ? `DESAFIO DO DIA · ${M.todayLabel()}`
      : playMode === "challenge"
        ? `DESAFIO · SEED ${activeChallenge.seedCode}`
        : "MODO INFINITO";
    ui.overReason.textContent = beatChallenge ? `DESAFIO BATIDO! (+${(score - activeChallenge.target).toLocaleString("pt-BR")})` : reason;
    ui.overReason.style.color = beatChallenge ? "#80d8a5" : "";
    ui.overScore.textContent = score.toLocaleString("pt-BR");
    ui.overBest.textContent = isRecord ? "NOVO RECORDE!" : `Recorde: ${best.toLocaleString("pt-BR")}`;
    ui.overOrbits.textContent = String(orbits);
    ui.overCombo.textContent = `×${maxCombo}`;
    ui.overEclipses.textContent = String(eclipses);
    ui.overBiome.textContent = biome.name.split(" ")[0];
    ui.overUnlock.textContent = newlyUnlocked.length ? `Desbloqueado: ${newlyUnlocked.join(" · ")}` : "";

    ui.hud.classList.remove("is-visible");
    ui.btnFocus.classList.remove("is-visible");
    ui.tapHint.classList.remove("is-visible");
    ui.screenOver.classList.add("is-visible");
    renderTitleMeta();
  }

  function updateCameraTarget(instant = false) {
    let focusX = probe.x;
    let focusY = probe.y;
    let desiredZoom = M.clamp(Math.min(viewW, viewH) / 540, 0.72, 1.15);

    if (probe.mode === "orbit") {
      const cur = planets[probe.planetIdx];
      const next = planets[probe.planetIdx + 1];
      if (cur && next) {
        focusX = M.lerp(cur.x, next.x, 0.44);
        focusY = M.lerp(cur.y, next.y, 0.44);
        const spanX = Math.abs(next.x - cur.x) + cur.orbitR + next.captureR + 170;
        const spanY = Math.abs(next.y - cur.y) + cur.orbitR + next.captureR + 240;
        desiredZoom = M.clamp(Math.min(viewW / spanX, viewH / spanY), 0.58, 1.16);
      }
    } else {
      const next = planets[probe.lastPlanetIdx + 1];
      if (next) {
        focusX = M.lerp(probe.x, next.x, 0.25) + probe.vx * 0.12;
        focusY = M.lerp(probe.y, next.y, 0.25) + probe.vy * 0.12;
      }
      desiredZoom = M.clamp(Math.min(viewW, viewH) / 560, 0.66, 1.08);
    }

    cam.tx = focusX;
    cam.ty = focusY;
    cam.tzoom = desiredZoom;

    if (instant) {
      cam.x = focusX;
      cam.y = focusY;
      cam.zoom = desiredZoom;
    }
  }

  function updateHud() {
    ui.score.textContent = score.toLocaleString("pt-BR");
    ui.orbits.textContent = orbits === 1 ? "1 órbita" : `${orbits} órbitas`;
    ui.biome.textContent = B.getBiomeForOrbit(orbits).name;

    const hyper = combo >= 5;
    ui.combo.classList.toggle("is-hyper", hyper);
    if (hyper) ui.combo.textContent = `HIPER ×${combo}${save.opts.aim ? "" : " · +25%"}`;
    else if (combo >= 2) ui.combo.textContent = `COMBO ×${combo}${save.opts.aim ? "" : " · +25%"}`;
    else ui.combo.textContent = save.opts.aim ? "" : "HARDCORE +25%";

    if (playMode === "challenge" && activeChallenge && activeChallenge.target > 0) {
      ui.challenge.textContent = score > activeChallenge.target
        ? `✓ Meta ${activeChallenge.target.toLocaleString("pt-BR")} superada`
        : `Meta: ${activeChallenge.target.toLocaleString("pt-BR")} pts`;
    } else {
      ui.challenge.textContent = "";
    }

    ui.shieldMeter.classList.toggle("is-armed", hasShield);
    for (let i = 0; i < 3; i++) ui.pips[i].classList.toggle("is-on", hasShield || i < shardCount);

    ui.focusFill.style.width = `${Math.round(focusEnergy * 100)}%`;
    ui.btnFocus.classList.toggle("is-empty", focusEnergy < 0.06);
  }

  function renderHangar() {
    ui.shipsGrid.textContent = "";
    const active = getShip().id;
    let count = 0;
    for (const s of SHIPS) {
      const ok = isShipUnlocked(s);
      if (ok) count++;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `ship-tile ${ok ? (s.id === active ? "is-selected" : "") : "is-locked"}`;

      const head = document.createElement("div");
      head.className = "ship-head";
      const name = document.createElement("span");
      name.className = "ship-name";
      name.textContent = ok ? s.name : `🔒 ${s.name}`;
      const sw = document.createElement("span");
      sw.className = "ship-swatch";
      sw.style.background = `linear-gradient(135deg, ${s.color}, ${s.accent})`;
      head.appendChild(name);
      head.appendChild(sw);

      const desc = document.createElement("span");
      desc.className = "ship-desc";
      desc.textContent = ok ? (s.id === active ? "Equipada" : "Toque para equipar") : s.hint;

      btn.appendChild(head);
      btn.appendChild(desc);
      if (ok) {
        btn.addEventListener("click", () => {
          save.ship = s.id;
          persistSave();
          renderHangar();
          showToast(`Nave ${s.name} equipada`);
        });
      }
      ui.shipsGrid.appendChild(btn);
    }
    ui.hangarCount.textContent = `${count}/${SHIPS.length}`;
  }

  function renderRanks() {
    ui.careerStrip.textContent = "";
    [
      ["PARTIDAS", save.career.runs || 0],
      ["ÓRBITAS", save.career.totalOrbits || 0],
      ["ECLIPSES", save.career.totalEclipses || 0]
    ].forEach(([lbl, val]) => {
      const box = document.createElement("div");
      box.className = "career-box";
      const sp = document.createElement("span");
      sp.textContent = lbl;
      const st = document.createElement("strong");
      st.textContent = Number(val).toLocaleString("pt-BR");
      box.appendChild(sp);
      box.appendChild(st);
      ui.careerStrip.appendChild(box);
    });

    ui.rankList.textContent = "";
    if (!save.topRuns.length) {
      const empty = document.createElement("div");
      empty.className = "rank-row";
      empty.textContent = "Nenhuma partida registrada ainda.";
      ui.rankList.appendChild(empty);
    } else {
      save.topRuns.forEach((r, i) => {
        const row = document.createElement("div");
        row.className = "rank-row";
        const left = document.createElement("span");
        left.textContent = `#${i + 1} · ${r.mode} · ${r.orbits} órb · ${r.date}`;
        const right = document.createElement("strong");
        right.textContent = `${Number(r.score).toLocaleString("pt-BR")} pts`;
        row.appendChild(left);
        row.appendChild(right);
        ui.rankList.appendChild(row);
      });
    }

    ui.medalsRow.textContent = "";
    for (const m of MEDALS) {
      const span = document.createElement("span");
      span.className = `medal ${save.medals[m.id] ? "is-earned" : ""}`;
      span.textContent = m.label;
      ui.medalsRow.appendChild(span);
    }
  }

  function renderTitleMeta() {
    ui.bestEndless.textContent = `Melhor: ${(save.bestEndless || 0).toLocaleString("pt-BR")}`;
    const dBest = save.daily[M.todayKey()] || 0;
    ui.bestDaily.textContent = dBest > 0 ? `${M.todayLabel()} · ${dBest.toLocaleString("pt-BR")}` : M.todayLabel();

    if (activeChallenge) {
      ui.titleChallenge.classList.add("is-visible");
      ui.titleChallenge.textContent = activeChallenge.target > 0
        ? `DESAFIO RECEBIDO · BATA ${activeChallenge.target.toLocaleString("pt-BR")} PTS`
        : `SEED DE DESAFIO: ${activeChallenge.seedCode}`;
      ui.btnPlay.textContent = "ACEITAR DESAFIO";
    } else {
      ui.titleChallenge.classList.remove("is-visible");
      ui.btnPlay.textContent = "JOGAR";
    }

    ui.optAim.textContent = save.opts.aim ? "Mira: ligada" : "Mira: desligada (+25%)";
    ui.optAim.classList.toggle("is-on", save.opts.aim);
    ui.optAim.setAttribute("aria-pressed", String(save.opts.aim));

    ui.optSound.textContent = save.opts.sound ? "Som: ligado" : "Som: mudo";
    ui.optSound.classList.toggle("is-on", save.opts.sound);
    ui.optSound.setAttribute("aria-pressed", String(save.opts.sound));

    ui.optGhost.textContent = save.opts.ghost ? "Ghost: ligado" : "Ghost: desligado";
    ui.optGhost.classList.toggle("is-on", save.opts.ghost);
    ui.optGhost.setAttribute("aria-pressed", String(save.opts.ghost));

    ui.btnMute.classList.toggle("is-muted", !save.opts.sound);
    ui.btnMute.textContent = save.opts.sound ? "♪" : "✕";

    const unlocked = SHIPS.filter(isShipUnlocked).length;
    ui.hangarCount.textContent = `${unlocked}/${SHIPS.length}`;
  }

  function step(rawDt, nowMs) {
    elapsed += rawDt;

    if (gameState === "over" && overCooldown > 0) {
      overCooldown = Math.max(0, overCooldown - rawDt);
    }

    if (hitStop > 0) {
      hitStop = Math.max(0, hitStop - rawDt);
      return;
    }

    const usingFocus = gameState === "playing" && focusHeld && focusEnergy > 0.02;
    sound.setFocus(usingFocus);
    ui.btnFocus.classList.toggle("is-active", usingFocus);
    if (usingFocus) {
      focusEnergy = Math.max(0, focusEnergy - rawDt * 0.42);
      ui.focusFill.style.width = `${Math.round(focusEnergy * 100)}%`;
      ui.btnFocus.classList.toggle("is-empty", focusEnergy < 0.06);
    } else if (gameState === "playing" && focusEnergy < 1) {
      focusEnergy = Math.min(1, focusEnergy + rawDt * 0.03);
      ui.focusFill.style.width = `${Math.round(focusEnergy * 100)}%`;
      ui.btnFocus.classList.toggle("is-empty", focusEnergy < 0.06);
    }

    let dt = rawDt;
    if (slowMo > 0) {
      slowMo = Math.max(0, slowMo - rawDt);
      dt *= 0.4;
    }
    if (usingFocus) dt *= 0.36;

    shake = Math.max(0, shake - rawDt * 30);
    chroma = Math.max(0, chroma - rawDt * 24);
    flashAlpha = Math.max(0, flashAlpha - rawDt * 0.9);
    if (biomeBannerTimer > 0) {
      biomeBannerTimer -= rawDt;
      if (biomeBannerTimer <= 0) ui.biomeBanner.classList.remove("is-visible");
    }

    // Estrelas cadentes decorativas
    meteorTimer -= rawDt;
    if (meteorTimer <= 0) {
      meteorTimer = M.lerp(2.2, 5.4, Math.random());
      meteors.push({
        x: Math.random() * viewW * 1.1,
        y: -20,
        vx: -M.lerp(360, 640, Math.random()),
        vy: M.lerp(220, 420, Math.random()),
        life: 0.75
      });
    }
    for (let i = meteors.length - 1; i >= 0; i--) {
      const mt = meteors[i];
      mt.x += mt.vx * rawDt;
      mt.y += mt.vy * rawDt;
      mt.life -= rawDt;
      if (mt.life <= 0) meteors.splice(i, 1);
    }

    if (gameState === "playing") {
      runTime += dt;
      sound.beat(nowMs, combo);
      ghostSampleTimer += dt;
      if (ghostSampleTimer >= 0.08 && runGhost.length < 2400) {
        ghostSampleTimer -= 0.08;
        runGhost.push(Math.round(probe.x), Math.round(probe.y));
      }
    }

    probe.prevX = probe.x;
    probe.prevY = probe.y;

    if (probe.mode === "orbit") {
      const p = planets[probe.planetIdx];
      probe.angle += p.dir * p.angVel * dt;
      probe.displayR = M.lerp(probe.displayR, p.orbitR, 1 - Math.exp(-dt * 12));
      probe.x = p.x + Math.cos(probe.angle) * probe.displayR;
      probe.y = p.y + Math.sin(probe.angle) * probe.displayR;

      if (gameState === "title") {
        autoJumpCooldown -= dt;
        const next = planets[probe.planetIdx + 1];
        const ideal = idealLaunchAngle(p, next);
        if (autoJumpCooldown <= 0 && ideal !== null && Math.abs(M.angleDiff(probe.angle, ideal)) < 0.09) {
          launchProbe(true);
        }
      }

      if (gameState === "playing" && (p.type === "unstable" || p.type === "blackhole") && orbits > 0) {
        p.heat += p.heatRate * dt;
        if (p.heat > 0.56) {
          const bucket = Math.floor(p.heat * 10);
          if (bucket !== lastWarnBucket) {
            lastWarnBucket = bucket;
            sound.warnTick();
          }
          shake = Math.max(shake, (p.heat - 0.52) * 5);
        }
        if (p.heat >= 1) {
          if (hasShield) rescueWithShield("collapse");
          else triggerGameOver(p.type === "blackhole" ? "Engolido pelo buraco negro" : "O astro colapsou");
        }
      }
    } else if (gameState === "playing" || gameState === "title") {
      probe.flyTime += dt;

      let captured = null;
      let capturedDist = Infinity;
      const startScan = Math.max(0, probe.lastPlanetIdx - 1);
      for (let i = startScan; i < planets.length; i++) {
        const p = planets[i];
        if (p.idx === probe.lastPlanetIdx && probe.flyTime < 0.35) continue;
        const d = M.dist(probe.x, probe.y, p.x, p.y);
        if (d < p.captureR * 1.48 && d > p.captureR) {
          const pull = (1 - (d - p.captureR) / (p.captureR * 0.48)) * (p.type === "blackhole" ? 720 : 520);
          probe.vx += ((p.x - probe.x) / d) * pull * dt;
          probe.vy += ((p.y - probe.y) / d) * pull * dt;
        }
      }

      probe.x += probe.vx * dt;
      probe.y += probe.vy * dt;

      for (let i = startScan; i < planets.length; i++) {
        const p = planets[i];
        if (p.idx === probe.lastPlanetIdx && probe.flyTime < 0.35) continue;
        const segD = distToSegment(p.x, p.y, probe.prevX, probe.prevY, probe.x, probe.y);
        if (segD <= p.captureR && segD < capturedDist) {
          captured = p;
          capturedDist = segD;
        }
      }

      if (captured) {
        capturePlanet(captured, capturedDist);
      } else {
        // Portais de Warp
        for (const g of gates) {
          if (g.used) continue;
          if (distToSegment(g.x, g.y, probe.prevX, probe.prevY, probe.x, probe.y) <= 32) {
            g.used = true;
            spawnRing(g.x, g.y, 10, 95, "#a7f9ee", 0.48, 3.6);
            spawnRing(g.x, g.y, 6, 62, "#eab75b", 0.36, 2.4);
            spawnBurst(g.x, g.y, "#a7f9ee", 24, 80, 290, 2, 4.4);
            if (gameState === "playing") {
              addScore(500);
              focusEnergy = 1;
              chroma = 6;
              shake = Math.max(shake, 8);
              sound.warp();
              spawnPopup(g.x, g.y - 24, "WARP! +500", "#a7f9ee", 1.3);
              unlockMedal("warp");
              updateHud();
            }
          }
        }

        // Fragmentos
        for (const s of shards) {
          if (s.collected) continue;
          if (distToSegment(s.x, s.y, probe.prevX, probe.prevY, probe.x, probe.y) <= 24) {
            s.collected = true;
            spawnBurst(s.x, s.y, "#a7f9ee", 12, 40, 180, 1.6, 3.2);
            spawnRing(s.x, s.y, 4, 34, "#a7f9ee", 0.3, 2);
            if (gameState === "playing") {
              addScore(60);
              if (!hasShield) {
                shardCount++;
                if (shardCount >= 3) {
                  shardCount = 0;
                  hasShield = true;
                  sound.shieldUp();
                  spawnPopup(s.x, s.y - 18, "ESCUDO ATIVO!", "#a7f9ee", 1.1);
                } else {
                  sound.shard();
                  spawnPopup(s.x, s.y - 14, "+60", "#a7f9ee", 0.9);
                }
              } else {
                addScore(40);
                sound.shard();
                spawnPopup(s.x, s.y - 14, "+100", "#eab75b", 0.95);
              }
              updateHud();
            }
          }
        }

        const prev = planets[probe.lastPlanetIdx];
        const next = planets[probe.lastPlanetIdx + 1];
        const span = prev && next ? M.dist(prev.x, prev.y, next.x, next.y) : 300;
        const distPrev = prev ? M.dist(probe.x, probe.y, prev.x, prev.y) : 0;
        const distNext = next ? M.dist(probe.x, probe.y, next.x, next.y) : 0;
        if (probe.flyTime > 3.2 || (distPrev > span + 340 && distNext > 380)) {
          if (gameState === "title") resetWorld(Math.floor(Math.random() * 99999), true);
          else if (hasShield) rescueWithShield("void");
          else triggerGameOver("Perdido no vácuo");
        }
      }
    }

    if (gameState !== "over") {
      trail.push({
        x: probe.x,
        y: probe.y,
        age: 0,
        perfect: probe.mode === "fly" && probe.launchedPerfect,
        turbo: probe.mode === "fly" && probe.launchedTurbo
      });
      const maxTrail = probe.mode === "fly" ? (combo >= 5 ? 46 : 36) : 24;
      if (trail.length > maxTrail) trail.splice(0, trail.length - maxTrail);
    }
    for (let i = trail.length - 1; i >= 0; i--) {
      trail[i].age += dt;
      if (trail[i].age > 0.7) trail.splice(i, 1);
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.life -= rawDt;
      if (pt.life <= 0) { particles.splice(i, 1); continue; }
      pt.x += pt.vx * rawDt;
      pt.y += pt.vy * rawDt;
      pt.vx *= 0.96;
      pt.vy *= 0.96;
    }

    for (let i = rings.length - 1; i >= 0; i--) {
      const rg = rings[i];
      rg.t += rawDt;
      if (rg.t >= rg.dur) { rings.splice(i, 1); continue; }
      const ease = 1 - (1 - rg.t / rg.dur) ** 3;
      rg.r = M.lerp(rg.startR, rg.endR, ease);
    }

    for (let i = popups.length - 1; i >= 0; i--) {
      popups[i].t += rawDt;
      if (popups[i].t >= popups[i].dur) popups.splice(i, 1);
    }

    updateCameraTarget(false);
    const camEase = 1 - Math.exp(-rawDt * 5.2);
    cam.x = M.lerp(cam.x, cam.tx, camEase);
    cam.y = M.lerp(cam.y, cam.ty, camEase);
    cam.zoom = M.lerp(cam.zoom, cam.tzoom, 1 - Math.exp(-rawDt * 3.4));
  }

  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const activeOrbit = gameState === "title" ? probe.planetIdx : orbits;
    const biome = B.getBlendedBiome(activeOrbit);
    const ship = getShip();
    const isHyper = gameState === "playing" && combo >= 5;

    const bg = ctx.createLinearGradient(0, 0, 0, viewH);
    bg.addColorStop(0, biome.bgTop);
    bg.addColorStop(0.55, biome.bgMid);
    bg.addColorStop(1, biome.bgBot);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, viewW, viewH);

    const neb1 = ctx.createRadialGradient(viewW * 0.78, viewH * 0.22, 10, viewW * 0.78, viewH * 0.22, Math.max(viewW, viewH) * 0.58);
    neb1.addColorStop(0, biome.nebulaA);
    neb1.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = neb1;
    ctx.fillRect(0, 0, viewW, viewH);

    const neb2 = ctx.createRadialGradient(viewW * 0.2, viewH * 0.78, 10, viewW * 0.2, viewH * 0.78, Math.max(viewW, viewH) * 0.5);
    neb2.addColorStop(0, biome.nebulaB);
    neb2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = neb2;
    ctx.fillRect(0, 0, viewW, viewH);

    // Estrelas com paralaxe
    const tile = 2000;
    for (const s of stars) {
      let sx = (s.x - cam.x * s.p) % tile;
      let sy = (s.y - cam.y * s.p) % tile;
      if (sx < 0) sx += tile;
      if (sy < 0) sy += tile;
      if (sx > viewW + 4 || sy > viewH + 4) continue;
      const tw = 0.75 + 0.25 * Math.sin(elapsed * 2.2 + s.phase);
      ctx.globalAlpha = s.a * tw;
      ctx.fillStyle = s.tint;
      ctx.beginPath();
      ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Estrelas cadentes
    for (const mt of meteors) {
      ctx.save();
      ctx.globalAlpha = M.clamp(mt.life * 0.9, 0, 0.7);
      ctx.strokeStyle = "#f2fbf9";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(mt.x, mt.y);
      ctx.lineTo(mt.x - mt.vx * 0.08, mt.y - mt.vy * 0.08);
      ctx.stroke();
      ctx.restore();
    }

    // Linhas de velocidade no MODO HIPER
    if (isHyper) {
      ctx.save();
      ctx.strokeStyle = "rgba(234, 183, 91, 0.14)";
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 10; i++) {
        const lx = ((i * 197 + elapsed * 30) % viewW);
        const ly = ((i * 131 + elapsed * 900) % (viewH + 140)) - 70;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx, ly + 42);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Câmera do mundo
    const shakeX = shake > 0 ? (Math.random() * 2 - 1) * shake : 0;
    const shakeY = shake > 0 ? (Math.random() * 2 - 1) * shake : 0;
    ctx.save();
    ctx.translate(viewW / 2 + shakeX, viewH / 2 + shakeY);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    const curPlanet = probe.mode === "orbit" ? planets[probe.planetIdx] : planets[probe.lastPlanetIdx];
    const nextPlanet = curPlanet ? planets[curPlanet.idx + 1] : null;

    let aimHitDist = null;
    if (probe.mode === "orbit" && curPlanet && nextPlanet) {
      const tx = -Math.sin(probe.angle) * curPlanet.dir;
      const ty = Math.cos(probe.angle) * curPlanet.dir;
      aimHitDist = rayHitsCircle(probe.x, probe.y, tx, ty, nextPlanet.x, nextPlanet.y, nextPlanet.captureR);
    }

    if (curPlanet && nextPlanet) {
      ctx.save();
      ctx.strokeStyle = "rgba(198, 226, 223, 0.08)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 10]);
      ctx.beginPath();
      ctx.moveTo(curPlanet.x, curPlanet.y);
      ctx.lineTo(nextPlanet.x, nextPlanet.y);
      ctx.stroke();
      ctx.restore();
    }

    const startIdx = Math.max(0, (curPlanet ? curPlanet.idx : 0) - 2);
    const endIdx = Math.min(planets.length - 1, (curPlanet ? curPlanet.idx : 0) + 4);
    for (let i = startIdx; i <= endIdx; i++) {
      const p = planets[i];
      const isCurrent = probe.mode === "orbit" && p.idx === probe.planetIdx;
      const isNext = nextPlanet && p.idx === nextPlanet.idx;
      drawPlanet(p, biome, isCurrent, isNext, isNext && aimHitDist !== null && save.opts.aim);
    }

    // Mira tangencial
    if (probe.mode === "orbit" && curPlanet && (save.opts.aim || gameState === "title")) {
      const tx = -Math.sin(probe.angle) * curPlanet.dir;
      const ty = Math.cos(probe.angle) * curPlanet.dir;
      const len = aimHitDist !== null ? aimHitDist : 165;
      const inGold = isInEclipseArc(curPlanet, nextPlanet, probe.angle);
      const locked = aimHitDist !== null;
      ctx.save();
      ctx.strokeStyle = inGold
        ? "rgba(234, 183, 91, 0.92)"
        : locked
          ? "rgba(167, 249, 238, 0.72)"
          : "rgba(198, 226, 223, 0.24)";
      ctx.lineWidth = locked ? 2.2 : 1.4;
      ctx.setLineDash(locked ? [8, 6] : [5, 9]);
      ctx.beginPath();
      ctx.moveTo(probe.x, probe.y);
      ctx.lineTo(probe.x + tx * len, probe.y + ty * len);
      ctx.stroke();
      if (locked) {
        ctx.setLineDash([]);
        ctx.fillStyle = inGold ? "#eab75b" : "#a7f9ee";
        ctx.beginPath();
        ctx.arc(probe.x + tx * len, probe.y + ty * len, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Portais de Warp
    for (const g of gates) {
      if (g.used) continue;
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.angle);
      ctx.strokeStyle = "#a7f9ee";
      ctx.lineWidth = 3;
      ctx.shadowColor = "#a7f9ee";
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "#eab75b";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, 17, 5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Fragmentos
    for (const s of shards) {
      if (s.collected) continue;
      const bob = Math.sin(elapsed * 3.8 + s.phase) * 3.5;
      ctx.save();
      ctx.translate(s.x, s.y + bob);
      ctx.rotate(Math.PI / 4 + elapsed * 1.5);
      ctx.fillStyle = "rgba(167, 249, 238, 0.24)";
      ctx.fillRect(-10, -10, 20, 20);
      ctx.fillStyle = "#f2fbf9";
      ctx.fillRect(-5, -5, 10, 10);
      ctx.restore();
    }

    // Ghost replay
    if (gameState === "playing" && save.opts.ghost && ghostPlayback.length >= 4) {
      const fIdx = runTime / 0.08;
      const i0 = Math.floor(fIdx) * 2;
      if (i0 + 3 < ghostPlayback.length) {
        const frac = fIdx - Math.floor(fIdx);
        const gx = M.lerp(ghostPlayback[i0], ghostPlayback[i0 + 2], frac);
        const gy = M.lerp(ghostPlayback[i0 + 1], ghostPlayback[i0 + 3], frac);
        ctx.save();
        ctx.globalAlpha = 0.4;
        ctx.strokeStyle = "#eab75b";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(gx, gy, 7.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#eab75b";
        ctx.beginPath();
        ctx.arc(gx, gy, 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Camada aditiva para ondas, rastro e partículas (salta em telas AMOLED)
    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    for (const rg of rings) {
      const alpha = (1 - rg.t / rg.dur) * 0.78;
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = rg.color;
      ctx.lineWidth = rg.width * (1 - (rg.t / rg.dur) * 0.58);
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (trail.length > 1) {
      for (let i = 1; i < trail.length; i++) {
        const a = trail[i - 1];
        const b = trail[i];
        const t = i / trail.length;
        ctx.strokeStyle = b.turbo ? "#ffffff" : b.perfect ? "#eab75b" : isHyper ? "#ffd97d" : ship.trail;
        ctx.globalAlpha = t * 0.82;
        ctx.lineWidth = 1.4 + t * (b.turbo ? 7 : 5.4);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }

    for (const pt of particles) {
      ctx.globalAlpha = M.clamp(pt.life / 0.6, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Sonda
    if (gameState !== "over") {
      drawProbe(ship);
    }

    // Popups
    for (const pp of popups) {
      const prog = pp.t / pp.dur;
      const alpha = prog < 0.2 ? prog / 0.2 : 1 - (prog - 0.2) / 0.8;
      ctx.save();
      ctx.globalAlpha = M.clamp(alpha, 0, 1);
      ctx.font = `800 ${Math.round(14 * pp.scale)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.textAlign = "center";
      ctx.fillStyle = pp.color;
      ctx.fillText(pp.text, pp.x, pp.y - prog * 36);
      ctx.restore();
    }

    ctx.restore();

    // Seta fora da tela
    if (gameState === "playing" && nextPlanet) {
      const sx = (nextPlanet.x - cam.x) * cam.zoom + viewW / 2;
      const sy = (nextPlanet.y - cam.y) * cam.zoom + viewH / 2;
      const pad = 34;
      if (sx < pad || sx > viewW - pad || sy < pad || sy > viewH - pad) {
        const ang = Math.atan2(sy - viewH / 2, sx - viewW / 2);
        ctx.save();
        ctx.translate(M.clamp(sx, pad, viewW - pad), M.clamp(sy, pad + 56, viewH - pad));
        ctx.rotate(ang);
        ctx.fillStyle = biome.accent;
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(-7, -6);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-7, 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Vinheta de Foco Temporal
    if (gameState === "playing" && focusHeld && focusEnergy > 0.02) {
      const vig = ctx.createRadialGradient(viewW / 2, viewH / 2, Math.min(viewW, viewH) * 0.3, viewW / 2, viewH / 2, Math.max(viewW, viewH) * 0.72);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(167, 249, 238, 0.22)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, viewW, viewH);
    }

    // Split cromático sutil nas bordas em impactos fortes
    if (chroma > 0.4) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.28, chroma * 0.03);
      ctx.strokeStyle = "#a7f9ee";
      ctx.lineWidth = chroma * 1.4;
      ctx.strokeRect(chroma, 0, viewW - chroma * 2, viewH);
      ctx.strokeStyle = "#f48a94";
      ctx.strokeRect(-chroma, 0, viewW + chroma * 2, viewH);
      ctx.restore();
    }

    if (flashAlpha > 0) {
      ctx.fillStyle = flashColor;
      ctx.globalAlpha = flashAlpha;
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.globalAlpha = 1;
    }
  }

  function drawPlanet(p, biome, isCurrent, isNext, isLocked) {
    const pulse = 1 + Math.sin(elapsed * 2.6 + p.pulse) * 0.025;
    const hot = (p.type === "unstable" || p.type === "blackhole") && p.heat > 0.5;
    const px = p.x + (hot ? (Math.random() * 2 - 1) * p.heat * 3.2 : 0);
    const py = p.y + (hot ? (Math.random() * 2 - 1) * p.heat * 3.2 : 0);

    if (isNext) {
      const glow = ctx.createRadialGradient(px, py, p.coreR, px, py, p.captureR + 18);
      glow.addColorStop(0, isLocked ? "rgba(167, 249, 238, 0.26)" : "rgba(128, 216, 165, 0.12)");
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(px, py, p.captureR + 18, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.strokeStyle = isLocked ? "rgba(167, 249, 238, 0.78)" : "rgba(198, 226, 223, 0.24)";
      ctx.lineWidth = isLocked ? 2.1 : 1.2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(px, py, p.captureR * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.strokeStyle = isCurrent
      ? "rgba(242, 251, 249, 0.36)"
      : p.type === "reverse"
        ? "rgba(143, 184, 255, 0.34)"
        : p.type === "blackhole"
          ? "rgba(255, 255, 255, 0.32)"
          : "rgba(198, 226, 223, 0.16)";
    ctx.lineWidth = isCurrent ? 1.8 : 1.1;
    if (!isCurrent) ctx.setLineDash([3, 7]);
    ctx.beginPath();
    ctx.arc(px, py, p.orbitR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    if (p.type === "eclipse") {
      const next = planets[p.idx + 1];
      const ideal = idealLaunchAngle(p, next);
      if (ideal !== null) {
        ctx.save();
        ctx.strokeStyle = "#eab75b";
        ctx.lineWidth = isCurrent ? 5.4 : 3.4;
        ctx.lineCap = "round";
        ctx.shadowColor = "#eab75b";
        ctx.shadowBlur = isCurrent ? 16 : 6;
        ctx.beginPath();
        ctx.arc(px, py, p.orbitR, ideal - 0.28, ideal + 0.28);
        ctx.stroke();
        ctx.restore();
      }
    }

    if (p.type === "unstable" || p.type === "blackhole") {
      ctx.save();
      ctx.strokeStyle = p.type === "blackhole" ? "#ffffff" : (p.heat > 0.65 ? "#f48a94" : "rgba(244, 138, 148, 0.45)");
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(px, py, p.coreR + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.06, 1 - p.heat));
      ctx.stroke();
      ctx.restore();
    }

    if (p.type === "blackhole") {
      // Disco de acreção girando
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(elapsed * p.dir * 2.2);
      ctx.strokeStyle = "rgba(234, 183, 91, 0.72)";
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.coreR * 1.9, p.coreR * 0.52, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.65)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.coreR * 1.45, p.coreR * 0.36, 0.6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (p.hasRing) {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(p.ringTilt);
      ctx.strokeStyle = "rgba(234, 183, 91, 0.36)";
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.coreR * 1.72, p.coreR * 0.44, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (p.type === "reverse") {
      const a = elapsed * p.dir * 1.8;
      for (let k = 0; k < 2; k++) {
        const ak = a + k * Math.PI;
        ctx.save();
        ctx.translate(px + Math.cos(ak) * p.orbitR, py + Math.sin(ak) * p.orbitR);
        ctx.rotate(ak + (p.dir > 0 ? Math.PI / 2 : -Math.PI / 2));
        ctx.fillStyle = "#8fb8ff";
        ctx.beginPath();
        ctx.moveTo(5.5, 0);
        ctx.lineTo(-4, -3.5);
        ctx.lineTo(-4, 3.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    if (p.type === "blackhole") {
      ctx.fillStyle = "#000000";
      ctx.beginPath();
      ctx.arc(px, py, p.coreR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2.6;
      ctx.stroke();
      return;
    }

    const coreGrad = ctx.createRadialGradient(px - p.coreR * 0.35, py - p.coreR * 0.35, p.coreR * 0.15, px, py, p.coreR);
    if (p.type === "unstable") {
      coreGrad.addColorStop(0, p.heat > 0.55 ? "#f48a94" : "#4b222a");
      coreGrad.addColorStop(1, "#1e0c11");
    } else if (p.type === "eclipse") {
      coreGrad.addColorStop(0, "#1d262b");
      coreGrad.addColorStop(1, "#081014");
    } else if (p.type === "reverse") {
      coreGrad.addColorStop(0, "#213158");
      coreGrad.addColorStop(1, "#0d1329");
    } else {
      coreGrad.addColorStop(0, biome.planetCore);
      coreGrad.addColorStop(1, "#060e12");
    }

    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(px, py, p.coreR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = p.type === "eclipse"
      ? "#eab75b"
      : p.type === "unstable"
        ? "#f48a94"
        : p.type === "reverse"
          ? "#8fb8ff"
          : biome.planetRim;
    ctx.lineWidth = isCurrent ? 2.6 : 1.7;
    ctx.stroke();

    ctx.fillStyle = "rgba(255, 255, 255, 0.055)";
    for (const c of p.craters) {
      ctx.beginPath();
      ctx.arc(px + c.dx, py + c.dy, c.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawShipShape(g, ship, scale) {
    g.save();
    g.scale(scale, scale);
    g.fillStyle = ship.color;
    g.strokeStyle = ship.accent;
    g.lineWidth = 1.6;

    if (ship.id === "solaris") {
      g.beginPath();
      g.moveTo(12, 0);
      g.lineTo(-4, -7);
      g.lineTo(-8, -3);
      g.lineTo(-3, 0);
      g.lineTo(-8, 3);
      g.lineTo(-4, 7);
      g.closePath();
      g.fill();
      g.stroke();
    } else if (ship.id === "cobalto") {
      g.beginPath();
      g.moveTo(12, 0);
      g.lineTo(-7, -7.5);
      g.lineTo(-4, 0);
      g.lineTo(-7, 7.5);
      g.closePath();
      g.fill();
      g.fillStyle = ship.accent;
      g.fillRect(-3, -1.6, 8, 3.2);
    } else if (ship.id === "fenix") {
      g.beginPath();
      g.moveTo(11, 0);
      g.lineTo(1, -4);
      g.lineTo(-8, -9);
      g.lineTo(-4, 0);
      g.lineTo(-8, 9);
      g.lineTo(1, 4);
      g.closePath();
      g.fill();
      g.stroke();
    } else if (ship.id === "espectro") {
      g.beginPath();
      g.moveTo(11, 0);
      g.lineTo(0, -7);
      g.lineTo(-9, 0);
      g.lineTo(0, 7);
      g.closePath();
      g.stroke();
      g.fillStyle = ship.accent;
      g.beginPath();
      g.arc(0, 0, 2.8, 0, Math.PI * 2);
      g.fill();
    } else if (ship.id === "zero") {
      g.beginPath();
      g.arc(0, 0, 6.2, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.moveTo(12, 0);
      g.lineTo(-4, -4);
      g.lineTo(-4, 4);
      g.closePath();
      g.fill();
    } else {
      g.beginPath();
      g.moveTo(10.5, 0);
      g.lineTo(-6, -5.4);
      g.lineTo(-3.2, 0);
      g.lineTo(-6, 5.4);
      g.closePath();
      g.fill();
      g.fillStyle = ship.accent;
      g.beginPath();
      g.arc(-1, 0, 2.1, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  function drawProbe(ship) {
    let ang = probe.launchedAngle;
    if (probe.mode === "orbit") {
      const p = planets[probe.planetIdx];
      ang = probe.angle + (p.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    } else {
      ang = Math.atan2(probe.vy, probe.vx);
    }

    ctx.save();
    ctx.translate(probe.x, probe.y);

    if (hasShield) {
      ctx.strokeStyle = "rgba(167, 249, 238, 0.82)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 15 + Math.sin(elapsed * 6) * 1.4, 0, Math.PI * 2);
      ctx.stroke();
    }

    const halo = ctx.createRadialGradient(0, 0, 1, 0, 0, 20);
    halo.addColorStop(0, probe.mode === "fly" && probe.launchedPerfect ? "rgba(234, 183, 91, 0.72)" : "rgba(167, 249, 238, 0.56)");
    halo.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(ang);
    drawShipShape(ctx, ship, 1);
    ctx.restore();
  }

  function loop(nowMs) {
    if (!lastTime) lastTime = nowMs;
    const rawDt = Math.min(0.033, Math.max(0.001, (nowMs - lastTime) / 1000));
    lastTime = nowMs;

    if (gameState !== "paused") step(rawDt, nowMs);
    render();
    window.requestAnimationFrame(loop);
  }

  function hideModals() {
    ui.screenTitle.classList.remove("is-visible");
    ui.screenHangar.classList.remove("is-visible");
    ui.screenRanks.classList.remove("is-visible");
    ui.screenPause.classList.remove("is-visible");
    ui.screenOver.classList.remove("is-visible");
  }

  function startGame() {
    sound.unlock();
    sound.setMuted(!save.opts.sound);

    let seed = 1;
    if (playMode === "challenge" && activeChallenge) {
      seed = activeChallenge.seed;
      currentSeedCode = activeChallenge.seedCode;
    } else if (playMode === "daily") {
      seed = M.hashString(`eclipse-zero-${M.todayKey()}`);
      currentSeedCode = M.todayKey();
    } else {
      currentSeedCode = Math.floor(Math.random() * 0xfffff).toString(36).toUpperCase().padStart(4, "0");
      seed = M.hashString("ez-ch-" + currentSeedCode);
    }

    resetWorld(seed, false);
    gameState = "playing";
    hideModals();
    ui.hud.classList.add("is-visible");
    ui.hud.setAttribute("aria-hidden", "false");
    ui.btnFocus.classList.add("is-visible");
    ui.tapHint.classList.add("is-visible");
  }

  function goToMenu() {
    gameState = "title";
    focusHeld = false;
    sound.setFocus(false);
    ui.hud.classList.remove("is-visible");
    ui.hud.setAttribute("aria-hidden", "true");
    ui.btnFocus.classList.remove("is-visible");
    ui.tapHint.classList.remove("is-visible");
    hideModals();
    ui.screenTitle.classList.add("is-visible");
    resetWorld(Math.floor(Math.random() * 99999), true);
    renderTitleMeta();
  }

  function togglePause() {
    if (gameState === "playing") {
      gameState = "paused";
      focusHeld = false;
      sound.setFocus(false);
      ui.screenPause.classList.add("is-visible");
    } else if (gameState === "paused") {
      gameState = "playing";
      lastTime = performance.now();
      ui.screenPause.classList.remove("is-visible");
    }
  }

  function buildShareText() {
    const biome = B.getBiomeForOrbit(orbits);
    const tag = playMode === "daily" ? `Desafio ${M.todayLabel()}` : `Seed ${currentSeedCode}`;
    const strip = historyIcons.slice(-14).join("") || "⚫";
    const lines = [
      `ECLIPSE ZERO · ${tag}`,
      strip,
      `${score.toLocaleString("pt-BR")} pts | ${orbits} órbitas | Combo ×${maxCombo} | ${eclipses} eclipses`,
      `Bioma: ${biome.name} · Nave: ${getShip().name}`
    ];
    try {
      if (window.location && /^https?:/.test(window.location.protocol)) {
        const base = `${window.location.origin}${window.location.pathname}`;
        lines.push(`Tente bater: ${base}?seed=${encodeURIComponent(currentSeedCode)}&target=${score}`);
      }
    } catch {
      // Sem URL pública.
    }
    return lines.join("\n");
  }

  async function shareResultText() {
    const text = buildShareText();
    if (navigator.share) {
      try {
        await navigator.share({ title: "ECLIPSE ZERO", text });
        return;
      } catch {
        // Fallback.
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast("Desafio copiado!");
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      showToast("Desafio copiado!");
    }
  }

  function downloadScoreCard() {
    const W = 1080;
    const H = 1080;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d");
    const biome = B.getBiomeForOrbit(orbits);
    const ship = getShip();

    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, biome.bgTop);
    bg.addColorStop(0.55, biome.bgMid);
    bg.addColorStop(1, biome.bgBot);
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    const nb = g.createRadialGradient(W * 0.78, H * 0.24, 20, W * 0.78, H * 0.24, 520);
    nb.addColorStop(0, biome.nebulaA);
    nb.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = nb;
    g.fillRect(0, 0, W, H);

    const sr = M.mulberry32(score + 77);
    for (let i = 0; i < 140; i++) {
      g.fillStyle = `rgba(242,251,249,${M.lerp(0.15, 0.8, sr())})`;
      g.beginPath();
      g.arc(sr() * W, sr() * H, M.lerp(1, 3.2, sr()), 0, Math.PI * 2);
      g.fill();
    }

    // Emblema eclipse + nave equipada
    g.save();
    g.translate(W - 220, 220);
    g.strokeStyle = biome.accentHex;
    g.globalAlpha = 0.35;
    g.lineWidth = 4;
    g.beginPath();
    g.arc(0, 0, 128, 0, Math.PI * 2);
    g.stroke();
    g.globalAlpha = 1;
    g.fillStyle = "#060d11";
    g.beginPath();
    g.arc(0, 0, 72, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = biome.gold;
    g.lineWidth = 6;
    g.stroke();
    g.translate(92, -88);
    g.rotate(-0.6);
    drawShipShape(g, ship, 3.1);
    g.restore();

    g.strokeStyle = "rgba(198,226,223,0.22)";
    g.lineWidth = 3;
    g.strokeRect(48, 48, W - 96, H - 96);

    g.fillStyle = biome.accentHex;
    g.font = "700 26px ui-monospace, SFMono-Regular, Menlo, monospace";
    g.fillText(playMode === "daily" ? `DESAFIO DO DIA · ${M.todayLabel()}` : `SEED ${currentSeedCode} · NAVE ${ship.name.toUpperCase()}`, 96, 148);

    g.fillStyle = "#f2fbf9";
    g.font = "900 76px system-ui, -apple-system, Segoe UI, sans-serif";
    g.fillText("ECLIPSE ZERO", 96, 236);

    g.fillStyle = "rgba(210,228,219,0.72)";
    g.font = "600 28px ui-monospace, SFMono-Regular, Menlo, monospace";
    g.fillText("PONTUAÇÃO FINAL", 96, 396);

    g.fillStyle = "#f2fbf9";
    g.font = "900 170px system-ui, -apple-system, Segoe UI, sans-serif";
    g.fillText(score.toLocaleString("pt-BR"), 92, 558);

    const stats = [
      ["ÓRBITAS", String(orbits)],
      ["COMBO MÁX", `×${maxCombo}`],
      ["ECLIPSES", String(eclipses)],
      ["BIOMA", biome.name.split(" ")[0].toUpperCase()]
    ];
    stats.forEach(([lbl, val], i) => {
      const bx = 96 + (i % 2) * 452;
      const by = 640 + Math.floor(i / 2) * 140;
      g.fillStyle = "rgba(255,255,255,0.05)";
      g.fillRect(bx, by, 420, 114);
      g.strokeStyle = "rgba(198,226,223,0.18)";
      g.lineWidth = 2;
      g.strokeRect(bx, by, 420, 114);
      g.fillStyle = "rgba(198,226,223,0.6)";
      g.font = "700 22px ui-monospace, SFMono-Regular, Menlo, monospace";
      g.fillText(lbl, bx + 28, by + 44);
      g.fillStyle = i === 2 ? biome.gold : "#f2fbf9";
      g.font = "800 44px system-ui, -apple-system, Segoe UI, sans-serif";
      g.fillText(val, bx + 28, by + 92);
    });

    g.fillStyle = "rgba(198,226,223,0.6)";
    g.font = "600 24px ui-monospace, SFMono-Regular, Menlo, monospace";
    g.fillText("FABIO7X · FRIS BLACK ESTÚDIO · @kasulajunio", 96, 982);

    c.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `eclipse-zero-${score}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast("Card PNG baixado!");
    }, "image/png");
  }

  function bindEvents() {
    window.addEventListener("resize", resize);

    canvas.addEventListener("pointerdown", (e) => {
      if (gameState !== "playing") return;
      if (e.button === 2) { focusHeld = true; return; }
      e.preventDefault();
      sound.unlock();
      launchProbe(false);
    });

    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("pointerup", (e) => {
      if (e.button === 2) focusHeld = false;
    });

    // Botão tátil de Foco (segurar)
    ui.btnFocus.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (gameState === "playing") { sound.unlock(); focusHeld = true; }
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach((ev) => {
      ui.btnFocus.addEventListener(ev, () => { focusHeld = false; });
    });

    window.addEventListener("keydown", (e) => {
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") {
        focusHeld = true;
        return;
      }
      if (e.repeat) return;
      if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
        e.preventDefault();
        if (gameState === "playing") {
          sound.unlock();
          launchProbe(false);
        } else if (gameState === "title" || (gameState === "over" && overCooldown <= 0)) {
          startGame();
        }
      } else if (e.code === "KeyP" || e.code === "Escape") {
        if (gameState === "playing" || gameState === "paused") togglePause();
      } else if (e.code === "KeyR") {
        if (gameState === "playing" || gameState === "over" || gameState === "paused") startGame();
      } else if (e.code === "KeyM") {
        toggleSound();
      }
    });

    window.addEventListener("keyup", (e) => {
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") focusHeld = false;
    });

    function setMode(m) {
      playMode = m;
      activeChallenge = null;
      ui.modeEndless.classList.toggle("is-active", m === "endless");
      ui.modeDaily.classList.toggle("is-active", m === "daily");
      ui.modeEndless.setAttribute("aria-pressed", String(m === "endless"));
      ui.modeDaily.setAttribute("aria-pressed", String(m === "daily"));
      renderTitleMeta();
    }

    ui.modeEndless.addEventListener("click", () => setMode("endless"));
    ui.modeDaily.addEventListener("click", () => setMode("daily"));
    ui.btnPlay.addEventListener("click", startGame);
    ui.btnRetry.addEventListener("click", startGame);
    ui.btnResume.addEventListener("click", togglePause);
    ui.btnPause.addEventListener("click", togglePause);
    ui.btnPauseRestart.addEventListener("click", startGame);
    ui.btnPauseMenu.addEventListener("click", goToMenu);
    ui.btnOverMenu.addEventListener("click", goToMenu);

    ui.btnOpenHangar.addEventListener("click", () => {
      renderHangar();
      ui.screenTitle.classList.remove("is-visible");
      ui.screenHangar.classList.add("is-visible");
    });
    ui.btnCloseHangar.addEventListener("click", () => {
      ui.screenHangar.classList.remove("is-visible");
      ui.screenTitle.classList.add("is-visible");
      renderTitleMeta();
    });

    ui.btnOpenRanks.addEventListener("click", () => {
      renderRanks();
      ui.screenTitle.classList.remove("is-visible");
      ui.screenRanks.classList.add("is-visible");
    });
    ui.btnCloseRanks.addEventListener("click", () => {
      ui.screenRanks.classList.remove("is-visible");
      ui.screenTitle.classList.add("is-visible");
    });

    function toggleSound() {
      save.opts.sound = !save.opts.sound;
      sound.setMuted(!save.opts.sound);
      persistSave();
      renderTitleMeta();
    }

    ui.btnMute.addEventListener("click", toggleSound);
    ui.optSound.addEventListener("click", toggleSound);

    ui.optAim.addEventListener("click", () => {
      save.opts.aim = !save.opts.aim;
      persistSave();
      renderTitleMeta();
    });

    ui.optGhost.addEventListener("click", () => {
      save.opts.ghost = !save.opts.ghost;
      persistSave();
      renderTitleMeta();
    });

    ui.btnShareText.addEventListener("click", shareResultText);
    ui.btnShareCard.addEventListener("click", downloadScoreCard);
  }

  function registerSW() {
    try {
      if (navigator.serviceWorker && /^https?:/.test(window.location.protocol)) {
        navigator.serviceWorker.register("./sw.js").catch(() => {});
      }
    } catch {
      // Ignora em ambientes sem SW.
    }
  }

  function init() {
    initStars();
    resize();
    sound.setMuted(!save.opts.sound);
    renderTitleMeta();
    bindEvents();
    registerSW();
    resetWorld(Math.floor(Math.random() * 99999), true);
    window.requestAnimationFrame(loop);
  }

  init();
})();
