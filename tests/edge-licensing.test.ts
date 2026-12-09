// NCI-Edge / NCM-Edge licensing, checked against the published rules
// (nutanix.com/library/datasheets/nci-edge and .../ncm-edge): per-VM metering,
// max 5 nodes and 25 powered-on VMs per cluster, NCM-Edge only with NCI-Edge
// at the same quantity, no Database Service add-on, 6-60 month terms.

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import JSZip from "jszip";

import { parseSizerScenario } from "@/lib/sizer-import";
import { addHardwareOption, buildProposalDoc, edgeLicensingIssues, setRecommendedOption, type ProposalDoc } from "@/lib/proposal-doc";
import { licenseSkuCode, newLicenseLine } from "@/lib/license-catalog";
import { allLicensingPages, licensingPagesFor } from "@/lib/product-editions";
import { exportProposalToPptx } from "@/lib/proposal-pptx";
import { buildSampleScenario } from "@/lib/proposal-sample";

function edgeExport({ nodes = 3, vms = 20, ncm = true } = {}) {
  const capacitySummary = { cores: { value: 16 * nodes }, ssd: { unit: "TiB", value: 10 }, hdd: { unit: "TiB", value: 0 }, ram: { unit: "GB", value: 256 * nodes } };
  const components = [{ code: "NX-1175S-G9", featureName: null, description: "NX-1175S-G9", qtyPerNode: 1, totalQtyAcrossBlocks: nodes }];
  const sw = (code: string) => ({
    components: [
      { code, qty: vms, description: `${code} (Subscription for 1 VM)` },
      { code: "Term-Months", qty: 36, description: "Term-Months (Term in months)" },
    ],
  });
  return {
    scenario: { details: { sfdcAccountName: "Edge Co", envName: "Stores" }, capacitySummary },
    clusters: [
      {
        name: "Store-01",
        capacitySummary,
        modelAndLicenseDetails: {
          blockBudgetaryQuoteInfo: [{ blockSKU: "NX-1175S-G9", nodesInBlock: 1, count: nodes, components }],
          cblBudgetaryQuoteInfo: [sw("SW-NCI-E-PRO-PR"), ...(ncm ? [sw("SW-NCM-E-STR-PR")] : [])],
        },
      },
    ],
  };
}

test("Sizer NCI-Edge and NCM-Edge SKUs are read as per-VM, not as cores", () => {
  const c = parseSizerScenario(edgeExport()).clusters[0];
  assert.equal(c.license?.edge, true);
  assert.equal(c.license?.edition, "Pro");
  assert.equal(c.license?.vms, 20);
  assert.equal(c.license?.cores, null);
  assert.deepEqual(c.addOnLicenses, [{ product: "NCM-E", edition: "Starter", qty: 20 }]);
});

test("an Edge-quoted scenario builds on the NCI-Edge base with NCM-Edge at the same quantity", () => {
  const doc = buildProposalDoc(parseSizerScenario(edgeExport()));
  const [base, ncm] = doc.licensing.lines;
  assert.deepEqual([base.product, base.tier, base.qty, base.unit], ["EdgeInfrastructure", "Pro", 20, "VMs"]);
  assert.deepEqual([ncm.product, ncm.tier, ncm.qty, ncm.unit], ["EdgeManager", "Starter", 20, "VMs"]);
  assert.deepEqual(edgeLicensingIssues(doc), []);
});

test("SKU codes follow the published SW-NCI-E / SW-NCM-E format; core SKUs are unchanged", () => {
  assert.equal(licenseSkuCode("EdgeInfrastructure", "Starter"), "SW-NCI-E-STR");
  assert.equal(licenseSkuCode("EdgeInfrastructure", "Ultimate"), "SW-NCI-E-ULT");
  assert.equal(licenseSkuCode("EdgeManager", "Pro"), "SW-NCM-E-PRO");
  assert.equal(licenseSkuCode("CloudInfrastructure", "Pro"), "SW-NCI-PRO");
});

test("published Edge limits are flagged", () => {
  const doc = buildProposalDoc(parseSizerScenario(edgeExport({ nodes: 6, vms: 30 })));
  doc.licensing.lines.find((l) => l.product === "EdgeManager")!.qty = 12;
  doc.licensing.lines.push(newLicenseLine("Database", { qty: 8 }));
  doc.licensing.termYears = 6;
  const issues = edgeLicensingIssues(doc).join("\n");
  assert.match(issues, /6 nodes\. An NCI-Edge cluster may not exceed 5 nodes/);
  assert.match(issues, /30 VMs are licensed across 1 cluster, above the 25/);
  assert.match(issues, /NCM-Edge quantity \(12\) should match the NCI-Edge quantity \(30\)/);
  assert.match(issues, /NDB is not available with NCI-Edge/);
  assert.match(issues, /6 to 60 months/);
});

test("NCM-Edge without an NCI-Edge base is flagged; core designs raise nothing", () => {
  const doc = buildProposalDoc(buildSampleScenario("SE"));
  assert.deepEqual(edgeLicensingIssues(doc), []);
  doc.licensing.lines.push(newLicenseLine("EdgeManager", { qty: 10 }));
  assert.match(edgeLicensingIssues(doc).join("\n"), /only to be used with NCI-Edge/);
});

test("changing the recommended option never writes a core count into a per-VM line", () => {
  let doc = buildProposalDoc(parseSizerScenario(edgeExport({ vms: 20 })));
  doc = addHardwareOption(doc, parseSizerScenario(edgeExport({ nodes: 4, vms: 24 })), "b.json");
  doc = setRecommendedOption(doc, doc.hardwareOptions[1].id);
  const base = doc.licensing.lines[0];
  assert.equal(base.unit, "VMs");
  assert.equal(base.qty, 24, "the VM quantity follows the newly recommended build");
  assert.equal(doc.licensing.lines[1].qty, 24, "NCM-Edge follows NCI-Edge");
});

test("Edge products get no licensing pages", () => {
  assert.deepEqual(licensingPagesFor([{ product: "EdgeInfrastructure", tier: "Pro" }, { product: "EdgeManager", tier: "Pro" }]), []);
  assert.ok(allLicensingPages().every((p) => !String(p.product).startsWith("Edge")));
});

async function deckText(doc: ProposalDoc): Promise<string> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "edge-deck-"));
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

test("an Edge deck quotes Edge SKUs on the BOM and scope table without adding a licensing slide", async () => {
  const doc = buildProposalDoc(parseSizerScenario(edgeExport()));
  doc.options.includeAllLicensingPages = true;
  const text = await deckText(doc);
  assert.ok(text.includes("SW-NCI-E-PRO"), "NCI-Edge on the BOM");
  assert.ok(text.includes("SW-NCM-E-STR"), "NCM-Edge on the BOM");
  assert.ok(text.includes("Cloud Infrastructure Edge (per VM)"), "NCI-Edge in the software scope table");
  assert.ok(text.includes("NCI-Edge Pro"), "cluster slide names the Sizer-quoted Edge license");
  assert.ok(!/LICENSING · NC[IM]-EDGE/i.test(text), "no Edge licensing page");
  assert.ok(!text.includes("Edge Editions"), "no Edge editions ladder");
});
