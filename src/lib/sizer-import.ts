// Parser for a Nutanix Sizer (sizer.nutanix.com) scenario JSON export.
//
// The Sizer export is a large, deeply-nested object. We only need a curated
// slice of it to drive the Proposal Builder, so this module normalizes the raw
// export into a small, strongly-typed `ProposalScenario` that the proposal
// document model and exporters consume. It is intentionally defensive: a Sizer
// export can omit fields depending on the scenario, so every read is guarded
// and `parseSizerScenario` throws a friendly error when the file clearly isn't
// a Sizer export.

export type SizerComponent = {
  code: string;
  description: string;
  // OEM (Cisco/Dell/HPE) exports classify each line with a featureName such as
  // "CPU", "RAM", "HDD", "SSD", "NVME" or "NETWORK" instead of using Nutanix
  // C-* SKU prefixes. We key off this first so OEM specs populate correctly.
  featureName: string | null;
  qtyPerNode: number | null;
  totalQty: number | null;
};

// External enterprise storage arrays Nutanix compute can run against (NVMe/TCP).
export type ExternalStorageInfo = {
  arrayDisplayName: string | null; // e.g. "FlashArray//C50"
  productFamily: string | null; // e.g. "FlashArray//C50"
  vendorCode: string | null; // e.g. "CISCO-OEM"
  vendor: string | null; // normalized: "Pure Storage" | "Dell PowerStore"
};

export type NodeModel = {
  sku: string; // e.g. NX-8170-G10
  blocks: number; // number of chassis/blocks of this SKU
  nodesInBlock: number;
  nodes: number; // blocks * nodesInBlock
  cpu: {
    code: string;
    model: string; // e.g. Intel Xeon 6530P
    ghz: number | null;
    coresPerCpu: number | null;
    watts: number | null;
    socketsPerNode: number; // CPUs per node
  } | null;
  memory: {
    moduleGiB: number | null;
    modulesPerNode: number;
    perNodeGiB: number | null;
  } | null;
  drives: {
    code: string;
    kind: "NVMe" | "SSD" | "HDD";
    sizeTB: number | null;
    perNode: number;
  }[];
  nic: string | null;
  gpu: string | null;
  components: SizerComponent[];
};

export type ProposalCluster = {
  name: string;
  solutionType: string | null;
  nodes: number;
  capacity: {
    cores: number;
    ramGiB: number;
    ssdTiB: number;
    hddTiB: number;
  };
  // Percentages. `storage` is the capacity-weighted blend of the SSD and HDD
  // tiers, so it lines up with the usable figure (ssdTiB + hddTiB) the deck
  // prints beside it. The per-tier values are kept for the detail line.
  utilization: {
    cpu: number | null;
    ram: number | null;
    storage: number | null;
    ssd: number | null;
    hdd: number | null;
  };
  failover: { nMinus1: number | null; nMinus2: number | null }; // overall % at N-1 / N-2
  models: NodeModel[];
  // NCI-Edge (SW-NCI-E-*) is metered per VM, so its quantity lands in `vms`
  // and `cores` stays null.
  // `support` is the software support level encoded in the SKU suffix
  // (SW-NCI-ULT-PR -> Production).
  license: {
    edition: string;
    cores: number | null;
    termMonths: number | null;
    edge?: boolean;
    vms?: number | null;
    support?: SupportLevel | null;
  } | null;
  // Hardware support Sizer quoted on the blocks (S-HW-PRD + Support-Term).
  hardwareSupport?: { level: SupportLevel | null; months: number | null } | null;
  // Add-on subscriptions Sizer quoted alongside NCI (e.g. SW-NCM-PRO-PR).
  addOnLicenses?: SizerAddOnLicense[];
  externalStorage: ExternalStorageInfo | null;
};

export type SupportLevel = "Production" | "Mission Critical";

// "NCM-E" is NCM-Edge (SW-NCM-E-*), metered per VM rather than per core.
export type SizerAddOnLicense = { product: "NCM" | "NCM-E" | "NUS" | "NDB" | "NKP"; edition: string; qty: number | null };

/** "NCI Pro" / "NCI-Edge Pro" plus its quantity, e.g. "96 cores" or "20 VMs". */
export function sizerLicenseParts(license: NonNullable<ProposalCluster["license"]>): { product: string; qty: string | null } {
  if (license.edge) {
    return { product: `NCI-Edge ${license.edition}`, qty: license.vms ? `${license.vms.toLocaleString("en-US")} VMs` : null };
  }
  return { product: `NCI ${license.edition}`, qty: license.cores ? `${license.cores.toLocaleString("en-US")} cores` : null };
}

export type ProposalScenario = {
  source: "nutanix_sizer";
  meta: {
    customer: string;
    environmentName: string;
    opportunityName: string | null;
    se: string; // owner / login
    seEmail: string | null;
    installCountry: string | null;
    sizerVersion: string | null;
    permalink: string | null;
    createdDate: string | null;
  };
  totals: {
    clusters: number;
    nodes: number;
    cores: number;
    ramGiB: number;
    ssdTiB: number;
    hddTiB: number;
    vmCount: number | null;
    vCpus: number | null;
  };
  clusters: ProposalCluster[];
  // First external storage array detected across clusters, if the build uses one.
  externalStorage: ExternalStorageInfo | null;
  // Replication Sizer modelled. Optional so scenarios built before it existed
  // still load; null when the export models no DR.
  dr?: SizerDr | null;
  // Scenario-wide storage as Sizer reports it in statsData. Null when the
  // export has no stats (then only the per-cluster raw figures exist).
  storage?: SizerStorage | null;
  // VMs in the sized workloads, split into the primary copies and the DR
  // replicas Sizer adds to a target cluster. Null when any workload does not
  // state its VM count, so a partial sum is never passed off as the whole.
  workloadVms?: { primary: number; replica: number } | null;
};

// Sizer's capacitySummary storage (and so cluster.capacity / totals) is RAW
// drive capacity. Usable is the extent store at the container replication
// factor: logical capacity after RF copies and CVM overhead, before
// compression or dedup. "N-1" is the same with one node's capacity held back.
export type SizerStorage = {
  rawTiB: number;
  usableTiB: number | null;
  usableN1TiB: number | null;
  rf: number;
  // What Sizer reserved inside that capacity, logical TiB.
  workloadTiB: number | null;
  drReplicaTiB: number | null;
  snapshotTiB: number | null;
  // Sizer's storage utilization for the build as sized (workload, RF copies,
  // DR replicas, snapshots and its safety buffer), percent. The higher tier
  // when both are populated.
  utilizationPct?: number | null;
};

// One replication direction between two clusters, rolled up from the DR replica
// workloads Sizer places on the target cluster. Sizer does not export an RPO or
// replication type, so the flow carries only what was sized.
export type DrFlow = {
  source: string; // cluster the protected VMs run on
  target: string; // cluster holding the replicas
  vms: number;
  vCpus: number;
  ramGiB: number;
  storageTiB: number; // protected data, as Sizer sized the replica
};

export type SizerDr = {
  flows: DrFlow[];
  // Capacity Sizer reserved for DR replicas across the scenario. Cores are
  // physical cores where Sizer reports them (its plain "cores" figure is larger).
  overhead: { cores: number; ramGiB: number; storageTiB: number } | null;
  localSnapshotWorkloads: number; // workloads with local snapshots enabled
};

// --- low-level guards --------------------------------------------------------

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function asArr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}
function numOf(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (isObj(v) && typeof v.value === "number" && Number.isFinite(v.value)) return v.value;
  if (typeof v === "string") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}
function strOf(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}
function round(n: number, p = 2): number {
  const f = 10 ** p;
  return Math.round(n * f) / f;
}

// --- component parsing -------------------------------------------------------

function parseComponents(raw: unknown[]): SizerComponent[] {
  const out: SizerComponent[] = [];
  for (const c of raw) {
    if (!isObj(c)) continue;
    const code = strOf(c.code);
    if (!code) continue;
    out.push({
      code,
      description: strOf(c.description) ?? code,
      featureName: strOf(c.featureName),
      qtyPerNode: numOf(c.qtyPerNode),
      totalQty: numOf(c.totalQtyAcrossBlocks) ?? numOf(c.qty),
    });
  }
  return out;
}

// A "NONE" placeholder line (e.g. C-HDD-NONE, C-SSD-NONE_Cisco-CP) means the
// component is intentionally absent -- common on OEM external-storage builds.
function isNone(c: SizerComponent): boolean {
  // Match "NONE" even when a suffix is glued on (e.g. C-SSD-NONE_Cisco-CP), and
  // catch OEM "No X Included" phrasing in the description.
  return /NONE/i.test(c.code) || /\bNo\s+(HDD|SSD|NVMe?|GPU|Network|Memory)\b/i.test(c.description);
}
function feature(c: SizerComponent): string {
  return (c.featureName ?? "").toUpperCase();
}

// Pull a clean "Intel Xeon 6745P" / "AMD EPYC 9654" out of either the Nutanix
// description ("... Intel Xeon 6530P processor ...") or the OEM parenthetical
// ("(Intel(R) Xeon(R) 6745P CPU @ 3.1GHz)").
function cpuModelFromDescription(desc: string): string | null {
  // Dell spells Xeon 6 parts "Xeon 6 Performance 6517P"; the part number is what identifies the CPU.
  const xeon6 = desc.match(/Intel(?:\(R\))?\s*Xeon(?:\(R\))?\s*6\s+(?:Performance|Efficient)\s+([\w+-]+)/i);
  if (xeon6) return `Intel Xeon ${xeon6[1]}`;
  const tiered = desc.match(/Intel(?:\(R\))?\s*Xeon(?:\(R\))?[\s-]*(Platinum|Gold|Silver|Bronze)[\s-]+([\w+-]+)/i);
  if (tiered) return `Intel Xeon ${tiered[1]} ${tiered[2]}`;
  const intel = desc.match(/Intel(?:\(R\))?\s*Xeon(?:\(R\))?\s*[\w-]+/i);
  if (intel) return intel[0].replace(/\(R\)/gi, "").replace(/\s+/g, " ").trim();
  const amd = desc.match(/AMD\s*(?:\(R\))?\s*EPYC\s*[\w-]+/i);
  if (amd) return amd[0].replace(/\(R\)/gi, "").replace(/\s+/g, " ").trim();
  return null;
}

// Cluster context lets us derive per-CPU core counts for OEM exports whose
// component descriptions omit the core count (we back it out of capacity).
type ClusterContext = { cores?: number | null; ramGiB?: number | null; nodes?: number | null };

function parseCpu(components: SizerComponent[], ctx: ClusterContext = {}): NodeModel["cpu"] {
  const c = components.find(
    (x) => (feature(x) === "CPU" || x.code.startsWith("C-CPU") || /_CPU_/i.test(x.code)) && !isNone(x),
  );
  if (!c) return null;
  // Prefer the human-readable "@ 3.1GHz" form; the raw SKU can glue a version
  // like "..._CPU___3_1GHz" that would otherwise misparse to 1 GHz.
  // Dell abbreviates both: "6517P 3.2G, 16C/32T".
  const ghz =
    c.description.match(/@\s*([\d.]+)\s*GHz/i) ??
    c.description.match(/([\d]+\.[\d]+)\s*GHz/i) ??
    c.description.match(/\b([\d]+\.[\d]+)\s*G\b/);
  const coreMatch = c.description.match(/([\d]+)[ -]?core/i) ?? c.description.match(/\b([\d]+)C\/[\d]+T\b/i);
  const watts = c.description.match(/([\d]+)\s*W\b/i);
  const socketsPerNode = c.qtyPerNode ?? 1;

  let coresPerCpu = coreMatch ? Number(coreMatch[1]) : null;
  // OEM exports rarely spell out cores; derive from cluster capacity when we can.
  if (coresPerCpu == null && ctx.cores && ctx.nodes && socketsPerNode) {
    const derived = ctx.cores / ctx.nodes / socketsPerNode;
    if (Number.isFinite(derived) && derived > 0) coresPerCpu = Math.round(derived);
  }

  return {
    code: c.code,
    model: cpuModelFromDescription(c.description) ?? c.code.replace(/^C-CPU-/, "Xeon "),
    ghz: ghz ? Number(ghz[1]) : null,
    coresPerCpu,
    watts: watts ? Number(watts[1]) : null,
    socketsPerNode,
  };
}

function parseMemory(components: SizerComponent[], ctx: ClusterContext = {}): NodeModel["memory"] {
  const c = components.find(
    (x) =>
      (feature(x) === "RAM" || feature(x) === "MEMORY" || x.code.startsWith("C-MEM") || /_MEMORY_/i.test(x.code)) &&
      !isNone(x),
  );
  if (!c) return null;
  const mod = c.description.match(/([\d.]+)\s*(GB|TB)\b/i);
  const sizeGiB = mod ? Number(mod[1]) * (/TB/i.test(mod[2]) ? 1024 : 1) : null;
  const qty = c.qtyPerNode ?? 1;
  if (sizeGiB == null) return { moduleGiB: null, modulesPerNode: qty, perNodeGiB: null };

  // The GB figure is either one DIMM ("96GB RDIMM", qty 4 per node) or, on some
  // OEM lines, the node total ("768GB Memory"). Sizer's cluster RAM capacity
  // settles which reading is right; without it, a DIMM wording or a quantity
  // above one means modules.
  const asModules = sizeGiB * qty;
  const perNodeCapacity = ctx.ramGiB && ctx.nodes ? ctx.ramGiB / ctx.nodes : null;
  const isModule =
    qty <= 1
      ? /DIMM/i.test(c.description)
      : perNodeCapacity != null
        ? Math.abs(asModules - perNodeCapacity) <= Math.abs(sizeGiB - perNodeCapacity)
        : /DIMM/i.test(c.description) || !/_MEMORY_/i.test(c.code);
  return isModule
    ? { moduleGiB: sizeGiB, modulesPerNode: qty, perNodeGiB: asModules }
    : { moduleGiB: null, modulesPerNode: 1, perNodeGiB: sizeGiB };
}

function parseDrives(components: SizerComponent[]): NodeModel["drives"] {
  const out: NodeModel["drives"] = [];
  for (const c of components) {
    const fn = feature(c);
    const isNvme = c.code.startsWith("C-NVM") || fn === "NVME" || /_NVME?_/i.test(c.code);
    const isSsd = c.code.startsWith("C-SSD") || fn === "SSD";
    const isHdd = c.code.startsWith("C-HDD") || fn === "HDD";
    if (!(isNvme || isSsd || isHdd)) continue;
    // Skip NONE placeholders -- e.g. external-storage builds carry no internal drives.
    if (isNone(c)) continue;
    const size = c.description.match(/([\d.]+)\s*TB/i);
    // OEM featureNames are coarse (Dell files NVMe drives under "HDD"), so the
    // drive's own description wins when it names the media.
    const kind: NodeModel["drives"][number]["kind"] = /NVMe/i.test(c.description)
      ? "NVMe"
      : /\bSSD\b/i.test(c.description)
        ? "SSD"
        : /\bHDD\b|\bNL-?SAS\b|\bRPM\b|\d+(\.\d+)?K\b/i.test(c.description)
          ? "HDD"
          : isNvme
            ? "NVMe"
            : isSsd
              ? "SSD"
              : "HDD";
    out.push({
      code: c.code,
      kind,
      sizeTB: size ? Number(size[1]) : null,
      perNode: c.qtyPerNode ?? 0,
    });
  }
  return out;
}

function parseNic(components: SizerComponent[]): string | null {
  const nics = components.filter(
    (x) => (x.code.startsWith("C-NIC") || feature(x) === "NETWORK" || feature(x) === "NETWORKING") && !isNone(x),
  );
  if (!nics.length) return null;
  return nics.map((n) => `${n.qtyPerNode ?? 1}× ${n.description.replace(/^C-NIC-\S+\s*/, "")}`.trim()).join(", ");
}

function parseGpu(components: SizerComponent[]): string | null {
  const g = components.find((x) => (x.code.startsWith("C-GPU") || feature(x) === "GPU") && !isNone(x));
  return g ? g.description : null;
}

function parseBlocks(blockInfo: unknown[], ctx: ClusterContext = {}): NodeModel[] {
  const models: NodeModel[] = [];
  for (const b of blockInfo) {
    if (!isObj(b)) continue;
    const sku = strOf(b.blockSKU) ?? strOf(b.blockSKUWithFiveDigitCode);
    if (!sku) continue;
    const blocks = numOf(b.count) ?? 0;
    const nodesInBlock = numOf(b.nodesInBlock) ?? 1;
    const components = parseComponents(asArr(b.components));
    models.push({
      sku,
      blocks,
      nodesInBlock,
      nodes: blocks * nodesInBlock,
      cpu: parseCpu(components, ctx),
      memory: parseMemory(components, ctx),
      drives: parseDrives(components),
      nic: parseNic(components),
      gpu: parseGpu(components),
      components,
    });
  }
  return models;
}

// Map an array display name / vendor code to a normalized vendor label.
function normalizeStorageVendor(...hints: (string | null)[]): string | null {
  const hay = hints.filter(Boolean).join(" ");
  if (/pure|flasharray|flashblade/i.test(hay)) return "Pure Storage";
  if (/powerstore|dell|powermax|unity/i.test(hay)) return "Dell PowerStore";
  return null;
}

// Detect an external storage array from a cluster's summary + externalStorageData.
function parseExternalStorage(raw: Record<string, unknown>): ExternalStorageInfo | null {
  const ssw = isObj(raw.sizingSummaryWrapper) ? raw.sizingSummaryWrapper : {};
  const cs = isObj(ssw.currentSummary) ? ssw.currentSummary : {};
  const summary = isObj(cs.externalStorageSummary) ? cs.externalStorageSummary : null;
  const esd = isObj(raw.externalStorageData) ? raw.externalStorageData : {};
  const sizing = isObj(esd.sizing) ? esd.sizing : {};

  const arrayDisplayName = summary ? strOf(summary.arrayDisplayName) : null;
  const productFamily = strOf(sizing.productFamily);
  const vendorCode = strOf(sizing.vendorCode);
  if (!arrayDisplayName && !productFamily) return null;

  return {
    arrayDisplayName,
    productFamily,
    vendorCode,
    vendor: normalizeStorageVendor(arrayDisplayName, productFamily, vendorCode),
  };
}

function parseLicense(cblInfo: unknown[]): ProposalCluster["license"] {
  for (const q of cblInfo) {
    if (!isObj(q)) continue;
    const comps = parseComponents(asArr(q.components));
    const sw = comps.find((c) => /^SW-NCI/i.test(c.code));
    if (!sw) continue;
    const term = comps.find((c) => /Term-Months/i.test(c.code) || /Term in months/i.test(c.description));
    const edition = editionFromSku(sw.code) ?? "NCI";
    const termMonths = term?.totalQty ?? null;
    const support = supportFromText(`${sw.code} ${sw.description}`);
    if (EDGE_SKU.test(sw.code)) return { edition, cores: null, termMonths, edge: true, vms: sw.totalQty, support };
    return { edition, cores: sw.totalQty, termMonths, support };
  }
  return null;
}

// Support level from a SKU or its description: -PR / "Production",
// -MC / "Mission Critical".
function supportFromText(text: string): SupportLevel | null {
  if (/mission\s*critical|-MC[A-Z]*\b/i.test(text)) return "Mission Critical";
  if (/production|-PRD?\b/i.test(text)) return "Production";
  return null;
}

// Hardware support is a level line (S-HW-PRD) plus a Support-Term line whose
// per-node quantity is the term in months.
function parseHardwareSupport(blockInfo: unknown[]): ProposalCluster["hardwareSupport"] {
  for (const b of blockInfo) {
    if (!isObj(b)) continue;
    const comps = parseComponents(asArr(b.components)).filter((c) => /support/i.test(c.featureName ?? "") || /^S-HW-|Support-Term/i.test(c.code));
    const term = comps.find((c) => /Support-Term/i.test(c.code));
    const level = comps.find((c) => /^S-HW-/i.test(c.code));
    if (!term && !level) continue;
    return { level: level ? supportFromText(`${level.code} ${level.description}`) : null, months: term?.qtyPerNode ?? null };
  }
  return null;
}

// NCI-Edge / NCM-Edge SKUs: SW-NCI-E-[EDITION]-[SUPPORT], SW-NCM-E-...
const EDGE_SKU = /^SW-NC[IM]-E-/i;

function editionFromSku(code: string): string | null {
  const tier = code.replace(/^SW-[A-Z]+-(E-)?/i, "");
  if (/^ULT/i.test(tier)) return "Ultimate";
  if (/^PRO/i.test(tier)) return "Pro";
  if (/^(STARTER|STR)/i.test(tier)) return "Starter";
  if (/^(STD|STANDARD)/i.test(tier)) return "Standard";
  if (/ULT/i.test(code)) return "Ultimate";
  if (/PRO/i.test(code)) return "Pro";
  if (/STARTER|STR/i.test(code)) return "Starter";
  return null;
}

function parseAddOnLicenses(cblInfo: unknown[]): SizerAddOnLicense[] {
  const out: SizerAddOnLicense[] = [];
  for (const q of cblInfo) {
    if (!isObj(q)) continue;
    for (const c of parseComponents(asArr(q.components))) {
      const m = c.code.match(/^SW-(NCM|NUS|NDB|NKP)-/i);
      if (!m) continue;
      const product = EDGE_SKU.test(c.code) ? "NCM-E" : (m[1].toUpperCase() as SizerAddOnLicense["product"]);
      out.push({ product, edition: editionFromSku(c.code) ?? "", qty: c.totalQty });
    }
  }
  return out;
}

// Sizer reports utilization per storage tier. The deck shows one "Usable
// Storage" figure that sums both tiers, so the matching percentage has to be
// weighted by each tier's share of that capacity -- taking the SSD number alone
// overstates utilization on any hybrid cluster.
function blendStorageUtilization(
  ssdPct: number | null,
  hddPct: number | null,
  capacity: ProposalCluster["capacity"],
): number | null {
  const ssdCap = capacity.ssdTiB;
  const hddCap = capacity.hddTiB;
  if (ssdPct != null && hddPct != null && ssdCap + hddCap > 0) {
    return (ssdPct * ssdCap + hddPct * hddCap) / (ssdCap + hddCap);
  }
  return ssdPct ?? hddPct;
}

function parseCapacity(cap: unknown): ProposalCluster["capacity"] {
  const c = isObj(cap) ? cap : {};
  return {
    cores: round(numOf(c.cores) ?? 0, 0),
    ramGiB: round(numOf(c.ram) ?? 0, 0),
    ssdTiB: round(numOf(c.ssd) ?? 0),
    hddTiB: round(numOf(c.hdd) ?? 0),
  };
}

function parseCluster(raw: unknown): ProposalCluster | null {
  if (!isObj(raw)) return null;
  const name = strOf(raw.name) ?? "Cluster";
  const ml = isObj(raw.modelAndLicenseDetails) ? raw.modelAndLicenseDetails : {};
  const capacity = parseCapacity(raw.capacitySummary);
  // Count nodes up front so parseCpu can derive OEM core counts from capacity.
  const blockInfo = asArr(ml.blockBudgetaryQuoteInfo);
  const nodeCount = blockInfo.reduce<number>((sum, b) => {
    if (!isObj(b)) return sum;
    return sum + (numOf(b.count) ?? 0) * (numOf(b.nodesInBlock) ?? 1);
  }, 0);
  const models = parseBlocks(blockInfo, { cores: capacity.cores, ramGiB: capacity.ramGiB, nodes: nodeCount });
  const license = parseLicense(asArr(ml.cblBudgetaryQuoteInfo));
  const nodes = models.reduce((sum, m) => sum + m.nodes, 0);

  // Utilization + failover live under sizingSummaryWrapper.currentSummary.
  const ssw = isObj(raw.sizingSummaryWrapper) ? raw.sizingSummaryWrapper : {};
  const cs = isObj(ssw.currentSummary) ? ssw.currentSummary : {};
  const ud = isObj(cs.utilizationDetails) ? cs.utilizationDetails : {};
  const cur = isObj(ud.currentUtilizations) ? ud.currentUtilizations : {};
  const fo = isObj(cs.failoverCapacities) ? cs.failoverCapacities : {};
  const overall = isObj(fo.overall) ? fo.overall : {};

  return {
    name,
    solutionType: strOf(raw.solutionType),
    nodes,
    capacity,
    externalStorage: parseExternalStorage(raw),
    utilization: {
      cpu: numOf(cur.cpu),
      ram: numOf(cur.ram),
      storage: blendStorageUtilization(numOf(cur.ssd), numOf(cur.hdd), capacity),
      ssd: numOf(cur.ssd),
      hdd: numOf(cur.hdd),
    },
    failover: {
      nMinus1: numOf(overall.utilizationPercentageForNminus1),
      nMinus2: numOf(overall.utilizationPercentageForNminus2),
    },
    models,
    license,
    hardwareSupport: parseHardwareSupport(blockInfo),
    addOnLicenses: parseAddOnLicenses(asArr(ml.cblBudgetaryQuoteInfo)),
  };
}

const TIB_IN_GIB = 1024;

// DR replicas are "dependent" workloads Sizer adds to the target cluster
// (tagDisplayName "DR"), each naming the cluster its parent runs on.
function parseDr(sizing: Record<string, unknown>): SizerDr | null {
  const wr = isObj(sizing.workloadsRawData) ? sizing.workloadsRawData : {};
  const workloads = asArr(wr.workloads).filter(isObj);
  const byFlow = new Map<string, DrFlow>();
  for (const w of workloads) {
    if (w.isDependentWorkload !== true) continue;
    const source = strOf(w.parentClusterName);
    const target = strOf(w.clusterName);
    if (!source || !target || source === target) continue;
    const key = `${source}\u0000${target}`;
    const flow = byFlow.get(key) ?? { source, target, vms: 0, vCpus: 0, ramGiB: 0, storageTiB: 0 };
    const vms = numOf(w.numberOfVMs) ?? numOf(w.vmCount) ?? 1;
    const tibOf = (v: unknown) => (isObj(v) ? (numOf(v.value) ?? 0) : 0);
    flow.vms += vms;
    flow.vCpus += (numOf(w.vCpus) ?? 0) * vms;
    flow.ramGiB += tibOf(w.ram) * TIB_IN_GIB;
    flow.storageTiB += Math.max(tibOf(w.ssd), tibOf(w.hdd));
    byFlow.set(key, flow);
  }
  const localSnapshotWorkloads = workloads.filter((w) => w.isDependentWorkload !== true && w.localSnapshot === "Yes").length;
  if (!byFlow.size) return null;

  const stats = isObj(sizing.statsData) ? sizing.statsData : {};
  const oh = isObj(stats.disasterRecoveryOverhead) ? stats.disasterRecoveryOverhead : null;
  const abs = (v: unknown) => (isObj(v) ? Math.abs(numOf(v.value) ?? 0) : 0);
  return {
    flows: [...byFlow.values()].sort((a, b) => b.vms - a.vms),
    // Sizer reports the reservation as negative headroom.
    overhead: oh
      ? { cores: abs(isObj(oh.physicalCores) ? oh.physicalCores : oh.cores), ramGiB: abs(oh.ram) * TIB_IN_GIB, storageTiB: abs(oh.ssd) + abs(oh.hdd) }
      : null,
    localSnapshotWorkloads,
  };
}

function parseStorage(sizing: Record<string, unknown>): SizerStorage | null {
  const stats = isObj(sizing.statsData) ? sizing.statsData : null;
  if (!stats) return null;
  const tibOf = (k: string) => {
    const v = stats[k];
    if (!isObj(v)) return null;
    const ssd = isObj(v.ssd) ? numOf(v.ssd.value) : null;
    const hdd = isObj(v.hdd) ? numOf(v.hdd.value) : null;
    return ssd == null && hdd == null ? null : Math.abs((ssd ?? 0) + (hdd ?? 0));
  };
  const raw = tibOf("physicalRawCapacity") ?? tibOf("rawCapacity");
  if (raw == null) return null;
  const wr = isObj(sizing.workloadsRawData) ? sizing.workloadsRawData : {};
  const rfs = asArr(wr.workloads).filter(isObj).map((w) => numOf(w.containerRF)).filter((n): n is number => n === 2 || n === 3);
  const rf = rfs.filter((n) => n === 3).length > rfs.length / 2 ? 3 : 2;
  return {
    rawTiB: raw,
    usableTiB: tibOf(`extentStoreRF${rf}`),
    usableN1TiB: tibOf(`extentStoreRF${rf}WithNPlus1`),
    rf,
    workloadTiB: tibOf("workloadTotal"),
    drReplicaTiB: tibOf("disasterRecoveryOverhead"),
    snapshotTiB: tibOf("localSnapshot"),
    utilizationPct: (() => {
      const u = stats.utilizationPercentage;
      if (!isObj(u)) return null;
      const vals = [isObj(u.ssd) ? numOf(u.ssd.value) : null, isObj(u.hdd) ? numOf(u.hdd.value) : null].filter((n): n is number => n != null && n > 0);
      return vals.length ? Math.max(...vals) : null;
    })(),
  };
}

// Counted from the workload list rather than inferred from total.vmCount, which
// can include the DR replica copies and so read as twice the estate.
function parseWorkloadVms(sizing: Record<string, unknown>): { primary: number; replica: number } | null {
  const wr = isObj(sizing.workloadsRawData) ? sizing.workloadsRawData : {};
  const workloads = asArr(wr.workloads).filter(isObj);
  if (!workloads.length) return null;
  let primary = 0;
  let replica = 0;
  for (const w of workloads) {
    const n = numOf(w.numberOfVMs) ?? numOf(w.vmCount);
    if (n == null) return null;
    if (w.isDependentWorkload === true) replica += n;
    else primary += n;
  }
  return { primary, replica };
}

/** Parse a raw Nutanix Sizer JSON export into a curated ProposalScenario. */
export function parseSizerScenario(raw: unknown): ProposalScenario {
  if (!isObj(raw) || !Array.isArray(raw.clusters) || !isObj(raw.scenario)) {
    throw new Error(
      "This doesn't look like a Nutanix Sizer scenario export. Export the scenario JSON from sizer.nutanix.com (Scenario → Export → JSON) and upload that file.",
    );
  }
  const scenario = raw.scenario;
  const details = isObj(scenario.details) ? scenario.details : {};

  const clusters = (raw.clusters as unknown[]).map(parseCluster).filter((c): c is ProposalCluster => c !== null);
  if (!clusters.length) {
    throw new Error("The Sizer export was read, but it contains no clusters with hardware. Re-export after the scenario is sized.");
  }

  const totalCap = parseCapacity(scenario.capacitySummary);
  const totalNodes = clusters.reduce((s, c) => s + c.nodes, 0);
  const sizing = isObj(scenario.sizingDetails) ? scenario.sizingDetails : {};
  const wr = isObj(sizing.workloadsRawData) ? sizing.workloadsRawData : {};
  const wTotal = isObj(wr.total) ? wr.total : {};

  const created = numOf(details.createdDate);

  return {
    source: "nutanix_sizer",
    meta: {
      customer: strOf(details.sfdcAccountName) ?? strOf(details.envName) ?? "Customer",
      environmentName: strOf(details.envName) ?? "Sizing Scenario",
      opportunityName: strOf(details.opportunityName),
      se: strOf(details.owner) ?? strOf(details.login) ?? "Nutanix SE",
      seEmail: strOf(details.login),
      installCountry: strOf(details.installCountry),
      sizerVersion: strOf(details.sizerClientBuild),
      permalink: strOf(details.permalink),
      createdDate: created ? new Date(created).toISOString().slice(0, 10) : null,
    },
    totals: {
      clusters: clusters.length,
      nodes: totalNodes,
      cores: totalCap.cores,
      ramGiB: totalCap.ramGiB,
      ssdTiB: totalCap.ssdTiB,
      hddTiB: totalCap.hddTiB,
      vmCount: numOf(wTotal.vmCount),
      vCpus: numOf(wTotal.vCpus),
    },
    clusters,
    externalStorage: clusters.find((c) => c.externalStorage)?.externalStorage ?? null,
    dr: parseDr(sizing),
    storage: parseStorage(sizing),
    workloadVms: parseWorkloadVms(sizing),
  };
}
