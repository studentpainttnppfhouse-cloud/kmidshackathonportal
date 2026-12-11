/** Small constants the consent form shares between the browser and the server. */

/** Participants this age or older may sign without a guardian. */
export const ADULT_AGE = 18;

export const PICKUP_OPTIONS = {
  guardian: "A parent or guardian picks them up",
  other: "Another adult picks them up",
  alone: "They travel home on their own",
} as const;
export type Pickup = keyof typeof PICKUP_OPTIONS;
