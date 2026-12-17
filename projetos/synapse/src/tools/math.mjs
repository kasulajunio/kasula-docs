/**
 * Safe recursive-descent arithmetic parser (NO eval, NO Function, NO vm).
 * Supports +, -, *, /, %, ^, parentheses, unary +/-, and common math functions.
 */
const FUNCS = {
  sqrt: Math.sqrt,
  abs: Math.abs,
  round: (x, d = 0) => {
    const f = 10 ** Math.min(10, Math.max(0, Math.trunc(d)));
    return Math.round(x * f) / f;
  },
  floor: Math.floor,
  ceil: Math.ceil,
  log: Math.log,
  log10: Math.log10,
  log2: Math.log2,
  exp: Math.exp,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  min: Math.min,
  max: Math.max,
  pow: Math.pow,
};

const CONSTS = { pi: Math.PI, e: Math.E };

function lex(expr) {
  const tokens = [];
  const s = String(expr || "");
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (/[0-9.]/.test(ch)) {
      let num = "";
      while (i < s.length && /[0-9._]/.test(s[i])) { if (s[i] !== "_") num += s[i]; i++; }
      const val = Number(num);
      if (!Number.isFinite(val)) throw new Error(`Número inválido: ${num}`);
      tokens.push({ t: "num", v: val });
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let id = "";
      while (i < s.length && /[a-zA-Z0-9]/.test(s[i])) id += s[i++];
      tokens.push({ t: "id", v: id.toLowerCase() });
      continue;
    }
    if ("+-*/%^(),".includes(ch)) {
      tokens.push({ t: ch, v: ch });
      i++;
      continue;
    }
    throw new Error(`Caractere não permitido na expressão: '${ch}'`);
  }
  return tokens;
}

export function evaluateMath(expression) {
  const tokens = lex(expression);
  if (tokens.length === 0) throw new Error("Expressão matemática vazia.");
  if (tokens.length > 200) throw new Error("Expressão muito longa.");
  let pos = 0;
  const peek = () => tokens[pos];
  const consume = (expected) => {
    const tok = tokens[pos++];
    if (!tok || (expected && tok.t !== expected)) {
      throw new Error(`Esperado '${expected}', encontrado '${tok?.v ?? "EOF"}'`);
    }
    return tok;
  };

  function parseAdd() {
    let left = parseMul();
    while (peek()?.t === "+" || peek()?.t === "-") {
      const op = consume().t;
      const right = parseMul();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseMul() {
    let left = parsePow();
    while (peek()?.t === "*" || peek()?.t === "/" || peek()?.t === "%") {
      const op = consume().t;
      const right = parsePow();
      if (op === "*") left *= right;
      else if (op === "/") {
        if (right === 0) throw new Error("Divisão por zero.");
        left /= right;
      } else left %= right;
    }
    return left;
  }

  function parsePow() {
    let left = parseUnary();
    if (peek()?.t === "^") {
      consume("^");
      const right = parsePow();
      left = left ** right;
    }
    return left;
  }

  function parseUnary() {
    if (peek()?.t === "+") { consume("+"); return +parseUnary(); }
    if (peek()?.t === "-") { consume("-"); return -parseUnary(); }
    return parsePrimary();
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new Error("Fim inesperado da expressão.");
    if (tok.t === "num") { consume(); return tok.v; }
    if (tok.t === "id") {
      consume();
      if (tok.v in CONSTS && peek()?.t !== "(") return CONSTS[tok.v];
      const fn = FUNCS[tok.v];
      if (!fn) throw new Error(`Função desconhecida: ${tok.v}`);
      consume("(");
      const args = [];
      if (peek()?.t !== ")") {
        args.push(parseAdd());
        while (peek()?.t === ",") { consume(","); args.push(parseAdd()); }
      }
      consume(")");
      const r = fn(...args);
      if (!Number.isFinite(r)) throw new Error("Resultado não finito.");
      return r;
    }
    if (tok.t === "(") {
      consume("(");
      const v = parseAdd();
      consume(")");
      return v;
    }
    throw new Error(`Token inesperado: ${tok.v}`);
  }

  const result = parseAdd();
  if (pos < tokens.length) throw new Error(`Token excedente: ${tokens[pos].v}`);
  if (!Number.isFinite(result)) throw new Error("Resultado numérico inválido.");
  return Math.round(result * 1e10) / 1e10;
}
