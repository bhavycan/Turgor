// The pre-rendered posture image for a droop value (one per 5% step). Kept separate from
// PlantStill so importing the URL helper never pulls in that component's stylesheet.
export const stillSrc = (droop: number) => {
  const step = Math.round(Math.min(1, Math.max(0, droop)) * 20) * 5;
  return `/plant-stills/droop-${String(step).padStart(3, '0')}.webp`;
};
