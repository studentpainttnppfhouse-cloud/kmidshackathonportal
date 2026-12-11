import { QrCode } from "@/components/qr";
import { LINE_GROUP_URL } from "@/lib/competition/community";

/**
 * The LINE group for registered teams: a button for phones and a QR code for
 * a laptop screen. Server-rendered, like the QR code itself.
 */
export function LineGroupCard({ className = "" }: { className?: string }) {
  return (
    <div className={`flex flex-wrap items-center gap-4 rounded-2xl border border-line p-4 ${className}`} data-line-group>
      <QrCode value={LINE_GROUP_URL} size={120} title="QR code to join the KMIDS Hackathon 2027 LINE group" />
      <div className="min-w-0 flex-1 space-y-2 text-sm">
        <p className="font-semibold text-ink">Join the KMIDS Hackathon 2027 LINE group</p>
        <p className="text-muted">
          Updates, reminders and answers to common questions are posted here. Scan the code with LINE, or open the link on
          your phone.
        </p>
        <a href={LINE_GROUP_URL} target="_blank" rel="noopener noreferrer" className="hs-btn hs-btn-primary inline-flex">
          Open the LINE group
        </a>
      </div>
    </div>
  );
}
