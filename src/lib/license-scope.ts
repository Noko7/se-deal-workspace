// Editing operations for per-cluster license scope, kept pure (lines in, lines
// out) so the Proposal Builder and the tests drive the same rules:
//
//   * every cluster carries exactly one base platform (NCI, NCI-VDI, NCI-Edge),
//     so moving a cluster onto one base line takes it off any other;
//   * a line covering every cluster is stored unscoped, the shape a design had
//     before per-cluster scope, so uniform designs are unchanged;
//   * a quantity still equal to its default (cores, or Sizer's Edge VMs, of the
//     clusters in scope) follows the scope as it changes; a hand-edited
//     quantity is left alone.

import {
  EDGE_UNSUPPORTED_ADDONS,
  isBasePlatform,
  LICENSE_CATALOG,
  licenseUnit,
  managerFor,
  newLicenseLine,
  VDI_UNSUPPORTED_ADDONS,
  type LicenseLine,
  type LicenseProductKey,
} from "@/lib/license-catalog";
import { clusterCores, defaultQtyFor, lineClusters } from "@/lib/proposal-doc";
import type { ProposalScenario } from "@/lib/sizer-import";

const clone = (lines: LicenseLine[]) => lines.map((l) => ({ ...l, ...(l.clusters ? { clusters: [...l.clusters] } : {}) }));

// Scenario order, and unscoped when the line covers every cluster.
function setScope(line: LicenseLine, scenario: ProposalScenario, names: string[]): void {
  const ordered = scenario.clusters.map((c) => c.name).filter((n) => names.includes(n));
  if (ordered.length >= scenario.clusters.length) delete line.clusters;
  else line.clusters = ordered;
}

// Change a line's scope, carrying a default quantity along with it.
function rescope(line: LicenseLine, scenario: ProposalScenario, names: string[]): void {
  const tracked = line.qty === defaultQtyFor(scenario, line.unit, lineClusters(line, scenario));
  setScope(line, scenario, names);
  if (tracked) line.qty = defaultQtyFor(scenario, line.unit, lineClusters(line, scenario));
}

/** Clusters covered by base lines of `product`. */
export function clustersOnBase(lines: LicenseLine[], scenario: ProposalScenario, product: LicenseProductKey): string[] {
  return [...new Set(lines.filter((l) => l.product === product).flatMap((l) => lineClusters(l, scenario)))];
}

/**
 * Toggle `cluster` on a line. On a base line, an unselected cluster moves onto
 * it (leaving its old base line, which is dropped if left empty); a selected
 * cluster splits off onto its own line of the same platform and tier, so no
 * cluster is ever left without a base. On an add-on, it is a plain toggle that
 * keeps at least one cluster.
 */
export function toggleLineCluster(lines: LicenseLine[], scenario: ProposalScenario, lineId: string, cluster: string): LicenseLine[] {
  const next = clone(lines);
  const line = next.find((l) => l.id === lineId);
  if (!line || !scenario.clusters.some((c) => c.name === cluster)) return lines;
  const covered = lineClusters(line, scenario);
  const has = covered.includes(cluster);

  if (!isBasePlatform(line.product)) {
    if (has && covered.length === 1) return lines;
    rescope(line, scenario, has ? covered.filter((n) => n !== cluster) : [...covered, cluster]);
    return next;
  }

  if (has) {
    if (covered.length === 1) return lines;
    rescope(line, scenario, covered.filter((n) => n !== cluster));
    const own = newLicenseLine(line.product, { tier: line.tier, clusters: [cluster] });
    own.qty = defaultQtyFor(scenario, own.unit, [cluster]);
    next.splice(next.indexOf(line) + 1, 0, own);
    return next;
  }

  // An empty scope would read as "every cluster", so a base line that gives
  // away its last cluster is dropped rather than rescoped.
  const emptied = new Set<LicenseLine>();
  for (const other of next) {
    if (other === line || !isBasePlatform(other.product)) continue;
    const theirs = lineClusters(other, scenario);
    if (!theirs.includes(cluster)) continue;
    const rest = theirs.filter((n) => n !== cluster);
    if (rest.length) rescope(other, scenario, rest);
    else emptied.add(other);
  }
  rescope(line, scenario, [...covered, cluster]);
  return next.filter((l) => !emptied.has(l));
}

/**
 * Replace a multi-cluster line with one line per cluster, same product and
 * tier, so each can take its own tier or quantity. A default quantity splits
 * into each cluster's default; a hand-set one is shared out by cores.
 */
export function splitLineByCluster(lines: LicenseLine[], scenario: ProposalScenario, lineId: string): LicenseLine[] {
  const line = lines.find((l) => l.id === lineId);
  if (!line) return lines;
  const names = lineClusters(line, scenario);
  if (names.length < 2) return lines;
  const tracked = line.qty === defaultQtyFor(scenario, line.unit, names);
  const total = clusterCores(scenario, names);
  let left = line.qty;
  const parts = names.map((n, i) => {
    const part = newLicenseLine(line.product, { tier: line.tier, clusters: [n] });
    if (tracked) part.qty = defaultQtyFor(scenario, part.unit, [n]);
    else if (i === names.length - 1) part.qty = left;
    else {
      part.qty = total > 0 ? Math.round((line.qty * clusterCores(scenario, [n])) / total) : 0;
      left -= part.qty;
    }
    return part;
  });
  const next = clone(lines);
  next.splice(lines.indexOf(line), 1, ...parts);
  return next;
}

/**
 * Switch a base line to another platform, keeping its clusters. Moving between
 * per-core, per-VM and per-user metering resets the quantity (concurrent users
 * are not in a Sizer export, so they start at 0). With a single base line, NCM
 * follows it: NCM-Edge on NCI-Edge, core-based NCM elsewhere.
 */
export function setLinePlatform(lines: LicenseLine[], scenario: ProposalScenario, lineId: string, product: LicenseProductKey): LicenseLine[] {
  const next = clone(lines);
  const line = next.find((l) => l.id === lineId);
  if (!line || !isBasePlatform(line.product) || line.product === product) return lines;
  const cat = LICENSE_CATALOG[product];
  const tier = cat.tiers.includes(line.tier) ? line.tier : cat.tiers.includes("Pro") ? "Pro" : cat.tiers[cat.tiers.length - 1];
  const unit = licenseUnit(product, tier);
  if (unit !== line.unit) line.qty = unit === "users" ? 0 : defaultQtyFor(scenario, unit, lineClusters(line, scenario));
  line.product = product;
  line.tier = tier;
  line.unit = unit;

  if (next.filter((l) => isBasePlatform(l.product)).length === 1) {
    const manager = managerFor(product);
    for (const l of next) {
      if ((l.product === "CloudManager" || l.product === "EdgeManager") && l.product !== manager) {
        const mcat = LICENSE_CATALOG[manager];
        l.product = manager;
        l.unit = mcat.unit;
        l.qty = line.qty;
        if (!mcat.tiers.includes(l.tier)) l.tier = mcat.tiers[1] ?? mcat.tiers[0];
      }
    }
  }
  return next;
}

/**
 * Remove a line. A base line goes only when another remains, and its clusters
 * pass to the base line licensing the most cores, so coverage stays whole.
 */
export function removeLicenseLine(lines: LicenseLine[], scenario: ProposalScenario, lineId: string): LicenseLine[] {
  const line = lines.find((l) => l.id === lineId);
  if (!line) return lines;
  if (!isBasePlatform(line.product)) return lines.filter((l) => l.id !== lineId);
  const others = lines.filter((l) => l.id !== lineId && isBasePlatform(l.product));
  if (!others.length) return lines;
  const heir = others.reduce((a, b) => (clusterCores(scenario, lineClusters(b, scenario)) > clusterCores(scenario, lineClusters(a, scenario)) ? b : a));
  const next = clone(lines.filter((l) => l.id !== lineId));
  const target = next.find((l) => l.id === heir.id)!;
  rescope(target, scenario, [...new Set([...lineClusters(target, scenario), ...lineClusters(line, scenario)])]);
  return next;
}

/**
 * Add an add-on, scoped to the clusters that can run it: NCM-Edge on NCI-Edge
 * clusters, core-based NCM on the rest, Cloud Native and Database Service only
 * off NCI-Edge and NCI-VDI. NCM starts at the cores it covers (NCM-Edge at the
 * NCI-Edge VMs); other add-ons are sized by hand.
 */
export function addAddonLine(lines: LicenseLine[], scenario: ProposalScenario, product: LicenseProductKey): LicenseLine[] {
  const all = scenario.clusters.map((c) => c.name);
  const edge = clustersOnBase(lines, scenario, "EdgeInfrastructure");
  const vdi = clustersOnBase(lines, scenario, "EUC");
  let scope = all;
  if (product === "EdgeManager") scope = edge;
  else if (product === "CloudManager") scope = all.filter((n) => !edge.includes(n));
  else if (EDGE_UNSUPPORTED_ADDONS.includes(product) || VDI_UNSUPPORTED_ADDONS.includes(product)) scope = all.filter((n) => !edge.includes(n) && !vdi.includes(n));
  if (!scope.length) scope = all;

  const line = newLicenseLine(product);
  setScope(line, scenario, scope);
  if (product === "EdgeManager") {
    line.qty = lines.filter((l) => l.product === "EdgeInfrastructure").reduce((s, l) => s + l.qty, 0);
  } else if (product === "CloudManager") {
    // A single unscoped base keeps the old behavior: NCM matches its quantity.
    const bases = lines.filter((l) => isBasePlatform(l.product));
    line.qty = bases.length === 1 && !bases[0].clusters?.length && scope.length === all.length ? bases[0].qty : defaultQtyFor(scenario, "cores", scope);
  }
  return [...clone(lines), line];
}

/** NCM variants the add-on chips should offer for the base platforms in use. */
export function managerChoices(lines: LicenseLine[]): LicenseProductKey[] {
  const bases = lines.filter((l) => isBasePlatform(l.product));
  if (!bases.length) return ["CloudManager"];
  return [...new Set(bases.map((b) => managerFor(b.product)))];
}
