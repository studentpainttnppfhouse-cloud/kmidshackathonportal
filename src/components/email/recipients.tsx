"use client";

import { useEffect, useMemo, useState } from "react";
import { countTeamRecipients } from "@/lib/actions/email-workflow";
import { parseRecipientText } from "@/lib/email/view";

export type TeamOption = { id: string; code: string; name: string; track: string };

const MAX = 20;

/**
 * Who a new message goes to: typed addresses (shown as chips) or one team.
 * Posts `to` (comma separated) or `teamId`.
 */
export function RecipientPicker({
  teams,
  initialTo = [],
  initialTeamId = "",
  onName,
}: {
  teams: TeamOption[];
  initialTo?: string[];
  initialTeamId?: string;
  onName?: (team: TeamOption | null) => void;
}) {
  const [mode, setMode] = useState<"people" | "team">(initialTeamId ? "team" : "people");
  const [chips, setChips] = useState<string[]>(initialTo);
  const [draft, setDraft] = useState("");
  const [bad, setBad] = useState<string[]>([]);
  const [teamId, setTeamId] = useState(initialTeamId);
  const [search, setSearch] = useState("");
  const [teamCount, setTeamCount] = useState<number | null>(null);

  const team = teams.find((t) => t.id === teamId) ?? null;
  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q ? teams.filter((t) => t.code.toLowerCase().includes(q) || t.name.toLowerCase().includes(q)) : teams;
    return list.slice(0, 40);
  }, [teams, search]);

  useEffect(() => {
    onName?.(mode === "team" ? team : null);
  }, [mode, team, onName]);

  useEffect(() => {
    let cancelled = false;
    setTeamCount(null);
    if (mode !== "team" || !teamId) return;
    countTeamRecipients(teamId).then((r) => {
      if (!cancelled) setTeamCount(r.count);
    });
    return () => {
      cancelled = true;
    };
  }, [mode, teamId]);

  const commit = (text: string) => {
    if (!text.trim()) return;
    const { valid, invalid } = parseRecipientText(text);
    setBad(invalid);
    setChips((current) => [...new Set([...current, ...valid])].slice(0, MAX));
    setDraft("");
  };

  const count = mode === "team" ? teamCount : chips.length;

  return (
    <div className="space-y-3">
      <div className="hs-seg" role="radiogroup" aria-label="Who is this for">
        <label className="hs-seg-option">
          <input type="radio" name="recipientMode" checked={mode === "people"} onChange={() => setMode("people")} />
          <span>People</span>
        </label>
        <label className="hs-seg-option">
          <input type="radio" name="recipientMode" checked={mode === "team"} onChange={() => setMode("team")} />
          <span>A team</span>
        </label>
      </div>

      {mode === "people" ? (
        <div>
          <label className="hs-label" htmlFor="recipient-input">To</label>
          <div className="hs-input flex min-h-11 flex-wrap items-center gap-1.5 !py-1.5">
            {chips.map((email) => (
              <span key={email} className="hs-pill bg-tint text-brand-deep">
                {email}
                <button
                  type="button"
                  aria-label={`Remove ${email}`}
                  className="ml-1 font-bold"
                  onClick={() => setChips((c) => c.filter((x) => x !== email))}
                >
                  ×
                </button>
              </span>
            ))}
            <input
              id="recipient-input"
              type="text"
              inputMode="email"
              autoComplete="off"
              value={draft}
              placeholder={chips.length ? "Add another address" : "name@example.com"}
              className="min-w-[12rem] flex-1 bg-transparent py-1 outline-none"
              onChange={(e) => {
                const v = e.target.value;
                if (/[,;\s]$/.test(v)) commit(v);
                else setDraft(v);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commit(draft);
                } else if (e.key === "Backspace" && !draft && chips.length) {
                  setChips((c) => c.slice(0, -1));
                }
              }}
              onBlur={() => commit(draft)}
              onPaste={(e) => {
                const pasted = e.clipboardData.getData("text");
                if (/[\s,;]/.test(pasted.trim())) {
                  e.preventDefault();
                  commit(pasted);
                }
              }}
            />
          </div>
          <input type="hidden" name="to" value={chips.join(",")} />
          <p className="mt-1 text-xs text-muted">Press Enter or comma after each address. Up to {MAX} people.</p>
          {bad.length ? (
            <p role="alert" className="mt-1 text-sm text-danger-strong">
              These are not valid addresses: {bad.join(", ")}
            </p>
          ) : null}
        </div>
      ) : (
        <div>
          <label className="hs-label" htmlFor="team-search">Team</label>
          <input
            id="team-search"
            type="search"
            className="hs-input"
            placeholder="Search by team code or name"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoComplete="off"
          />
          <ul className="mt-2 max-h-56 divide-y divide-line-soft overflow-auto rounded-2xl border border-edge" role="listbox" aria-label="Teams">
            {matches.length === 0 ? <li className="px-3 py-2 text-sm text-muted">No team matches.</li> : null}
            {matches.map((t) => (
              <li key={t.id} role="option" aria-selected={t.id === teamId}>
                <button
                  type="button"
                  onClick={() => setTeamId(t.id)}
                  className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm ${t.id === teamId ? "bg-tint font-semibold text-brand-deep" : "hover:bg-tint"}`}
                >
                  <span className="min-w-0 truncate">
                    <span className="font-mono">{t.code}</span> {t.name}
                  </span>
                  <span className="text-xs text-muted">{t.track}</span>
                </button>
              </li>
            ))}
          </ul>
          <input type="hidden" name="teamId" value={teamId} />
          {team ? (
            <p className="mt-2 text-sm">
              Selected: <b className="font-mono">{team.code}</b> {team.name}
            </p>
          ) : (
            <p className="mt-1 text-xs text-muted">Pick one team.</p>
          )}
        </div>
      )}

      <p className="text-sm text-muted" aria-live="polite">
        {count === null ? "Counting people…" : `${count} ${count === 1 ? "person" : "people"}.`} Each person gets a private copy.
      </p>
    </div>
  );
}
