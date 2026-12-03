/** Call history row title: the goal's text with the companion's name filled in when the call was for a goal, else the question. Pure, client-safe. */
export function callRowTitle(c: { goal: string | null; question: string }, companion: string): string {
  return (c.goal ?? c.question).replace(/\{avatar\}/g, companion);
}
