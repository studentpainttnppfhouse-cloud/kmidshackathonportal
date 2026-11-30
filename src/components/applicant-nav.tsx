"use client";

import { createContext, useContext, type ReactNode } from "react";

/**
 * Whether the visitor holds an applicant session, decided on the server and
 * handed down through context so the public nav can render the right link on
 * first paint. It is a display hint only: /applications re-checks the session.
 */
const ApplicantNavContext = createContext(false);

export function ApplicantNavProvider({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  return <ApplicantNavContext.Provider value={signedIn}>{children}</ApplicantNavContext.Provider>;
}

export function useApplicantSignedIn(): boolean {
  return useContext(ApplicantNavContext);
}
