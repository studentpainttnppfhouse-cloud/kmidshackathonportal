import { permanentRedirect } from "next/navigation";

// The site moved to the homepage. Old links and QR codes still land here.
export default function OldSitePath(): never {
  permanentRedirect("/");
}
