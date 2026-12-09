// Multi-option coherence: every option carries its own software scope and terms
// (read from its own Sizer export), the executive summary names each option and
// today's estate, options can be renamed, and each option section opens on its
// name set large.

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import JSZip from "jszip";

import { parseSizerScenario } from "@/lib/sizer-import";
import {
  addHardwareOption,
  buildProposalDoc,
  composeExecutiveSummary,
  licensingOf,
  scenarioTerms,
  setRecommendedOption,
  type CurrentEnvironment,
  type ProposalDoc,
} from "@/lib/proposal-doc";
import { exportProposalToPptx } from "@/lib/proposal-pptx";

function sizerExport({ name = "Prod", edition = "ULT", termMonths = 60, supportMonths = 36, nodes = 4 } = {}) {
  const capacitySummary = { cores: { value: 32 * nodes }, ssd: { unit: "TiB", value: 50 }, hdd: { unit: "TiB", value: 0 }, ram: { unit: "GB", value: 512 * nodes } };
  return {
    scenario: { details: { sfdcAccountName: "Harbor Point Utilities", envName: name }, capacitySummary },
    clusters: [
      {
        name,
        capacitySummary,
        modelAndLicenseDetails: {
          blockBudgetaryQuoteInfo: [
            {
              blockSKU: "NX-8170-G10",
              nodesInBlock: 1,
              count: nodes,
              components: [
                { code: "S-HW-PRD", featureName: "Support", description: "S-HW-PRD 24/7 Production Level HW Support", qtyPerNode: 1, totalQtyAcrossBlocks: nodes },
                { code: "Support-Term", featureName: "Support", description: "Support-Term Support Term in Months", qtyPerNode: supportMonths, totalQtyAcrossBlocks: supportMonths },
              ],
            },
          ],
          cblBudgetaryQuoteInfo: [
            {
              components: [
                { code: `SW-NCI-${edition}-PR`, qty: 32 * nodes, description: `SW-NCI-${edition}-PR (Subscription, Production Software Support Service)` },
                { code: "Term-Months", qty: termMonths, description: "Term-Months (Term in months)" },
              ],
            },
          ],
        },
      },
    ],
  };
}

const environment = {
  source: "rvtools",
  sourceFile: "rvtools.xlsx",
  parsed: {
    hosts: 10,
    clusters: 2,
    totalVms: 232,
    totalCpuCores: 220,
    totalMemoryGiB: 3328,
    consumedStorageTiB: 80,
    aggStorageConsumedTiB: 80,
    guestOs: [{ name: "Windows Server 2019", count: 120 }, { name: "Red Hat Enterprise Linux 8", count: 60 }],
    clusterDetails: [{ hardwareModels: [{ vendor: "HPE", model: "ProLiant DL360 Gen9", hostCount: 10 }] }],
  },
} as unknown as CurrentEnvironment;

test("software term, support term and level come from the Sizer export", () => {
  assert.deepEqual(scenarioTerms(parseSizerScenario(sizerExport())), { termYears: 5, supportTerm: "3 Years, Production Support" });
  const doc = buildProposalDoc(parseSizerScenario(sizerExport()));
  assert.equal(doc.licensing.termYears, 5);
  assert.equal(doc.meta.supportTerm, "3 Years, Production Support");
});

test("each option keeps its own edition, quantity and term across a change of recommendation", () => {
  let doc = buildProposalDoc(parseSizerScenario(sizerExport({ edition: "ULT", termMonths: 60, nodes: 4 })));
  doc = addHardwareOption(doc, parseSizerScenario(sizerExport({ name: "Lean", edition: "PRO", termMonths: 36, nodes: 3 })), "b.json");
  const [a, b] = doc.hardwareOptions;
  assert.deepEqual([licensingOf(doc, b).lines[0].tier, licensingOf(doc, b).lines[0].qty, licensingOf(doc, b).termYears], ["Pro", 96, 3]);

  doc.licensing.lines[0].qty = 130; // an SE edit on Option A
  doc = setRecommendedOption(doc, b.id);
  assert.deepEqual([doc.licensing.lines[0].tier, doc.licensing.termYears], ["Pro", 3], "B's scope moves into the doc");
  const aNow = doc.hardwareOptions.find((o) => o.id === a.id)!;
  assert.equal(licensingOf(doc, aNow).lines[0].qty, 130, "A keeps the SE's edit");
});

test("the executive summary names every option and today's estate", () => {
  let doc = buildProposalDoc(parseSizerScenario(sizerExport()));
  doc = addHardwareOption(doc, parseSizerScenario(sizerExport({ name: "Lean", edition: "PRO", termMonths: 36, nodes: 3 })), "b.json");
  doc.hardwareOptions[1].customLabel = "Lean build";
  doc.environment = environment;
  const text = composeExecutiveSummary(doc);
  assert.match(text, /^Today 232 VMs run on 10 hosts \(HPE ProLiant DL360 Gen9\) across 2 clusters on VMware vSphere/);
  assert.match(text, /Guest OS mix led by Windows Server 2019 and Red Hat Enterprise Linux 8/);
  assert.match(text, /Option A \(recommended\), .*: 4 nodes, 128 cores.*NCI Ultimate, 5-year term/);
  assert.match(text, /Lean build, .*: 3 nodes, 96 cores.*NCI Pro, 3-year term/);
});

async function deckTexts(doc: ProposalDoc): Promise<string[]> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "coherence-"));
  const cwd = process.cwd();
  process.chdir(dir);
  try {
    await exportProposalToPptx(doc, null, {}, {}, {});
  } finally {
    process.chdir(cwd);
  }
  const zip = await JSZip.loadAsync(fs.readFileSync(path.join(dir, fs.readdirSync(dir)[0])));
  fs.rmSync(dir, { recursive: true, force: true });
  const names = Object.keys(zip.files)
    .filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    .sort((x, y) => Number(x.match(/\d+/)![0]) - Number(y.match(/\d+/)![0]));
  return Promise.all(names.map(async (n) => [...(await zip.file(n)!.async("string")).matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join(" ")));
}

test("renamed options lead their divider, and differing licensing gets a scope slide per option", async () => {
  let doc = buildProposalDoc(parseSizerScenario(sizerExport()));
  doc = addHardwareOption(doc, parseSizerScenario(sizerExport({ name: "Lean", edition: "PRO", termMonths: 36, nodes: 3 })), "b.json");
  doc.hardwareOptions[1].customLabel = "Lean build";
  const slides = await deckTexts(doc);
  assert.ok(slides.some((t) => t.startsWith("ALTERNATIVE Lean build")), "the rename is the divider headline");
  assert.ok(slides.some((t) => t.startsWith("RECOMMENDED Option A")));
  const scopes = slides.filter((t) => t.includes("Included Software"));
  assert.equal(scopes.length, 2);
  assert.ok(scopes.some((t) => t.includes("LEAN BUILD · SOFTWARE") && t.includes("NCI Pro · 3-year term")));
  const summary = slides.find((t) => t.includes("Executive Summary"))!;
  assert.ok(summary.includes("Lean build") && summary.includes("3-year subscription"), "summary slide lists each option's terms");
});
