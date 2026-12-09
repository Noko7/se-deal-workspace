// Nutanix brand concept icons (light-theme variants, 128x128 isometric SVGs) in
// /public/icons/concepts. Used where a licensed product has no official product
// icon (see TEXT_BADGE_PRODUCTS in license-catalog), plus a few general concepts.

import type { LicenseProductKey } from "@/lib/license-catalog";

export const CONCEPT_ICONS = {
  vdi: "/icons/concepts/vdi.svg",
  dataInsight: "/icons/concepts/data-insight.svg",
  aiAgent: "/icons/concepts/ai-agent.svg",
  edge: "/icons/concepts/edge.svg",
  edgeDeployment: "/icons/concepts/edge-deployment.svg",
  disasterRecovery: "/icons/concepts/disaster-recovery.svg",
  refreshUpgrade: "/icons/concepts/refresh-upgrade.svg",
} as const;

export type ConceptIconKey = keyof typeof CONCEPT_ICONS;

const PRODUCT_CONCEPT: Partial<Record<LicenseProductKey, ConceptIconKey>> = {
  EUC: "vdi",
  DataLens: "dataInsight",
  AgentGateway: "aiAgent",
  EdgeInfrastructure: "edge",
  EdgeManager: "edgeDeployment",
};

// Concept icon standing in for a product's missing brand icon, or null.
export function productConceptIcon(product: LicenseProductKey): string | null {
  const key = PRODUCT_CONCEPT[product];
  return key ? CONCEPT_ICONS[key] : null;
}
