// Nutanix Cloud Infrastructure (NCI) software editions — Starter / Pro / Ultimate.
//
// The NCI and NCM matrices below are transcribed row for row from the "NCI
// Software Editions" and "NCM Software Editions" tables on
// nutanix.com/products/cloud-platform/software-options (the source of truth),
// including its feature names, footnote markers and add-on wording. Cell values:
//   true   -> included
//   false  -> not available
//   "addon"-> available via an add-on license
//   string -> qualified note (e.g. "2 or 3"); a string containing "add-on"
//             names the add-on license and renders like "addon"

export type EditionKey = "Starter" | "Pro" | "Ultimate";
export const EDITIONS: EditionKey[] = ["Starter", "Pro", "Ultimate"];

export const EDITION_TAGLINE: Record<EditionKey, string> = {
  Starter: "Core set of software functionality",
  Pro: "Rich data services, resilience and management features",
  Ultimate: "The full suite of Nutanix software capabilities to tackle complex infrastructure challenges",
};

export const EDITION_IDEAL: Record<EditionKey, string> = {
  Starter: "Small-scale deployments with a limited set of workloads (on-prem only)",
  Pro: "Running multiple applications or large-scale single workload deployments (on-prem or in public clouds)",
  Ultimate: "Multi-site deployments and advanced security requirements (on-prem or in public clouds)",
};

export type Cell = boolean | "addon" | string;
export type EditionRow = { feature: string; starter: Cell; pro: Cell; ultimate: Cell };
export type EditionSection = { title: string; rows: EditionRow[] };

// Named add-on licenses, worded as on the software options page.
const ADV_REPLICATION = "Adv Replication add-on license";
const SECURITY_ADDON = "Security add-on license";
const NDK_ADDON = "Nutanix Data Services for Kubernetes add-on";

export const NCI_EDITION_MATRIX: EditionSection[] = [
  {
    title: "Enterprise Data Services",
    rows: [
      { feature: "Max Cluster Size", starter: "12", pro: ">12*", ultimate: ">12*" },
      { feature: "Heterogeneous Clusters", starter: true, pro: true, ultimate: true },
      { feature: "VM-centric Snapshots & Clones", starter: true, pro: true, ultimate: true },
      { feature: "Data Tiering", starter: true, pro: true, ultimate: true },
      { feature: "Online Cluster Grow/Shrink", starter: true, pro: true, ultimate: true },
      { feature: "Data Path Redundancy", starter: true, pro: true, ultimate: true },
      { feature: "Tunable Redundancy Factor", starter: "2", pro: "2 or 3", ultimate: "2 or 3" },
      { feature: "Availability Domains", starter: "Node", pro: "Node, Block, Rack", ultimate: "Node, Block, Rack" },
      { feature: "Basic Compression (LZ4) - Inline and post process", starter: true, pro: true, ultimate: true },
      { feature: "Deep Compression (LZ4HC) - Greater efficiency for cold data", starter: true, pro: true, ultimate: true },
      { feature: "Cache Deduplication", starter: true, pro: true, ultimate: true },
      { feature: "Capacity Deduplication", starter: true, pro: true, ultimate: true },
      { feature: "Erasure Coding (EC-X)", starter: false, pro: true, ultimate: true },
      { feature: "VM Centric Storage QoS", starter: false, pro: true, ultimate: true },
      { feature: "VM Flash Mode", starter: false, pro: true, ultimate: true },
    ],
  },
  {
    title: "Consolidated Storage Services",
    rows: [
      { feature: "Volume Groups - in-cluster VMs", starter: true, pro: true, ultimate: true },
      { feature: "Volume Groups - external access", starter: "Backup of Nutanix only", pro: "Primary AND Backup Uses", ultimate: "Primary AND Backup Uses" },
      { feature: "Files/Objects Storage (included capacity) ¹", starter: "1 TiB Free Capacity", pro: "1 TiB Free Capacity", ultimate: "1 TiB Free Capacity" },
      { feature: "Cloud Storage (Amazon EBS attach for NC2 on AWS)", starter: false, pro: false, ultimate: true },
    ],
  },
  {
    title: "Data Protection and Disaster Recovery",
    rows: [
      { feature: "Async Replication (RPO = 1 hr or greater)", starter: true, pro: true, ultimate: true },
      { feature: "Application Consistent Snapshots", starter: true, pro: true, ultimate: true },
      { feature: "Self-Service Restore", starter: false, pro: true, ultimate: true },
      { feature: "Multicloud Snapshot Technology", starter: false, pro: true, ultimate: true },
      { feature: "Multiple Site DR (many to one, one to many, many to many) ²", starter: false, pro: true, ultimate: true },
      { feature: "Metro Availability", starter: false, pro: ADV_REPLICATION, ultimate: true },
      { feature: "Sync Replication (RPO = 0)", starter: false, pro: ADV_REPLICATION, ultimate: true },
      { feature: "NearSync Replication (RPO = 1-15 min)", starter: false, pro: ADV_REPLICATION, ultimate: true },
      { feature: "Advanced Orchestration with Runbook Automation", starter: false, pro: ADV_REPLICATION, ultimate: true },
    ],
  },
  {
    title: "Security",
    rows: [
      { feature: "Client Authentication", starter: true, pro: true, ultimate: true },
      { feature: "Cluster Lockdown", starter: false, pro: true, ultimate: true },
      { feature: "Data-at-Rest Encryption (Software-based & SED) ³", starter: false, pro: "Included**", ultimate: true },
      { feature: "Native KMS ³", starter: false, pro: "Included**", ultimate: true },
    ],
  },
  {
    title: "Enterprise Compute",
    rows: [
      { feature: "Nutanix AHV Virtualization", starter: true, pro: true, ultimate: true },
      { feature: "Credential Guard", starter: true, pro: true, ultimate: true },
      { feature: "vGPU and GPU Passthrough", starter: false, pro: true, ultimate: true },
      { feature: "HA Guaranteed Failover", starter: false, pro: true, ultimate: true },
      { feature: "Nutanix Kubernetes Platform ⁴", starter: false, pro: "NKP Starter", ultimate: "NKP Starter" },
      { feature: "VM-Host Affinity Policies", starter: false, pro: true, ultimate: true },
      { feature: "Advanced Processor Compatibility", starter: false, pro: true, ultimate: true },
      { feature: "Automatic Cluster Placement", starter: false, pro: true, ultimate: true },
      { feature: "VM:VM anti-affinity", starter: false, pro: true, ultimate: true },
      { feature: "Cross-Cluster Live Migration", starter: false, pro: true, ultimate: true },
    ],
  },
  {
    title: "Data Services for Kubernetes",
    rows: [
      { feature: "App Centric local snapshots and restore", starter: false, pro: NDK_ADDON, ultimate: NDK_ADDON },
      { feature: "App Centric Asynchronous DR (RPO > 1 hr)", starter: false, pro: NDK_ADDON, ultimate: NDK_ADDON },
    ],
  },
  {
    title: "Networking and Network Security",
    rows: [
      { feature: "Overlay Networking", starter: false, pro: true, ultimate: true },
      { feature: "Microsegmentation", starter: false, pro: SECURITY_ADDON, ultimate: true },
    ],
  },
  {
    title: "Management and Analytics",
    rows: [
      { feature: "Multi-Cluster management with Prism Central", starter: true, pro: true, ultimate: true },
      { feature: "Infrastructure management, monitoring and health", starter: true, pro: true, ultimate: true },
      { feature: "Enterprise authentication and RBAC", starter: true, pro: true, ultimate: true },
      { feature: "REST APIs", starter: true, pro: true, ultimate: true },
      { feature: "Comprehensive search", starter: true, pro: true, ultimate: true },
      { feature: "Insights", starter: true, pro: true, ultimate: true },
      { feature: "LCM", starter: true, pro: true, ultimate: true },
      { feature: "Foundation", starter: true, pro: true, ultimate: true },
      { feature: "Foundation Central", starter: true, pro: true, ultimate: true },
    ],
  },
];

export const NCI_EDITION_FOOTNOTE =
  "* Refer to Nutanix Configuration Maximums on the Nutanix portal.  ** Included in Pro edition starting with NCI 7.3.  " +
  "¹ Files/Objects storage included with NCI Starter does not include Data-at-Rest Encryption (Software-based and SED).  " +
  "² Multisite with SyncRep/Metro/MST requires NCI Pro + Advanced Replication or NCI Ultimate. Multisite with Async/MST requires NCI Pro.  " +
  "³ Encryption support is subject to export laws.  " +
  "⁴ Nutanix Kubernetes Platform Pro and Ultimate can be purchased as add-on licenses to any NCI cluster.";

export const NCI_EDITIONS_SOURCE = "https://www.nutanix.com/products/cloud-platform/software-options";

// Nutanix Cloud Manager (NCM) software editions — Starter / Pro / Ultimate.
// The page gives each NCM edition only an "Ideal for" line, so that line is the
// ladder headline and there is no second descriptor.
export const NCM_EDITION_TAGLINE: Record<EditionKey, string> = {
  Starter: "Infrastructure AIOps: monitoring, planning, rightsizing and low code automation",
  Pro: "IaaS across private clouds, plus cost governance",
  Ultimate: "Enterprise deployments, supporting complex app automation, security features and governance workflows",
};

export const NCM_EDITION_IDEAL: Record<EditionKey, string> = { Starter: "", Pro: "", Ultimate: "" };

export const NCM_EDITION_MATRIX: EditionSection[] = [
  {
    title: "Intelligent Operations",
    rows: [
      { feature: "Reporting", starter: true, pro: true, ultimate: true },
      { feature: "Customizable dashboard", starter: true, pro: true, ultimate: true },
      { feature: "Capacity Forecast and Planning", starter: true, pro: true, ultimate: true },
      { feature: "Resource Inefficiency Detection and Right-sizing", starter: true, pro: true, ultimate: true },
      { feature: "Support for ESXi on non-NCI Environments", starter: true, pro: true, ultimate: true },
      { feature: "Low-code/No-code Operations Automation", starter: true, pro: true, ultimate: true },
      { feature: "SQL Server Monitoring for IT Ops", starter: false, pro: true, ultimate: true },
      { feature: "Self-tuning with Machine Learning", starter: false, pro: true, ultimate: true },
    ],
  },
  {
    title: "Cost Governance",
    rows: [
      { feature: "Cost Metering for Private Cloud Resources", starter: false, pro: true, ultimate: true },
      { feature: "Budgeting and Chargeback", starter: false, pro: true, ultimate: true },
    ],
  },
  {
    title: "Self-Service",
    rows: [
      { feature: "Self-Service Marketplace", starter: false, pro: true, ultimate: true },
      { feature: "IaaS (Single VM) Blueprints", starter: false, pro: true, ultimate: true },
      { feature: "Advanced Orchestration Runbooks", starter: false, pro: true, ultimate: true },
      { feature: "App (Multi VM) Blueprints", starter: false, pro: false, ultimate: true },
      { feature: "Governance (Approvals & Scheduler)", starter: false, pro: false, ultimate: true },
    ],
  },
  {
    title: "Security Compliance",
    rows: [
      { feature: "Security Monitoring & Remediation", starter: false, pro: false, ultimate: true },
      { feature: "Network Security Planning", starter: false, pro: false, ultimate: true },
      { feature: "Regulatory Compliance", starter: false, pro: false, ultimate: true },
    ],
  },
];

// Implementation plan: workstreams laid out as lanes on the "Implementation
// Plan" slide. The four standard workstreams are pre-titled; what happens in
// each differs on every deal, so the SE fills that in.
export type ImplementationPhase = { title: string; subtitle: string; items: string[] };
export type ImplementationPlan = { phases: ImplementationPhase[]; note: string };

export const IMPLEMENTATION_MAX_PHASES = 6;

export function blankImplementationPhase(): ImplementationPhase {
  return { title: "", subtitle: "", items: [] };
}

// Default workstream titles; subtitles and items stay blank for the SE.
export const DEFAULT_WORKSTREAMS = ["Rack and Stack", "Migration", "Day 2 Services and Design", "Education and Enablement"];

export function blankImplementationPlan(phases = 4): ImplementationPlan {
  return {
    phases: Array.from({ length: phases }, (_, i) => ({ ...blankImplementationPhase(), title: DEFAULT_WORKSTREAMS[i] ?? "" })),
    note: "",
  };
}

// Support programs (Portfolio 2) — used for the support slide.
export type SupportProgram = { name: string; ideal: string; rows: { label: string; value: string }[] };
export const SUPPORT_PROGRAMS: SupportProgram[] = [
  {
    name: "Production Support",
    ideal: "24x7x365 priority call & case handling, next-business-day hardware replacement.",
    rows: [
      { label: "Coverage", value: "24x7x365" },
      { label: "P1 response", value: "1 hour" },
      { label: "P2 response", value: "4 hours" },
      { label: "Hardware replacement", value: "NBD (8AM to 5PM)" },
      { label: "Support admins / contract", value: "6" },
    ],
  },
  {
    name: "Mission Critical Support",
    ideal: "Faster response, direct access to senior engineers, and 4-hour parts delivery where available.",
    rows: [
      { label: "Coverage", value: "24x7x365" },
      { label: "P1 response", value: "30 minutes" },
      { label: "P2 response", value: "2 hours" },
      { label: "Hardware replacement", value: "4-hour parts**" },
      { label: "Support admins / contract", value: "Unlimited" },
    ],
  },
];

/** Map a raw Sizer license edition string ("Pro", "Ultimate", "NCI"...) to an EditionKey. */
export function editionFromLicense(label: string | null | undefined): EditionKey {
  const v = (label ?? "").toLowerCase();
  if (v.includes("ult")) return "Ultimate";
  if (v.includes("star") || v.includes("str")) return "Starter";
  return "Pro";
}
