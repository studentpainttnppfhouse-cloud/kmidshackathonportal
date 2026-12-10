/** Both boundaries are midnight in Bangkok. The last day to confirm is March 17. */
export function finalistWindow(now = Date.now()) {
  if (now < Date.parse("2027-03-08T00:00:00+07:00")) return "before";
  if (now >= Date.parse("2027-03-18T00:00:00+07:00")) return "closed";
  return "open";
}
