export function scoreRing(score: number | null) {
  return {
    offset: 100 - (score ?? 0),
    tone: score === null ? 'neutral' : score < 40 ? 'red' : score < 70 ? 'amber' : 'green',
  };
}
