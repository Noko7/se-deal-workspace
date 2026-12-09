// Software scope line items for a technical sizing proposal: which Nutanix
// products and editions the design includes, and the quantity to license, in
// each product's metering unit (cores, TiB, GPUs, ...). This is intentionally
// scope only -- there is NO pricing here; commercials live in a separate quote.

import type { ProductKey } from "@/lib/nutanix-icons";

// Products and tiers follow nutanix.com/products/cloud-platform/software-options.
// Prism and NC2 have icons but are not licensed products on that page, so they
// are excluded. NCI-VDI (keyed "EUC"), NDL, Agent Gateway and the Edge
// products are not in the product-icon set, so license lines use a slightly
// wider key than ProductKey.
export type LicenseProductKey =
  | Exclude<ProductKey, "Prism" | "NC2">
  | "EUC"
  | "DataLens"
  | "AgentGateway"
  | EdgeProductKey;
export type EdgeProductKey = "EdgeInfrastructure" | "EdgeManager";
export const EDGE_PRODUCTS: EdgeProductKey[] = ["EdgeInfrastructure", "EdgeManager"];
export const isEdgeProduct = (p: LicenseProductKey): p is EdgeProductKey => EDGE_PRODUCTS.includes(p as EdgeProductKey);

// Products rendered with a text badge instead of a brand product icon.
export const TEXT_BADGE_PRODUCTS: LicenseProductKey[] = ["EUC", "DataLens", "AgentGateway", ...EDGE_PRODUCTS];
export const hasBrandIcon = (p: LicenseProductKey): p is LicenseProductKey & ProductKey => !TEXT_BADGE_PRODUCTS.includes(p);

export type LicenseLine = {
  id: string;
  product: LicenseProductKey;
  tier: string;
  qty: number;
  unit: string;
  // Sizer cluster names this line licenses. Absent or empty means every
  // cluster in the option, which is how every line was scoped before
  // per-cluster licensing existed, so saved proposals read unchanged.
  clusters?: string[];
};

export type CatalogEntry = {
  label: string; // short name, e.g. "NCI"
  // Full product name, for products without a licensing page to borrow it from.
  name?: string;
  // Official SKU stem when it differs from SW-<label>, e.g. "SW-NCI-E".
  skuStem?: string;
  category: string; // product name shown in the "Category" field
  unit: string; // licensing/metering unit
  tiers: string[]; // available tiers/editions
  // Tier a new line starts on, when not the second tier (or the only one).
  defaultTier?: string;
  // Per-tier metering unit, for products whose tiers meter differently
  // (NDB vCPUs vs cores, AI Inference GPU RAM GB vs vCPUs).
  units?: Record<string, string>;
  // Short, customer-readable descriptor per tier (e.g. NCI Pro: "Rich data
  // services, resilience and management features"). Keyed by tier name.
  blurbs: Record<string, string>;
};

export const LICENSE_CATALOG: Record<LicenseProductKey, CatalogEntry> = {
  CloudInfrastructure: {
    label: "NCI",
    category: "Cloud Infrastructure (per core)",
    unit: "cores",
    tiers: ["Starter", "Pro", "Ultimate"],
    blurbs: {
      Starter: "Core set of software functionality",
      Pro: "Rich data services, resilience and management features",
      Ultimate: "The full suite of Nutanix software capabilities to tackle complex infrastructure challenges",
    },
  },
  // NCI-VDI: per-user alternative to core-based NCI on a dedicated VDI cluster,
  // metered on peak concurrent user sessions. Keyed "EUC" for continuity.
  EUC: {
    label: "NCI-VDI",
    name: "Nutanix Cloud Infrastructure - VDI",
    category: "Cloud Infrastructure VDI (per concurrent user)",
    unit: "users",
    tiers: ["Starter", "Pro", "Ultimate"],
    blurbs: {
      Starter: "Everything in NCI Starter; 5 TiB free Nutanix Unified Storage capacity",
      Pro: "Everything in NCI Pro; 50 GB Nutanix Unified Storage per user",
      Ultimate: "Everything in NCI Ultimate; 100 GB Nutanix Unified Storage per user",
    },
  },
  CloudManager: {
    label: "NCM",
    category: "Cloud Manager (per core)",
    unit: "cores",
    tiers: ["Starter", "Pro", "Ultimate"],
    blurbs: {
      Starter: "Infrastructure AIOps: monitoring, planning, rightsizing and low code automation",
      Pro: "IaaS across private clouds, plus cost governance",
      Ultimate: "Enterprise deployments, supporting complex app automation, security features and governance workflows",
    },
  },
  NUS: {
    label: "NUS",
    category: "Unified Storage (per usable TiB)",
    unit: "TiB",
    tiers: ["Starter", "Pro"],
    blurbs: {
      Starter: "Low-cost capacity-optimized files and objects use cases such as Backup, Archive and Video Surveillance",
      Pro: "All general-purpose and performance use cases such as AI/ML, HPC, Big Data Analytics, Manufacturing, Healthcare and Home Directories",
    },
  },
  // NDB is licensed per core in one of two modes; purchased licenses can be
  // split across the modes and switched at any time.
  Database: {
    label: "NDB",
    category: "Database Service (per core)",
    unit: "vCPUs",
    tiers: ["vCPU add-on", "Physical cluster"],
    defaultTier: "vCPU add-on",
    units: { "vCPU add-on": "vCPUs", "Physical cluster": "cores" },
    blurbs: {
      "vCPU add-on": "License all vCPUs of VMs managed by NDB; requires NCI to be licensed separately",
      "Physical cluster": "License all physical cores on a cluster with unlimited VMs; NCI Ultimate functionality included",
    },
  },
  // Keyed "NAI" for continuity; the page lists the product as Nutanix AI Inference.
  NAI: {
    label: "AI Inference",
    name: "Nutanix AI Inference",
    category: "AI Inference (per GPU RAM GB or vCPU)",
    unit: "GPU RAM GB",
    tiers: ["GPU RAM", "vCPU"],
    units: { "GPU RAM": "GPU RAM GB", vCPU: "vCPUs" },
    blurbs: {
      "GPU RAM": "Metered by aggregate GPU RAM across all GPUs in inference clusters with GPUs installed, in 1 GB increments",
      vCPU: "Metered by vCPUs used by worker nodes running inferencing, for clusters with no GPU accelerators",
    },
  },
  AgentGateway: {
    label: "Agent Gateway",
    name: "Nutanix Agent Gateway",
    category: "Agent Gateway (per access key)",
    unit: "access keys",
    tiers: ["Starter"],
    blurbs: {
      Starter: "One Endpoint API Key and one MCP Key per unique user, agent combination; 200 access keys minimum on initial purchase",
    },
  },
  NKP: {
    label: "NKP",
    category: "Kubernetes Platform (per core or vCPU)",
    unit: "cores/vCPUs",
    tiers: ["Starter", "Pro", "Ultimate"],
    blurbs: {
      Starter: "The fastest, easiest way to run Kubernetes on Nutanix",
      Pro: "An enterprise-ready stack ready to take applications in a cluster to production",
      Ultimate: "True fleet management for clusters running on premises, in the cloud, or anywhere",
    },
  },
  // Licensed per usable TiB, deployed self-managed on-prem or as SaaS.
  DataLens: {
    label: "NDL",
    category: "Data Lens (per usable TiB)",
    unit: "TiB",
    tiers: ["Starter (On-Prem)", "Pro (On-Prem)", "Starter (SaaS)", "Pro (SaaS)"],
    defaultTier: "Pro (SaaS)",
    blurbs: {
      "Starter (On-Prem)": "Data Management & basic ransomware detection solution",
      "Pro (On-Prem)": "Comprehensive data security, compliance, and analytics solution",
      "Starter (SaaS)": "Data Management & basic ransomware detection solution as a Service",
      "Pro (SaaS)": "Comprehensive data security, compliance, and analytics solution as a Service",
    },
  },
  // Per-VM alternative to core-based NCI for small edge / ROBO clusters, metered
  // on the maximum number of concurrently powered-on VMs. Limits and rules are
  // in EDGE_LIMITS below. Source: nutanix.com/library/datasheets/nci-edge.
  EdgeInfrastructure: {
    label: "NCI-Edge",
    name: "Nutanix Cloud Infrastructure - Edge",
    skuStem: "SW-NCI-E",
    category: "Cloud Infrastructure Edge (per VM)",
    unit: "VMs",
    tiers: ["Starter", "Pro", "Ultimate"],
    blurbs: {
      Starter: "Everything in NCI Starter, restricted to 5 nodes, 25 VMs and 96 GB memory per VM per cluster",
      Pro: "Everything in NCI Pro, restricted to 5 nodes, 25 VMs and 96 GB memory per VM per cluster; NKP Starter included",
      Ultimate: "Everything in NCI Ultimate, restricted to 5 nodes, 25 VMs and 96 GB memory per VM per cluster; NKP Starter included",
    },
  },
  // NCM metered per VM, for NCI-Edge clusters only, at the same quantity as the
  // NCI-Edge licenses. Source: nutanix.com/library/datasheets/ncm-edge.
  EdgeManager: {
    label: "NCM-Edge",
    name: "Nutanix Cloud Manager - Edge",
    skuStem: "SW-NCM-E",
    category: "Cloud Manager Edge (per VM)",
    unit: "VMs",
    tiers: ["Starter", "Pro", "Ultimate"],
    blurbs: {
      Starter: "Gain back the control and visibility of AHV and ESXi virtual environments by implementing Infrastructure AIOps",
      Pro: "Self-service automation and advanced service monitoring for on-premises and public cloud, with cost control",
      Ultimate: "Tailored platform services from the marketplace console, with governance and security compliance at cloud scale",
    },
  },
};

// NCI-Edge / NCM-Edge licensing rules, as published by Nutanix (NCI-Edge and
// NCM-Edge datasheets; Cloud Platform software options page).
export const EDGE_LIMITS = {
  maxNodesPerCluster: 5,
  maxVmsPerCluster: 25, // concurrently powered-on
  maxMemoryPerVmGiB: 96,
  includedNusTiBPerCluster: 1, // NUS Pro
  minTermMonths: 6,
  maxTermMonths: 60,
} as const;

// Add-ons NCI-Edge does not support ("Cloud Native and Database Service Add-ons
// not available with NCI Edge").
export const EDGE_UNSUPPORTED_ADDONS: LicenseProductKey[] = ["NKP", "Database"];

// Official SKU tier codes (STR / PRO / ULT), used where a catalog entry declares
// its SKU stem.
const SKU_TIER: Record<string, string> = { Starter: "STR", Pro: "PRO", Ultimate: "ULT" };

/** BOM code for a line, e.g. "SW-NCI-E-PRO" (support level is quoted separately). */
export function licenseSkuCode(product: LicenseProductKey, tier: string): string {
  const cat = LICENSE_CATALOG[product];
  const code = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (cat.skuStem) return `${cat.skuStem}-${SKU_TIER[tier] ?? code(tier)}`;
  return `SW-${code(cat.label)}-${code(tier)}`;
}

/** Metering unit for a product on a given tier. */
export function licenseUnit(product: LicenseProductKey, tier: string): string {
  const cat = LICENSE_CATALOG[product];
  return cat.units?.[tier] ?? cat.unit;
}

// Customer-readable descriptor for a product + tier, e.g. "Rich data services,
// resilience and management features" for NCI Pro.
export function licenseBlurb(product: LicenseProductKey, tier: string): string {
  const cat = LICENSE_CATALOG[product];
  return cat.blurbs[tier] ?? Object.values(cat.blurbs)[0] ?? "";
}

// Base platform licenses: every design has exactly one. NCI-VDI replaces NCI on
// dedicated VDI clusters and NCI-Edge is the per-VM base for small edge / ROBO
// clusters. External-storage designs license on NCI.
export const BASE_PLATFORMS: LicenseProductKey[] = ["CloudInfrastructure", "EUC", "EdgeInfrastructure"];
export const isBasePlatform = (p: LicenseProductKey) => BASE_PLATFORMS.includes(p);

// Add-on products shown in the "add product" controls (base platforms excluded
// so NCI can never be added as a redundant duplicate line). NCM and NCM-Edge
// share a slot: which one is offered depends on the base platform.
export const LICENSE_PRODUCT_ORDER: LicenseProductKey[] = ["CloudManager", "NUS", "Database", "DataLens", "NKP", "NAI", "AgentGateway"];

// Add-ons the page says NCI-VDI does not support ("Cloud Native and Database
// Service Add-ons not available with NCI VDI").
export const VDI_UNSUPPORTED_ADDONS: LicenseProductKey[] = ["NKP", "Database"];

/** The NCM variant that pairs with a base platform. */
export const managerFor = (base: LicenseProductKey | null | undefined): LicenseProductKey =>
  base === "EdgeInfrastructure" ? "EdgeManager" : "CloudManager";

let counter = 0;
export function newLicenseLine(product: LicenseProductKey, opts: Partial<LicenseLine> = {}): LicenseLine {
  const c = LICENSE_CATALOG[product];
  const tier = opts.tier ?? c.defaultTier ?? (c.tiers.length > 1 ? c.tiers[1] : c.tiers[0]);
  return {
    id: `ll_${Date.now().toString(36)}_${(counter++).toString(36)}`,
    product,
    tier,
    qty: opts.qty ?? 0,
    unit: licenseUnit(product, tier),
    ...(opts.clusters?.length ? { clusters: [...opts.clusters] } : {}),
  };
}
