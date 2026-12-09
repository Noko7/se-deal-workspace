// Per-cluster license scope: a design whose clusters carry different base
// platforms (two core-licensed NCI Ultimate clusters and a one-node witness on
// NCI-Edge at 1 VM) must keep each cluster on its own platform, check Edge
// rules only where Edge applies, and let the SE move clusters between lines.
// The fixture mirrors the shape of a real Sizer export with anonymised names.

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import JSZip from "jszip";

import { parseSizerScenario } from "@/lib/sizer-import";
import {
  basePlatformLabel,
  buildProposalDoc,
  drLicensingIssues,
  edgeLicensingIssues,
  licenseCoverageIssues,
  lineClusters,
  lineScopeLabel,
  type ProposalDoc,
} from "@/lib/proposal-doc";
import { addAddonLine, managerChoices, removeLicenseLine, setLinePlatform, splitLineByCluster, toggleLineCluster } from "@/lib/license-scope";
import { exportProposalToPptx } from "@/lib/proposal-pptx";

const PROD = "Prod (Site A)";
const DR = "DR (Site B)";
const WITNESS = "Witness";

function cluster(name: string, sku: string, nodes: number, coresPerNode: number, licenses: [string, number][]) {
  const capacitySummary = {
    cores: { value: nodes * coresPerNode },
    ssd: { unit: "TiB", value: nodes * 7 },
    hdd: { unit: "TiB", value: 0 },
    ram: { unit: "GB", value: nodes * 1024 },
  };
  return {
    name,
    capacitySummary,
    modelAndLicenseDetails: {
      blockBudgetaryQuoteInfo: [{ blockSKU: sku, nodesInBlock: 1, count: nodes, components: [] }],
      cblBudgetaryQuoteInfo: licenses.map(([code, qty]) => ({
        components: [
          { code, qty, description: code },
          { code: "Term-Months", qty: 60, description: "Term-Months (Term in months)" },
        ],
      })),
    },
  };
}

function witnessExport({ ncmOnDr = false } = {}) {
  const clusters = [
    cluster(PROD, "NX-8170-G10", 5, 32, [["SW-NCM-PRO-PR", 160], ["SW-NCI-ULT-PR", 160]]),
    cluster(DR, "NX-8170-G10", 5, 32, [["SW-NCI-ULT-PR", 160], ...(ncmOnDr ? ([["SW-NCM-PRO-PR", 160]] as [string, number][]) : [])]),
    cluster(WITNESS, "NX-1175S-G10", 1, 16, [["SW-NCI-E-STR-PR", 1]]),
  ];
  return {
    scenario: {
      details: { sfdcAccountName: "Fixture District", envName: "DR with witness" },
      capacitySummary: { cores: { value: 336 }, ssd: { unit: "TiB", value: 77 }, hdd: { unit: "TiB", value: 0 }, ram: { unit: "GB", value: 11264 } },
      sizingDetails: {
        workloadsRawData: {
          total: { vmCount: 279 },
          workloads: [
            { name: "app", numberOfVMs: 1, clusterName: PROD },
            { name: "app-dr", numberOfVMs: 1, isDependentWorkload: true, clusterName: DR, parentClusterName: PROD },
            { name: "witness", numberOfVMs: 1, clusterName: WITNESS },
          ],
        },
      },
    },
    clusters,
  };
}

const docOf = (opts = {}) => buildProposalDoc(parseSizerScenario(witnessExport(opts)), "witness.json");
const summary = (doc: ProposalDoc) =>
  doc.licensing.lines.map((l) => [l.product, l.tier, l.qty, lineScopeLabel(l, doc.scenario) ?? "all"]);

test("each cluster keeps the base platform Sizer quoted for it", () => {
  const doc = docOf();
  assert.deepEqual(summary(doc), [
    ["CloudInfrastructure", "Ultimate", 320, `${PROD}, ${DR}`],
    ["EdgeInfrastructure", "Starter", 1, WITNESS],
    ["CloudManager", "Pro", 160, PROD],
  ]);
  assert.equal(doc.meta.edition, "Ultimate");
  assert.equal(basePlatformLabel(doc), "NCI Ultimate + NCI-Edge Starter");
});

test("a witness on NCI-Edge does not put the production clusters under Edge rules", () => {
  const doc = docOf({ ncmOnDr: true });
  assert.deepEqual(edgeLicensingIssues(doc), []);
  assert.deepEqual(licenseCoverageIssues(doc), []);
  // Sync replication is licensed on the replicating clusters (NCI Ultimate),
  // not on the Edge Starter witness.
  doc.drReplication = "sync";
  assert.deepEqual(drLicensingIssues(doc, [{ source: PROD, target: DR, vms: 1, vCpus: 4, ramGiB: 16, storageTiB: 1 }]), []);
});

test("NCM on one core cluster but not the other is called out", () => {
  const issues = licenseCoverageIssues(docOf());
  assert.deepEqual(issues, [`NCM covers ${PROD} but not ${DR}. Add it to the NCM line if NCM should run everywhere.`]);
});

test("adding a cluster to NCM carries the core count with it", () => {
  const doc = docOf();
  const ncm = doc.licensing.lines.find((l) => l.product === "CloudManager")!;
  doc.licensing.lines = toggleLineCluster(doc.licensing.lines, doc.scenario, ncm.id, DR);
  assert.deepEqual(summary(doc).at(-1), ["CloudManager", "Pro", 320, `${PROD}, ${DR}`]);
  assert.deepEqual(licenseCoverageIssues(doc), []);
});

test("a hand-set quantity is left alone when the scope changes", () => {
  const doc = docOf();
  const ncm = doc.licensing.lines.find((l) => l.product === "CloudManager")!;
  ncm.qty = 200;
  doc.licensing.lines = toggleLineCluster(doc.licensing.lines, doc.scenario, ncm.id, DR);
  assert.equal(doc.licensing.lines.find((l) => l.product === "CloudManager")!.qty, 200);
  assert.match(licenseCoverageIssues(doc).join("\n"), /NCM Pro licenses 200 cores; Prod \(Site A\), DR \(Site B\) have 320/);
});

test("moving the witness onto NCI drops the empty Edge line and every cluster stays covered", () => {
  const doc = docOf();
  const nci = doc.licensing.lines.find((l) => l.product === "CloudInfrastructure")!;
  doc.licensing.lines = toggleLineCluster(doc.licensing.lines, doc.scenario, nci.id, WITNESS);
  assert.deepEqual(summary(doc).slice(0, 1), [["CloudInfrastructure", "Ultimate", 336, "all"]]);
  assert.ok(!doc.licensing.lines.some((l) => l.product === "EdgeInfrastructure"));
  assert.ok(!licenseCoverageIssues(doc).some((i) => /base platform/.test(i)));
});

test("tapping a selected cluster on a base line licenses it on its own line, at its own tier", () => {
  const doc = docOf();
  const nci = doc.licensing.lines.find((l) => l.product === "CloudInfrastructure")!;
  doc.licensing.lines = toggleLineCluster(doc.licensing.lines, doc.scenario, nci.id, DR);
  const own = doc.licensing.lines.find((l) => l.product === "CloudInfrastructure" && lineScopeLabel(l, doc.scenario) === DR)!;
  own.tier = "Pro";
  assert.deepEqual(summary(doc).slice(0, 2), [
    ["CloudInfrastructure", "Ultimate", 160, PROD],
    ["CloudInfrastructure", "Pro", 160, DR],
  ]);
  assert.ok(!licenseCoverageIssues(doc).some((i) => /base platform/.test(i)));
});

test("split by cluster gives each cluster a line; a hand-set quantity is shared by cores", () => {
  const doc = docOf();
  const nci = doc.licensing.lines.find((l) => l.product === "CloudInfrastructure")!;
  nci.qty = 300;
  const lines = splitLineByCluster(doc.licensing.lines, doc.scenario, nci.id);
  assert.deepEqual(
    lines.filter((l) => l.product === "CloudInfrastructure").map((l) => [l.qty, lineClusters(l, doc.scenario).join()]),
    [[150, PROD], [150, DR]],
  );
});

test("a base line can be switched to another platform per cluster, and removed back into the main one", () => {
  const doc = docOf();
  const edge = doc.licensing.lines.find((l) => l.product === "EdgeInfrastructure")!;
  let lines = setLinePlatform(doc.licensing.lines, doc.scenario, edge.id, "CloudInfrastructure");
  const switched = lines.find((l) => l.id === edge.id)!;
  // Per-VM to per-core metering: the witness's 16 cores.
  assert.deepEqual([switched.product, switched.tier, switched.qty, switched.unit], ["CloudInfrastructure", "Starter", 16, "cores"]);
  // NCM is not swapped when other base lines exist.
  assert.equal(lines.find((l) => l.product === "CloudManager")?.product, "CloudManager");
  lines = removeLicenseLine(lines, doc.scenario, edge.id);
  const main = lines.find((l) => l.product === "CloudInfrastructure")!;
  assert.deepEqual([main.qty, lineClusters(main, doc.scenario).length], [336, 3]);
  // The last base line cannot be removed.
  assert.equal(removeLicenseLine(lines, doc.scenario, main.id), lines);
});

test("new add-ons are scoped to the clusters that can run them", () => {
  const doc = docOf();
  doc.licensing.lines = doc.licensing.lines.filter((l) => l.product !== "CloudManager");
  assert.deepEqual(managerChoices(doc.licensing.lines), ["CloudManager", "EdgeManager"]);
  const withNcm = addAddonLine(doc.licensing.lines, doc.scenario, "CloudManager").at(-1)!;
  assert.deepEqual([withNcm.qty, lineScopeLabel(withNcm, doc.scenario)], [320, `${PROD}, ${DR}`]);
  const withNcmEdge = addAddonLine(doc.licensing.lines, doc.scenario, "EdgeManager").at(-1)!;
  assert.deepEqual([withNcmEdge.qty, lineScopeLabel(withNcmEdge, doc.scenario)], [1, WITNESS]);
  const withNdb = addAddonLine(doc.licensing.lines, doc.scenario, "Database").at(-1)!;
  assert.equal(lineScopeLabel(withNdb, doc.scenario), `${PROD}, ${DR}`);
});

test("core-based NCM on the witness is flagged, NCM-Edge there is not", () => {
  const doc = docOf();
  const ncm = doc.licensing.lines.find((l) => l.product === "CloudManager")!;
  doc.licensing.lines = toggleLineCluster(doc.licensing.lines, doc.scenario, ncm.id, WITNESS);
  assert.match(edgeLicensingIssues(doc).join("\n"), /core-based NCM covers Witness\. Scope NCM to the other clusters/);
});

test("the deck names the clusters a scoped line licenses, in the software table and the BOM", async () => {
  const doc = docOf();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cluster-licensing-"));
  const cwd = process.cwd();
  process.chdir(dir);
  try {
    await exportProposalToPptx(doc, null, {}, {}, {});
  } finally {
    process.chdir(cwd);
  }
  const file = fs.readdirSync(dir).find((f) => f.endsWith(".pptx"))!;
  const zip = await JSZip.loadAsync(fs.readFileSync(path.join(dir, file)));
  const text = (await Promise.all(Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).map((n) => zip.file(n)!.async("string"))))
    .join("\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
  assert.match(text, /NCI-Edge\s+Witness/);
  assert.match(text, /subscription, 5-year term \(VMs\), for Witness/);
  assert.match(text, /NCI Ultimate \+ NCI-Edge Starter/);
});
