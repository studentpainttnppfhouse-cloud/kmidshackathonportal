import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { AuthShell } from "@/components/auth-shell";
import { getApplicant } from "@/lib/applicant/session";
import { ApplicantSignUpForm } from "../forms";
import { GoogleButton } from "../google-button";

export const metadata: Metadata = { title: "Create an applicant account · KMIDS Hackathon 2027", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function ApplicantSignUpPage({searchParams}: {searchParams: Promise<{track?:string}>}) {
  const {track} = await searchParams;
  const query = track === "internal" || track === "external" ? "?track=" + track : "";
  if (await getApplicant()) redirect("/applications" + query);
  return (
    <AuthShell
      title="Create an applicant account"
      subtitle="One account per team. Save your registration and submit your project here."
      footer={
        <Link href={"/applicant/login"+query} className="font-semibold text-brand-deep">
          Already have an account? Sign in
        </Link>
      }
    >
      <div className="space-y-4">
        <GoogleButton track={track} position="before" />
        <ApplicantSignUpForm track={track} />
      </div>
    </AuthShell>
  );
}
