/** Only the values displayed or searched on the staff roster leave the server. */
export type RegisterRow = {
  id: string;
  code: string;
  name: string;
  members: number;
  memberNames: string[];
  representative: string;
  email: string;
  registered: number;
  status: string;
  payment: string;
  round: string;
  archived: boolean;
  folder: string | null;
  access: string;
  finalist: boolean;
  consent: number;
  finalConsent: number;
};

export type SortKey = Exclude<keyof RegisterRow, "id" | "memberNames" | "folder" | "archived" | "finalist" | "finalConsent">;

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

export function filterAndSort(rows: RegisterRow[], query: string, filter: string, key: SortKey, ascending: boolean) {
  const term = query.trim().toLowerCase();
  return rows.filter(row => {
    if (term && ![row.code, row.name, row.email, row.representative, ...row.memberNames]
      .some(value => value.toLowerCase().includes(term))) return false;
    switch (filter) {
      case "all": return true;
      case "unverified": return ["Pending", "Flagged", "Review amount"].includes(row.payment);
      case "verified": return row.payment === "Verified";
      case "missing": return row.round !== "Submitted";
      case "access": return row.access === "Unchecked";
      case "consent": return row.consent < row.members || (row.finalist && row.finalConsent < row.members);
      case "finalist": return row.finalist;
      default: return row.status === filter;
    }
  }).sort((a, b) => {
    const x = a[key], y = b[key];
    const difference = typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y));
    return (ascending ? difference : -difference) || collator.compare(a.code, b.code);
  });
}
