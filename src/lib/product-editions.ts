// Licensing reference for the whole Nutanix portfolio, not just NCI.
//
// `nci-editions.ts` carries the NCI and NCM edition matrices in a fixed
// Starter/Pro/Ultimate shape. Other products license on two, four or a single
// tier (NUS, NDL, NDB modes, Agent Gateway), so this module re-expresses every
// product's licensing on a tier-agnostic shape. One renderer covers them all.
//
// Every page is transcribed from nutanix.com/products/cloud-platform/
// software-options, the source of truth: tiers, feature names, cells and
// footnotes as published. A product with no grid on that page gets no page here.

import type { Cell, EditionSection } from "@/lib/nci-editions";
import {
  EDITION_IDEAL,
  EDITION_TAGLINE,
  NCI_EDITION_FOOTNOTE,
  NCI_EDITION_MATRIX,
  NCI_EDITIONS_SOURCE,
  NCM_EDITION_IDEAL,
  NCM_EDITION_MATRIX,
  NCM_EDITION_TAGLINE,
} from "@/lib/nci-editions";
import { LICENSE_CATALOG, type EdgeProductKey, type LicenseProductKey } from "@/lib/license-catalog";

// A capability row whose cells line up positionally with `ProductLicensing.tiers`.
export type MatrixRow = { feature: string; cells: Cell[] };
export type MatrixSection = { title: string; rows: MatrixRow[] };

export type ProductLicensing = {
  product: LicenseProductKey;
  abbrev: string; // "NUS"
  name: string; // "Nutanix Unified Storage"
  // One line on how the product is metered, shown under the page title.
  meter: string;
  tiers: string[];
  tagline: Record<string, string>;
  ideal: Record<string, string>;
  sections: MatrixSection[];
  source: string;
  // Printed under every capability page, for asterisks used in the cells.
  footnote?: string;
};

// Fixed-shape Starter/Pro/Ultimate sections -> positional cells.
function fromEditionSections(sections: EditionSection[]): MatrixSection[] {
  return sections.map((s) => ({
    title: s.title,
    rows: s.rows.map((r) => ({ feature: r.feature, cells: [r.starter, r.pro, r.ultimate] })),
  }));
}

const SOURCE = NCI_EDITIONS_SOURCE;

const NCI: ProductLicensing = {
  product: "CloudInfrastructure",
  abbrev: "NCI",
  name: "Nutanix Cloud Infrastructure",
  meter: "Licensed on physical CPU core capacity; transferable to supported replacement hardware per Nutanix license terms, 1 through 5-year terms",
  tiers: ["Starter", "Pro", "Ultimate"],
  tagline: EDITION_TAGLINE,
  ideal: EDITION_IDEAL,
  sections: fromEditionSections(NCI_EDITION_MATRIX),
  source: SOURCE,
  footnote: NCI_EDITION_FOOTNOTE,
};

const NCM: ProductLicensing = {
  product: "CloudManager",
  abbrev: "NCM",
  name: "Nutanix Cloud Manager",
  meter: "Licensed on physical CPU core capacity; transferable to supported replacement hardware per Nutanix license terms, 1 through 5-year terms",
  tiers: ["Starter", "Pro", "Ultimate"],
  tagline: NCM_EDITION_TAGLINE,
  ideal: NCM_EDITION_IDEAL,
  sections: fromEditionSections(NCM_EDITION_MATRIX),
  source: SOURCE,
  footnote: "Nutanix Cloud Platform (NCP) bundles: NCP Starter = NCI Pro + NCM Pro; NCP Pro = NCI Ultimate + NCM Pro; NCP Ultimate = NCI Ultimate + NCM Ultimate.",
};

const VDI: ProductLicensing = {
  product: "EUC",
  abbrev: "NCI-VDI",
  name: "Nutanix Cloud Infrastructure - VDI",
  meter: "Licensed per user, on the peak number of concurrent user sessions",
  tiers: ["Starter", "Pro", "Ultimate"],
  tagline: { Starter: "Everything in NCI Starter", Pro: "Everything in NCI Pro*", Ultimate: "Everything in NCI Ultimate" },
  ideal: { Starter: "5 TiB free Nutanix Unified Storage capacity", Pro: "50 GB Nutanix Unified Storage per user", Ultimate: "100 GB Nutanix Unified Storage per user" },
  sections: [
    {
      title: "Editions",
      rows: [
        { feature: "NCI Feature Set", cells: ["Everything in NCI Starter", "Everything in NCI Pro*", "Everything in NCI Ultimate"] },
        { feature: "Nutanix Unified Storage", cells: ["5 TiB Free Capacity", "50 GB Per User", "100GB Per User"] },
      ],
    },
  ],
  source: SOURCE,
  footnote:
    "* No add-ons are supported on VDI Pro.  Term license, 6 months to 5 years, on a dedicated software-licensed VDI cluster with no core-based licensing; mixing non-VDI workloads is not supported.  " +
    "No additional license cost for the DR site. Public cloud use requires Ultimate. Cloud Native and Database Service add-ons are not available with NCI-VDI; " +
    "Advanced Replication and Security add-on features require NCI Ultimate edition.",
};

const NUS: ProductLicensing = {
  product: "NUS",
  abbrev: "NUS",
  name: "Nutanix Unified Storage",
  meter: "Licensed per usable TiB",
  tiers: ["Starter", "Pro"],
  tagline: {
    Starter: "Low-cost capacity-optimized files and objects use cases such as Backup, Archive and Video Surveillance",
    Pro: "All general-purpose and performance use cases such as AI/ML, HPC, Big Data Analytics, Manufacturing, Healthcare and Home Directories",
  },
  ideal: { Starter: "", Pro: "" },
  sections: [
    {
      title: "Storage Services",
      rows: [
        { feature: "Nutanix Files", cells: ["Archive use cases only with >500TiB per cluster and no/low random IO requirement", true] },
        { feature: "Nutanix Objects", cells: [true, true] },
        { feature: "Nutanix Volumes", cells: [false, true] },
      ],
    },
    {
      title: "Performance and Efficiency",
      rows: [
        { feature: "Server Type", cells: ["Hybrid only", "All-Flash and Hybrid"] },
        { feature: "Performance Optimization", cells: ["Throughput only", "Throughput and Random IOPS"] },
        { feature: "Erasure Coding", cells: [true, true] },
        { feature: "Inline Data Compression and Deduplication", cells: [true, true] },
        { feature: "Files and Objects Tiering to Cloud/Objects Data Store", cells: [true, true] },
        { feature: "User/Group Quotas for Files and Objects", cells: [true, true] },
        { feature: "S3 Select", cells: [true, true] },
        { feature: "Objects Multi-cluster", cells: [true, true] },
      ],
    },
    {
      title: "Management",
      rows: [
        { feature: "Prism Central", cells: [true, true] },
        { feature: "Objects Browser", cells: [true, true] },
        { feature: "Global S3 Namespace", cells: [true, true] },
        { feature: "Kubernetes CSI and COSI Support", cells: [true, true] },
      ],
    },
    {
      title: "Data Protection",
      rows: [
        { feature: "Metro File Server Sync (Zero RPO with automatic failover)", cells: [false, "Advanced Replication add-on"] },
        { feature: "Smart DR File Share Snapshots and Replication (Few mins RPO)", cells: [true, true] },
        { feature: "Streaming Object Replication", cells: [true, true] },
        { feature: "Change-file Tracking (CFT) Backup", cells: [true, true] },
      ],
    },
    {
      title: "Security",
      rows: [
        { feature: "Data-at-Rest Encryption (Software-based and SED)", cells: ["Security add-on", true] },
        { feature: "Flow Microsegmentation", cells: ["Security add-on", "Security add-on"] },
        { feature: "Files VPC", cells: [true, true] },
        { feature: "Role-based Access Control (RBAC)", cells: [true, true] },
      ],
    },
    {
      title: "Compliance",
      rows: [
        { feature: "WORM Compliance for Files and Objects", cells: [true, true] },
        { feature: "S3 Object Locking", cells: [true, true] },
        { feature: "Object Versioning", cells: [true, true] },
        { feature: "Anti-virus Software Integration", cells: [true, true] },
      ],
    },
    {
      title: "Data Migration and Mobility",
      rows: [
        { feature: "Built-in File Migration from 3rd Party (NFS and SMB)", cells: [true, true] },
        { feature: "Smart Sync File Share Consolidation", cells: [true, true] },
      ],
    },
  ],
  source: SOURCE,
  footnote:
    "A cluster has a single identity; Starter and Pro cannot be applied to the same cluster. NUS licenses are not needed for Volume Groups on an NCI Pro/Ultimate cluster. " +
    "For replication, NUS licenses are required on both source and target clusters, covering the consumed capacity at each site. " +
    "Advanced Replication add-on (NUS Pro only) and Security add-on are licensed per usable TiB; in mixed mode use the NCI add-on, in dedicated mode the NUS add-on.",
};

const DATA_LENS: ProductLicensing = {
  product: "DataLens",
  abbrev: "NDL",
  name: "Nutanix Data Lens",
  meter: "Licensed per usable TiB, self-managed on-prem or as SaaS",
  tiers: ["Starter (On-Prem)", "Pro (On-Prem)", "Starter (SaaS)", "Pro (SaaS)"],
  tagline: {
    "Starter (On-Prem)": "Data Management & basic ransomware detection solution",
    "Pro (On-Prem)": "Comprehensive data security, compliance, and analytics solution",
    "Starter (SaaS)": "Data Management & basic ransomware detection solution as a Service",
    "Pro (SaaS)": "Comprehensive data security, compliance, and analytics solution as a Service",
  },
  ideal: { "Starter (On-Prem)": "", "Pro (On-Prem)": "", "Starter (SaaS)": "", "Pro (SaaS)": "" },
  sections: [
    {
      title: "Data Sources",
      rows: [
        { feature: "Nutanix Files Storage", cells: [true, true, true, true] },
        { feature: "Nutanix Object Storage", cells: [true, true, true, true] },
        { feature: "Amazon S3", cells: [false, false, false, true] },
      ],
    },
    {
      title: "Data Management",
      rows: [
        { feature: "File metadata reporting (Data Aging, Duplicate data#, Consumption, File Type, Capacity)", cells: [true, true, true, true] },
        { feature: "Smart Tiering#", cells: [false, false, true, true] },
        { feature: "Data Growth Trend", cells: [true, true, true, true] },
        { feature: "Capacity Forecasting#", cells: ["With the retention add-on", true, "With the retention add-on", true] },
        { feature: "Aggregated analytics (Server / Share / Bucket-based)", cells: [true, true, true, true] },
        { feature: "Reporting - Instant / Scheduled Reports", cells: [true, true, true, true] },
      ],
    },
    {
      title: "Data Security & Compliance",
      rows: [
        { feature: "Activity Monitoring & Reporting", cells: [true, true, true, true] },
        {
          feature: "Analytics Data retention",
          cells: ["1 month (Extendable up to 13 months)", "1 year (Extendable up to 2 years)", "1 month (Extendable up to 13 months)", "1 year (Extendable up to 3 years)"],
        },
        { feature: "Basic Ransomware Detection & Blocking", cells: [true, true, true, true] },
        { feature: "Advanced Ransomware Detection (Behavior-based)**", cells: [false, true, false, true] },
        { feature: "Automated Ransomware Recovery#", cells: [false, true, false, true] },
        { feature: "Basic Anomaly Detection**", cells: [true, true, true, true] },
        { feature: "Advanced Anomaly Detection / Behaviour Analytics#", cells: [false, true, false, true] },
        { feature: "CIFS/SMB Permissions / Access Risk Reporting", cells: [false, true, false, true] },
      ],
    },
    {
      title: "Performance and Scale",
      rows: [{ feature: "Scale", cells: ["As per sizing", "As per sizing", "Unlimited", "Unlimited"] }],
    },
  ],
  source: SOURCE,
  footnote:
    "** Available for Nutanix Files & Objects.  # Available for Nutanix Files only.  Starter and Pro cannot be applied to the same Prism Central (On-Prem) or account (SaaS). " +
    "Analytics Data Retention add-ons (1-year: any edition; 2-year: Pro SaaS only) are licensed per usable TiB.",
};

const NDB: ProductLicensing = {
  product: "Database",
  abbrev: "NDB",
  name: "Nutanix Database Service",
  meter: "Licensed per core, per VM (vCPUs) or per physical cluster; licenses can be split across and switched between the two modes",
  tiers: ["vCPU add-on", "Physical cluster"],
  tagline: {
    "vCPU add-on": "vCPU licensing (as an add-on to NCI)",
    "Physical cluster": "Physical cluster licensing (as a standalone platform)",
  },
  ideal: {
    "vCPU add-on": "License all vCPUs of VMs managed by NDB, buying core licenses only for the virtual cores assigned to the VM. Requires NCI to be licensed separately.",
    "Physical cluster": "License all physical cores on a cluster, allowing an unlimited number of VMs on the licensed clusters. NCI Ultimate functionality included.",
  },
  sections: [
    {
      title: "Licensing Mode",
      rows: [
        { feature: "NCI Ultimate Feature Set", cells: [false, true] },
        { feature: "NDB Feature Set", cells: [true, true] },
      ],
    },
    {
      title: "Provisioning",
      rows: [
        { feature: "Provision single instance and highly available database clusters", cells: [true, true] },
        { feature: "Integrated Best Practices", cells: [true, true] },
        { feature: "Customized Images and T-shirt Sizes", cells: [true, true] },
        { feature: "Support most popular Databases including Oracle, SQL Server, PostgreSQL, MySQL and MongoDB", cells: [true, true] },
      ],
    },
    {
      title: "Data Protection",
      rows: [
        { feature: "Point in Time Backups", cells: [true, true] },
        { feature: "In Place and Side by Side Recovery", cells: [true, true] },
        { feature: "Hybrid / Multi-cloud Backup tiering", cells: [true, true] },
        { feature: "Included Unified Storage to store log data ¹", cells: [true, true] },
      ],
    },
    {
      title: "Patching and Upgrades",
      rows: [
        { feature: "Rolling Database Patching for single instance and Database Clusters", cells: [true, true] },
        { feature: "Major upgrade support for Oracle", cells: [true, true] },
      ],
    },
    {
      title: "Data Management",
      rows: [
        { feature: "Thin Database cloning", cells: [true, true] },
        { feature: "Scheduled clone refreshes", cells: [true, true] },
      ],
    },
    {
      title: "Scaling",
      rows: [{ feature: "Online database storage scaling with best practices", cells: [true, true] }],
    },
    {
      title: "Database Fleet Management",
      rows: [
        { feature: "Manage both new and already deployed Databases", cells: [true, true] },
        { feature: "Full control over Database Servers", cells: [true, true] },
      ],
    },
  ],
  source: SOURCE,
  footnote:
    "¹ Included Unified Storage (NUS) is exclusively for log backup storage of databases managed by NDB and is capped at 200GiB/core of NDB purchased.",
};

const NKP: ProductLicensing = {
  product: "NKP",
  abbrev: "NKP",
  name: "Nutanix Kubernetes Platform",
  meter: "Licensed on worker nodes: physical CPU cores on bare metal, or vCPUs on VMs; control plane nodes do not require licenses",
  tiers: ["Starter", "Pro", "Ultimate"],
  tagline: {
    Starter: "Kubernetes runtime and cluster lifecycle management on Nutanix",
    Pro: "Adds the platform services for running production application clusters",
    Ultimate: "Multi-cluster fleet management across on-premises and supported public cloud clusters",
  },
  ideal: { Starter: "", Pro: "", Ultimate: "" },
  sections: [
    {
      title: "Platform",
      rows: [
        { feature: "CSI", cells: [true, true, true] },
        { feature: "RBAC & SSO", cells: [true, true, true] },
        { feature: "Load Balancing", cells: [true, true, true] },
        { feature: "Flow CNI", cells: [true, true, true] },
        { feature: "Bring-Your-Own-OS", cells: ["No: Rocky Linux only", true, true] },
        { feature: "Deployment Options", cells: ["NCI (AHV Only)", "NCI, vSphere, bare metal, public cloud", "NCI, vSphere, bare metal, public cloud"] },
      ],
    },
    {
      title: "Enterprise Stack",
      rows: [
        { feature: "NKP Metal", cells: [false, true, true] },
        { feature: "Observability Stack", cells: [false, true, true] },
        { feature: "Service Mesh/Serverless", cells: [false, true, true] },
        { feature: "AI Navigator Chatbot", cells: [false, true, true] },
        { feature: "NDK", cells: [false, "on NCI", "on NCI"] },
      ],
    },
    {
      title: "Fleet Management",
      rows: [
        { feature: "Fleet Management", cells: [false, false, true] },
        { feature: "K8s Multitenancy & Insights", cells: [false, false, true] },
        { feature: "K8s Catalog & Cost Mgmt.", cells: [false, false, true] },
      ],
    },
  ],
  source: SOURCE,
  footnote:
    "NKP Starter is included with NCI Pro and Ultimate. NKP Full Stack (licensed per physical core, no separate worker-node licenses) bundles NCI + NKP of the same tier, " +
    "plus NDK, NUS Pro 5 TiB and NDB 10 vCPUs per cluster on Pro and Ultimate; included NUS and NDB entitlements cannot be pooled across clusters.",
};

const AI_INFERENCE: ProductLicensing = {
  product: "NAI",
  abbrev: "AI Inference",
  name: "Nutanix AI Inference",
  meter: "Licensed per GPU RAM GB (clusters with GPUs) or per vCPU (worker nodes on clusters with no GPU accelerators)",
  tiers: ["GPU RAM", "vCPU"],
  tagline: {
    "GPU RAM": "Aggregate GPU RAM for inference clusters with GPUs installed",
    vCPU: "vCPUs used by worker nodes running inferencing, for clusters with no GPU accelerators",
  },
  ideal: {
    "GPU RAM": "Provided in 1 GB entitlement increments, quantified across all GPUs in a cluster",
    vCPU: "",
  },
  sections: [
    {
      title: "Observability",
      rows: [
        { feature: "Built-in visual dashboards displaying usage and performance metrics", cells: [true, true] },
        { feature: "Export granular metrics via OpenTelemetry collectors", cells: [true, true] },
      ],
    },
    {
      title: "Control",
      rows: [
        { feature: "Model Role-Based Access Controls (RBAC)", cells: [true, true] },
        { feature: "Model Active Directory Single Sign-On (AD SSO) Integration", cells: [true, true] },
        { feature: "Model Audit Logging", cells: [true, true] },
        { feature: "Palo Alto Networks Prisma AIRS® Integration: Model Scanning and Endpoint Security", cells: [true, true] },
        { feature: "Support for airgapped deployment of open-weight and NVIDIA NIM models", cells: [true, true] },
      ],
    },
    {
      title: "Time to Value",
      rows: [
        { feature: "Simple, Enterprise-Grade UI", cells: [true, true] },
        { feature: "Curated model catalog with validated models from Hugging Face and NVIDIA", cells: [true, true] },
        { feature: "Upload Your Own AI Models (LLMs) & Batch Inference", cells: [true, true] },
        { feature: "Model Fine-Tuning", cells: [true, true] },
        { feature: "vLLM Sandbox for testing and experimenting latest community versions of vLLM", cells: [true, true] },
      ],
    },
  ],
  source: SOURCE,
  footnote:
    "Deploys on any supported Kubernetes distribution, virtual or bare metal, and on AWS EKS, Azure AKS and Google Cloud GKE. " +
    "Nutanix Agentic AI Full Stack: Agent Gateway and NKP (Full Stack, or Pro/Ultimate) are mandatory; NCM, NUS and AI Inference are optional add-ons.",
};

const AGENT_GATEWAY: ProductLicensing = {
  product: "AgentGateway",
  abbrev: "Agent Gateway",
  name: "Nutanix Agent Gateway",
  meter: "Licensed by access keys: unique user, agent combinations × 2 (one Endpoint API Key and one MCP Key each)",
  tiers: ["Starter"],
  tagline: { Starter: "Single license tier; 200 access keys included, with additional keys added on" },
  ideal: { Starter: "Initial purchase requires a minimum quantity of 200 access keys" },
  sections: [
    {
      title: "Licensing",
      rows: [
        { feature: "Access Keys included", cells: ["200"] },
        {
          feature: "Deployment Options",
          cells: ["Manager Service Provider (on hosted Nutanix Kubernetes Platform); Hyperscaler (Amazon EKS, Azure AKS, Google Cloud GKE); or Existing Infrastructure (e.g., Nutanix Kubernetes Platform, OCP, K3S)"],
        },
      ],
    },
    {
      title: "Observability",
      rows: [
        { feature: "Dashboard for unified endpoint usage and performance metrics", cells: [true] },
        { feature: "OpenTelemetry compliant logs and traces", cells: [true] },
        { feature: "Audit logs for all management operations", cells: [true] },
      ],
    },
    {
      title: "Control",
      rows: [
        { feature: "Unified Endpoint Policies (token-based rate limiting, fallback, load balancing)", cells: [true] },
        { feature: "MCP Access Controls", cells: [true] },
        { feature: "User Management", cells: [true] },
      ],
    },
    {
      title: "Time to Value",
      rows: [
        { feature: "Simple UI", cells: [true] },
        { feature: "Provider interface translation", cells: [true] },
        { feature: "Agents with Unified Endpoints and MCP tools for quick experimentation in Labs", cells: [true] },
      ],
    },
  ],
  source: SOURCE,
};

// Edge products have no licensing pages yet.
export type PagedLicenseProduct = Exclude<LicenseProductKey, EdgeProductKey>;

export const PRODUCT_LICENSING: Record<PagedLicenseProduct, ProductLicensing> = {
  CloudInfrastructure: NCI,
  EUC: VDI,
  CloudManager: NCM,
  NUS,
  DataLens: DATA_LENS,
  Database: NDB,
  NKP,
  NAI: AI_INFERENCE,
  AgentGateway: AGENT_GATEWAY,
};

// Order licensing pages the way an SE reads a deck: base platform first, then
// add-ons in the same order as the software-scope editor.
const PAGE_ORDER: PagedLicenseProduct[] = [
  "CloudInfrastructure",
  "EUC",
  "CloudManager",
  "NUS",
  "Database",
  "DataLens",
  "NKP",
  "NAI",
  "AgentGateway",
];

/**
 * Licensing pages for the products a design actually includes, in deck order.
 * `selectedTier` is the tier quoted on that line, so the page can mark it.
 */
export function licensingPagesFor(
  products: { product: LicenseProductKey; tier: string }[],
): { licensing: ProductLicensing; selectedTier: string }[] {
  const byProduct = new Map<LicenseProductKey, string>(products.map((p) => [p.product, p.tier]));
  return PAGE_ORDER.filter((p) => byProduct.has(p)).map((p) => ({
    licensing: PRODUCT_LICENSING[p],
    selectedTier: byProduct.get(p) as string,
  }));
}

/** Every licensing page in the portfolio, for the "include all" deck option. */
export function allLicensingPages(): ProductLicensing[] {
  return PAGE_ORDER.map((p) => PRODUCT_LICENSING[p]);
}

/** Metering unit for a product, e.g. "cores" — mirrors the scope table. */
export function meterUnit(product: LicenseProductKey): string {
  return LICENSE_CATALOG[product].unit;
}
