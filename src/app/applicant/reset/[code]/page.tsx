import type { Metadata } from "next";
import { AuthShell } from "@/components/auth-shell";
import { ApplicantResetForm } from "../../forms";

export const metadata: Metadata = {
  title: "Choose a new password · KMIDS Hackathon 2027",
  robots: { index: false },
  // The code is in the URL: never send it on as a referrer.
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

export default async function ApplicantResetPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <AuthShell title="Choose a new password" subtitle="Applicant account">
      <ApplicantResetForm code={code} />
    </AuthShell>
  );
}
