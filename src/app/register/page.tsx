import { permanentRedirect } from "next/navigation";

/** /register with no track: send people to the public external registration. */
export default function RegisterIndexPage() {
  permanentRedirect("/register/external");
}
