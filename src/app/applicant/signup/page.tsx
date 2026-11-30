import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { AuthShell } from "@/components/auth-shell";
import { getApplicant } from "@/lib/applicant/session";
import { ApplicantSignUpForm } from "../forms";

export const metadata: Metadata = { title: "Create an applicant account · KMIDS Hackathon 2027", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function ApplicantSignUpPage() {
  if (await getApplicant()) redirect("/applications");
  return (
    <AuthShell
      title="Create an applicant account"
      subtitle="Save your team's registration as a draft and finish it later"
      footer={
        <Link href="/applicant/login" className="font-semibold text-brand-deep">
          Already have an account? Sign in
        </Link>
      }
    >
      <ApplicantSignUpForm />
    </AuthShell>
  );
}
