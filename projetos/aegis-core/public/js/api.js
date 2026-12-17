const TOKEN_KEY = "aegis_token_v1";

export function getToken() {
  try {
    return sessionStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function setToken(token) {
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function api(method, path, { body, headers = {}, raw = false } = {}) {
  const url = path.startsWith("/") ? `.${path}` : path;
  const reqHeaders = { accept: raw ? "*/*" : "application/json", ...headers };
  const token = getToken();
  if (token) reqHeaders.authorization = `Bearer ${token}`;
  let payload;
  if (body !== undefined) {
    reqHeaders["content-type"] = "application/json";
    payload = typeof body === "string" ? body : JSON.stringify(body);
  }
  const t0 = performance.now();
  const res = await fetch(url, { method, headers: reqHeaders, body: payload, credentials: "same-origin" });
  const elapsedMs = Math.round((performance.now() - t0) * 10) / 10;
  const text = await res.text();
  if (raw) {
    return { ok: res.ok, status: res.status, text, headers: res.headers, elapsedMs };
  }
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Erro HTTP ${res.status}`);
    err.status = res.status;
    err.code = data?.error?.code || "HTTP_ERROR";
    err.details = data?.error?.details;
    err.data = data;
    throw err;
  }
  return data;
}

/**
 * Authenticated SSE subscriber using fetch() ReadableStream so Bearer tokens
 * are sent in the Authorization header (never exposed in URLs/logs).
 */
export function connectEventStream({ onEvent, onState }) {
  let stopped = false;
  let controller = null;
  let retryTimer = null;

  async function loop() {
    if (stopped) return;
    const token = getToken();
    if (!token) return;
    controller = new AbortController();
    onState?.("connecting");
    try {
      const res = await fetch("./api/v1/events", {
        headers: { authorization: `Bearer ${token}`, accept: "text/event-stream" },
        signal: controller.signal,
      });
      if (!res.ok || !res.body) throw new Error(`SSE HTTP ${res.status}`);
      onState?.("live");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let evName = "message";
      let evData = [];

      while (!stopped) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const rawLine of lines) {
          const line = rawLine.replace(/\r$/, "");
          if (line === "") {
            if (evData.length > 0) {
              const joined = evData.join("\n");
              try {
                onEvent?.(evName, JSON.parse(joined));
              } catch {
                onEvent?.(evName, joined);
              }
            }
            evName = "message";
            evData = [];
          } else if (line.startsWith(":")) {
            // heartbeat comment
          } else if (line.startsWith("event:")) {
            evName = line.slice(6).trim();
          } else if (line.startsWith("data:")) {
            evData.push(line.slice(5).trim());
          }
        }
      }
    } catch {
      if (stopped) return;
    }
    onState?.("offline");
    if (!stopped) {
      retryTimer = setTimeout(loop, 2500);
    }
  }

  loop();

  return () => {
    stopped = true;
    clearTimeout(retryTimer);
    controller?.abort();
  };
}
