import type { Metadata } from "next";
import { ProductionPlan } from "@/components/production/ProductionPlan";

export const metadata: Metadata = {
  title: "Precast production plan · X Struc",
  description: "Casting the sample footing blocks F1–F3: the mould in 3D step by step, the mould kit and drawings, concrete, and the bed planner."
};

// The precast production plan for the sample footing blocks (the cages of the demo): no account needed.
export default function Production() {
  return <ProductionPlan />;
}
