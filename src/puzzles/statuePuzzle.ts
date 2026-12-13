export const statuePositions = ["12", "1:30", "3", "4:30", "6", "7:30", "9", "10:30"] as const;
export const allStatuesUp = (1 << statuePositions.length) - 1;

const clickMasks = statuePositions.map((_, position) => {
  const count = statuePositions.length;
  const previous = (position + count - 1) % count;
  const next = (position + 1) % count;
  return (1 << previous) | (1 << position) | (1 << next);
});

export function solveStatuePuzzle(raised: number) {
  if (raised === allStatuesUp) return [];

  let shortest: number[] | undefined;
  // A second click on the same statue cancels its first toggle.
  for (let choices = 1; choices <= allStatuesUp; choices++) {
    let state = raised;
    const steps: number[] = [];
    for (const [position, mask] of clickMasks.entries()) {
      if (!(choices & (1 << position))) continue;
      state ^= mask;
      steps.push(position);
    }
    if (state === allStatuesUp && (!shortest || steps.length < shortest.length)) shortest = steps;
  }
  return shortest;
}
