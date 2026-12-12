import { finalistWindow } from "@/lib/competition/finalist-window";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getApplicant } from "@/lib/applicant/session";
import { loadTrackWorkflow } from "@/lib/applicant/workflow";
import { draftNames } from "@/lib/applicant/draft-files";
import { parseDraft } from "@/lib/applicant/rules";
import { startApplication } from "@/lib/actions/applicant";
import { availability, loadPublicWorkflow } from "@/lib/competition/server";
import { CONSENT_STAGE, consentPartState, consentStatus, formatDue, type ConsentPart } from "@/lib/competition/consent";
import { Dashboard, type RecordView } from "./dashboard";

const KMIDS_ONLY = "The internal track is only for teams made entirely of KMIDS students. Please use the external track.";

export const metadata = { title: "My application · KMIDS Hackathon 2027", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function ApplicationsPage({searchParams}: {searchParams: Promise<{track?:string;error?:string;registered?:string;kmids?:string}>}) {
  const {track,error,registered,kmids} = await searchParams;
  const selected = track === "internal" || track === "external" ? track : undefined;
  const user = await getApplicant();
  if (!user) redirect("/applicant/login" + (selected ? "?track=" + selected : ""));
  const [apps, internal, external] = await Promise.all([
    db.applicantApplication.findMany({ where: {accountId:user.id}, orderBy: [{submittedAt:"desc"},{createdAt:"asc"}] }),
    loadTrackWorkflow("internal"), loadTrackWorkflow("external"),
  ]);
  // Each application keeps the track it was started on. Load that exact
  // workflow by id instead of guessing from the two current track forms, which
  // showed an internal team as external whenever the internal form did not load.
  const own = new Map<string, Awaited<ReturnType<typeof loadPublicWorkflow>>>();
  for (const id of new Set(apps.map(a => a.workflowId))) {
    if (id === internal?.workflow.id) own.set(id, internal);
    else if (id === external?.workflow.id) own.set(id, external);
    else {
      const row = await db.competitionWorkflow.findUnique({ where: { id }, select: { formId: true } });
      own.set(id, row ? await loadPublicWorkflow(row.formId) : null);
    }
  }
  const records = await Promise.all(apps.map(async (app):Promise<RecordView|null> => {
    const wf = own.get(app.workflowId) ?? null;
    if (!wf) return null;
    const [team,files] = await Promise.all([
      app.teamId ? db.competitionTeam.findUnique({where:{id:app.teamId},select:{
        teamName:true,teamCode:true,paymentStatus:true,registrationStatus:true,memberCount:true,finalist:true,
        submissions:{select:{stage:true,status:true,payload:true}},
      }}) : null, draftNames(app.id)
    ]);
    const answers=parseDraft(app.answers);
    const open=!!wf && availability(wf.workflow)==="open";
    const announced=finalistWindow() !== "before";
    const round=team?.submissions.find(s=>s.stage==="F")?.status==="final";
    const confirmed=team?.submissions.find(s=>s.stage==="H")?.status==="final";
    const active=team && !["rejected","withdrawn"].includes(team.registrationStatus);
    const consent=(part:ConsentPart)=>{
      if(!team || !active || !wf || wf.workflow.status!=="published") return {open:false,locked:true,reason:"Submit your registration first to unlock this step.",signed:0,total:team?.memberCount??0,due:""};
      const state=consentPartState(part,wf.settings,team);
      const row=team.submissions.find(s=>s.stage===CONSENT_STAGE[part]);
      const {signedCount}=consentStatus(row?.payload,team.memberCount);
      // Part 2 stays locked for teams that were not selected; anything else is just waiting.
      const locked=!state.open && part===2 && !team.finalist;
      return {...state,locked,reason:locked?"Opens only if your team is selected for the final.":state.reason,signed:signedCount,total:team.memberCount,
        due:formatDue(part===1?wf.settings.consentRound1Due:wf.settings.consentRound2Due)};
    };
    return {id:app.id, track:wf.workflow.track, open, status:app.status,
      teamName:team?.teamName || answers["c_E-A04"] || answers["c_I-A03"] || "",
      code:team?.teamCode, registration:team?.registrationStatus, payment:team?.paymentStatus,
      members:team?.memberCount || Number(answers["c_E-A05"] || answers["c_I-A04"] || 0),
      ids:Object.keys(files).filter(k=>/^E-C[1-4]-06$/.test(k)).length,
      paid:!!(files["E-E06"]||answers["c_E-E06__link"]), round,
      final:!active || !round ? "Locked" : !announced ? (open ? "Upcoming" : "Pending") :
        !team?.finalist ? "Not selected" : confirmed ? "Confirmed" : "Selected",
      consent1:consent(1), consent2:consent(2),
      canConfirm:!!(active && round && announced && team?.finalist && wf?.workflow.stageHActive && !confirmed && finalistWindow() === "open"),
    };
  }));
  return <Dashboard name={user.name} email={user.email} records={records.filter((r):r is RecordView=>r!==null)} hasApplication={apps.length>0} selected={selected} start={startApplication}
    internalOpen={!!internal && availability(internal.workflow)==="open"}
    externalOpen={!!external && availability(external.workflow)==="open"}
    preconfirmed={selected==="internal" && kmids==="confirmed"}
    notice={error ? (error==="rate"?"Please wait before trying again.":error==="kmids"?KMIDS_ONLY:"Registration is not open right now.") : kmids==="no" ? KMIDS_ONLY : registered==="1" ? "Registration submitted. Join the LINE group below for updates. You can now submit your Round 1 project." : undefined}/>;
}
