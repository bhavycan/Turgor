import { notFound } from "next/navigation";
import { StillsRig } from "./StillsRig";

// Dev-only: renders the 3D plant at fixed droop steps so scripts/render-stills.mjs can save
// public/plant-stills/droop-XXX.webp (the no-WebGL fallback and small-card images).
export default function StillsPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <StillsRig />;
}
