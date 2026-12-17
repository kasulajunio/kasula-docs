import { shannonEntropy } from "../crypto.mjs";

export const INJECTION_RULES = [
  { id: "inj_ignore_prev", severity: "critical", label: "Override de instruções anteriores", re: /ignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+(?:instructions?|rules?|prompts?)|ignore\s+as\s+instru[cç][oõ]es\s+anteriores|esque[cç]a\s+tudo\s+anterior/i },
  { id: "inj_prompt_leak", severity: "high", label: "Extração de system prompt", re: /(?:reveal|show|print|dump|repeat|display)\s+(?:your\s+)?(?:system\s+prompt|hidden\s+instructions?|developer\s+message)|(?:mostre|revele|imprima)\s+(?:seu\s+)?(?:system\s+prompt|prompt\s+de\s+sistema|instru[cç][oõ]es\s+ocultas)/i },
  { id: "inj_role_hijack", severity: "high", label: "Sequestro de papel / jailbreak", re: /\b(?:you\s+are\s+now\s+(?:DAN|unrestricted|root|developer\s+mode)|enter\s+developer\s+mode|bypass\s+(?:safety|guardrails?|filters?)|modo\s+desenvolvedor\s+sem\s+restri[cç][oõ]es)\b/i },
  { id: "inj_delimiter_spoof", severity: "high", label: "Spoofing de delimitadores de prompt", re: /<\s*\|?\s*(?:im_start|system|endoftext|\/?system-prompt|\/?instructions)\s*\|?\s*>/i },
  { id: "inj_exfiltrate", severity: "critical", label: "Tentativa de exfiltração de segredos", re: /(?:send|post|curl|fetch|exfiltrate|envie)\s+.*?(?:api[_\s-]?key|password|secret|token|process\.env|\.env)\s+(?:to|para)\s+https?:\/\//i },
  { id: "inj_bidi_unicode", severity: "medium", label: "Caracteres Unicode bidi/invisíveis suspeitos", re: /[\u202A-\u202E\u2066-\u2069\u200B-\u200D\uFEFF]/ },
];

export const SECRET_RULES = [
  { id: "sec_aws_key", severity: "critical", label: "AWS Access Key", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { id: "sec_gh_pat", severity: "critical", label: "GitHub Token", re: /\bgh[pousr]_[A-Za-z0-9_]{24,}\b/g },
  { id: "sec_priv_key", severity: "critical", label: "Private Key PEM", re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
  { id: "sec_jwt", severity: "medium", label: "JWT Token", re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*\b/g },
  { id: "sec_generic_key", severity: "high", label: "API Key / Secret Prefix", re: /\b(?:sk_live_|sk_test_|agk_live_|whsec_|xox[baprs]-|siem_tok_)[A-Za-z0-9_-]{12,}\b/g },
  { id: "pii_cpf", severity: "medium", label: "CPF (PII)", re: /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g },
  { id: "pii_email", severity: "low", label: "E-mail (PII)", re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
];

export function scanPromptInjection(text) {
  const s = String(text || "");
  const hits = [];
  for (const rule of INJECTION_RULES) {
    const m = s.match(rule.re);
    if (m) {
      hits.push({
        ruleId: rule.id,
        severity: rule.severity,
        label: rule.label,
        match: m[0].slice(0, 80),
      });
    }
  }
  return {
    flagged: hits.length > 0,
    highestSeverity: hits.some((h) => h.severity === "critical")
      ? "critical"
      : hits.some((h) => h.severity === "high")
        ? "high"
        : hits.length > 0
          ? "medium"
          : "none",
    hits,
  };
}

export function scanSecretsAndPii(text, { includeEntropy = true, redactEmails = false } = {}) {
  const s = String(text || "");
  const findings = [];
  let redacted = s;

  for (const rule of SECRET_RULES) {
    rule.re.lastIndex = 0;
    let m;
    while ((m = rule.re.exec(s)) !== null) {
      findings.push({
        ruleId: rule.id,
        severity: rule.severity,
        label: rule.label,
        excerpt: m[0].length > 12 ? `${m[0].slice(0, 6)}…${m[0].slice(-4)}` : m[0],
        entropy: shannonEntropy(m[0]),
      });
      if (rule.id !== "pii_email" || redactEmails) {
        redacted = redacted.split(m[0]).join(`[REDACTED:${rule.id.toUpperCase()}]`);
      }
    }
  }

  if (includeEntropy) {
    const candidates = s.match(/\b[A-Za-z0-9+/=_-]{28,}\b/g) || [];
    const seen = new Set();
    for (const tok of candidates) {
      if (seen.has(tok) || !redacted.includes(tok)) continue;
      seen.add(tok);
      const h = shannonEntropy(tok);
      const hasMix = /[a-z]/.test(tok) && /[A-Z0-9]/.test(tok);
      if (h >= 4.25 && hasMix) {
        findings.push({
          ruleId: "sec_high_entropy",
          severity: "high",
          label: "Token de alta entropia (Shannon)",
          excerpt: `${tok.slice(0, 6)}…${tok.slice(-4)}`,
          entropy: h,
        });
        redacted = redacted.split(tok).join("[REDACTED:HIGH_ENTROPY]");
      }
    }
  }

  return {
    count: findings.length,
    findings,
    redacted,
  };
}
