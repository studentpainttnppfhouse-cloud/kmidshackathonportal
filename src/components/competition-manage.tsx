import { CompetitionTabs, RegistrationTable } from "@/components/competition-register";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { canCompetition, isOwner, type Viewer } from "@/lib/policy";
import { appOrigin } from "@/lib/request";
import {
  availability,
  bangkokTimestamp,
  toBangkokLocal,
  type LoadedWorkflow,
} from "@/lib/competition/server";
import { capacityOf, keyQuestionIds, normalizeDriveFolder, unresolvedSettings, type CAnswers } from "@/lib/competition/schema";
import {
  createFromTemplate,
  duplicateCompetition,
  setCompetitionPublished,
  setStageH,
} from "@/lib/actions/competition-admin";
import { SettingsForm } from "@/components/competition-admin-forms";
import { ConsentSettingsForm } from "@/components/consent-settings-form";
import { CONSENT_STAGE, consentStatus } from "@/lib/competition/consent";
import { Card, SectionTitle } from "@/components/ui";
import { QrCode } from "@/components/qr";
import { CopyLink } from "@/components/copy-link";

const PAYMENT_LABEL: Record<string, string> = {
  not_required: "Free", pending: "Pending", verified: "Verified", flagged: "Flagged",
};

export async function CompetitionManage({ loaded, viewer, settingsOpen }: {
  loaded: LoadedWorkflow; viewer: Viewer; settingsOpen: boolean;
}) {
  if (!canCompetition(viewer, "view")) notFound();
  const { form, workflow, settings } = loaded;
  const mayEdit = canCompetition(viewer, "edit");
  const tabs = <CompetitionTabs formId={form.id} title={form.title} active={settingsOpen ? "settings" : "teams"} mayEdit={mayEdit} />;
  if (settingsOpen) {
    return (
      <div className="hs-enter space-y-5">
        {tabs}
        <CompetitionSettingsPanel
          loaded={loaded}
          origin={await appOrigin()}
          mayEdit={mayEdit}
          mayPublish={canCompetition(viewer, "publish", { publishDelegatedToAdmins: settings.publishDelegatedToAdmins })}
          owner={isOwner(viewer)}
        />
      </div>
    );
  }
  const teams = await db.competitionTeam.findMany({
    where: { workflowId: workflow.id },
    select: {
      id: true, teamCode: true, teamName: true, registration: true, memberCount: true, registeredAt: true,
      representativeEmail: true, registrationStatus: true, paymentStatus: true, paymentFlag: true,
      accessChecked: true, finalist: true,
      submissions: { select: { stage: true, status: true, payload: true, archiveStatus: true } },
    },
    orderBy: { seq: "asc" },
  });
  const keys = keyQuestionIds(workflow.track);
  const prefix = workflow.track === "internal" ? "I" : "E";
  const rows = teams.map(t => {
    const f = t.submissions.find(s => s.stage === "F");
    const fAnswers = (f?.payload as { answers?: CAnswers } | undefined)?.answers;
    const folder = normalizeDriveFolder(fAnswers?.[`${prefix}-F05`] ?? "");
    const answers = (t.registration as { answers?: CAnswers }).answers;
    const memberNames = Array.from({ length: t.memberCount }, (_, i) => answers?.[keys.memberName(i + 1)] ?? "");
    const signed = (part: 1 | 2) => consentStatus(t.submissions.find(s => s.stage === CONSENT_STAGE[part])?.payload, t.memberCount).signedCount;
    return {
      id: t.id, code: t.teamCode, name: t.teamName, members: t.memberCount, memberNames,
      representative: memberNames[0] || "—", email: t.representativeEmail, registered: t.registeredAt.getTime(),
      status: t.registrationStatus.charAt(0).toUpperCase() + t.registrationStatus.slice(1),
      payment: t.paymentFlag && t.paymentStatus !== "verified" ? "Review amount" : PAYMENT_LABEL[t.paymentStatus] ?? t.paymentStatus,
      round: f?.status === "final" ? "Submitted" : f?.status === "reopened" ? "Reopened" : "Not submitted",
      archived: f?.archiveStatus === "archived", folder, access: !folder ? "—" : t.accessChecked ? "Checked" : "Unchecked",
      finalist: t.finalist, consent: signed(1), finalConsent: signed(2),
    };
  });
  return (
    <div className="hs-enter space-y-5">
      {tabs}
      <RegistrationTable
        rows={rows} formId={form.id} track={workflow.track}
        cap={workflow.track === "external" ? capacityOf(settings) : null}
        mayExport={canCompetition(viewer, "export")} finalistsExport={workflow.stageHActive && mayEdit}
      />
    </div>
  );
}

export function CompetitionSettingsPanel({ loaded, origin, mayEdit, mayPublish, owner }: {
  loaded: LoadedWorkflow; origin: string; mayEdit: boolean; mayPublish: boolean; owner: boolean;
}) {
  const { form, workflow, settings, definition } = loaded;
  const blocking = unresolvedSettings(workflow.track, settings, workflow).filter(i => i.blocksPublish);
  const state = availability(workflow);
  const shareUrl = workflow.installKey
    ? `${origin}/register/${workflow.track}`
    : `${origin}/f/${form.slug ?? form.id}`;
  const publish = setCompetitionPublished.bind(null, form.id, true);
  const unpublish = setCompetitionPublished.bind(null, form.id, false);
  const hOn = setStageH.bind(null, form.id, true);
  const hOff = setStageH.bind(null, form.id, false);
  const duplicate = duplicateCompetition.bind(null, form.id);

  return (
    <>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-ink">{workflow.status === "published" ? "Published" : "Private draft"}</h2>
          {mayEdit && (
            <form action={duplicate}>
              <button type="submit" className="hs-btn hs-btn-secondary">Duplicate as draft</button>
            </form>
          )}
        </div>
        {mayPublish && blocking.length > 0 && (
          <p className="mt-3 text-sm text-danger-strong">Before publishing, complete these settings · {blocking.map(i => i.label).join(" · ")}</p>
        )}
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-faint">Opens</dt>
            <dd className="text-ink">{workflow.opensAt ? bangkokTimestamp(workflow.opensAt) : "Not set"}</dd>
          </div>
          <div>
            <dt className="text-faint">Closes</dt>
            <dd className="text-ink">{workflow.closesAt ? bangkokTimestamp(workflow.closesAt) : "Not set"}</dd>
          </div>
        </dl>
        <div className="mt-5 grid gap-4 rounded-2xl border border-line p-4 sm:grid-cols-[auto_1fr] sm:items-center">
          <QrCode value={shareUrl} size={148} title={`QR code for ${definition.title}`} />
          <div className="min-w-0 space-y-2">
            <p className="text-sm font-bold text-ink">Permanent link and QR code</p>
            <CopyLink url={shareUrl} />
            <p className="text-sm text-muted">
              {state === "open"
                ? "Open now: the link shows the form."
                : state === "closed"
                  ? "Closed: the link says registration has closed."
                  : "Before release, the link says the form will be released soon. It opens the form by itself once it is published and the opening time passes."}{" "}
              {workflow.installKey ? "This link never changes, so it is safe to print." : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              {workflow.installKey ? (
                <a href={`/register/${workflow.track}/qr?download=1`} className="hs-btn hs-btn-secondary px-3 py-1.5 text-sm">
                  Download QR (SVG)
                </a>
              ) : null}
              <a href={shareUrl} target="_blank" rel="noreferrer noopener" className="hs-btn hs-btn-ghost px-3 py-1.5 text-sm">
                Open link ↗
              </a>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2 border-t border-line-soft pt-4">
          {mayPublish ? (
            workflow.status === "published" ? (
              <form action={unpublish}>
                <button type="submit" className="hs-btn hs-btn-secondary">
                  Take down (back to draft)
                </button>
              </form>
            ) : (
              <form action={publish}>
                <button type="submit" className="hs-btn hs-btn-primary" disabled={blocking.length > 0}>
                  Publish
                </button>
              </form>
            )
          ) : (
            <p className="text-sm text-faint">Only the owner{settings.publishDelegatedToAdmins ? " and admins" : ""} can publish.</p>
          )}
          {owner ? (
            <form action={workflow.stageHActive ? hOff : hOn}>
              <button
                type="submit"
                className="hs-btn hs-btn-secondary"
                disabled={!workflow.stageHActive && settings.guardianConsentText === ""}
              >
                {workflow.stageHActive ? "Turn off finalist confirmation (H)" : "Turn on finalist confirmation (H)"}
              </button>
            </form>
          ) : null}
          {owner && !workflow.stageHActive && settings.guardianConsentText === "" ? (
            <p className="w-full text-sm text-faint">
              Finalist confirmation stays off until the approved guardian consent text is added in the settings.
            </p>
          ) : null}
        </div>
      </Card>

      {mayEdit ? (
        <Card>
          <details className="hs-disclosure cr-settings">
            <summary>Organizer settings</summary>
            <div className="pt-4">
              <SettingsForm
                formId={form.id}
                track={workflow.track}
                settings={settings}
                opensAt={toBangkokLocal(workflow.opensAt)}
                closesAt={toBangkokLocal(workflow.closesAt)}
                isOwner={owner}
              />
            </div>
          </details>
        </Card>
      ) : null}

      {mayEdit ? (
        <Card>
          <details className="hs-disclosure cr-settings">
            <summary>Consent forms</summary>
            <div className="pt-4">
              <ConsentSettingsForm
                formId={form.id}
                round1Text={settings.consentRound1Text}
                round2Text={settings.consentRound2Text}
                round1Due={settings.consentRound1Due}
                round2Due={settings.consentRound2Due}
                approved={settings.consentApproved}
              />
            </div>
          </details>
        </Card>
      ) : null}

    </>
  );
}

/** "New form" page: start a competition draft from a template. Admins only. */
export function TemplatePicker() {
  const internal = createFromTemplate.bind(null, "internal");
  const external = createFromTemplate.bind(null, "external");
  return (
    <Card>
      <SectionTitle>New registration form</SectionTitle>
      <p className="mb-3 text-sm text-muted">
        Starts a new private draft with the approved questions, ready to edit in the visual builder. Existing forms are not changed.
      </p>
      <div className="flex flex-wrap gap-2">
        <form action={internal}>
          <button type="submit" className="hs-btn hs-btn-secondary">
            New internal form
          </button>
        </form>
        <form action={external}>
          <button type="submit" className="hs-btn hs-btn-secondary">
            New external form
          </button>
        </form>
      </div>
    </Card>
  );
}
