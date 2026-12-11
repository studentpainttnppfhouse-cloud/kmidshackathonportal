import Link from "next/link";
import { LineGroupCard } from "@/components/line-group";

type Track = "internal"|"external";
export type RecordView = {id:string;track:Track;open:boolean;status:string;teamName:string;code?:string;registration?:string;payment?:string;members:number;ids:number;paid:boolean;round:boolean;final:string;canConfirm:boolean;consent1:ConsentView;consent2:ConsentView};
export type ConsentView = {open:boolean;locked:boolean;reason:string;signed:number;total:number;due:string};
type Props = {name:string;email:string;records:RecordView[];selected?:Track;internalOpen:boolean;externalOpen:boolean;notice?:string;start:(data:FormData)=>Promise<void>};
const dates = [
  ["11 Dec 2026", "Registration opens", "12:00 noon"],
  ["14 Feb 2027", "Registration & Round 1 close", "17:00"],
  ["8 Mar 2027", "Finalists announced", ""],
  ["17 Mar 2027", "Confirm attendance by this date", ""],
  ["20–21 Mar 2027", "On-site final at KMIDS", ""],
];
const titles = {internal:"KMIDS internal",external:"External"};
export function applicationNumber(id:string) { return "KH27-" + id.slice(-8).toUpperCase(); }

function Step({n,title,detail,status,href,action}:{n:number;title:string;detail:string;status:string;href?:string;action?:string}){
  const done = ["Submitted","Verified","Confirmed","Accepted","Complete","Not required"].includes(status);
  const muted = ["Locked","Upcoming"].includes(status);
  return <li className="ad-step">
    <span className={"ad-number "+(done?"is-done":muted?"is-muted":"")}>{done?"✓":n}</span>
    <div className="ad-copy"><h3>{title}</h3><p>{detail}</p></div>
    <span className={"ad-state "+(done?"is-done":muted?"is-muted":"")}>{status}</span>
    {href && <Link className="ad-action" href={href}>{action} <span aria-hidden="true">→</span></Link>}
  </li>;
}

function consentStep(c:ConsentView){
  if(!c.open) return {status:c.locked?"Locked":"Upcoming", detail:c.reason};
  if(c.total>0 && c.signed>=c.total) return {status:"Complete", detail:"Every member has signed."};
  return {status:c.signed+" of "+c.total+" signed", detail:(c.due?"Sign by "+c.due+". ":"")+"Members under 18 sign with a guardian. Members can also use the link we emailed them."};
}

function Application({r}:{r:RecordView}){
  const ext=r.track==="external", done=r.status==="submitted", path="/applications/"+r.id;
  const active=done && !["rejected","withdrawn"].includes(r.registration??"");
  const edit=!done&&r.open;
  const c1=consentStep(r.consent1), c2=consentStep(r.consent2);
  const pretty=(v?:string)=>v ? v.charAt(0).toUpperCase()+v.slice(1).replaceAll("_"," ") : "";
  return <section className="ad-panel">
    <div className="ad-program"><div><div className="ad-kicker">Selected program</div><h2>{titles[r.track]} track</h2></div><div className="ad-team">{r.teamName || "Team name pending"}{r.code && <strong>{r.code}</strong>}</div></div>
    <ol className="ad-steps">
      <Step n={1} title="Team registration" detail={done ? r.members+" registered members" : "Add 2 to 4 members and confirm eligibility."}
        status={done?pretty(r.registration==="pending"?"submitted":r.registration):r.open?"Draft":"Closed"} href={path} action={edit?"Continue":"View"}/>
      <Step n={2} title="Member documents" detail={!ext?"KMIDS students do not need to upload ID.":done?"One ID received for each member.":r.members ? r.ids+" of "+r.members+" IDs saved" : "One student ID, national ID or passport per member."}
        status={!ext?"Not required":done?"Submitted":r.members && r.ids===r.members?"Complete":"To do"} href={ext&&edit?path+"?step=C":undefined} action="Review"/>
      <Step n={3} title="Payment" detail={ext?(done?"599 THB per team. Staff verify your payment.":"Pay 599 THB once and attach your receipt."):"There is no fee for the internal track."}
        status={!ext?"Not required":done?pretty(r.payment):r.paid?"Proof saved":"To do"} href={ext&&edit?path+"?step=E":undefined} action="Payment"/>
      <Step n={4} title="Consent: Round 1" detail={c1.detail}
        status={c1.status} href={r.consent1.open?path+"/consent?part=1":undefined} action={c1.status==="Complete"?"View":"Sign"}/>
      <Step n={5} title="Round 1 project" detail={r.round?(r.open?"Update your Drive folder link until the deadline.":"Judges will review your submitted project."):active?"Share one Drive folder with your MP4 and two PDFs.":"Submit your registration first to unlock this step."}
        status={r.round?"Submitted":active?(r.open?"Ready":"Closed"):"Locked"} href={active&&(r.open||r.round)?path+"/project":undefined} action={r.round?(r.open?"Edit":"View"):"Submit"}/>
      <Step n={6} title="Finalist confirmation" detail={r.final==="Selected"?"Your team is a finalist. Confirm by 17 March.":r.final==="Confirmed"?"Your attendance has been confirmed.":"The top 25 teams will be announced on 8 March."}
        status={r.final} href={r.canConfirm?path+"/final":undefined} action="Confirm"/>
      <Step n={7} title="Consent: Round 2 (final)" detail={c2.detail}
        status={c2.status} href={r.consent2.open?path+"/consent?part=2":undefined} action={c2.status==="Complete"?"View":"Sign"}/>
    </ol>
    {active && <LineGroupCard className="ad-line"/>}
    <p className="ad-promptlink"><Link className="ad-action" href={path+"?tab=prompt"}>Open the challenge prompt <span aria-hidden="true">→</span></Link></p>
  </section>;
}
export function Dashboard({name,email,records,selected,internalOpen,externalOpen,notice,start}:Props) {
  const track = selected ?? "external";
  const enabled = track === "internal" ? internalOpen : externalOpen;
  return <>
    <div className="ad-heading"><div className="ad-kicker">KMIDS Hackathon 2027</div><h1>My application</h1></div>
    {notice && <p role="status" className="ad-notice">{notice}</p>}
    <dl className="ad-summary">
      <div><dt>Applicant name</dt><dd>{name}</dd></div>
      <div><dt>Account email</dt><dd>{email}</dd></div>
      <div><dt>Application number</dt><dd>{records[0]?applicationNumber(records[0].id):"Assigned when you start"}</dd></div>
    </dl>
    <div className="ad-grid"><div>
      {records.length ? records.map(r=><Application key={r.id} r={r}/>) : <section className="ad-panel ad-choose">
        <h2>Team registration</h2><p>One account can register one team. Save your progress and return here to finish registration, then submit your Round 1 project.</p>
        <form action={start}><input type="hidden" name="track" value={track}/>
            <div><h3>{titles[track]} track</h3><p>{track==="internal"?"KMIDS students only · Free · No ID uploads":"Other schools · 599 THB per team · One ID per member"}</p></div>
            <button className="ad-button" disabled={!enabled}>{enabled?"Start application":"Not open"}</button>
        </form>
      </section>}
      <p className="ad-help"><Link href="/rules">Rules &amp; information</Link> · <Link href="/privacy">Privacy notice</Link></p>
    </div>
    <aside className="ad-panel ad-dates"><h2>Important dates</h2><p>Bangkok time (UTC+7)</p><ol>{dates.map(([date,title,time])=><li key={date}><strong>{date}</strong><span>{title}{time?" · "+time:""}</span></li>)}</ol></aside></div>
  </>;
}
