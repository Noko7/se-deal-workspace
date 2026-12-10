import type { DrFlow, NodeModel, ProposalCluster, ProposalScenario, SizerAddOnLicense } from "@/lib/sizer-import";
import type { ParsedEnvironment } from "@/lib/simple-sizer-core";
import { blankImplementationPlan, editionFromLicense, type EditionKey, type ImplementationPlan } from "@/lib/nci-editions";
import {
  EDGE_LIMITS,
  EDGE_UNSUPPORTED_ADDONS,
  isBasePlatform,
  LICENSE_CATALOG,
  managerFor,
  newLicenseLine,
  VDI_UNSUPPORTED_ADDONS,
  type LicenseLine,
  type LicenseProductKey,
} from "@/lib/license-catalog";
import type { ProductKey } from "@/lib/nutanix-icons";

export type { LicenseLine } from "@/lib/license-catalog";

// The editable Proposal document. buildProposalDoc() turns a parsed Sizer
// scenario into an on-brand proposal with sensible, fully-editable defaults.
// The same document drives both the web preview, the 2-page PDF (mini-TCO
// "Solution Brief"), and the BOM .pptx exporter — mirroring the QBR pattern
// where preview and export share one model.

export type Contact = { name: string; title: string; email: string; phone: string };

export type ChallengeGroups = {
  technical: string[];
  operational: string[];
  financial: string[];
};

export type TimelineMilestone = { label: string; done?: boolean };

// One aggregated hardware line for the Solution Summary rollup.
export type HardwareRollupLine = {
  sku: string;
  nodes: number;
  cpuSummary: string;
  cores: number;
  ramGiB: number;
  rawStorageTB: number;
};

export type HardwareVendor = "Nutanix" | "Dell" | "Cisco" | "HPE" | "Lenovo" | "Pure" | "Fujitsu";

// External storage arrays Nutanix compute can run against (NVMe/TCP). Pure is
// the most common, with Dell PowerStore also supported.
export type ExternalStorageVendor = "Pure Storage" | "Dell PowerStore";
export const EXTERNAL_STORAGE_VENDORS: ExternalStorageVendor[] = ["Pure Storage", "Dell PowerStore"];

// The deal framing that drives the customer-facing copy. "refresh" is an
// existing Nutanix customer replacing aging hardware on the platform they run.
export type DealType = "new" | "externalStorage" | "refresh";
export const DEAL_TYPES: DealType[] = ["new", "externalStorage", "refresh"];

// A parsed customer environment plus where it came from. The parse itself is
// the Simple Sizer's `ParsedEnvironment`, reused verbatim so the proposal and
// the sizer can never disagree about what an export says.
export type CurrentEnvironment = {
  parsed: ParsedEnvironment;
  sourceFile: string;
  /** "collector_excel" | "rvtools" | "liveoptics", carried for slide provenance. */
  source: ParsedEnvironment["source"];
};

// One proposed hardware build. A deal often puts two or three of these in front
// of a customer -- the same workload sized on NX versus an OEM platform, or a
// distributed build versus a consolidated one -- each arriving as its own Sizer
// JSON export. Exactly one option is `recommended`; that option's scenario is
// mirrored into `doc.scenario`, which remains the single source the narrative,
// rollups and two-pager read from.
export type HardwareOption = {
  id: string;
  label: string; // "Option A" — positional, reassigned on add/remove
  customLabel?: string; // SE rename ("Consolidated"), shown instead of the positional label
  name: string; // editable display name, e.g. "Nutanix NX-8170-G10"
  vendor: HardwareVendor;
  sourceFile: string | null; // the uploaded filename, for provenance
  recommended: boolean;
  scenario: ProposalScenario;
  // Optional so docs built before these existed still render.
  summary?: string; // one-paragraph pitch for this build
  differences?: string[]; // SE-written differentiators, shown ahead of computed ones
  layout?: OptionLayout; // which slides this option's deck section includes
  // Software scope for this build. Only alternates carry it: the recommended
  // option's scope lives in doc.licensing / doc.meta.supportTerm.
  licensing?: OptionLicensing;
};

export type OptionLicensing = { termYears: number; lines: LicenseLine[]; supportTerm: string };

/** The name an option goes by everywhere: the SE's rename, else "Option A". */
export const optionTitle = (o: Pick<HardwareOption, "label" | "customLabel">) => o.customLabel?.trim() || o.label;

// The slides an option's deck section is built from, in deck order.
export type OptionSectionKey = "differences" | "summary" | "clusters" | "dr" | "nodeSpecs" | "bom";
export type OptionLayout = Record<OptionSectionKey, boolean>;
export const OPTION_SECTIONS: { key: OptionSectionKey; label: string }[] = [
  { key: "differences", label: "What's different" },
  { key: "summary", label: "Solution summary" },
  { key: "clusters", label: "Cluster slides" },
  { key: "dr", label: "Disaster recovery" },
  { key: "nodeSpecs", label: "Node specs" },
  { key: "bom", label: "Bill of Materials" },
];
export const DEFAULT_OPTION_LAYOUT: OptionLayout = { differences: true, summary: true, clusters: true, dr: true, nodeSpecs: true, bom: true };

export function optionLayoutOf(option: HardwareOption): OptionLayout {
  return { ...DEFAULT_OPTION_LAYOUT, ...(option.layout ?? {}) };
}

// Per-option details an uploaded option bundle can carry alongside its Sizer
// export. Every field is optional; absent fields keep the computed defaults.
export type OptionManifest = {
  name?: string;
  vendor?: HardwareVendor;
  recommended?: boolean;
  summary?: string;
  differences?: string[];
  layout?: Partial<OptionLayout>;
};

export type ProposalDoc = {
  meta: {
    customer: string;
    title: string;
    preparedBy: string;
    dateLabel: string;
    opportunityName: string | null;
    installCountry: string | null;
    supportTerm: string;
    // NCI software edition for the licensing slides (auto-detected, overridable).
    edition: EditionKey;
    vendor: HardwareVendor;
  };
  options: {
    includeSoftwareSlides: boolean; // full NCI editions comparison + support
    // Render a licensing page for every product in the portfolio rather than
    // only the ones this design licenses.
    includeAllLicensingPages: boolean;
    // External-storage deal: positions the design as Nutanix compute (AHV/NCI)
    // running against an external enterprise array, which reframes the copy.
    externalStorage: boolean;
    externalStorageVendor: ExternalStorageVendor;
    // Absent on docs saved before refresh existed; read it via dealTypeOf().
    // externalStorage stays in step (true only for "externalStorage").
    dealType?: DealType;
  };
  // Always at least one entry. doc.scenario mirrors the recommended option.
  hardwareOptions: HardwareOption[];
  // The customer's estate as it runs today, parsed from a Nutanix Collector,
  // RVTools or LiveOptics export by the Simple Sizer's parser. Optional: a
  // proposal is complete without it, and it only exists once an SE uploads one.
  // Holding it here is what lets the deck compare today against the proposal.
  environment: CurrentEnvironment | null;
  contacts: Contact[];
  executiveSummary: string;
  // True once the SE rewrites the summary; until then it is regenerated from
  // the doc (estate, options, licensing) wherever it is shown.
  executiveSummaryEdited?: boolean;
  challengesIntro: string;
  challenges: ChallengeGroups;
  benefitsIntro: string;
  benefits: ChallengeGroups;
  currentState: string[];
  proposedState: string[];
  timeline: TimelineMilestone[];
  // Blank until the SE writes it (see implementationPlanOf for older docs).
  implementation?: ImplementationPlan;
  // Replication the design uses, as built in Sizer. The JSON export carries the
  // DR replicas but not the replication type, so it is the one DR field to set.
  drReplication?: ReplicationType;
  // Software scope: which products/editions the design includes and the quantity
  // to license. Scope only -- pricing lives in a separate quote.
  licensing: {
    termYears: number;
    lines: LicenseLine[];
  };
  scenario: ProposalScenario;
  // The Configuration Review: a plain record of the preliminary build being
  // proposed, with no sales narrative. Optional so a doc built before it
  // existed still renders (see configReviewOf).
  review?: ConfigReview;
};

export type ConfigReview = {
  title: string;
  purpose: string;
  reviewDate: string;
  // Sizing results worth calling out (over-committed tiers, no N-1 headroom).
  // Seeded from the scenario; the SE can edit or clear them.
  notes: string[];
  assumptions: string[];
  exclusions: string[];
};

/** Products the design includes that have a brand icon, deduped, stable order. */
export function purchasedProducts(doc: ProposalDoc): ProductKey[] {
  const order: ProductKey[] = ["CloudInfrastructure", "CloudManager", "NUS", "Database", "NAI", "NKP"];
  const have = new Set<string>(doc.licensing.lines.map((l) => l.product));
  return order.filter((p) => have.has(p));
}

/** The implementation plan, blank for a doc built before the plan was editable. */
export function implementationPlanOf(doc: ProposalDoc): ImplementationPlan {
  return doc.implementation ?? blankImplementationPlan();
}

/**
 * VMs to license on NCI-Edge: what Sizer quoted, else the workload's VM count.
 * NCI-Edge is metered on concurrently powered-on VMs, so 0 means "to be sized".
 */
export function edgeVmCount(scenario: ProposalScenario): number {
  const quoted = scenario.clusters.reduce((s, c) => s + (c.license?.edge ? (c.license.vms ?? 0) : 0), 0);
  return Math.round(quoted || scenario.totals.vmCount || 0);
}

// ---------------------------------------------------------------------------
// Cluster scope. A license line covers the clusters it names, or every cluster
// in the option when it names none (the only shape before per-cluster scope).
// ---------------------------------------------------------------------------

/** Cluster names a line licenses, limited to clusters the scenario has. */
export function lineClusters(line: Pick<LicenseLine, "clusters">, scenario: ProposalScenario): string[] {
  const all = scenario.clusters.map((c) => c.name);
  if (!line.clusters?.length) return all;
  return all.filter((n) => line.clusters!.includes(n));
}

/** True when a line names only some of the option's clusters. */
export function isScopedLine(line: Pick<LicenseLine, "clusters">, scenario: ProposalScenario): boolean {
  return Boolean(line.clusters?.length) && lineClusters(line, scenario).length < scenario.clusters.length;
}

/** "Prod (Site A), FS3 (Site-B)" for a scoped line; null when it covers every cluster. */
export function lineScopeLabel(line: Pick<LicenseLine, "clusters">, scenario: ProposalScenario): string | null {
  return isScopedLine(line, scenario) ? lineClusters(line, scenario).join(", ") : null;
}

/** Physical cores across the named clusters. */
export function clusterCores(scenario: ProposalScenario, names: string[]): number {
  return Math.round(scenario.clusters.filter((c) => names.includes(c.name)).reduce((s, c) => s + c.capacity.cores, 0));
}

/** VMs Sizer quoted on NCI-Edge for the named clusters. */
function clusterEdgeVms(scenario: ProposalScenario, names: string[]): number {
  return Math.round(scenario.clusters.filter((c) => names.includes(c.name)).reduce((s, c) => s + (c.license?.edge ? (c.license.vms ?? 0) : 0), 0));
}

/**
 * Default quantity for a line covering `names`: physical cores for per-core
 * products, the Edge VMs Sizer quoted for per-VM products, else 0 (sized by
 * hand). Every-cluster scope keeps the scenario-wide figures used before.
 */
export function defaultQtyFor(scenario: ProposalScenario, unit: string, names: string[]): number {
  const all = names.length >= scenario.clusters.length;
  if (unit === "cores") return all ? Math.round(scenario.totals.cores) : clusterCores(scenario, names);
  if (unit === "VMs") return all ? edgeVmCount(scenario) : clusterEdgeVms(scenario, names);
  return 0;
}

const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);
const scopeSuffix = (line: LicenseLine, scenario: ProposalScenario) => {
  const label = lineScopeLabel(line, scenario);
  return label ? ` on ${label}` : "";
};

/** The base-platform line licensing the most cores: the design's headline platform. */
export function primaryBaseLine(lines: LicenseLine[], scenario: ProposalScenario): LicenseLine | null {
  const bases = lines.filter((l) => isBasePlatform(l.product));
  if (bases.length < 2) return bases[0] ?? null;
  const weight = (l: LicenseLine) => clusterCores(scenario, lineClusters(l, scenario));
  return bases.reduce((best, l) => (weight(l) > weight(best) ? l : best), bases[0]);
}

/** "NCI Ultimate", or "NCI Ultimate + NCI-Edge Starter" when clusters differ. */
export function baseLabelOf(lines: LicenseLine[], scenario: ProposalScenario): string | null {
  const labels = baseLabelsOf(lines, scenario);
  return labels.length ? labels.join(" + ") : null;
}

/** Distinct base platforms, main one first: ["NCI Ultimate", "NCI-Edge Starter"]. */
export function baseLabelsOf(lines: LicenseLine[], scenario: ProposalScenario): string[] {
  const primary = primaryBaseLine(lines, scenario);
  if (!primary) return [];
  const labels = [primary, ...lines.filter((l) => isBasePlatform(l.product) && l !== primary)].map(
    (l) => `${LICENSE_CATALOG[l.product].label} ${l.tier}`,
  );
  return [...new Set(labels)];
}

/**
 * Where a design breaks the published NCI-Edge / NCM-Edge rules. Empty when the
 * design is not on NCI-Edge and quotes no NCM-Edge. Rules apply only to the
 * clusters an NCI-Edge line covers, so a one-node witness on NCI-Edge does not
 * drag the core-licensed production clusters under Edge limits. Per-VM memory
 * (96 GB max) cannot be checked from a Sizer export, so it is not reported.
 */
export function edgeLicensingIssues(doc: ProposalDoc): string[] {
  const s = doc.scenario;
  const lines = doc.licensing.lines;
  const edges = lines.filter((l) => l.product === "EdgeInfrastructure");
  const ncmEdges = lines.filter((l) => l.product === "EdgeManager");
  const edgeClusters = new Set(edges.flatMap((l) => lineClusters(l, s)));
  const issues: string[] = [];
  if (ncmEdges.length && !edges.length) issues.push("NCM-Edge is only to be used with NCI-Edge licenses. Switch the base platform to NCI-Edge or use NCM.");
  if (!edges.length) return issues;

  const { maxNodesPerCluster, maxVmsPerCluster, maxTermMonths } = EDGE_LIMITS;
  for (const c of s.clusters) {
    if (edgeClusters.has(c.name) && c.nodes > maxNodesPerCluster) {
      issues.push(`${c.name} has ${fmtInt(c.nodes)} nodes. An NCI-Edge cluster may not exceed ${maxNodesPerCluster} nodes.`);
    }
  }
  for (const edge of edges) {
    const names = lineClusters(edge, s);
    const clusters = Math.max(1, names.length);
    const cap = maxVmsPerCluster * clusters;
    const where = scopeSuffix(edge, s);
    if (edge.qty > cap) {
      issues.push(
        `${fmtInt(edge.qty)} VMs are licensed across ${fmtInt(clusters)} ${plural(clusters, "cluster")}${where}, above the ${maxVmsPerCluster} concurrently powered-on VMs allowed per NCI-Edge cluster (${fmtInt(cap)} total).`,
      );
    }
    // The scenario's VM count is design-wide, so it only speaks to an Edge
    // line that covers every cluster.
    const vms = s.totals.vmCount;
    if (!isScopedLine(edge, s) && vms != null && vms > cap && edge.qty <= cap) {
      issues.push(`The sized workload has ${fmtInt(vms)} VMs, above the ${fmtInt(cap)} NCI-Edge allows across ${fmtInt(clusters)} ${plural(clusters, "cluster")}.`);
    }
    if (!edge.qty) issues.push(`Set the NCI-Edge quantity${where} to the maximum number of concurrently powered-on VMs.`);
    const addonsHere = lines.filter(
      (l) => !isBasePlatform(l.product) && l.product !== "EdgeManager" && !EDGE_UNSUPPORTED_ADDONS.includes(l.product) && lineClusters(l, s).some((n) => names.includes(n)),
    );
    if (edge.tier === "Pro" && addonsHere.length) issues.push(`No add-ons are supported on NCI-Edge Pro${where}.`);
  }
  const edgeQty = edges.reduce((sum, l) => sum + l.qty, 0);
  const ncmEdgeQty = ncmEdges.reduce((sum, l) => sum + l.qty, 0);
  if (ncmEdges.length && ncmEdgeQty !== edgeQty) {
    issues.push(`NCM-Edge quantity (${fmtInt(ncmEdgeQty)}) should match the NCI-Edge quantity (${fmtInt(edgeQty)}).`);
  }
  for (const m of ncmEdges) {
    const off = lineClusters(m, s).filter((n) => !edgeClusters.has(n));
    if (off.length) issues.push(`NCM-Edge covers ${off.join(", ")}, which ${off.length === 1 ? "is" : "are"} not on NCI-Edge. Use core-based NCM there.`);
  }
  for (const l of lines) {
    const onEdge = lineClusters(l, s).filter((n) => edgeClusters.has(n));
    if (!onEdge.length) continue;
    if (l.product === "CloudManager") {
      issues.push(
        edgeClusters.size === s.clusters.length && !isScopedLine(l, s)
          ? "NCM-Edge is the per-VM NCM offering for NCI-Edge clusters; this design quotes core-based NCM."
          : `NCM-Edge is the per-VM NCM offering for NCI-Edge clusters; core-based NCM covers ${onEdge.join(", ")}. Scope NCM to the other clusters.`,
      );
    }
    if (EDGE_UNSUPPORTED_ADDONS.includes(l.product)) {
      issues.push(`${LICENSE_CATALOG[l.product].label} is not available with NCI-Edge (Cloud Native and Database Service add-ons are not offered on NCI-Edge).`);
    }
  }
  if (doc.licensing.termYears * 12 > maxTermMonths) {
    issues.push(`NCI-Edge terms run ${EDGE_LIMITS.minTermMonths} to ${maxTermMonths} months; ${doc.licensing.termYears} years is longer.`);
  }
  return issues;
}

/**
 * Whether every cluster carries exactly one base platform, scopes name real
 * clusters, and per-core lines cover the cores of the clusters they license.
 */
export function licenseCoverageIssues(doc: ProposalDoc): string[] {
  const s = doc.scenario;
  const lines = doc.licensing.lines;
  const all = s.clusters.map((c) => c.name);
  const issues: string[] = [];
  const name = (l: LicenseLine) => `${LICENSE_CATALOG[l.product].label} ${l.tier}`;

  for (const l of lines) {
    const missing = (l.clusters ?? []).filter((n) => !all.includes(n));
    if (missing.length) issues.push(`${name(l)} lists ${missing.join(", ")}, which ${missing.length === 1 ? "is not a cluster" : "are not clusters"} in this option.`);
  }

  const bases = lines.filter((l) => isBasePlatform(l.product));
  if (bases.length && all.length) {
    for (const c of all) {
      const n = bases.filter((l) => lineClusters(l, s).includes(c)).length;
      if (n === 0) issues.push(`${c} has no base platform license (NCI, NCI-VDI or NCI-Edge).`);
      if (n > 1) issues.push(`${c} is licensed by ${n} base platform lines; give each cluster exactly one.`);
    }
  }

  // NCI and NCM are licensed on every physical core of the clusters they cover.
  for (const l of lines) {
    if (l.unit !== "cores" || (l.product !== "CloudInfrastructure" && l.product !== "CloudManager")) continue;
    const names = lineClusters(l, s);
    const cores = clusterCores(s, names);
    if (names.length && l.qty < cores) {
      issues.push(`${name(l)} licenses ${fmtInt(l.qty)} cores; ${names.length === all.length ? "the design has" : `${names.join(", ")} ${names.length === 1 ? "has" : "have"}`} ${fmtInt(cores)}.`);
    }
  }

  // NCM on some core-licensed clusters but not others is usually an oversight.
  const ncm = lines.filter((l) => l.product === "CloudManager");
  if (ncm.length) {
    const edgeClusters = new Set(lines.filter((l) => l.product === "EdgeInfrastructure").flatMap((l) => lineClusters(l, s)));
    const covered = new Set(ncm.flatMap((l) => lineClusters(l, s)));
    const without = all.filter((c) => !edgeClusters.has(c) && !covered.has(c));
    if (without.length) issues.push(`NCM covers ${[...covered].join(", ")} but not ${without.join(", ")}. Add ${without.length === 1 ? "it" : "them"} to the NCM line if NCM should run everywhere.`);
  }
  return issues;
}

// Replication types and the RPO each delivers, as the NCI editions table on the
// software options page states them. Metro Availability is synchronous (RPO 0)
// with a Witness in a third failure domain to automate failover.
export type ReplicationType = "async" | "nearsync" | "sync" | "metro";
export const REPLICATION_TYPES: { key: ReplicationType; label: string; rpo: string }[] = [
  { key: "async", label: "Async replication", rpo: "RPO 1 hr or greater" },
  { key: "nearsync", label: "NearSync replication", rpo: "RPO 1-15 min" },
  { key: "sync", label: "Sync replication", rpo: "RPO 0" },
  { key: "metro", label: "Metro Availability with Witness", rpo: "RPO 0" },
];
export const replicationTypeOf = (key: ReplicationType) => REPLICATION_TYPES.find((t) => t.key === key) ?? REPLICATION_TYPES[0];

/** The design's replication, or null until the SE records what Sizer was built with. */
export const drReplicationOf = (doc: ProposalDoc): ReplicationType | null => doc.drReplication ?? null;

export const drFlowKey = (f: { source: string; target: string }) => `${f.source} → ${f.target}`;

// Two clusters and the flows between them, so a bidirectional pair (or a Metro
// pair) reads as one link rather than two rows.
export type DrPair = { a: string; b: string; forward: DrFlow; reverse: DrFlow | null };

export function drPairs(flows: DrFlow[]): DrPair[] {
  const pairs: DrPair[] = [];
  for (const f of flows) {
    const existing = pairs.find((p) => p.a === f.target && p.b === f.source && !p.reverse);
    if (existing) existing.reverse = f;
    else pairs.push({ a: f.source, b: f.target, forward: f, reverse: null });
  }
  return pairs;
}

/** DR flows across every hardware option, deduped by flow; the recommended option's sizing wins. */
export function drFlowsOf(doc: ProposalDoc): DrFlow[] {
  const ordered = [recommendedOption(doc), ...doc.hardwareOptions];
  const byKey = new Map<string, DrFlow>();
  for (const o of ordered) for (const f of o?.scenario.dr?.flows ?? []) if (!byKey.has(drFlowKey(f))) byKey.set(drFlowKey(f), f);
  return [...byKey.values()];
}

/** Clusters replicating with two or more other clusters (many-to-one, one-to-many). */
export function multiSiteClusters(flows: DrFlow[]): string[] {
  const partners = new Map<string, Set<string>>();
  const link = (a: string, b: string) => partners.set(a, (partners.get(a) ?? new Set()).add(b));
  for (const f of flows) {
    link(f.source, f.target);
    link(f.target, f.source);
  }
  return [...partners].filter(([, p]) => p.size > 1).map(([c]) => c);
}

/**
 * What the base platform needs for a replication type, per the software options
 * page. Async is in every edition; NearSync, Sync, Metro and runbooks need NCI
 * Ultimate or NCI Pro + Advanced Replication. On NCI-VDI and NCI-Edge the
 * Advanced Replication features require the Ultimate edition.
 */
export function replicationRequirement(base: LicenseLine | null, type: ReplicationType): string {
  const product = base?.product ?? "CloudInfrastructure";
  const label = LICENSE_CATALOG[product].label;
  if (type === "async") return `Included in all ${label} editions`;
  if (product === "CloudInfrastructure") return "NCI Ultimate, or NCI Pro + Advanced Replication add-on";
  return `${label} Ultimate`;
}

/** Where the design's replication outruns the quoted base platform. */
export function drLicensingIssues(doc: ProposalDoc, flows: DrFlow[]): string[] {
  if (!flows.length) return [];
  // Replication is licensed on the clusters that replicate, so read the base
  // platform covering them (the lowest tier, if they differ), not a witness.
  const replicating = new Set(flows.flatMap((f) => [f.source, f.target]));
  const rank = (t: string) => ["Starter", "Pro", "Ultimate"].indexOf(t);
  const covering = doc.licensing.lines.filter((l) => isBasePlatform(l.product) && lineClusters(l, doc.scenario).some((n) => replicating.has(n)));
  const base = covering.length ? covering.reduce((lo, l) => (rank(l.tier) < rank(lo.tier) ? l : lo), covering[0]) : basePlatformLine(doc);
  const product = base?.product ?? "CloudInfrastructure";
  const label = LICENSE_CATALOG[product].label;
  const tier = base?.tier ?? doc.meta.edition;
  const issues: string[] = [];
  const type = drReplicationOf(doc);
  if (type && type !== "async" && tier !== "Ultimate") {
    const name = replicationTypeOf(type).label;
    if (product === "CloudInfrastructure" && tier === "Pro") {
      issues.push(`${name} on NCI Pro requires the Advanced Replication add-on license; NCI Ultimate includes it.`);
    } else {
      issues.push(`${name} requires ${replicationRequirement(base, type)}; this design quotes ${label} ${tier}.`);
    }
  }
  const pairs = drPairs(flows).length;
  if (type === "metro" && pairs > 1) {
    issues.push(`Metro Availability is a two-site design; the deck labels all ${pairs} site pairs as Metro. Confirm each pair is Metro in Sizer.`);
  }
  const multi = multiSiteClusters(flows);
  if (type === "metro" && multi.length) {
    issues.push(`Metro Availability pairs two sites; ${multi.join(", ")} replicates with more than one cluster.`);
  }
  if (multi.length && product === "CloudInfrastructure" && tier === "Starter") {
    issues.push(`${multi.join(", ")} replicates with more than one cluster. Multiple site DR requires NCI Pro or Ultimate.`);
  }
  return issues;
}

/**
 * Where a design breaks the published NCI-VDI rules: Cloud Native (NKP) and
 * Database Service add-ons are not available, and VDI Pro supports no add-ons.
 */
export function vdiLicensingIssues(doc: ProposalDoc): string[] {
  const lines = doc.licensing.lines;
  const vdi = lines.find((l) => l.product === "EUC");
  if (!vdi) return [];
  const issues: string[] = [];
  // Only add-ons licensed on the VDI clusters are bound by VDI's rules.
  const vdiClusters = new Set(lines.filter((l) => l.product === "EUC").flatMap((l) => lineClusters(l, doc.scenario)));
  const addons = lines.filter(
    (l) => !isBasePlatform(l.product) && l.product !== managerFor("EUC") && lineClusters(l, doc.scenario).some((n) => vdiClusters.has(n)),
  );
  for (const l of addons) {
    if (VDI_UNSUPPORTED_ADDONS.includes(l.product)) {
      issues.push(`${LICENSE_CATALOG[l.product].label} is not available with NCI-VDI (Cloud Native and Database Service add-ons are not offered on NCI-VDI).`);
    }
  }
  if (vdi.tier === "Pro" && addons.some((l) => !VDI_UNSUPPORTED_ADDONS.includes(l.product))) {
    issues.push("No add-ons are supported on VDI Pro.");
  }
  if (!vdi.qty) issues.push("Set the NCI-VDI quantity to the peak number of concurrent user sessions.");
  return issues;
}

/** The single base-platform license line (NCI or EUC), if present. */
export function basePlatformLine(doc: ProposalDoc): LicenseLine | null {
  return primaryBaseLine(doc.licensing.lines, doc.scenario);
}

/** Human label for the base platform, e.g. "NCI Pro" or "EUC Ultimate". */
export function basePlatformLabel(doc: ProposalDoc): string {
  return baseLabelOf(doc.licensing.lines, doc.scenario) ?? `NCI ${doc.meta.edition}`;
}

const SIZER_ADDON_PRODUCT: Record<SizerAddOnLicense["product"], LicenseProductKey> = {
  NCM: "CloudManager",
  "NCM-E": "EdgeManager",
  NUS: "NUS",
  NDB: "Database",
  NKP: "NKP",
};

// Group per-cluster licenses into lines: one per product and edition, scoped to
// the clusters that carry it. A group covering every cluster stays unscoped,
// so a uniform design reads exactly as it did before per-cluster scope.
function scopedLines(
  scenario: ProposalScenario,
  entries: { cluster: string; product: LicenseProductKey; tier: string; qty: number }[],
): LicenseLine[] {
  const groups = new Map<string, { product: LicenseProductKey; tier: string; qty: number; clusters: string[] }>();
  for (const e of entries) {
    const key = `${e.product}|${e.tier}`;
    const g = groups.get(key) ?? { product: e.product, tier: e.tier, qty: 0, clusters: [] };
    g.qty += e.qty;
    if (!g.clusters.includes(e.cluster)) g.clusters.push(e.cluster);
    groups.set(key, g);
  }
  return [...groups.values()].map((g) => {
    const tier = LICENSE_CATALOG[g.product].tiers.includes(g.tier) ? g.tier : undefined;
    const every = g.clusters.length >= scenario.clusters.length;
    return newLicenseLine(g.product, { qty: Math.round(g.qty), ...(tier ? { tier } : {}), ...(every ? {} : { clusters: g.clusters }) });
  });
}

// Add-ons Sizer already quoted (NCM, NUS, ...), per cluster, grouped by
// product and edition. Editions the catalog does not offer fall back to the
// catalog default.
function sizerAddOnLines(scenario: ProposalScenario): LicenseLine[] {
  const entries = scenario.clusters.flatMap((c) =>
    (c.addOnLicenses ?? []).map((a) => ({ cluster: c.name, product: SIZER_ADDON_PRODUCT[a.product], tier: a.edition, qty: a.qty ?? 0 })),
  );
  return scopedLines(scenario, entries);
}

const todayLabel = () =>
  new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

// Concise procurement-to-go-live path. Kept short so page 2 stays clean; the SE
// can add milestones inline if a deal needs more detail.
export const DEFAULT_TIMELINE: TimelineMilestone[] = [
  { label: "Purchase Order" },
  { label: "Hardware Delivered" },
  { label: "Implementation Complete" },
  { label: "Migration Complete" },
  { label: "Go Live" },
];

const fmtInt = (n: number) => Math.round(n).toLocaleString("en-US");
// Sizer reports binary TiB; customer-facing storage is decimal TB, the way
// drives are sold and the way Sizer's own proposal states raw and usable.
const tibToTb = (tib: number) => tib * 1.099511627776;
const tb = (tibValue: number) => `${tibToTb(tibValue).toLocaleString("en-US", { maximumFractionDigits: 1 })} TB`;

/**
 * Storage for a build, labeled for what it is. Raw is total drive capacity
 * (Sizer's capacitySummary); usable is Sizer's extent store at the container
 * RF: logical capacity after replication and CVM overhead, before compression
 * or dedup. Usable is null when the export carries no stats.
 */
export function storageOf(scenario: ProposalScenario): { rawTiB: number; usableTiB: number | null; usableN1TiB: number | null; rf: number } {
  const st = scenario.storage;
  return {
    rawTiB: st?.rawTiB ?? scenario.totals.ssdTiB + scenario.totals.hddTiB,
    usableTiB: st?.usableTiB ?? null,
    usableN1TiB: st?.usableN1TiB ?? null,
    rf: st?.rf ?? 2,
  };
}

/** "369 TB usable (845 TB raw)", or "845 TB raw" when usable is unknown. */
export function storagePhrase(scenario: ProposalScenario): string {
  const s = storageOf(scenario);
  return s.usableTiB != null ? `${tb(s.usableTiB)} usable (${tb(s.rawTiB)} raw)` : `${tb(s.rawTiB)} raw`;
}

/** The headline storage figure for tables: usable when known, else raw, labeled. */
export function storageHeadline(scenario: ProposalScenario): string {
  const s = storageOf(scenario);
  return s.usableTiB != null ? tb(s.usableTiB) : `${tb(s.rawTiB)} raw`;
}

/** Per-model node specs aggregated across the whole scenario, for the rollup. */
export function hardwareRollup(scenario: ProposalScenario): HardwareRollupLine[] {
  const bySku = new Map<string, { nodes: number; cores: number; ramGiB: number; rawTB: number; cpu: string }>();
  for (const cluster of scenario.clusters) {
    for (const m of cluster.models) {
      const cores = nodeCores(m) * m.nodes;
      const ram = (m.memory?.perNodeGiB ?? 0) * m.nodes;
      const rawTB = nodeRawStorageTB(m) * m.nodes;
      const cpu = cpuSummary(m);
      const prev = bySku.get(m.sku);
      if (prev) {
        prev.nodes += m.nodes;
        prev.cores += cores;
        prev.ramGiB += ram;
        prev.rawTB += rawTB;
      } else {
        bySku.set(m.sku, { nodes: m.nodes, cores, ramGiB: ram, rawTB, cpu });
      }
    }
  }
  return [...bySku.entries()].map(([sku, v]) => ({
    sku,
    nodes: v.nodes,
    cpuSummary: v.cpu,
    cores: v.cores,
    ramGiB: v.ramGiB,
    rawStorageTB: v.rawTB,
  }));
}

export function nodeCores(m: NodeModel): number {
  if (!m.cpu?.coresPerCpu) return 0;
  return m.cpu.coresPerCpu * (m.cpu.socketsPerNode || 1);
}

export function nodeRawStorageTB(m: NodeModel): number {
  return m.drives.reduce((sum, d) => sum + (d.sizeTB ?? 0) * d.perNode, 0);
}

export function cpuSummary(m: NodeModel): string {
  if (!m.cpu) return "N/A";
  const parts = [`${m.cpu.socketsPerNode}×`, m.cpu.model];
  if (m.cpu.coresPerCpu) parts.push(`(${m.cpu.coresPerCpu}-core`);
  if (m.cpu.ghz) parts.push(`@ ${m.cpu.ghz} GHz)`);
  else if (m.cpu.coresPerCpu) parts[parts.length - 1] += ")";
  return parts.join(" ");
}

export function memorySummary(m: NodeModel): string {
  if (!m.memory?.perNodeGiB) return "N/A";
  if (!m.memory.moduleGiB) return `${fmtInt(m.memory.perNodeGiB)} GB/node`;
  return `${m.memory.modulesPerNode}× ${m.memory.moduleGiB} GB (${fmtInt(m.memory.perNodeGiB)} GB/node)`;
}

export function storageSummary(m: NodeModel): string {
  if (!m.drives.length) return "N/A";
  return m.drives
    .map((d) => `${d.perNode}× ${d.sizeTB} TB ${d.kind}`)
    .join(" + ");
}

/**
 * Print a utilization percentage at a single, declared precision: one decimal,
 * with a trailing ".0" trimmed. Sizer reports figures like 61.43076923076923,
 * so interpolating the raw number produces a nonsense label, and rounding to a
 * whole number quietly misstates the design.
 */
export function formatPct(pct: number): string {
  return pct.toFixed(1).replace(/\.0$/, "");
}

// One row of the cluster capacity block: what was sized, and how much of it the
// workload consumes.
export type CapacityRow = {
  label: string;
  value: string;
  pct: number | null; // raw, unrounded — drives the bar width
  pctLabel: string | null; // rendered percentage, e.g. "61.4%"
  detail: string | null; // per-tier breakdown, when the blend hides detail
};

/**
 * The canonical CPU / memory / storage rows for a cluster. The preview and the
 * .pptx exporter both read this, so the two can never disagree about either the
 * number or the way it is phrased.
 */
export function capacityRows(c: ProposalCluster): CapacityRow[] {
  const u = c.utilization;
  // Per-cluster capacity in the export is raw drive capacity, and Sizer's
  // storage utilization is measured against raw, so the row says raw.
  const rawTiB = c.capacity.ssdTiB + c.capacity.hddTiB;

  // Show the tier split only when both tiers carry capacity — otherwise the
  // blended figure is simply the one tier's number and a breakdown adds noise.
  const hybrid = c.capacity.ssdTiB > 0 && c.capacity.hddTiB > 0 && u.ssd != null && u.hdd != null;
  const storageDetail = hybrid
    ? `Flash ${formatPct(u.ssd as number)}% of ${tb(c.capacity.ssdTiB)} · HDD ${formatPct(u.hdd as number)}% of ${tb(c.capacity.hddTiB)}`
    : null;

  const row = (label: string, value: string, pct: number | null, detail: string | null = null): CapacityRow => ({
    label,
    value,
    pct,
    pctLabel: pct == null ? null : `${formatPct(pct)}%`,
    detail,
  });

  return [
    row("CPU Cores", fmtInt(c.capacity.cores), u.cpu),
    row("Memory", `${fmtInt(c.capacity.ramGiB)} GB`, u.ram),
    row("Raw Storage", tb(rawTiB), u.storage, storageDetail),
  ];
}

function clusterSummaryLine(c: ProposalCluster): string {
  const skus = c.models.map((m) => `${m.nodes}× ${m.sku}`).join(" + ");
  return `${c.name}: ${skus} · ${fmtInt(c.capacity.cores)} cores, ${fmtInt(c.capacity.ramGiB)} GB RAM, ${tb(c.capacity.ssdTiB + c.capacity.hddTiB)} raw`;
}

/** Infer the hardware vendor from the SKUs / OEM in the scenario. */
export function detectVendor(scenario: ProposalScenario): HardwareVendor {
  const skus = scenario.clusters.flatMap((c) => c.models.map((m) => m.sku.toUpperCase())).join(" ");
  if (/\bNX-/.test(skus)) return "Nutanix";
  if (/\bXC|DELL|POWEREDGE/.test(skus)) return "Dell";
  if (/\bUCS|CISCO|HX\b/.test(skus)) return "Cisco";
  if (/\bDX|HPE|PROLIANT|DL\d/.test(skus)) return "HPE";
  if (/\bHX-|LENOVO|THINKAGILE/.test(skus)) return "Lenovo";
  if (/\bFUJITSU|PRIMERGY/.test(skus)) return "Fujitsu";
  return "Nutanix";
}

/** Pick the predominant NCI edition across clusters. */
// The design's NCI edition, weighted by cores so a witness or other small
// cluster on another edition (or on NCI-Edge) cannot outvote production.
function detectEdition(scenario: ProposalScenario): EditionKey {
  const weights = new Map<EditionKey, number>();
  const core = scenario.clusters.filter((c) => !c.license?.edge);
  for (const c of core.length ? core : scenario.clusters) {
    const e = editionFromLicense(c.license?.edition);
    weights.set(e, (weights.get(e) ?? 0) + Math.max(1, c.capacity.cores));
  }
  let best: EditionKey = "Pro";
  let max = -1;
  for (const [e, n] of weights) if (n > max) ((max = n), (best = e));
  return best;
}

// The customer-facing narrative blocks, derived from the scenario and the deal
// mode. Kept separate so toggling the deal type can regenerate the copy.
type ProposalNarrative = {
  title: string;
  executiveSummary: string;
  challengesIntro: string;
  challenges: ChallengeGroups;
  benefitsIntro: string;
  benefits: ChallengeGroups;
  currentState: string[];
  proposedState: string[];
};

// First cluster with known post-node-failure capacity headroom, as a short
// factual clause. Some exports (notably a few OEM/Sizer builds) omit this
// field -- omit the clause rather than print a hole where a number should be.
function failoverClause(scenario: ProposalScenario): string {
  const pct = scenario.clusters.find((c) => c.failover.nMinus1 != null)?.failover.nMinus1;
  // Sizer's figure is utilization with one node offline, not capacity kept.
  // Past 100% the Configuration Review calls it out; no headline claim here.
  if (pct == null || pct > 100) return "";
  return ` Sized to run at about ${Math.round(pct)}% utilization with one node offline.`;
}

// Data reduction by edition: erasure coding is not in NCI Starter, and savings
// depend on the data, so nothing here promises a ratio.
function dataReductionBenefit(edition: EditionKey): string {
  return edition === "Starter"
    ? "Compression and deduplication included in NCI Starter; savings vary by data"
    : `Compression, deduplication and erasure coding included in NCI ${edition}; savings vary by data`;
}

// Replication by edition: NearSync and Metro need Ultimate, or Pro with the
// Advanced Replication add-on.
function replicationBenefit(edition: EditionKey): string {
  return edition === "Ultimate"
    ? "Snapshots, async, NearSync and Metro replication included in NCI Ultimate"
    : `Snapshots and async replication (RPO of 1 hour or more) included in NCI ${edition}`;
}

// What the design actually protects, from the Sizer export; never "every VM".
function drProposedState(scenario: ProposalScenario): string {
  const replicas = scenario.workloadVms?.replica ?? 0;
  if (replicas > 0) return `DR sized for ${fmtInt(replicas)} replicated ${replicas === 1 ? "VM" : "VMs"}`;
  const flowVms = (scenario.dr?.flows ?? []).reduce((n, f) => n + f.vms, 0);
  if (flowVms > 0) return `DR sized for ${fmtInt(flowVms)} replicated ${flowVms === 1 ? "VM" : "VMs"}`;
  if ((scenario.storage?.drReplicaTiB ?? 0) !== 0 || scenario.dr?.overhead) return "DR replica capacity included in the sizing";
  return "DR replication not included in this sizing";
}

/** The generated proposal title for a deal type. */
export function dealTitle(dealType: DealType, customer: string): string {
  if (dealType === "refresh") return `Nutanix Infrastructure Refresh Proposal for ${customer}`;
  if (dealType === "externalStorage") return `Nutanix with External Storage Proposal for ${customer}`;
  return `Nutanix Solution Proposal for ${customer}`;
}

/** The doc's deal type; docs saved before dealType existed derive it from externalStorage. */
export function dealTypeOf(doc: Pick<ProposalDoc, "options">): DealType {
  const t = doc.options?.dealType;
  if (t && DEAL_TYPES.includes(t)) return t;
  return doc.options?.externalStorage ? "externalStorage" : "new";
}

// Today's estate as refresh current-state bullets, read straight from the
// uploaded export. Null when no export (or an empty one) is attached.
function refreshCurrentState(environment: CurrentEnvironment | null | undefined): string[] | null {
  const p = environment?.parsed;
  if (!p || p.hosts <= 0) return null;
  const clusters = p.clusters === 1 ? "1 cluster" : `${fmtInt(p.clusters)} clusters`;
  return [
    `${fmtInt(p.hosts)} hosts across ${clusters} running ${fmtInt(p.totalVms)} VMs today`,
    `${fmtInt(p.totalCpuCores)} CPU cores and ${fmtInt(p.totalMemoryGiB)} GB memory in service`,
    "Hardware lifecycle and growth drive the refresh",
  ];
}

export function proposalNarrative(
  scenario: ProposalScenario,
  dealType: DealType | boolean,
  storageVendor: ExternalStorageVendor = "Pure Storage",
  environment: CurrentEnvironment | null = null,
): ProposalNarrative {
  const t = scenario.totals;
  const customer = scenario.meta.customer;
  const clusterLine = scenario.clusters.length === 1 ? "a single cluster" : `${t.clusters} clusters`;
  const usable = storagePhrase(scenario);
  const type: DealType = typeof dealType === "boolean" ? (dealType ? "externalStorage" : "new") : dealType;
  const edition = detectEdition(scenario);

  if (type === "refresh") {
    return {
      title: dealTitle("refresh", customer),
      executiveSummary:
        `${customer}: a refresh of the existing Nutanix environment onto ${fmtInt(t.nodes)} new nodes across ${clusterLine} -- ` +
        `${fmtInt(t.cores)} CPU cores, ${fmtInt(t.ramGiB)} GB memory, ${usable}.` +
        failoverClause(scenario) +
        ` Subject to hardware and software compatibility, new nodes can be added to the running cluster and older ` +
        `nodes removed while VMs keep running, so the platform and day-to-day operations stay the same.`,
      challengesIntro: "Current setup:",
      challenges: {
        technical: ["Existing nodes are aging and approaching end of support", "Limited CPU, memory and storage headroom for growth", "Older hardware may not support upcoming software releases"],
        operational: ["Aging hardware adds risk to routine maintenance", "Capacity planning is constrained by the current footprint"],
        financial: ["Extended support on aging hardware adds cost each year", "Growth forces unplanned hardware purchases"],
      },
      benefitsIntro: "Proposed design:",
      benefits: {
        technical: [
          "Nodes are added to and removed from the running cluster, subject to compatibility",
          "Heterogeneous Clusters run node generations side by side, per hardware compatibility",
          "LCM orchestrates software and firmware updates",
        ],
        operational: [
          "Same Nutanix operations the team runs today, managed in Prism Central",
          "VMs live-migrate off nodes before they are removed",
        ],
        financial: ["NCI is licensed per core, not per node, so licenses can move to supported replacement hardware per Nutanix license terms", "1 through 5-year term options"],
      },
      currentState: refreshCurrentState(environment) ?? ["Hardware approaching end of support", "Limited headroom for growth", "Software currency tied to aging hardware"],
      proposedState: [
        `${fmtInt(t.nodes)} new nodes, ${usable}`,
        "Sized to the Sizer scenario on currently supported hardware",
        "Software and firmware updates managed with LCM",
      ],
    };
  }

  if (type === "externalStorage") {
    return {
      title: dealTitle("externalStorage", customer),
      executiveSummary:
        `${customer}: ${fmtInt(t.nodes)} Nutanix compute nodes across ${clusterLine} running AHV, ` +
        `sized for ${fmtInt(t.cores)} CPU cores and ${fmtInt(t.ramGiB)} GB memory. Primary storage stays on the ` +
        `existing ${storageVendor} array, connected over NVMe/TCP. Compute and storage can be sized and ` +
        `refreshed on separate schedules.`,
      challengesIntro: "Current setup:",
      challenges: {
        technical: ["Compute refresh is tied to the storage array (and vice versa)", "Hypervisor licensing scales with compute", "Storage and compute lifecycles do not line up"],
        operational: ["Compute and storage are managed in separate tools", "Manual work required for routine infrastructure tasks"],
        financial: ["Hypervisor and maintenance costs scale with node count", "Refresh cycles force a combined compute + storage buy"],
      },
      benefitsIntro: `Proposed design:`,
      benefits: {
        technical: ["AHV runs on Nutanix compute against the external array over NVMe/TCP", "Compute and storage scale independently", "Array data services stay on the array"],
        operational: ["Compute and VMs managed from one place in Prism", "Compute nodes added to the running cluster"],
        financial: [`${storageVendor} array reused, subject to Nutanix compatibility for the model and firmware`, "AHV included with NCI, no separate hypervisor license", "Subscription-term pricing"],
      },
      currentState: ["Compute and storage refresh locked together", "Hypervisor cost scales with every node", "Compute and storage cannot be sized independently"],
      proposedState: [
        `${fmtInt(t.nodes)} Nutanix compute nodes, AHV included`,
        `Primary storage stays on ${storageVendor}`,
        "Compute and storage sized and refreshed independently",
      ],
    };
  }

  return {
    title: dealTitle("new", customer),
    executiveSummary:
      `${customer}: ${fmtInt(t.nodes)} nodes across ${clusterLine} on Nutanix Cloud Infrastructure (NCI) with AHV -- ` +
      `${fmtInt(t.cores)} CPU cores, ${fmtInt(t.ramGiB)} GB memory, ${usable}.` +
      failoverClause(scenario) +
      ` Compute and storage run on the same nodes, and capacity is expanded by adding nodes.`,
    challengesIntro: "Current setup:",
    challenges: {
      technical: ["Hardware is aging and approaching end of support", "Compute and storage are scaled separately", "DR/replication coverage is inconsistent across workloads"],
      operational: ["Manual work required for routine infrastructure tasks", "Sites are managed inconsistently"],
      financial: ["Maintenance and licensing costs scale independently", "Refresh and expansion costs are hard to forecast"],
    },
    benefitsIntro: "Proposed design:",
    benefits: {
      technical: [
        "LCM orchestrates software and firmware upgrades from Prism",
        dataReductionBenefit(edition),
        replicationBenefit(edition),
      ],
      operational: ["Clusters managed from Prism Central", "Nodes added to a running cluster while VMs stay online"],
      financial: ["NCI licensed per core on a subscription term", "Subscription-term pricing"],
    },
    currentState: ["Limited headroom for growth", "Inconsistent DR/replication coverage", "Recovery depends on manual steps"],
    proposedState: [
      `${fmtInt(t.nodes)} nodes, ${usable}`,
      drProposedState(scenario),
      "Snapshots and replication set per protection policy",
    ],
  };
}

// Today's estate in one or two sentences: hardware, footprint, and the software
// the export proves (RVTools only reads vSphere; guest OS from the VM list).
function estateSummary(environment: CurrentEnvironment | null | undefined): string | null {
  const p = environment?.parsed;
  if (!p || p.hosts <= 0) return null;
  const models = new Map<string, number>();
  for (const c of p.clusterDetails ?? []) {
    for (const m of c.hardwareModels ?? []) {
      const name = m.vendor && !m.model.toLowerCase().includes(m.vendor.toLowerCase()) ? `${m.vendor} ${m.model}` : m.model;
      if (name && !/unknown/i.test(name)) models.set(name, (models.get(name) ?? 0) + m.hostCount);
    }
  }
  const top = [...models].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => n);
  const clusters = p.clusters === 1 ? "1 cluster" : `${fmtInt(p.clusters)} clusters`;
  const storage = p.consumedStorageTiB ?? p.aggStorageConsumedTiB;
  const platform = environment?.source === "rvtools" ? " on VMware vSphere" : "";
  const os = (p.guestOs ?? []).slice(0, 2).map((g) => g.name).filter(Boolean);
  return (
    `Today ${fmtInt(p.totalVms)} VMs run on ${fmtInt(p.hosts)} hosts${top.length ? ` (${top.join(", ")})` : ""} across ${clusters}${platform}: ` +
    `${fmtInt(p.totalCpuCores)} cores, ${fmtInt(p.totalMemoryGiB)} GB memory${storage ? `, ${tb(storage)} of storage in use` : ""}.` +
    (os.length ? ` Guest OS mix led by ${os.join(" and ")}.` : "")
  );
}

/**
 * The executive summary as generated from the doc: today's estate when an
 * export is attached, then the proposal. With several options every option is
 * named with its own hardware, size, software and term, so the reader never
 * has to guess which build a figure belongs to.
 */
export function composeExecutiveSummary(doc: ProposalDoc): string {
  const vendor = doc.options?.externalStorageVendor ?? "Pure Storage";
  const type = dealTypeOf(doc);
  const today = estateSummary(doc.environment);
  const options = doc.hardwareOptions ?? [];
  if (options.length < 2) {
    return [today, proposalNarrative(doc.scenario, type, vendor, doc.environment).executiveSummary].filter(Boolean).join(" ");
  }
  const ordered = [...options].sort((a, b) => Number(b.recommended) - Number(a.recommended));
  const line = (o: HardwareOption) => {
    const t = o.scenario.totals;
    const lic = licensingOf(doc, o);
    const baseLabel = baseLabelOf(lic.lines, o.scenario);
    const sw = baseLabel ? `${baseLabel}, ${lic.termYears}-year term` : `${lic.termYears}-year term`;
    return (
      `${optionTitle(o)}${o.recommended ? " (recommended)" : ""}, ${o.name}: ${fmtInt(t.nodes)} nodes, ${fmtInt(t.cores)} cores, ` +
      `${fmtInt(t.ramGiB)} GB memory, ${storagePhrase(o.scenario)}; ${sw}.`
    );
  };
  const tail =
    type === "externalStorage"
      ? `Each keeps primary storage on the existing ${vendor} array over NVMe/TCP, so compute and storage can be sized separately.`
      : type === "refresh"
        ? "Subject to hardware and software compatibility, new nodes can be added to the running cluster and older nodes removed while VMs keep running."
        : "Each runs Nutanix Cloud Infrastructure (NCI) with AHV: compute and storage on the same nodes, with capacity expanded by adding nodes.";
  const intro = `${doc.meta.customer}: ${options.length} hardware options, each sized for the same workload.`;
  return [today, intro, ...ordered.map(line), tail].filter(Boolean).join(" ");
}

/** The summary to show: the SE's text once edited, else the generated one. */
export function executiveSummaryOf(doc: ProposalDoc): string {
  return doc.executiveSummaryEdited && doc.executiveSummary.trim() ? doc.executiveSummary : composeExecutiveSummary(doc);
}

/** Re-apply mode-specific copy to a doc (used when the deal-type toggle flips). */
export function applyDealMode(
  doc: ProposalDoc,
  externalStorage: boolean,
  storageVendor: ExternalStorageVendor = doc.options?.externalStorageVendor ?? "Pure Storage",
): ProposalDoc {
  return applyDealType(doc, externalStorage ? "externalStorage" : "new", storageVendor);
}

/** Switch the deal type and regenerate the narrative copy for it. */
export function applyDealType(
  doc: ProposalDoc,
  dealType: DealType,
  storageVendor: ExternalStorageVendor = doc.options?.externalStorageVendor ?? "Pure Storage",
): ProposalDoc {
  const n = proposalNarrative(doc.scenario, dealType, storageVendor, doc.environment);
  const next: ProposalDoc = {
    ...doc,
    meta: { ...doc.meta, title: n.title },
    options: { ...doc.options, dealType, externalStorage: dealType === "externalStorage", externalStorageVendor: storageVendor },
    executiveSummary: n.executiveSummary,
    executiveSummaryEdited: false,
    challengesIntro: n.challengesIntro,
    challenges: n.challenges,
    benefitsIntro: n.benefitsIntro,
    benefits: n.benefits,
    currentState: n.currentState,
    proposedState: n.proposedState,
  };
  next.executiveSummary = composeExecutiveSummary(next);
  return next;
}

/** Map a detected external-storage vendor string to a supported deal vendor. */
function detectExternalStorageVendor(scenario: ProposalScenario): ExternalStorageVendor | null {
  const v = scenario.externalStorage?.vendor ?? null;
  if (v && (EXTERNAL_STORAGE_VENDORS as string[]).includes(v)) return v as ExternalStorageVendor;
  // Fall back to name sniffing when the vendor wasn't normalized upstream.
  const hay = [scenario.externalStorage?.arrayDisplayName, scenario.externalStorage?.productFamily]
    .filter(Boolean)
    .join(" ");
  if (/pure|flasharray|flashblade/i.test(hay)) return "Pure Storage";
  if (/powerstore|dell|powermax|unity/i.test(hay)) return "Dell PowerStore";
  return null;
}

const DEFAULT_TERM_YEARS = 3;

/**
 * Subscription and support terms Sizer quoted: the software term from the NCI
 * Term-Months line, the support term from the hardware Support-Term line (else
 * the software term) and the level from the SKUs (-PR Production). Three years
 * of Production support when the export carries neither.
 */
export function scenarioTerms(scenario: ProposalScenario): { termYears: number; supportTerm: string } {
  const months = scenario.clusters.map((c) => c.license?.termMonths ?? 0).filter((m) => m > 0);
  const termYears = months.length ? Math.max(1, Math.round(Math.max(...months) / 12)) : DEFAULT_TERM_YEARS;
  const hw = scenario.clusters.map((c) => c.hardwareSupport).find((h) => h?.months || h?.level);
  const supportYears = hw?.months ? Math.max(1, Math.round(hw.months / 12)) : termYears;
  const level = hw?.level ?? scenario.clusters.map((c) => c.license?.support).find(Boolean) ?? "Production";
  return { termYears, supportTerm: `${supportYears} ${supportYears === 1 ? "Year" : "Years"}, ${level} Support` };
}

/** Software scope as Sizer quoted it for one build: base platform, add-ons, terms. */
export function defaultLicensing(scenario: ProposalScenario): OptionLicensing {
  // Each cluster keeps the base platform Sizer quoted for it: core-based NCI,
  // or per-VM NCI-Edge (e.g. a one-node witness quoted SW-NCI-E-STR at 1 VM).
  // A cluster Sizer quoted no NCI for takes the design's detected edition.
  const detectedEdition = detectEdition(scenario);
  const entries = scenario.clusters.map((c) => {
    const edge = Boolean(c.license?.edge);
    const product: LicenseProductKey = edge ? "EdgeInfrastructure" : "CloudInfrastructure";
    const edition = c.license?.edition ?? detectedEdition;
    const tier = LICENSE_CATALOG[product].tiers.includes(edition) ? edition : "Pro";
    const qty = edge ? (c.license?.vms ?? 0) : (c.license?.cores ?? c.capacity.cores);
    return { cluster: c.name, product, tier, qty };
  });
  // The base licensing the most cores leads, so the editor and deck open on
  // the production platform rather than a witness.
  let bases = scopedLines(scenario, entries).sort(
    (a, b) => clusterCores(scenario, lineClusters(b, scenario)) - clusterCores(scenario, lineClusters(a, scenario)),
  );
  // One base across every cluster keeps the scenario-wide quantity (the Edge
  // VM fallback included), as before per-cluster scope.
  if (bases.length === 1) {
    const b = bases[0];
    b.qty = b.product === "EdgeInfrastructure" ? edgeVmCount(scenario) : Math.round(scenario.totals.cores);
  }
  if (!bases.length) bases = [newLicenseLine("CloudInfrastructure", { tier: detectedEdition, qty: Math.round(scenario.totals.cores) })];
  return {
    ...scenarioTerms(scenario),
    lines: [...bases, ...sizerAddOnLines(scenario)],
  };
}

/** An option's software scope: the doc's for the recommended build, else its own. */
export function licensingOf(doc: ProposalDoc, option: HardwareOption): OptionLicensing {
  if (option.recommended || option.id === recommendedOption(doc)?.id) {
    return { termYears: doc.licensing.termYears, lines: doc.licensing.lines, supportTerm: doc.meta.supportTerm };
  }
  return option.licensing ?? defaultLicensing(option.scenario);
}

/** Do the options quote different software (editions, quantities or terms)? */
export function licensingDiffers(doc: ProposalDoc): boolean {
  const key = (l: OptionLicensing) =>
    JSON.stringify([l.termYears, l.supportTerm, l.lines.map((x) => [x.product, x.tier, x.qty, x.unit, [...(x.clusters ?? [])].sort()])]);
  return new Set((doc.hardwareOptions ?? []).map((o) => key(licensingOf(doc, o)))).size > 1;
}

/** Build a ready-to-edit proposal with defaults derived from the scenario. */
export function buildProposalDoc(scenario: ProposalScenario, sourceFile: string | null = null): ProposalDoc {
  // Auto-detect an external-storage build (e.g. Nutanix compute + Pure FlashArray)
  // so the copy, vendor logo, and deal framing default correctly on import.
  const externalStorageDetected = scenario.externalStorage != null;
  const detectedVendor = detectExternalStorageVendor(scenario) ?? "Pure Storage";
  const n = proposalNarrative(scenario, externalStorageDetected, detectedVendor);

  const licensing = defaultLicensing(scenario);

  const built: ProposalDoc = {
    meta: {
      customer: scenario.meta.customer,
      title: n.title,
      preparedBy: scenario.meta.se,
      dateLabel: todayLabel(),
      opportunityName: scenario.meta.opportunityName,
      installCountry: scenario.meta.installCountry,
      supportTerm: licensing.supportTerm,
      edition: detectEdition(scenario),
      vendor: detectVendor(scenario),
    },
    options: {
      includeSoftwareSlides: true,
      includeAllLicensingPages: false,
      externalStorage: externalStorageDetected,
      externalStorageVendor: detectedVendor,
      dealType: externalStorageDetected ? "externalStorage" : "new",
    },
    contacts: [
      { name: scenario.meta.se, title: "Systems Engineer", email: scenario.meta.seEmail ?? "", phone: "" },
      { name: "", title: "Account Executive", email: "", phone: "" },
    ],
    executiveSummary: n.executiveSummary,
    challengesIntro: n.challengesIntro,
    challenges: n.challenges,
    benefitsIntro: n.benefitsIntro,
    benefits: n.benefits,
    currentState: n.currentState,
    proposedState: n.proposedState,
    timeline: DEFAULT_TIMELINE.map((m) => ({ ...m })),
    implementation: blankImplementationPlan(),
    licensing: { termYears: licensing.termYears, lines: licensing.lines },
    hardwareOptions: [newHardwareOption(scenario, 0, sourceFile, true)],
    environment: null,
    scenario,
  };
  built.review = buildConfigReview(built);
  return built;
}

/** Sizing results past 100% of capacity, phrased for the customer to acknowledge. */
export function sizingFlags(scenario: ProposalScenario): string[] {
  const flags: string[] = [];
  for (const c of scenario.clusters) {
    const u = c.utilization;
    const over = (p: number | null): p is number => p != null && p > 100;
    if (over(u.cpu)) flags.push(`${c.name}: CPU is sized at ${formatPct(u.cpu)}% of available capacity.`);
    if (over(u.ram)) flags.push(`${c.name}: memory is sized at ${formatPct(u.ram)}% of available capacity.`);
    const hybrid = c.capacity.ssdTiB > 0 && c.capacity.hddTiB > 0;
    if (hybrid && over(u.ssd)) flags.push(`${c.name}: the flash (SSD/NVMe) tier is sized at ${formatPct(u.ssd)}% of flash capacity.`);
    if (hybrid && over(u.hdd)) flags.push(`${c.name}: the HDD tier is sized at ${formatPct(u.hdd)}% of HDD capacity.`);
    if (!hybrid && over(u.storage)) flags.push(`${c.name}: storage is sized at ${formatPct(u.storage)}% of capacity.`);
    if (over(c.failover.nMinus1)) {
      flags.push(
        `${c.name}: with one node offline (failure or planned maintenance), the cluster would run at ${formatPct(c.failover.nMinus1)}% of its remaining capacity, so workloads may be affected until the node is restored.`,
      );
    }
  }
  return flags;
}

/** Default Configuration Review content, phrased from the recommended scenario. */
export function buildConfigReview(doc: ProposalDoc): ConfigReview {
  const s = doc.scenario;
  const customer = doc.meta.customer;
  const notes = sizingFlags(s);
  const workload =
    s.totals.vmCount != null
      ? `${fmtInt(s.totals.vmCount)} VMs${s.totals.vCpus != null ? ` / ${fmtInt(s.totals.vCpus)} vCPUs` : ""}`
      : "the workload profile";
  const hasFailover = s.clusters.some((c) => c.failover.nMinus1 != null);
  return {
    title: `Proposed Configuration: ${customer}`,
    purpose:
      `This is the preliminary Nutanix build proposed for ${customer}: the hardware and software in scope, ` +
      "the capacity the design provides, and the sizing inputs and assumptions behind it. Final quantities are confirmed before order.",
    reviewDate: doc.meta.dateLabel,
    notes,
    assumptions: [
      `Sized in Nutanix Sizer from ${workload} provided by ${customer}${s.meta.createdDate ? ` (scenario dated ${s.meta.createdDate})` : ""}.`,
      `Usable capacity is logical capacity after RF${storageOf(s).rf} data replication and Nutanix CVM overhead, before compression or deduplication, as calculated by Nutanix Sizer. Raw is total drive capacity.`,
      "Utilization figures reflect the sized workload.",
      ...(hasFailover ? ["Resiliency (N-1) shows cluster load with one node offline for a failure or planned maintenance."] : []),
      "No additional growth is included beyond the sized workload, unless listed here.",
    ],
    exclusions: [
      "Workloads, applications or data not included in the sizing inputs.",
      "Growth, new projects, or changes to data protection, retention or replication.",
      "Site readiness: rack space, power, cooling, and network switching and cabling.",
      "Third-party software and licensing, including guest operating systems and applications.",
    ],
  };
}

/** The doc's Configuration Review, falling back to defaults if it has none yet. */
export function configReviewOf(doc: ProposalDoc): ConfigReview {
  return doc.review ? { ...doc.review, notes: doc.review.notes ?? [] } : buildConfigReview(doc);
}

/** Attach (or replace) the customer's current estate on a proposal. */
export function setEnvironment(doc: ProposalDoc, environment: CurrentEnvironment | null): ProposalDoc {
  // A refresh deal's current state describes the uploaded estate. Regenerate it
  // only while it is still the generated default, so SE edits are never lost.
  if (dealTypeOf(doc) === "refresh") {
    const vendor = doc.options?.externalStorageVendor ?? "Pure Storage";
    const before = proposalNarrative(doc.scenario, "refresh", vendor, doc.environment).currentState;
    if (JSON.stringify(doc.currentState) === JSON.stringify(before)) {
      doc.currentState = proposalNarrative(doc.scenario, "refresh", vendor, environment).currentState;
    }
  }
  doc.environment = environment;
  return doc;
}

// --- multiple hardware options ----------------------------------------------

/** Positional label for an option: 0 -> "Option A". Wraps past 26 as "Option AA". */
export function optionLabel(index: number): string {
  let n = index;
  let s = "";
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return `Option ${s}`;
}

/**
 * Readable default name for an option. Naming every SKU stops being useful past
 * a couple of models, so a mixed build is described by its shape instead. The
 * SE can rename it; the full model list is on the comparison slide regardless.
 */
export function defaultOptionName(scenario: ProposalScenario): string {
  // OEM exports prefix the SKU with the vendor ("Dell - XC670-16S-CORE").
  const skus = [
    ...new Set(scenario.clusters.flatMap((c) => c.models.map((m) => m.sku.replace(/^(Dell|HPE|Cisco|Lenovo|Fujitsu)\s*-\s*/i, "")))),
  ];
  const vendor = detectVendor(scenario);
  if (!skus.length) return `${vendor} platform`;
  if (skus.length <= 2) return `${vendor} ${skus.join(" + ")}`;
  return `${vendor} mixed build · ${skus.length} models, ${fmtInt(scenario.totals.nodes)} nodes`;
}

let optionCounter = 0;
export function newHardwareOption(
  scenario: ProposalScenario,
  index: number,
  sourceFile: string | null = null,
  recommended = false,
): HardwareOption {
  return {
    id: `hw_${Date.now().toString(36)}_${(optionCounter++).toString(36)}`,
    label: optionLabel(index),
    name: defaultOptionName(scenario),
    vendor: detectVendor(scenario),
    sourceFile,
    recommended,
    scenario,
    ...(recommended ? {} : { licensing: defaultLicensing(scenario) }),
  };
}

/** The recommended option, falling back to the first when a doc is hand-edited. */
export function recommendedOption(doc: ProposalDoc): HardwareOption | null {
  if (!doc.hardwareOptions?.length) return null;
  return doc.hardwareOptions.find((o) => o.recommended) ?? doc.hardwareOptions[0];
}

// Keep labels positional (A, B, C...) and guarantee exactly one recommendation.
function normalizeOptions(options: HardwareOption[]): HardwareOption[] {
  const hasRecommended = options.some((o) => o.recommended);
  return options.map((o, i) => ({
    ...o,
    label: optionLabel(i),
    recommended: hasRecommended ? o.recommended : i === 0,
  }));
}

// Mirror the recommended option into the fields derived from a single scenario,
// so the narrative, rollups and software scope all describe the build the
// customer is actually being pointed at. Each build keeps its own software
// scope: the outgoing recommendation's moves onto its option, the incoming
// one's moves into doc.licensing.
function syncToRecommended(doc: ProposalDoc, previousId: string | null): ProposalDoc {
  const rec = recommendedOption(doc);
  if (!rec) return doc;
  const previousFlags = sizingFlags(doc.scenario).join("\n");
  if (previousId !== rec.id) {
    const outgoing = doc.hardwareOptions.find((o) => o.id === previousId);
    if (outgoing) outgoing.licensing = { termYears: doc.licensing.termYears, lines: doc.licensing.lines, supportTerm: doc.meta.supportTerm };
    const incoming = rec.licensing ?? defaultLicensing(rec.scenario);
    doc.licensing = { ...doc.licensing, termYears: incoming.termYears, lines: incoming.lines };
    doc.meta.supportTerm = incoming.supportTerm;
    const base = primaryBaseLine(incoming.lines.filter((l) => l.product === "CloudInfrastructure"), rec.scenario);
    if (base) doc.meta.edition = base.tier as EditionKey;
    delete rec.licensing;
  }
  doc.scenario = rec.scenario;
  if (doc.review && (doc.review.notes ?? []).join("\n") === previousFlags) doc.review.notes = sizingFlags(rec.scenario);
  doc.meta.vendor = rec.vendor;
  return doc;
}

/** Append a parsed scenario as a new option. The first upload stays recommended. */
export function addHardwareOption(doc: ProposalDoc, scenario: ProposalScenario, sourceFile: string | null): ProposalDoc {
  const existing = doc.hardwareOptions ?? [];
  const previousId = recommendedOption(doc)?.id ?? null;
  const next = [...existing, newHardwareOption(scenario, existing.length, sourceFile, existing.length === 0)];
  doc.hardwareOptions = normalizeOptions(next);
  return syncToRecommended(doc, previousId);
}

/** Remove an option. Removing the recommended one promotes the first remaining. */
export function removeHardwareOption(doc: ProposalDoc, id: string): ProposalDoc {
  const remaining = (doc.hardwareOptions ?? []).filter((o) => o.id !== id);
  if (!remaining.length) return doc; // a proposal always describes some hardware
  const previousId = recommendedOption(doc)?.id ?? null;
  if (!remaining.some((o) => o.recommended)) remaining[0] = { ...remaining[0], recommended: true };
  doc.hardwareOptions = normalizeOptions(remaining);
  return syncToRecommended(doc, previousId);
}

/** Point the proposal at a different option. */
export function setRecommendedOption(doc: ProposalDoc, id: string): ProposalDoc {
  const previousId = recommendedOption(doc)?.id ?? null;
  doc.hardwareOptions = (doc.hardwareOptions ?? []).map((o) => ({ ...o, recommended: o.id === id }));
  return syncToRecommended(doc, previousId);
}

/**
 * Apply uploaded option bundles' details to their options. When several
 * bundles in one upload claim `recommended`, the first one wins.
 */
export function applyOptionManifests(doc: ProposalDoc, entries: { id: string; manifest: OptionManifest | null }[]): ProposalDoc {
  let recommendId: string | null = null;
  for (const { id, manifest } of entries) {
    const target = doc.hardwareOptions.find((o) => o.id === id);
    if (!target || !manifest) continue;
    if (manifest.name) target.name = manifest.name;
    if (manifest.vendor) target.vendor = manifest.vendor;
    if (manifest.summary !== undefined) target.summary = manifest.summary;
    if (manifest.differences) target.differences = [...manifest.differences];
    if (manifest.layout) target.layout = { ...DEFAULT_OPTION_LAYOUT, ...manifest.layout };
    if (manifest.recommended && !recommendId) recommendId = id;
  }
  if (recommendId) return setRecommendedOption(doc, recommendId);
  const rec = recommendedOption(doc);
  if (rec) doc.meta.vendor = rec.vendor;
  return doc;
}

const signed = (n: number) => (n > 0 ? `+${fmtInt(n)}` : `-${fmtInt(Math.abs(n))}`);

/**
 * How an option differs from the recommended build, phrased for a slide. The
 * recommended option is the baseline, so it has no computed differences.
 */
export function optionDifferences(doc: ProposalDoc, option: HardwareOption): string[] {
  const base = recommendedOption(doc);
  if (!base || base.id === option.id) return [];
  const a = option.scenario.totals;
  const b = base.scenario.totals;
  const vs = optionTitle(base);
  const out: string[] = [];
  if (option.vendor !== base.vendor) out.push(`${option.vendor} hardware instead of ${base.vendor} in ${vs}.`);
  const count = (label: string, x: number, y: number, unit = "") => {
    const d = Math.round(x) - Math.round(y);
    if (d) out.push(`${label}: ${fmtInt(x)}${unit} vs ${fmtInt(y)}${unit} in ${vs} (${signed(d)}${unit}).`);
  };
  count("Clusters", a.clusters, b.clusters);
  count("Nodes", a.nodes, b.nodes);
  count("CPU cores", a.cores, b.cores);
  count("Memory", a.ramGiB, b.ramGiB, " GB");
  // Compare usable when both exports carry it, raw otherwise, and say which.
  const sa = storageOf(option.scenario);
  const sb = storageOf(base.scenario);
  const both = sa.usableTiB != null && sb.usableTiB != null;
  const [x, y, kind] = both ? [sa.usableTiB as number, sb.usableTiB as number, "Usable"] : [sa.rawTiB, sb.rawTiB, "Raw"];
  if (Math.abs(x - y) >= 0.05) {
    out.push(`${kind} storage: ${tb(x)} vs ${tb(y)} in ${vs} (${x > y ? "more" : "less"} capacity).`);
  }
  const skus = (o: HardwareOption) => new Set(o.scenario.clusters.flatMap((c) => c.models.map((m) => m.sku)));
  const mine = skus(option);
  const theirs = skus(base);
  const onlyMine = [...mine].filter((s) => !theirs.has(s));
  if (onlyMine.length) out.push(`Node models not in ${vs}: ${onlyMine.join(", ")}.`);
  const peak = (o: HardwareOption) => {
    const p = o.scenario.clusters.map((c) => c.failover.nMinus1).filter((v): v is number => v != null);
    return p.length ? Math.max(...p) : null;
  };
  const pa = peak(option);
  const pb = peak(base);
  if (pa != null && pb != null && Math.abs(pa - pb) >= 0.5) {
    out.push(`Peak load with one node offline: ${formatPct(pa)}% vs ${formatPct(pb)}% in ${vs} (${pa < pb ? "more" : "less"} headroom).`);
  }
  return out;
}

// One row of the side-by-side option comparison.
export type OptionComparisonMetric = {
  label: string;
  /** Values positionally aligned with doc.hardwareOptions. */
  values: string[];
  /** True when the options disagree on this metric. */
  differs: boolean;
};

/** Metrics table for the "Hardware Options" comparison slide. */
export function optionComparison(doc: ProposalDoc): OptionComparisonMetric[] {
  const opts = doc.hardwareOptions ?? [];
  const metric = (label: string, pick: (o: HardwareOption) => string): OptionComparisonMetric => {
    const values = opts.map(pick);
    return { label, values, differs: new Set(values).size > 1 };
  };
  return [
    metric("Platform", (o) => o.name),
    metric("Clusters", (o) => fmtInt(o.scenario.totals.clusters)),
    metric("Nodes", (o) => fmtInt(o.scenario.totals.nodes)),
    metric("CPU cores", (o) => fmtInt(o.scenario.totals.cores)),
    metric("Memory", (o) => `${fmtInt(o.scenario.totals.ramGiB)} GB`),
    metric("Usable storage", (o) => {
      const st = storageOf(o.scenario);
      return st.usableTiB != null ? tb(st.usableTiB) : "Not in export";
    }),
    metric("Raw storage", (o) => tb(storageOf(o.scenario).rawTiB)),
    metric("Node models", (o) => {
      const skus = [...new Set(o.scenario.clusters.flatMap((c) => c.models.map((m) => m.sku)))];
      return skus.join(", ") || "—";
    }),
    metric("Headroom at N-1", (o) => {
      const pcts = o.scenario.clusters.map((c) => c.failover.nMinus1).filter((p): p is number => p != null);
      return pcts.length ? `${formatPct(Math.max(...pcts))}% peak` : "—";
    }),
  ];
}

// Helpers reused by the preview + exporters.
export const proposalHelpers = {
  fmtInt,
  tb,
  tibToTb,
  clusterSummaryLine,
};
