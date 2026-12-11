import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { AuthShell } from "@/components/auth-shell";
import { getApplicant } from "@/lib/applicant/session";
import { ApplicantSignInForm } from "../forms";
import { GoogleButton } from "../google-button";
import { googleErrorMessage } from "@/lib/applicant/google-rules";

export const metadata: Metadata = { title: "Applicant sign-in · KMIDS Hackathon 2027", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function ApplicantLoginPage({ searchParams }: { searchParams: Promise<{ reset?: string; track?: string; error?: string }> }) {
  const {track} = await searchParams;
  const query = track === "internal" || track === "external" ? "?track=" + track : "";
  if (await getApplicant()) redirect("/applications" + query);
  const { reset, error } = await searchParams;
  const googleError = googleErrorMessage(error);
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
      {googleError ? (
        <p role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-base text-red-800">
          {googleError}
        </p>
      ) : null}
      <div className="space-y-4">
        <ApplicantSignInForm track={track} resetDone={reset === "1"} />
        <GoogleButton track={track} />
      </div>
    </AuthShell>
  );
}
