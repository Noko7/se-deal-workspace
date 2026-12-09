// DR replication flows read from the Sizer export (dependent "DR" replica
// workloads), the SE-chosen replication type / RPO, and the licensing each
// replication type needs per nutanix.com/products/cloud-platform/software-options.

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import JSZip from "jszip";

import { parseSizerScenario } from "@/lib/sizer-import";
import { buildProposalDoc, drFlowKey, drFlowsOf, drLicensingIssues, multiSiteClusters, replicationRequirement, type ProposalDoc } from "@/lib/proposal-doc";
import { LICENSE_CATALOG, licenseUnit, newLicenseLine } from "@/lib/license-catalog";
import { exportProposalToPptx } from "@/lib/proposal-pptx";

const replica = (source: string, target: string, vCpus: number, ramTiB: number, ssdTiB: number) => ({
  isDependentWorkload: true,
  tagDisplayName: "DR",
  parentClusterName: source,
  clusterName: target,
  numberOfVMs: 1,
  vCpus,
  ram: { unit: "TiB", value: ramTiB },
  ssd: { unit: "TiB", value: ssdTiB },
  hdd: { unit: "TiB", value: ssdTiB },
});

function drExport() {
  const capacitySummary = { cores: { value: 64 }, ssd: { unit: "TiB", value: 40 }, hdd: { unit: "TiB", value: 0 }, ram: { unit: "GB", value: 1024 } };
  const cluster = (name: string) => ({
    name,
    capacitySummary,
    modelAndLicenseDetails: {
      blockBudgetaryQuoteInfo: [{ blockSKU: "NX-8170-G9", nodesInBlock: 1, count: 4, components: [] }],
      cblBudgetaryQuoteInfo: [{ components: [{ code: "SW-NCI-PRO-PR", qty: 64, description: "NCI Pro" }] }],
    },
  });
  return {
    scenario: {
      details: { sfdcAccountName: "DR Co", envName: "Prod" },
      capacitySummary,
      sizingDetails: {
        workloadsRawData: {
          workloads: [
            { name: "app", isDependentWorkload: false, localSnapshot: "Yes", clusterName: "Site A" },
            { name: "db", isDependentWorkload: false, localSnapshot: "No", clusterName: "Site B" },
            replica("Site A", "Site B", 4, 0.5, 2),
            replica("Site A", "Site B", 2, 0.25, 1),
            replica("Site B", "Site A", 8, 1, 3),
          ],
        },
        statsData: { disasterRecoveryOverhead: { cores: { value: -27 }, physicalCores: { value: -12 }, ram: { unit: "TiB", value: -1 }, ssd: { unit: "TiB", value: -9 }, hdd: { unit: "TiB", value: 0 } } },
      },
    },
    clusters: [cluster("Site A"), cluster("Site B")],
  };
}

test("DR replicas roll up into one flow per direction with Sizer's reserved overhead", () => {
  const dr = parseSizerScenario(drExport()).dr;
  assert.ok(dr);
  assert.deepEqual(
    dr.flows.map((f) => [f.source, f.target, f.vms, f.vCpus, f.ramGiB, f.storageTiB]),
    [
      ["Site A", "Site B", 2, 6, 768, 3],
      ["Site B", "Site A", 1, 8, 1024, 3],
    ],
  );
  assert.deepEqual(dr.overhead, { cores: 12, ramGiB: 1024, storageTiB: 9 });
  assert.equal(dr.localSnapshotWorkloads, 1);
});

test("an export with no DR replicas has no DR", () => {
  const raw = drExport();
  raw.scenario.sizingDetails.workloadsRawData.workloads = raw.scenario.sizingDetails.workloadsRawData.workloads.filter((w) => !w.isDependentWorkload);
  assert.equal(parseSizerScenario(raw).dr, null);
});

test("replication licensing follows the software options page", () => {
  const nci = (tier: string) => newLicenseLine("CloudInfrastructure", { tier });
  assert.equal(replicationRequirement(nci("Starter"), "async"), "Included in all NCI editions");
  assert.equal(replicationRequirement(nci("Pro"), "nearsync"), "NCI Ultimate, or NCI Pro + Advanced Replication add-on");
  assert.equal(replicationRequirement(newLicenseLine("EUC", { tier: "Pro" }), "sync"), "NCI-VDI Ultimate");
  assert.equal(replicationRequirement(newLicenseLine("EdgeInfrastructure", { tier: "Pro" }), "metro"), "NCI-Edge Ultimate");

  const doc = buildProposalDoc(parseSizerScenario(drExport()));
  const flows = drFlowsOf(doc);
  assert.deepEqual(drLicensingIssues(doc, flows), [], "async on NCI Pro needs nothing extra");
  doc.dr = { [drFlowKey(flows[0])]: { type: "nearsync", rpo: "5 minutes" } };
  assert.match(drLicensingIssues(doc, flows).join("\n"), /NearSync replication on NCI Pro requires the Advanced Replication add-on/);
  doc.licensing.lines[0].tier = "Ultimate";
  assert.deepEqual(drLicensingIssues(doc, flows), []);
  doc.licensing.lines[0].tier = "Starter";
  assert.match(drLicensingIssues(doc, flows).join("\n"), /requires NCI Ultimate, or NCI Pro \+ Advanced Replication add-on; this design quotes NCI Starter/);
});

test("a cluster replicating with two others is multi-site; a bidirectional pair is not", () => {
  assert.deepEqual(multiSiteClusters([{ source: "A", target: "B" }, { source: "B", target: "A" }] as never), []);
  assert.deepEqual(multiSiteClusters([{ source: "A", target: "C" }, { source: "B", target: "C" }] as never), ["C"]);
});

test("catalog tiers and units match the software options page", () => {
  assert.deepEqual(LICENSE_CATALOG.NUS.tiers, ["Starter", "Pro"]);
  assert.deepEqual(LICENSE_CATALOG.DataLens.tiers, ["Starter (On-Prem)", "Pro (On-Prem)", "Starter (SaaS)", "Pro (SaaS)"]);
  assert.deepEqual(LICENSE_CATALOG.EUC.tiers, ["Starter", "Pro", "Ultimate"]);
  assert.equal(LICENSE_CATALOG.EUC.unit, "users");
  assert.equal(licenseUnit("Database", "Physical cluster"), "cores");
  assert.equal(licenseUnit("Database", "vCPU add-on"), "vCPUs");
  assert.equal(licenseUnit("NAI", "GPU RAM"), "GPU RAM GB");
  assert.equal(newLicenseLine("Database").tier, "vCPU add-on");
  assert.deepEqual(LICENSE_CATALOG.AgentGateway.tiers, ["Starter"]);
  assert.ok(!("Prism" in LICENSE_CATALOG) && !("NC2" in LICENSE_CATALOG));
});

async function deckText(doc: ProposalDoc): Promise<string> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dr-deck-"));
  const cwd = process.cwd();
  process.chdir(dir);
  try {
    await exportProposalToPptx(doc, null, {}, {}, {});
  } finally {
    process.chdir(cwd);
  }
  const file = fs.readdirSync(dir).find((f) => f.endsWith(".pptx")) as string;
  const zip = await JSZip.loadAsync(fs.readFileSync(path.join(dir, file)));
  let text = "";
  for (const n of Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))) {
    text += [...(await zip.file(n)!.async("string")).matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join(" ") + "\n";
  }
  fs.rmSync(dir, { recursive: true, force: true });
  return text;
}

test("the deck carries a DR slide with each flow's replication and RPO", async () => {
  const doc = buildProposalDoc(parseSizerScenario(drExport()));
  const [ab] = drFlowsOf(doc);
  doc.dr = { [drFlowKey(ab)]: { type: "nearsync", rpo: "5 minutes" } };
  const text = await deckText(doc);
  assert.ok(text.includes("Disaster Recovery and Replication"));
  assert.ok(text.includes("NearSync replication") && text.includes("RPO 5 minutes"));
  assert.ok(text.includes("Async replication") && text.includes("RPO 1 hour"), "unset flows default to async at 1 hour");
  assert.ok(text.includes("Capacity Sizer reserved for DR replicas: 12 physical cores"));

  doc.hardwareOptions[0].layout = { differences: true, summary: true, clusters: true, dr: false, nodeSpecs: true, bom: true };
  assert.ok(!(await deckText(doc)).includes("Disaster Recovery and Replication"), "the layout can drop the slide");
});
