// Multi-file option uploads: each file is a raw Sizer export or an option
// bundle carrying its own name, summary, differences and deck layout.

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import JSZip from "jszip";

import { parseOptionFile } from "@/lib/proposal-option-bundle";
import {
  addHardwareOption,
  applyOptionManifests,
  buildProposalDoc,
  optionComparison,
  optionDifferences,
  recommendedOption,
  type ProposalDoc,
} from "@/lib/proposal-doc";
import { buildSampleAlternateScenario, buildSampleScenario } from "@/lib/proposal-sample";
import { exportProposalToPptx } from "@/lib/proposal-pptx";

function rawExport(nodes = 3) {
  const capacitySummary = { cores: { value: 16 * nodes }, ssd: { unit: "TiB", value: 34.9 }, hdd: { unit: "TiB", value: 0 }, ram: { unit: "GB", value: 384 * nodes } };
  const components = [
    { code: "NX-3170-G9", featureName: null, description: "NX-3170-G9", qtyPerNode: 1, totalQtyAcrossBlocks: nodes },
    { code: "C-MEM-96GB", featureName: "RAM", description: "96GB RDIMM", qtyPerNode: 4, totalQtyAcrossBlocks: nodes * 4 },
  ];
  return {
    scenario: { details: { sfdcAccountName: "Fixture Co", envName: "Fixture" }, capacitySummary },
    clusters: [
      {
        name: "Cluster-1",
        capacitySummary,
        modelAndLicenseDetails: { blockBudgetaryQuoteInfo: [{ blockSKU: "NX-3170-G9", nodesInBlock: 1, count: nodes, components }], cblBudgetaryQuoteInfo: [] },
      },
    ],
  };
}

test("a raw Sizer export parses with no option details", () => {
  const parsed = parseOptionFile(rawExport());
  assert.equal(parsed.manifest, null);
  assert.equal(parsed.scenario.totals.nodes, 3);
});

test("an option bundle carries its name, differences and layout", () => {
  const parsed = parseOptionFile({
    option: { name: "Dense build", vendor: "Dell", recommended: true, summary: "Smaller footprint.", differences: [" Half the rack units ", ""], layout: ["summary", "bom"] },
    sizer: rawExport(),
  });
  assert.equal(parsed.manifest?.name, "Dense build");
  assert.equal(parsed.manifest?.vendor, "Dell");
  assert.deepEqual(parsed.manifest?.differences, ["Half the rack units"]);
  assert.deepEqual(parsed.manifest?.layout, { differences: false, summary: true, clusters: false, dr: false, nodeSpecs: false, bom: true });
});

test("bad bundles are rejected with a specific message", () => {
  assert.throws(() => parseOptionFile({ option: { name: "x" } }), /no "sizer" field/);
  assert.throws(() => parseOptionFile({ option: { vendor: "Acme" }, sizer: rawExport() }), /option\.vendor/);
  assert.throws(() => parseOptionFile({ option: { layout: ["racks"] }, sizer: rawExport() }), /Unknown "option.layout" section: racks/);
  assert.throws(() => parseOptionFile({ option: { differences: "faster" }, sizer: rawExport() }), /option\.differences/);
});

function twoOptions(): ProposalDoc {
  let doc = buildProposalDoc(buildSampleScenario("Imogen Hartwell"), "a.json");
  doc = addHardwareOption(doc, buildSampleAlternateScenario("Imogen Hartwell"), "b.json");
  return doc;
}

test("the first bundle claiming recommended wins and drives the doc", () => {
  let doc = twoOptions();
  const [a, b] = doc.hardwareOptions;
  doc = applyOptionManifests(doc, [
    { id: a.id, manifest: { name: "Primary" } },
    { id: b.id, manifest: { name: "Consolidated", recommended: true, layout: { clusters: false } } },
  ]);
  assert.equal(recommendedOption(doc)?.id, b.id);
  assert.equal(doc.scenario, doc.hardwareOptions[1].scenario);
  assert.equal(doc.hardwareOptions[1].layout?.clusters, false);
  assert.equal(doc.hardwareOptions[1].layout?.bom, true);
});

test("differences are computed against the recommended option only", () => {
  const doc = twoOptions();
  const [a, b] = doc.hardwareOptions;
  assert.deepEqual(optionDifferences(doc, a), []);
  const diffs = optionDifferences(doc, b);
  assert.ok(diffs.length > 0, "the alternate build should differ from the recommended one");
  assert.ok(diffs.every((d) => d.includes("Option A")), "every difference names its baseline");
  assert.ok(optionComparison(doc).some((m) => m.differs));
  assert.equal(optionComparison(doc).find((m) => m.label === "Platform")?.differs, true);
});

async function deckTexts(doc: ProposalDoc): Promise<string[][]> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "option-bundle-"));
  const cwd = process.cwd();
  process.chdir(dir);
  try {
    await exportProposalToPptx(doc, null, {}, {}, {});
  } finally {
    process.chdir(cwd);
  }
  const file = fs.readdirSync(dir).find((f) => f.endsWith(".pptx")) as string;
  const zip = await JSZip.loadAsync(fs.readFileSync(path.join(dir, file)));
  const names = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((x, y) => Number(x.match(/\d+/)![0]) - Number(y.match(/\d+/)![0]));
  const slides: string[][] = [];
  for (const n of names) {
    const xml = await zip.file(n)!.async("string");
    slides.push([...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]));
  }
  fs.rmSync(dir, { recursive: true, force: true });
  return slides;
}

test("each option's section follows its own layout and states its differences", async () => {
  let doc = twoOptions();
  const [a, b] = doc.hardwareOptions;
  doc = applyOptionManifests(doc, [
    { id: a.id, manifest: { summary: "The balanced build." } },
    { id: b.id, manifest: { differences: ["Fewer racks to power"], layout: { clusters: false, nodeSpecs: false } } },
  ]);
  const slides = await deckTexts(doc);
  const startA = slides.findIndex((t) => t.includes("RECOMMENDED") && t.includes("Option A"));
  const startB = slides.findIndex((t) => t.includes("ALTERNATIVE") && t.includes("Option B"));
  const end = slides.findIndex((t) => t.includes("Software and licensing"));
  assert.ok(startA > 0 && startB > startA && end > startB, "option sections out of order");
  const sectionA = slides.slice(startA + 1, startB).map((t) => t.join(" "));
  const sectionB = slides.slice(startB + 1, end).map((t) => t.join(" "));

  assert.ok(sectionA.some((t) => t.includes("Why this option") && t.includes("The balanced build.")));
  assert.ok(sectionA.some((t) => t.includes("OPTION A · CLUSTER")), "Option A keeps its cluster slides");
  assert.ok(!sectionB.some((t) => t.includes("OPTION B · CLUSTER")), "Option B's cluster slides are switched off");

  const diffSlide = sectionB.find((t) => t.includes("What's different") || t.includes("What&apos;s different"));
  assert.ok(diffSlide, "Option B has a differences slide");
  assert.ok(diffSlide!.includes("Fewer racks to power"), "SE-written difference is shown");
  assert.ok(diffSlide!.includes("in Option A"), "computed differences are shown");
  assert.ok(sectionB.some((t) => t.includes("Bill of Materials")));
  assert.equal(sectionB.length, 3, "Option B: differences, summary and BOM only");
});
