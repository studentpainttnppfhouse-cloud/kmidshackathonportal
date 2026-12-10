"use client";

import Link from "next/link";
import { useState } from "react";

export type ListEntry = {
  submissionId: string;
  teamCode: string;
  teamName: string;
  track: "internal" | "external";
  title: string;
  language: string;
  videoLength: string;
  driveUrl: string | null;
  myTotal: number | null;
};

type Filter = "all" | "internal" | "external" | "todo";

export function EntryList({
  entries,
  canScore,
  isJudge,
  max,
}: {
  entries: ListEntry[];
  canScore: boolean;
  isJudge: boolean;
  max: number;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const chips: { key: Filter; label: string }[] = [
    { key: "all", label: "All" },
    { key: "internal", label: "Internal" },
    { key: "external", label: "External" },
    ...(isJudge ? [{ key: "todo" as const, label: "Not yet scored by me" }] : []),
  ];
  const shown = entries.filter((e) =>
    filter === "all" ? true : filter === "todo" ? e.myTotal === null : e.track === filter,
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter entries">
        {chips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => setFilter(chip.key)}
            aria-pressed={filter === chip.key}
            className={`rounded-full border px-3 py-1 text-sm font-semibold ${
              filter === chip.key ? "border-brand-deep bg-tint text-brand-deep" : "border-line text-muted"
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="text-sm text-muted">No entries to show.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-xs uppercase text-faint">
              <tr>
                <th className="py-2 pr-3">Team ID</th>
                <th className="py-2 pr-3">Team</th>
                <th className="py-2 pr-3">Track</th>
                <th className="py-2 pr-3">Project</th>
                <th className="py-2 pr-3">Language</th>
                <th className="py-2 pr-3">Video</th>
                <th className="py-2 pr-3">Drive</th>
                <th className="py-2">{isJudge ? "My score" : ""}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((e) => (
                <tr key={e.submissionId} className="border-t border-line align-top">
                  <td className="py-2 pr-3 font-mono text-xs">{e.teamCode}</td>
                  <td className="py-2 pr-3 text-ink">{e.teamName}</td>
                  <td className="py-2 pr-3 capitalize text-muted">{e.track}</td>
                  <td className="py-2 pr-3 text-ink">{e.title || "Untitled"}</td>
                  <td className="py-2 pr-3 text-muted">{e.language || "-"}</td>
                  <td className="py-2 pr-3 text-muted">{e.videoLength || "-"}</td>
                  <td className="py-2 pr-3">
                    {e.driveUrl ? (
                      <a href={e.driveUrl} target="_blank" rel="noreferrer noopener" className="text-brand-deep underline">
                        Open folder
                      </a>
                    ) : (
                      <span className="text-faint">No link</span>
                    )}
                  </td>
                  <td className="py-2">
                    {isJudge ? (
                      <span className="mr-2 text-muted">{e.myTotal === null ? "Not scored" : `${Number(e.myTotal.toFixed(2))} / ${max}`}</span>
                    ) : null}
                    <Link href={`/judging/${e.submissionId}`} className="font-semibold text-brand-deep underline">
                      {canScore ? (e.myTotal === null ? "Score" : "Edit") : "View"}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
