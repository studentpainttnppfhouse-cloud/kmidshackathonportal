import { finalistWindow } from "@/lib/competition/finalist-window";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getApplicant } from "@/lib/applicant/session";
import { loadTrackWorkflow } from "@/lib/applicant/workflow";
import { draftNames } from "@/lib/applicant/draft-files";
import { parseDraft } from "@/lib/applicant/rules";
import { startApplication } from "@/lib/actions/applicant";
import { availability } from "@/lib/competition/server";
import { Dashboard, type RecordView } from "./dashboard";

export const metadata = { title: "My application · KMIDS Hackathon 2027", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function ApplicationsPage({searchParams}: {searchParams: Promise<{track?:string;error?:string;registered?:string}>}) {
  const {track,error,registered} = await searchParams;
  const selected = track === "internal" || track === "external" ? track : undefined;
  const user = await getApplicant();
  if (!user) redirect("/applicant/login" + (selected ? "?track=" + selected : ""));
  const [apps, internal, external] = await Promise.all([
    db.applicantApplication.findMany({ where: {accountId:user.id}, orderBy: [{submittedAt:"desc"},{createdAt:"asc"}] }),
    loadTrackWorkflow("internal"), loadTrackWorkflow("external"),
  ]);
  const records = await Promise.all(apps.map(async (app):Promise<RecordView> => {
    const wf = app.workflowId === internal?.workflow.id ? internal : external;
    const [team,files] = await Promise.all([
      app.teamId ? db.competitionTeam.findUnique({where:{id:app.teamId},select:{
        teamName:true,teamCode:true,paymentStatus:true,registrationStatus:true,memberCount:true,finalist:true,
        submissions:{select:{stage:true,status:true}},
      }}) : null, draftNames(app.id)
    ]);
    const answers=parseDraft(app.answers);
    const open=!!wf && availability(wf.workflow)==="open";
    const announced=finalistWindow() !== "before";
    const round=team?.submissions.find(s=>s.stage==="F")?.status==="final";
    const confirmed=team?.submissions.find(s=>s.stage==="H")?.status==="final";
    const active=team && !["rejected","withdrawn"].includes(team.registrationStatus);
    return {id:app.id, track:wf?.workflow.track??"external", open, status:app.status,
      teamName:team?.teamName || answers["c_E-A04"] || answers["c_I-A03"] || "",
      code:team?.teamCode, registration:team?.registrationStatus, payment:team?.paymentStatus,
      members:team?.memberCount || Number(answers["c_E-A05"] || answers["c_I-A04"] || 0),
      ids:Object.keys(files).filter(k=>/^E-C[1-4]-06$/.test(k)).length,
      paid:!!(files["E-E06"]||answers["c_E-E06__link"]), round,
      final:!active || !round ? "Locked" : !announced ? (open ? "Upcoming" : "Pending") :
        !team?.finalist ? "Not selected" : confirmed ? "Confirmed" : "Selected",
      canConfirm:!!(active && round && announced && team?.finalist && wf?.workflow.stageHActive && !confirmed && finalistWindow() === "open"),
    };
  }));
  return <Dashboard name={user.name} email={user.email} records={records} selected={selected} start={startApplication}
    internalOpen={!!internal && availability(internal.workflow)==="open"}
    externalOpen={!!external && availability(external.workflow)==="open"}
    notice={error ? (error==="rate"?"Please wait before trying again.":"Registration is not open right now.") : registered==="1" ? "Registration submitted. You can now submit your Round 1 project." : undefined}/>;
}
