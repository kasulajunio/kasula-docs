(function () {
  "use strict";

  const BIOMES = [
    {
      id: "costa",
      name: "Costa Estelar",
      minOrbit: 0,
      bgTop: "#060d11",
      bgMid: "#0a171e",
      bgBot: "#0f222a",
      nebulaA: "rgba(128, 216, 165, 0.14)",
      nebulaB: "rgba(167, 249, 238, 0.09)",
      accent: "#80d8a5",
      accentHex: "#80d8a5",
      secondary: "#a7f9ee",
      gold: "#eab75b",
      planetCore: "#102832",
      planetRim: "#80d8a5",
      trail: "#a7f9ee"
    },
    {
      id: "ambar",
      name: "Nebulosa Âmbar",
      minOrbit: 7,
      bgTop: "#110b12",
      bgMid: "#1c1218",
      bgBot: "#26181a",
      nebulaA: "rgba(234, 183, 91, 0.16)",
      nebulaB: "rgba(223, 148, 150, 0.11)",
      accent: "#eab75b",
      accentHex: "#eab75b",
      secondary: "#f7d99c",
      gold: "#ffe08a",
      planetCore: "#2c1b1d",
      planetRim: "#eab75b",
      trail: "#f7d99c"
    },
    {
      id: "horizonte",
      name: "Horizonte de Eventos",
      minOrbit: 15,
      bgTop: "#070914",
      bgMid: "#10132b",
      bgBot: "#18193d",
      nebulaA: "rgba(122, 162, 247, 0.18)",
      nebulaB: "rgba(167, 249, 238, 0.11)",
      accent: "#8fb8ff",
      accentHex: "#8fb8ff",
      secondary: "#a7f9ee",
      gold: "#eab75b",
      planetCore: "#151a38",
      planetRim: "#8fb8ff",
      trail: "#b9d4ff"
    },
    {
      id: "supernova",
      name: "Supernova",
      minOrbit: 24,
      bgTop: "#14070a",
      bgMid: "#240c13",
      bgBot: "#321319",
      nebulaA: "rgba(242, 119, 134, 0.18)",
      nebulaB: "rgba(234, 183, 91, 0.14)",
      accent: "#f48a94",
      accentHex: "#f48a94",
      secondary: "#ffd185",
      gold: "#ffe69e",
      planetCore: "#311218",
      planetRim: "#f48a94",
      trail: "#ffd185"
    }
  ];

  function hexToRgb(hex) {
    const clean = hex.replace("#", "");
    const n = parseInt(clean, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function mixHex(a, b, t) {
    const ca = hexToRgb(a);
    const cb = hexToRgb(b);
    const r = Math.round(ca[0] + (cb[0] - ca[0]) * t);
    const g = Math.round(ca[1] + (cb[1] - ca[1]) * t);
    const bl = Math.round(ca[2] + (cb[2] - ca[2]) * t);
    return `rgb(${r}, ${g}, ${bl})`;
  }

  function getBiomeForOrbit(orbitIndex) {
    let current = BIOMES[0];
    for (let i = 0; i < BIOMES.length; i++) {
      if (orbitIndex >= BIOMES[i].minOrbit) current = BIOMES[i];
    }
    return current;
  }

  function getBlendedBiome(orbitIndex) {
    let idx = 0;
    for (let i = 0; i < BIOMES.length; i++) {
      if (orbitIndex >= BIOMES[i].minOrbit) idx = i;
    }
    const cur = BIOMES[idx];
    const next = BIOMES[idx + 1];
    if (!next) return { ...cur };
    const span = next.minOrbit - cur.minOrbit;
    const progress = (orbitIndex - cur.minOrbit) / span;
    const t = progress > 0.65 ? (progress - 0.65) / 0.35 : 0;
    if (t <= 0) return { ...cur };
    return {
      ...cur,
      bgTop: mixHex(cur.bgTop, next.bgTop, t),
      bgMid: mixHex(cur.bgMid, next.bgMid, t),
      bgBot: mixHex(cur.bgBot, next.bgBot, t),
      accent: mixHex(cur.accent, next.accent, t),
      secondary: mixHex(cur.secondary, next.secondary, t),
      planetCore: mixHex(cur.planetCore, next.planetCore, t),
      planetRim: mixHex(cur.planetRim, next.planetRim, t),
      trail: mixHex(cur.trail, next.trail, t)
    };
  }

  window.EZBiomes = { BIOMES, getBiomeForOrbit, getBlendedBiome };
})();
