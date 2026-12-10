import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { AuthShell } from "@/components/auth-shell";
import { getApplicant } from "@/lib/applicant/session";
import { ApplicantSignInForm } from "../forms";

export const metadata: Metadata = { title: "Applicant sign-in · KMIDS Hackathon 2027", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function ApplicantLoginPage({ searchParams }: { searchParams: Promise<{ reset?: string; track?: string }> }) {
  const {track} = await searchParams;
  const query = track === "internal" || track === "external" ? "?track=" + track : "";
  if (await getApplicant()) redirect("/applications" + query);
  const { reset } = await searchParams;
  return (
    <AuthShell
      title="Applicant sign-in"
      subtitle="For teams applying to KMIDS Hackathon 2027"
      footer={
        <>
          New here?{" "}
          <Link href={"/applicant/signup"+query} className="font-semibold text-brand-deep">
            Create an applicant account
          </Link>
          {" · "}
          <Link href="/login" className="font-semibold text-brand-deep">
            Staff sign-in
          </Link>
        </>
      }
    >
      <ApplicantSignInForm track={track} resetDone={reset === "1"} />
    </AuthShell>
  );
}
