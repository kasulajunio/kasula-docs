const STOPWORDS = new Set([
  // PT-BR
  "a", "o", "os", "as", "um", "uma", "de", "do", "da", "dos", "das", "em", "no", "na", "nos", "nas",
  "por", "para", "com", "sem", "sob", "sobre", "entre", "ate", "que", "e", "ou", "mas", "se", "como",
  "mais", "menos", "muito", "ja", "nao", "sim", "ser", "esta", "estao", "foi", "sao", "tem", "ter",
  "seu", "sua", "seus", "suas", "esse", "essa", "isso", "este", "esta", "isto", "pelo", "pela", "ao", "aos",
  // EN
  "the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for", "of", "with", "by", "from", "as",
  "is", "are", "was", "were", "be", "been", "being", "have", "has", "had", "do", "does", "did", "will",
  "would", "should", "could", "it", "its", "this", "that", "these", "those", "not", "no", "can", "into",
]);

export const EMBED_DIM = 256;

export function normalizeText(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function tokenize(text) {
  const norm = normalizeText(text);
  const raw = norm.match(/[a-z0-9][a-z0-9_-]{1,}/g) || [];
  const out = [];
  for (const tok of raw) {
    if (STOPWORDS.has(tok)) continue;
    // Light PT/EN suffix stemmer for lexical recall
    let stem = tok;
    if (stem.length > 5 && stem.endsWith("coes")) stem = stem.slice(0, -4) + "cao";
    else if (stem.length > 5 && stem.endsWith("mento")) stem = stem.slice(0, -5);
    else if (stem.length > 5 && stem.endsWith("ing")) stem = stem.slice(0, -3);
    else if (stem.length > 4 && stem.endsWith("ies")) stem = stem.slice(0, -3) + "y";
    else if (stem.length > 4 && stem.endsWith("s") && !stem.endsWith("ss")) stem = stem.slice(0, -1);
    out.push(stem);
  }
  return out;
}

function fnv1a(str, seed = 2166136261) {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/**
 * Deterministic L2-normalized 256-dim embedding using signed feature hashing
 * over word tokens, bigrams, and character trigrams (robust to typos & PT/EN morphology).
 */
export function embedText(text) {
  const vec = new Float32Array(EMBED_DIM);
  const tokens = tokenize(text);
  if (tokens.length === 0) return vec;

  const addFeature = (feat, weight) => {
    const h = fnv1a(feat);
    const idx = h & (EMBED_DIM - 1);
    const sign = (fnv1a(feat, 0x9e3779b1) & 1) === 0 ? 1 : -1;
    vec[idx] += sign * weight;
  };

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    addFeature(`w:${t}`, 2.0);
    if (i + 1 < tokens.length) addFeature(`b:${t}_${tokens[i + 1]}`, 1.4);
    const padded = `<${t}>`;
    for (let j = 0; j <= padded.length - 3; j++) {
      addFeature(`c:${padded.slice(j, j + 3)}`, 0.45);
    }
  }

  let normSq = 0;
  for (let i = 0; i < EMBED_DIM; i++) normSq += vec[i] * vec[i];
  const norm = Math.sqrt(normSq);
  if (norm > 0) {
    for (let i = 0; i < EMBED_DIM; i++) vec[i] /= norm;
  }
  return vec;
}

export function vecToBlob(vec) {
  return Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength);
}

export function blobToVec(blob) {
  const buf = Buffer.from(blob);
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
}

export function cosineSimilarity(a, b) {
  let dot = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) dot += a[i] * b[i];
  return dot;
}

/**
 * Lightweight heuristic triple extractor (Subject --relation--> Object) for the Knowledge Graph.
 */
export function extractTriples(text) {
  const triples = [];
  const patterns = [
    /\b([A-Z][A-Za-z0-9+_-]{1,24}(?:\s+[A-Z][A-Za-z0-9+_-]{1,20}){0,2})\s+(?:usa|uses|utiliza|runs on|roda em|depende de|depends on)\s+([A-Z][A-Za-z0-9+_-]{1,24}(?:\s+[A-Z0-9][A-Za-z0-9+_-]{1,20}){0,2})/g,
    /\b([A-Z][A-Za-z0-9+_-]{1,24}(?:\s+[A-Z][A-Za-z0-9+_-]{1,20}){0,2})\s+(?:protege|protects|criptografa|encrypts|valida|validates)\s+([A-Z][A-Za-z0-9+_-]{1,24}(?:\s+[A-Z0-9][A-Za-z0-9+_-]{1,20}){0,2})/g,
    /\b([A-Z][A-Za-z0-9+_-]{1,24}(?:\s+[A-Z][A-Za-z0-9+_-]{1,20}){0,2})\s+(?:integra com|integrates with|conecta com|connects to)\s+([A-Z][A-Za-z0-9+_-]{1,24}(?:\s+[A-Z0-9][A-Za-z0-9+_-]{1,20}){0,2})/g,
    /\b([A-Z][A-Za-z0-9+_-]{1,24}(?:\s+[A-Z][A-Za-z0-9+_-]{1,20}){0,2})\s+(?:substitui|replaces|suporta|supports|gera|generates)\s+([A-Z][A-Za-z0-9+_-]{1,24}(?:\s+[A-Z0-9][A-Za-z0-9+_-]{1,20}){0,2})/g,
  ];
  const relLabels = ["uses", "protects", "integrates_with", "supports"];
  for (const sentence of String(text || "").split(/[.!?\n;]+/)) {
    patterns.forEach((re, idx) => {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(sentence)) !== null && triples.length < 12) {
        const s = m[1].trim();
        const o = m[2].trim();
        if (s.toLowerCase() !== o.toLowerCase()) {
          triples.push({ source: s, relation: relLabels[idx], target: o });
        }
      }
    });
  }
  return triples;
}
