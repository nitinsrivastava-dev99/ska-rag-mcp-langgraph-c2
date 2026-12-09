export const ROLES = [
  {
    id: "general",
    label: "General",
    description: "Company-wide documents only. HR and Finance files stay hidden.",
  },
  {
    id: "hr",
    label: "HR",
    description: "HR documents and company-wide documents.",
  },
  {
    id: "finance",
    label: "Finance",
    description: "Finance documents and company-wide documents.",
  },
];

const KEY_BY_ROLE = {
  hr: "hr_key",
  finance: "finance_key",
  general: "general_key",
};

export function authHeader(role) {
  return { Authorization: `Bearer ${KEY_BY_ROLE[role]}` };
}

export function roleById(id) {
  return ROLES.find((role) => role.id === id) ?? ROLES[0];
}

export const DOCUMENT_TAGS = [
  {
    id: "general",
    label: "General",
    hint: "Everyone can read this: General, HR, and Finance. It is a company-wide document.",
  },
  {
    id: "hr",
    label: "HR",
    hint: "Only the HR role can read this. It will not appear for Finance or General.",
  },
  {
    id: "finance",
    label: "Finance",
    hint: "Only the Finance role can read this. It will not appear for HR or General.",
  },
];

export function tagById(id) {
  return DOCUMENT_TAGS.find((tag) => tag.id === id) ?? DOCUMENT_TAGS[0];
}

export function audienceLabel(team) {
  if (team === "hr") return "HR";
  if (team === "finance") return "Finance";
  return "General";
}
