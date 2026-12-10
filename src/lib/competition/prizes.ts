// The published award amounts are pending confirmation. Preserve registration fees.
export function hidePrizeAmounts(text: string): string {
  return text.replace(/\b(?:13,?500|7,?000|3,?500|2,?000|1,?000)\s+THB\b/gi, "Prize to be announced");
}
