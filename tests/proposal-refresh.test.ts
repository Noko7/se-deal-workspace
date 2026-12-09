// Refresh deal type: an existing Nutanix customer moving onto new hardware.
// Switching deal types regenerates the narrative, keeps externalStorage in
// step, and the deck carries the refresh framing.

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import JSZip from "jszip";

import {
  applyDealMode,
  applyDealType,
  buildProposalDoc,
  dealTypeOf,
  setEnvironment,
  type CurrentEnvironment,
  type ProposalDoc,
} from "@/lib/proposal-doc";
import { exportProposalToPptx } from "@/lib/proposal-pptx";
import { buildSampleScenario } from "@/lib/proposal-sample";
import type { ParsedEnvironment } from "@/lib/simple-sizer-core";

function narrative(doc: ProposalDoc) {
  const { executiveSummary, challengesIntro, challenges, benefitsIntro, benefits, currentState, proposedState } = doc;
  return { title: doc.meta.title, executiveSummary, challengesIntro, challenges, benefitsIntro, benefits, currentState, proposedState };
}

// Only the fields the refresh narrative reads; the deck test runs without one.
function env(over: Partial<ParsedEnvironment> = {}): CurrentEnvironment {
  const parsed = { source: "collector_excel", hosts: 6, clusters: 2, totalVms: 140, totalCpuCores: 192, totalMemoryGiB: 3072, ...over } as ParsedEnvironment;
  return { parsed, sourceFile: "collector.xlsx", source: parsed.source };
}

async function deckText(doc: ProposalDoc): Promise<string> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "refresh-deck-"));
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

test("a new doc defaults to the standard deal type; older docs without dealType derive it", () => {
  const doc = buildProposalDoc(buildSampleScenario());
  assert.equal(doc.options.dealType, "new");
  assert.equal(dealTypeOf({ options: { ...doc.options, dealType: undefined } }), "new");
  assert.equal(dealTypeOf({ options: { ...doc.options, dealType: undefined, externalStorage: true } }), "externalStorage");
});

test("switching to refresh regenerates every narrative field", () => {
  const standard = buildProposalDoc(buildSampleScenario());
  const refresh = applyDealType(standard, "refresh");
  const a = narrative(standard);
  const b = narrative(refresh);
  for (const k of Object.keys(a) as (keyof typeof a)[]) {
    if (k === "challengesIntro" || k === "benefitsIntro") continue; // shared "Current setup:" / "Proposed design:"
    assert.notDeepEqual(b[k], a[k], `${k} changes for refresh`);
  }
  const customer = standard.meta.customer;
  assert.equal(refresh.meta.title, `Nutanix Infrastructure Refresh Proposal for ${customer}`);
  assert.match(refresh.executiveSummary, /refresh of the existing Nutanix environment/);
  assert.match(refresh.executiveSummary, new RegExp(`onto ${standard.scenario.totals.nodes} new nodes`));
  assert.ok(refresh.benefits.financial.includes("NCI licenses are portable across hardware platforms"));
  assert.equal(refresh.options.dealType, "refresh");
  assert.equal(refresh.options.externalStorage, false);
});

test("switching back from refresh restores the standard copy", () => {
  const standard = buildProposalDoc(buildSampleScenario());
  const back = applyDealType(applyDealType(standard, "refresh"), "new");
  assert.deepEqual(narrative(back), narrative(standard));
  assert.equal(back.options.dealType, "new");
  assert.deepEqual(narrative(applyDealMode(applyDealType(standard, "refresh"), false)), narrative(standard));
});

test("external storage still sets externalStorage; refresh clears it", () => {
  const ext = applyDealType(buildProposalDoc(buildSampleScenario()), "externalStorage");
  assert.equal(ext.options.externalStorage, true);
  assert.equal(applyDealMode(buildProposalDoc(buildSampleScenario()), true).options.dealType, "externalStorage");
  const refresh = applyDealType(ext, "refresh");
  assert.equal(refresh.options.externalStorage, false);
  assert.ok(!/external|NVMe/i.test(refresh.executiveSummary));
});

test("refresh current state reads the uploaded estate and follows it while unedited", () => {
  const base = buildProposalDoc(buildSampleScenario());
  const generic = applyDealType(base, "refresh").currentState;

  const withEnv = applyDealType(setEnvironment(buildProposalDoc(buildSampleScenario()), env()), "refresh");
  assert.equal(withEnv.currentState[0], "6 hosts across 2 clusters running 140 VMs today");
  assert.equal(withEnv.currentState[1], "192 CPU cores and 3,072 GB memory in service");

  const later = setEnvironment(applyDealType(base, "refresh"), env({ hosts: 4, clusters: 1 }));
  assert.equal(later.currentState[0], "4 hosts across 1 cluster running 140 VMs today");
  assert.deepEqual(setEnvironment(later, null).currentState, generic);

  const edited = applyDealType(base, "refresh");
  edited.currentState = ["SE wording"];
  assert.deepEqual(setEnvironment(edited, env()).currentState, ["SE wording"]);
});

test("the refresh deck carries the refresh framing", async () => {
  const doc = applyDealType(buildProposalDoc(buildSampleScenario()), "refresh");
  const text = await deckText(doc);
  assert.ok(text.includes("REFRESH PROPOSAL"), "cover kicker");
  assert.ok(!text.includes("SOLUTION PROPOSAL"), "no standard cover kicker");
  assert.ok(text.includes("refresh of the existing Nutanix environment"), "executive summary");
});
