import Link from "next/link";
import { getApplicant } from "@/lib/applicant/session";
import { signOutApplicant } from "@/lib/actions/applicant";
import "@/components/competition-public.css";
import "./portal.css";

export default async function Layout({children}: {children: React.ReactNode}) {
  const user = await getApplicant();
  return <div className="admissions">
    <header className="ad-header"><div className="ad-wrap">
      <Link href="/" className="ad-logo"><img src="/brand/hack-logo-white.png" alt="KMIDS Hackathon home" width={91} height={38}/><span>Applicant portal</span></Link>
      <nav aria-label="Applicant navigation"><Link href="/">Home</Link><Link href="/applications" aria-current="page">Application</Link>
      {user && <form action={signOutApplicant}><button>Sign out</button></form>}</nav>
    </div></header>
    <main id="hs-main" tabIndex={-1} className="ad-wrap ad-main">{children}</main>
    <footer className="ad-wrap ad-bottom"><span>KMIDS Hackathon 2027</span><Link href="/rules">Rules &amp; information</Link><Link href="/privacy">Privacy</Link><a href="mailto:support@kmidshackportal.com">Contact support</a></footer>
  </div>;
}
