export const ROLE_RANK = {
  viewer: 1,
  operator: 2,
  admin: 3,
  owner: 4,
};

export const PERMISSIONS = {
  "dashboard:read": "viewer",
  "workflows:read": "viewer",
  "workflows:write": "operator",
  "workflows:delete": "admin",
  "runs:read": "viewer",
  "runs:execute": "operator",
  "runs:cancel": "operator",
  "runs:replay": "operator",
  "approvals:read": "viewer",
  "approvals:decide": "operator",
  "dlq:read": "viewer",
  "dlq:manage": "operator",
  "secrets:read_meta": "viewer",
  "secrets:write": "admin",
  "secrets:reveal": "admin",
  "secrets:delete": "admin",
  "webhooks:read": "viewer",
  "webhooks:write": "operator",
  "schedules:read": "viewer",
  "schedules:write": "operator",
  "audit:read": "operator",
  "audit:verify": "viewer",
  "audit:export": "admin",
  "iam:read": "admin",
  "iam:write": "owner",
  "apikeys:read": "admin",
  "apikeys:write": "admin",
  "sandbox:use": "operator",
  "kv:read": "viewer",
  "kv:write": "operator",
};

export function hasRole(actualRole, minRole) {
  return (ROLE_RANK[actualRole] ?? 0) >= (ROLE_RANK[minRole] ?? 99);
}

export function can(principal, permission) {
  if (!principal) return false;
  const requiredRole = PERMISSIONS[permission];
  if (!requiredRole) return false;
  if (!hasRole(principal.role, requiredRole)) return false;
  if (Array.isArray(principal.scopes) && !principal.scopes.includes("*")) {
    const [prefix] = permission.split(":");
    return principal.scopes.includes(permission) || principal.scopes.includes(`${prefix}:*`);
  }
  return true;
}

export function isValidRole(role) {
  return Object.prototype.hasOwnProperty.call(ROLE_RANK, role);
}
