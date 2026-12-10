import { finalistWindow } from "@/lib/competition/finalist-window";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getApplicant } from "@/lib/applicant/session";
import { teamForApplication } from "@/lib/applicant/workflow";
import { MAX_UPLOAD_BYTES } from "@/lib/attachments";
import { keyQuestionIds, namingFor, type CAnswers } from "@/lib/competition/schema";
import { availability, bangkokTimestamp, loadPublicWorkflow } from "@/lib/competition/server";
import { submitFinalistConfirmation, submitRoundOne } from "@/lib/actions/competition-public";
import { CompetitionForm } from "@/components/competition-form";
import { Markdown, reviewerAccessText } from "@/components/competition-public";

export const metadata = { title: "Team submission · KMIDS Hackathon", robots:{index:false} };

export default async function StagePage({params}:{params:Promise<{id:string;stage:string}>}) {
  if (!await getApplicant()) redirect("/applicant/login");
  const {id,stage}=await params;
  if (stage!=="project" && stage!=="final") notFound();
  const team=await teamForApplication(id);
  if (!team || ["withdrawn","rejected"].includes(team.registrationStatus)) notFound();
  const row=await db.competitionWorkflow.findUnique({where:{id:team.workflowId},select:{formId:true}});
  const loaded=row && await loadPublicWorkflow(row.formId);
  if (!loaded || loaded.workflow.status!=="published") notFound();
  const {workflow,definition,settings}=loaded;
  const project=stage==="project";
  const mode=project?"F":"H";
  if (!project && (!team.finalist || !workflow.stageHActive || !team.submissions.some(s=>s.stage==="F" && s.status==="final") || finalistWindow() !== "open")) notFound();
  const def=project?definition.f:definition.h;
  const previous=team.submissions.find(s=>s.stage===mode);
  const editable=project?availability(workflow)==="open":previous?.status!=="final";
  const answers=(team.registration as {answers?:CAnswers}).answers??{};
  const roster=Array.from({length:team.memberCount},(_,i)=>answers[keyQuestionIds(workflow.track).memberName(i+1)] || "Member "+(i+1));
  const names=namingFor(team.teamCode,team.teamName);
  const saved=(previous?.payload as {answers?:CAnswers}|undefined)?.answers??{};
  const draft:Record<string,string>={};
  for(const section of def.sections) for(const q of section.questions) {
    if(q.type!=="confirm" && saved[q.id]) draft["c_"+q.id]=saved[q.id];
  }
  return <div className="ad-page">
    <Link className="ad-back" href="/applications">← My application</Link>
    <h1>{project?"Round 1 project":"Finalist confirmation"}</h1>
    <p className="ad-caption">{team.teamName} · {team.teamCode} · {roster.join(", ")}</p>
    {previous?.status==="final" && <p className="ad-notice">Submitted {previous.finalizedAt && bangkokTimestamp(previous.finalizedAt)} {previous.reference}{editable && " · You can replace this submission until the deadline."}</p>}
    {editable ? <>
      {project && <p>Share one Google Drive folder with your video, slides and Impact Brief. Keep IDs and payment slips private.</p>}
      <details><summary>{project?"File names and sharing instructions":"Attendance requirements"}</summary>
      {project && <><ul className="break-all">{Object.values(names).map(n=><li key={n}>{n}</li>)}</ul><p>{reviewerAccessText(settings)}</p></>}
      <Markdown source={def.intro}/></details>
      <div className="ad-panel"><CompetitionForm mode={mode} formId={loaded.form.id} token={"app:"+id}
        team={{code:team.teamCode,name:team.teamName,roster}} sections={def.sections} maxBytes={MAX_UPLOAD_BYTES}
        draft={draft} submitLabel={previous && project?"Update Round 1 submission":def.submitLabel}
        action={project?submitRoundOne:submitFinalistConfirmation}
        deadlineText={project && workflow.closesAt?bangkokTimestamp(workflow.closesAt):"17 March 2027 (Bangkok)"}/></div>
    </> : <p>Submissions are closed. Check My application for your status.</p>}
  </div>;
}
