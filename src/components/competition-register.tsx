"use client";

import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/ui";
import type { Track } from "@/lib/competition/schema";
import { filterAndSort, type RegisterRow, type SortKey } from "@/lib/competition/registration-list";
import "./competition-register.css";

type Tab = "teams" | "preview" | "edit" | "settings";

export function CompetitionTabs({ formId, title, active, mayEdit }: {
  formId: string; title: string; active: Tab; mayEdit: boolean;
}) {
  const base = `/forms/${formId}`;
  const tabs: [Tab, string, string][] = [
    ["teams", "Registrations", base], ["preview", "Preview", base + "/preview"],
    ["edit", "Edit form", base + "/edit"], ["settings", "Settings", base + "?tab=settings"],
  ];
  return (
    <header className="cr-heading">
      <Link className="inline-flex min-h-11 items-center font-semibold text-brand-deep" href="/forms/competition">
        ← Competition forms
      </Link>
      <p className="cr-overline">KMIDS Hackathon 2027</p>
      <h1>{title.replace(/^KMIDS Hackathon 2027:\s*/i, "")}</h1>
      <nav aria-label="Competition form" className="cr-tabs">
        {tabs.filter(([id]) => mayEdit || id !== "edit").map(([id, label, href]) => (
          <Link key={id} href={href} aria-current={active === id ? "page" : undefined}>{label}</Link>
        ))}
      </nav>
    </header>
  );
}

export type CompetitionLink = {
  id: string; title: string; track: string; count: number; status: string; schedule: string;
};

export function CompetitionDirectory({ entries }: { entries: CompetitionLink[] }) {
  return (
    <>
      <PageHeader eyebrow="Shared resources" title="Competition forms" />
      <ul className="grid gap-5 md:grid-cols-2">
        {entries.map((item) => (
          <li key={item.id} className="hs-card flex flex-col gap-4 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
              <span className="text-brand-deep">{item.track === "internal" ? "Internal · KMIDS" : "External · Other schools"}</span>
              <span className="rounded-full bg-surface-2 px-3 py-1 text-ink">{item.status}</span>
            </div>
            <h2 className="text-2xl font-bold text-ink">{item.title.replace(/^KMIDS Hackathon 2027:\s*/i, "")}</h2>
            <p className="text-base text-muted">{item.schedule}</p>
            <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <p className="text-base text-muted"><strong className="mr-1 text-2xl text-ink">{item.count}</strong> {item.count === 1 ? "team" : "teams"}</p>
              <Link className="hs-btn hs-btn-primary" href={`/forms/${item.id}`} aria-label={`View registrations for ${item.title}`}>Registrations →</Link>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

const columns: [SortKey, string][] = [
  ["code", "Team ID"], ["name", "Team name"], ["members", "Members"], ["email", "Representative"],
  ["registered", "Registered"], ["status", "Status"], ["payment", "Payment"], ["round", "Round 1"],
  ["access", "Folder access"], ["consent", "Consent"],
];
const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" });
const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Bangkok" });

function Status({ text }: { text: string }) {
  const tone = ["Accepted", "Verified", "Submitted", "Checked", "Selected"].includes(text)
    ? "yes" : ["Rejected", "Flagged", "Review amount", "Withdrawn"].includes(text)
      ? "no" : ["Pending", "Reopened", "Unchecked"].includes(text) ? "wait" : "neutral";
  return <span className="cr-status" data-tone={tone}>{text}</span>;
}

export function RegistrationTable({ rows, formId, track, cap, mayExport, finalistsExport }: {
  rows: RegisterRow[]; formId: string; track: Track; cap: number | null; mayExport: boolean; finalistsExport: boolean;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [sortKey, setSortKey] = useState<SortKey>("code");
  const [ascending, setAscending] = useState(true);
  const visible = filterAndSort(rows, query, filter, sortKey, ascending);
  const submitted = rows.filter(r => r.round === "Submitted").length;
  const active = rows.filter(r => !["Rejected", "Withdrawn"].includes(r.status)).length;
  const sorts: [SortKey, string][] = [...columns, ["representative", "Representative name"]];
  const showExports = [["registration", "Registrations"], ["F", "Round 1"]];
  if (finalistsExport) showExports.push(["H", "Finalists"]);
  return (
    <section aria-label="Team registrations" className="cr-register">
      <div className="cr-summary">
        <h2><strong>{rows.length}</strong> {rows.length === 1 ? "team" : "teams"} registered</h2>
        {cap !== null && <p><strong>{active} / {cap}</strong> places filled</p>}
        <p><strong>{submitted}</strong> Round 1 submitted</p>
        {mayExport && (
          <details className="cr-export">
            <summary>Export CSV</summary>
            <div>
              {showExports.map(([stage, label]) => (
                <a key={stage} href={`/api/forms/${formId}/export?stage=${stage}`}>{label} ↗</a>
              ))}
            </div>
          </details>
        )}
      </div>
      <div className="cr-toolbar">
        <label className="cr-search">
          <svg width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <circle cx="8" cy="8" r="6" /><path d="m12.5 12.5 5 5" />
          </svg>
          <input type="search" placeholder="Search teams or email" aria-label="Search ID, team, member name or email" value={query} onChange={event => setQuery(event.target.value)} />
        </label>
        <select aria-label="Filter registrations" value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="all">All registrations</option>
          {["Registered", "Accepted", "Rejected", "Withdrawn"].map(value => <option key={value}>{value}</option>)}
          {track === "external" && <optgroup label="Payment">
            <option value="unverified">Needs payment review</option><option value="verified">Payment verified</option>
          </optgroup>}
          <option value="missing">Round 1 incomplete</option>
          <option value="access">Check folder access</option>
          <option value="consent">Missing consent</option>
          <option value="finalist">Finalists</option>
        </select>
        <div className="cr-sort">
          <select aria-label="Sort by" value={sortKey} onChange={event => { setSortKey(event.target.value as SortKey); setAscending(true); }}>
            {sorts.map(([id, title]) => <option key={id} value={id}>Sort by {id === "email" ? "email" : title.toLowerCase()}</option>)}
          </select>
          <button type="button" aria-label={ascending ? "Sort descending" : "Sort ascending"} onClick={() => setAscending(!ascending)}>{ascending ? "↑" : "↓"}</button>
        </div>
      </div>
      <div className="cr-results">
        <span role="status">{visible.length} of {rows.length} teams</span>
        {filter !== "all" || query ? <button type="button" onClick={() => { setFilter("all"); setQuery(""); }}>Clear filters</button> : null}
        <span>Bangkok time</span>
      </div>
      {visible.length ? (
        <div className="cr-scroll" role="region" aria-label="Registered teams" tabIndex={0}>
          <table role="table">
            <caption className="sr-only">Registered teams. Choose a heading to sort, or a team ID for full details.</caption>
            <thead role="rowgroup">
              <tr role="row">
                {columns.map(([id, label]) => (
                  <th key={id} scope="col" role="columnheader" aria-sort={sortKey === id ? ascending ? "ascending" : "descending" : undefined}>
                    <span className="cr-column-label">{label}</span>
                    <button type="button" onClick={() => { setSortKey(id); setAscending(sortKey === id ? !ascending : true); }}>
                      {label} <span aria-hidden="true">{sortKey !== id ? "↕" : ascending ? "↑" : "↓"}</span>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {visible.map(r => (
                <tr key={r.id} role="row">
                  <th scope="row" role="rowheader"><Link prefetch={false} href={`/forms/${formId}/teams/${r.id}`}>{r.code}</Link></th>
                  <td role="cell" data-label="Team name"><strong>{r.name}</strong>{r.finalist && <Status text="Selected" />}</td>
                  <td role="cell" data-label="Members">
                    <details className="cr-members">
                      <summary aria-label={`Show ${r.members} members of ${r.name}`}>{r.members}</summary>
                      <ol>{r.memberNames.map((name, i) => <li key={i}>{name || `Member ${i + 1}`}</li>)}</ol>
                    </details>
                  </td>
                  <td role="cell" data-label="Representative"><div>{r.representative}<small>{r.email}</small></div></td>
                  <td role="cell" data-label="Registered"><time dateTime={new Date(r.registered).toISOString()}>{date.format(r.registered)}<small>{time.format(r.registered)}</small></time></td>
                  <td role="cell" data-label="Status"><Status text={r.status} /></td>
                  <td role="cell" data-label="Payment"><Status text={r.payment} /></td>
                  <td role="cell" data-label="Round 1"><div>{r.round}{r.folder && <small><a href={r.folder} target="_blank" rel="noopener noreferrer">Folder ↗</a></small>}{r.archived && <small>Archived</small>}</div></td>
                  <td role="cell" data-label="Folder access">{r.access==="Unchecked"?"To check":r.access}</td>
                  <td role="cell" data-label="Consent"><div>R1 {r.consent}/{r.members}{r.finalist && <small>R2 {r.finalConsent}/{r.members}</small>}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="border-t border-line py-10 text-center text-muted">{rows.length ? "No teams match these filters." : "No teams have registered yet."}</p>}
    </section>
  );
}
