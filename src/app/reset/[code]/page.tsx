import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { hashCode } from "@/lib/auth";
import { AuthShell } from "@/components/auth-shell";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = {
  title: "Reset password · Hackathon Studio",
  robots: { index: false, follow: false },
  // The code is in the URL; never send it to another site as a Referer.
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

export default async function ResetPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const reset = await db.passwordReset.findUnique({
    where: { code: hashCode(code) },
    include: { user: { select: { email: true } } },
  });

  if (!reset || reset.usedAt || reset.expiresAt.getTime() < Date.now()) {
    return (
      <AuthShell title="This reset link has expired">
        <p className="text-sm leading-relaxed text-muted">
          Reset links work once and expire after 30 minutes. Use Forgot password
          on the sign-in page to get a new one.
        </p>
        <Link href="/login" className="hs-btn hs-btn-secondary mt-4 w-full">
          Go to sign-in
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Choose a new password" subtitle="One-time reset link">
      <ResetForm code={code} email={reset.user.email} />
    </AuthShell>
  );
}
