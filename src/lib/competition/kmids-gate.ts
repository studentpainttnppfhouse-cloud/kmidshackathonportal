/**
 * The two questions in front of the internal track. People kept picking the
 * wrong track, so internal registration now asks first:
 *
 *   1. Are you a KMIDS student?
 *   2. Is your entire team made up of KMIDS students?
 *
 * Yes to both goes on to the free internal form. A no to either goes to the
 * external track. Pure functions only, shared by the browser and the server.
 */

export type GateAnswer = "yes" | "no" | null;
export type GateStep = "student" | "team" | "internal" | "external";

/** The public gate page. /register/internal also lands here. */
export const GATE_PATH = "/register/check";
/** Where Yes + Yes goes: the applicant portal, already confirmed. */
export const INTERNAL_CONFIRMED_PATH = "/applications?track=internal&kmids=confirmed";
/** Where a No goes. Same target as the homepage's external button. */
export const EXTERNAL_PATH = "/register/external";

export const KMIDS_WARNING =
  "If we find that your team is not made up entirely of KMIDS students, or that students from other schools entered the internal form, your team will be disqualified immediately.";

export const GATE_QUESTIONS = {
  student: "Are you a KMIDS student?",
  team: "Is your entire team made up of KMIDS students?",
} as const;

export const EXTERNAL_REASON = {
  student: "The internal track is only for KMIDS students. Please register on the external track.",
  team: "The internal track is only for teams where every member is a KMIDS student. Please register on the external track.",
} as const;

/** Which screen to show for the answers so far. */
export function gateStep(student: GateAnswer, team: GateAnswer): GateStep {
  if (student === null) return "student";
  if (student === "no") return "external";
  if (team === null) return "team";
  return team === "yes" ? "internal" : "external";
}

/** Why the person was sent to the external track, or null. */
export function externalReason(student: GateAnswer, team: GateAnswer): string | null {
  if (student === "no") return EXTERNAL_REASON.student;
  if (student === "yes" && team === "no") return EXTERNAL_REASON.team;
  return null;
}

/** The hidden fields an internal start must carry. */
export const CONFIRM_FIELDS = { student: "kmidsStudent", team: "kmidsTeam" } as const;

/**
 * Server check for starting an internal application: both questions must have
 * been answered yes. Anything else is not allowed to start an internal draft.
 */
export function internalStartAllowed(form: { get(name: string): unknown }): boolean {
  return form.get(CONFIRM_FIELDS.student) === "yes" && form.get(CONFIRM_FIELDS.team) === "yes";
}
