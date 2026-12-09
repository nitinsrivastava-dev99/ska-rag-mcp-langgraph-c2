const TEAMS_BY_KEY = new Map([
  ["hr_key", "hr"],
  ["finance_key", "finance"],
  ["general_key", "general"],
]);

export function teamFromAuthorization(header) {
  if (typeof header !== "string") return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  if (!match) return null;
  return TEAMS_BY_KEY.get(match[1]) ?? null;
}
