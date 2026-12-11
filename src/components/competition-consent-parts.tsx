import { ConsentMemberForm } from "@/components/competition-consent";
import { Markdown } from "@/components/competition-public";
import { bangkokTimestamp } from "@/lib/competition/server";
import type { CompetitionSettings } from "@/lib/competition/schema";
import {
  CONSENT_STAGE,
  consentPartState,
  formatDue,
  type ConsentPart,
  type ConsentPayload,
} from "@/lib/competition/consent";

type Team = {
  registrationStatus: string;
  finalist: boolean;
  memberCount: number;
  submissions: { stage: string; payload: unknown }[];
};

export const PART_TITLE: Record<ConsentPart, string> = {
  1: "Round 1 (online qualifier)",
  2: "Round 2 (on-site final)",
};

/**
 * The consent cards for one or both parts. Used by the team's secret-link page
 * and by the applicant portal. Each member signs on their own card, so one
 * member signing never changes another member's card. Every rule shown here is
 * checked again by the signing action.
 */
export function ConsentParts({
  formId,
  token,
  settings,
  team,
  roster,
  parts = [1, 2],
}: {
  formId: string;
  token: string;
  settings: Pick<CompetitionSettings, "consentApproved" | "consentRound1Text" | "consentRound2Text" | "consentRound1Due" | "consentRound2Due">;
  team: Team;
  roster: string[];
  parts?: ConsentPart[];
}) {
  return (
    <>
      {parts.map((part) => {
        const state = consentPartState(part, settings, team);
        const row = team.submissions.find((s) => s.stage === CONSENT_STAGE[part]);
        const members = ((row?.payload as ConsentPayload | undefined)?.members ?? {}) as NonNullable<ConsentPayload["members"]>;
        const signed = roster.filter((_, i) => members[String(i + 1)]).length;
        const due = part === 1 ? settings.consentRound1Due : settings.consentRound2Due;
        const text = part === 1 ? settings.consentRound1Text : settings.consentRound2Text;
        return (
          <div key={part} className="space-y-3 rounded-2xl border border-line p-4" data-consent-part={part}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-ink">
                Part {part}: {PART_TITLE[part]}
              </h3>
              {state.open ? (
                <span className="hs-pill bg-tint text-brand-deep">
                  {signed} of {team.memberCount} signed
                </span>
              ) : null}
            </div>
            {!state.open ? (
              <p className="text-sm text-muted">{state.reason}</p>
            ) : (
              <>
                <Markdown source={text} />
                {due ? <p className="text-sm font-semibold text-brand-deep">Please sign by {formatDue(due)}.</p> : null}
                {roster.map((name, i) => {
                  const entry = members[String(i + 1)];
                  return (
                    <div key={i} className="rounded-xl border border-line-soft bg-surface p-3">
                      <p className="text-sm font-semibold text-ink">
                        Member {i + 1}: {name}
                      </p>
                      {entry ? (
                        <p className="mt-1 text-sm text-muted">
                          <span aria-hidden="true">🔒 </span>Signed on {bangkokTimestamp(new Date(entry.signedAt))}.{" "}
                          {entry.adult ? "Signed alone (20 or older)." : `Guardian: ${entry.guardianName}`}
                        </p>
                      ) : (
                        <div className="mt-3">
                          <ConsentMemberForm formId={formId} token={token} part={part} member={i + 1} studentName={name} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </>
            )}
          </div>
        );
      })}
    </>
  );
}
