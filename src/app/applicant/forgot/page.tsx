import Link from "next/link";
import type { Metadata } from "next";
import { AuthShell } from "@/components/auth-shell";
import { ApplicantForgotForm } from "../forms";

export const metadata: Metadata = { title: "Applicant password reset · KMIDS Hackathon 2027", robots: { index: false } };

export default function ApplicantForgotPage() {
  return (
    <AuthShell
      title="Forgot your password?"
      subtitle="Enter your account email and we will email you a reset link. Check Junk and Spam too."
      footer={
        <Link href="/applicant/login" className="font-semibold text-brand-deep">
          ← Back to sign in
        </Link>
      }
    >
      <ApplicantForgotForm />
    </AuthShell>
  );
}
