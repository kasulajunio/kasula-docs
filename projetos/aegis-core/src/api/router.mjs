export function createRouter() {
  const routes = [];

  function compile(pattern) {
    const paramNames = [];
    const regexStr = pattern
      .split("/")
      .map((seg) => {
        if (seg.startsWith(":")) {
          paramNames.push(seg.slice(1));
          return "([^/]+)";
        }
        return seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      })
      .join("/");
    return { regex: new RegExp(`^${regexStr}$`), paramNames };
  }

  function add(method, pattern, handler, meta = {}) {
    const { regex, paramNames } = compile(pattern);
    routes.push({ method: method.toUpperCase(), pattern, regex, paramNames, handler, meta });
  }

  function match(method, pathname) {
    const upper = method.toUpperCase();
    for (const r of routes) {
      if (r.method !== upper && !(upper === "HEAD" && r.method === "GET")) continue;
      const m = pathname.match(r.regex);
      if (!m) continue;
      const params = {};
      r.paramNames.forEach((name, idx) => {
        params[name] = decodeURIComponent(m[idx + 1]);
      });
      return { handler: r.handler, params, meta: r.meta, pattern: r.pattern };
    }
    return null;
  }

  return {
    get: (p, h, m) => add("GET", p, h, m),
    post: (p, h, m) => add("POST", p, h, m),
    put: (p, h, m) => add("PUT", p, h, m),
    patch: (p, h, m) => add("PATCH", p, h, m),
    delete: (p, h, m) => add("DELETE", p, h, m),
    match,
    list: () => routes.map((r) => ({ method: r.method, pattern: r.pattern, ...r.meta })),
  };
}
