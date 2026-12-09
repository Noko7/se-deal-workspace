"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Boxes, Check, ChevronDown, ClipboardCheck, Download, FileDown, FileJson, FileSpreadsheet, FileText, HelpCircle, ImagePlus, Layers, ListChecks, Pencil, Plus, Receipt, RefreshCw, Server, ShieldCheck, Sparkles, Star, Upload, X, ZoomIn, ZoomOut } from "lucide-react";
import { EditableText } from "@/components/inline-edit";
import type { ProposalScenario } from "@/lib/sizer-import";
import { parseOptionFile } from "@/lib/proposal-option-bundle";
import {
  addHardwareOption,
  applyDealMode,
  applyDealType,
  applyOptionManifests,
  buildConfigReview,
  buildProposalDoc,
  basePlatformLine,
  configReviewOf,
  defaultLicensing,
  dealTitle,
  dealTypeOf,
  drFlowKey,
  drFlowsOf,
  drLicensingIssues,
  drReplicationOf,
  clusterCores,
  defaultQtyFor,
  edgeLicensingIssues,
  licenseCoverageIssues,
  lineClusters,
  primaryBaseLine,
  EXTERNAL_STORAGE_VENDORS,
  implementationPlanOf,
  OPTION_SECTIONS,
  optionComparison,
  optionDifferences,
  optionLayoutOf,
  optionTitle,
  purchasedProducts,
  recommendedOption,
  removeHardwareOption,
  replicationRequirement,
  REPLICATION_TYPES,
  setEnvironment,
  setRecommendedOption,
  vdiLicensingIssues,
  type CurrentEnvironment,
  type DealType,
  type OptionManifest,
  type ProposalDoc,
  type ReplicationType,
} from "@/lib/proposal-doc";

// previewOptionId value for the BOM tab's "A + B" view.
const PREVIEW_ALL = "__all__";

type UploadedOption = { scenario: ProposalScenario; sourceFile: string | null; manifest: OptionManifest | null };
import { parseSizerWorkbook } from "@/lib/simple-sizer";
import type { SizerSource } from "@/lib/simple-sizer-core";
import { fmtInt, fmtRam, fmtStorage } from "@/lib/sizer-format";
import { buildSampleAlternateScenario, buildSampleScenario, SAMPLE_PROPOSAL_LABEL } from "@/lib/proposal-sample";
import { exportProposalToPptx, type ProposalBrandImages, type ImgAsset } from "@/lib/proposal-pptx";
import { hardwareImageFor, hardwareRearImageFor } from "@/lib/hardware-images";
import { getProductIcon } from "@/lib/nutanix-icons";
import { CONCEPT_ICONS, productConceptIcon } from "@/lib/concept-icons";
import { blankImplementationPhase, IMPLEMENTATION_MAX_PHASES, NCI_EDITIONS_SOURCE as SOFTWARE_OPTIONS_URL, type EditionKey, type ImplementationPlan } from "@/lib/nci-editions";
import { BASE_PLATFORMS, EDGE_LIMITS, EDGE_UNSUPPORTED_ADDONS, hasBrandIcon, isBasePlatform, LICENSE_CATALOG, LICENSE_PRODUCT_ORDER, licenseBlurb, licenseUnit, VDI_UNSUPPORTED_ADDONS, type LicenseLine, type LicenseProductKey } from "@/lib/license-catalog";
import { addAddonLine, managerChoices, removeLicenseLine, setLinePlatform, splitLineByCluster, toggleLineCluster } from "@/lib/license-scope";
import { ProposalBomPreview, ProposalConfigReview, ProposalTwoPager } from "@/components/proposal-preview";
import { Button } from "@/components/ui";

// Fluid-CSS motion (MOTION_INTENSITY 6): a single easing curve and a tactile
// press, applied to every interactive surface so the whole tool feels physical.
// Compositor-only (transform), so it stays at 60fps on the print-heavy page.
const TACTILE =
  "transition-[transform,background-color,border-color,box-shadow,color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:translate-y-[1px]";
// A soft, accent-tinted diffusion shadow — depth without an outer neon glow.
const SURFACE_SHADOW = "shadow-[0_18px_40px_-28px_rgba(120,85,250,0.45)]";

// Shared style for selectable toggle chips. Selected reads as a tinted, outlined
// chip (not a solid purple block) so a row of them stays clean and legible.
function toggleClass(selected: boolean): string {
  return [
    "flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold",
    TACTILE,
    "active:scale-[0.98]",
    selected
      ? "border-iris-400 bg-iris-100 text-iris-700 ring-1 ring-iris-200"
      : "border-charcoal-300 bg-white text-charcoal-700 hover:-translate-y-px hover:border-iris-400 hover:bg-iris-50",
  ].join(" ");
}

// Non-spinner working indicator (three breathing dots). The skill bans generic
// circular spinners for loading; this reuses the shared breathe keyframe.
function WorkingDots({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 ${className}`} aria-hidden>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="sizer-breathe h-1.5 w-1.5 rounded-full bg-current"
          style={{ animationDelay: `${i * 220}ms` }}
        />
      ))}
    </span>
  );
}

function measureDataUrl(data: string): Promise<{ w: number; h: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = data;
  });
}

// Fetch an image and return it as a data URL together with its intrinsic pixel
// size, so the .pptx exporter can place it without distorting the aspect ratio.
async function loadImageAsset(url: string): Promise<ImgAsset | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const data = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    if (!data) return null;
    const dims = await measureDataUrl(data);
    if (!dims) return null;
    return { data, w: dims.w, h: dims.h };
  } catch {
    return null;
  }
}

export function ProposalBuilder({ defaultSe }: { defaultSe: string }) {
  const [doc, setDoc] = useState<ProposalDoc | null>(null);
  const [logo, setLogo] = useState<string | null>(null);
  // Zoom multiplier on top of the fit-to-width scale (1 = fit). Lets an SE zoom
  // in to edit small text comfortably; the container scrolls when zoomed past fit.
  const [zoom, setZoom] = useState(1);
  const [tab, setTab] = useState<"twopager" | "review" | "bom">("twopager");
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<null | "pdf" | "review" | "pptx">(null);
  const printRootRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  // Which proposed hardware option the BOM tab is showing. Falls back to the
  // recommended one whenever the id no longer exists.
  const [previewOptionId, setPreviewOptionId] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const addInput = useRef<HTMLInputElement>(null);
  const logoInput = useRef<HTMLInputElement>(null);

  // Append each upload as an option, then apply the details its bundle carried.
  function addUploadedOptions(doc: ProposalDoc, uploads: UploadedOption[]): ProposalDoc {
    const entries: { id: string; manifest: OptionManifest | null }[] = [];
    let next = doc;
    for (const u of uploads) {
      next = addHardwareOption(next, u.scenario, u.sourceFile);
      entries.push({ id: next.hardwareOptions[next.hardwareOptions.length - 1].id, manifest: u.manifest });
    }
    return applyOptionManifests(next, entries);
  }

  function loadScenarios(scenarios: UploadedOption[]) {
    if (!scenarios.length) return;
    let built = buildProposalDoc(scenarios[0].scenario, scenarios[0].sourceFile);
    if (!built.meta.preparedBy || built.meta.preparedBy === "Nutanix SE") {
      built.meta.preparedBy = defaultSe;
      built.review = buildConfigReview(built);
    }
    built = applyOptionManifests(built, [{ id: built.hardwareOptions[0].id, manifest: scenarios[0].manifest }]);
    built = addUploadedOptions(built, scenarios.slice(1));
    setDoc(built);
    setPreviewOptionId(null);
    setError(null);
  }

  // Parse every dropped file. Each valid Sizer export (raw, or wrapped in an
  // option bundle with its own name, layout and differences) becomes one
  // proposed hardware option, so an SE can compare an NX build against an OEM
  // build (or a distributed build against a consolidated one) in a single deck.
  async function readSizerFiles(files: File[]): Promise<{
    parsed: UploadedOption[];
    failures: { name: string; message: string }[];
  }> {
    const parsed: UploadedOption[] = [];
    const failures: { name: string; message: string }[] = [];
    for (const file of files) {
      if (file.type && !/json/i.test(file.type) && !/\.json$/i.test(file.name)) {
        failures.push({ name: file.name, message: "Not a JSON file." });
        continue;
      }
      try {
        const { scenario, manifest } = parseOptionFile(JSON.parse(await file.text()));
        parsed.push({ scenario, manifest, sourceFile: file.name });
      } catch (err) {
        failures.push({
          name: file.name,
          message: err instanceof Error ? err.message : "Could not read that file.",
        });
      }
    }
    return { parsed, failures };
  }

  // Report partial success honestly: load what parsed, name what did not.
  function reportFailures(failures: { name: string; message: string }[], loadedCount: number) {
    if (!failures.length) {
      setError(null);
      return;
    }
    if (!loadedCount) {
      setError(failures.length === 1 ? failures[0].message : `None of the ${failures.length} files could be read as a Nutanix Sizer export.`);
      return;
    }
    setError(`Skipped ${failures.length} file${failures.length > 1 ? "s" : ""}: ${failures.map((f) => f.name).join(", ")}`);
  }

  async function handleFiles(files: File[], mode: "replace" | "add") {
    if (!files.length) return;
    const { parsed, failures } = await readSizerFiles(files);

    if (mode === "replace") {
      if (!parsed.length) {
        setDoc(null);
        reportFailures(failures, 0);
        return;
      }
      loadScenarios(parsed);
      reportFailures(failures, parsed.length);
      return;
    }

    if (parsed.length) {
      setDoc((d) => (d ? addUploadedOptions(structuredCloneSafe(d), parsed) : d));
    }
    reportFailures(failures, parsed.length);
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    await handleFiles(files, "replace");
  }

  async function onAddFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    await handleFiles(files, "add");
  }

  // Shared drag-and-drop handlers for the upload dropzone.
  function onDragOver(e: React.DragEvent) {
    e.preventDefault();
    if (!dragging) setDragging(true);
  }
  function onDragLeave(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
  }
  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length) void handleFiles(files, "replace");
  }

  function onLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setLogo(typeof reader.result === "string" ? reader.result : null);
    reader.readAsDataURL(file);
  }

  function patch(updater: (d: ProposalDoc) => ProposalDoc) {
    setDoc((d) => (d ? updater(structuredCloneSafe(d)) : d));
  }

  // Rendered server-side by headless Chrome from the exact markup of the print
  // surface, so the PDF matches the preview with no browser print chrome.
  async function exportPdf(kind: "pdf" | "review") {
    if (!doc) return;
    setExporting(kind);
    setTab(kind === "review" ? "review" : "twopager");
    setError(null);
    try {
      // Let the print surface mount before reading its markup.
      await new Promise((r) => window.setTimeout(r, 60));
      const root = printRootRef.current;
      if (!root) throw new Error("The brief could not be prepared for export. Try again.");
      const stylesheets = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))
        .map((l) => l.getAttribute("href") ?? "")
        .filter((href) => href.startsWith("/_next/static/"));
      const { customer } = doc.meta;
      const docTitle = kind === "review" ? configReviewOf(doc).title : doc.meta.title;
      const title =
        (customer && docTitle && !docTitle.includes(customer) ? `${customer} - ${docTitle}` : docTitle || customer) || "Solution Proposal";
      const res = await fetch("/api/proposal-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ html: root.outerHTML, stylesheets, title }),
      });
      if (!res.ok) {
        const msg = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(msg?.error ?? `PDF export failed (${res.status}).`);
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `${title.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim()}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "PDF export failed.");
    } finally {
      setExporting(null);
    }
  }

  async function exportPptx() {
    if (!doc) return;
    setExporting("pptx");
    try {
      // Every proposed option contributes node spec sheets, so collect renders
      // across all of them rather than only the recommended build.
      const skus = new Set<string>();
      const scenarios = doc.hardwareOptions?.length ? doc.hardwareOptions.map((o) => o.scenario) : [doc.scenario];
      scenarios.forEach((s) => s.clusters.forEach((c) => c.models.forEach((m) => skus.add(m.sku))));
      const images: Record<string, ImgAsset> = {};
      const rearImages: Record<string, ImgAsset> = {};
      const brand: ProposalBrandImages = { productIcons: {} };
      const usesPure = Boolean(doc.options?.externalStorage) && (doc.options?.externalStorageVendor ?? "Pure Storage") === "Pure Storage";
      await Promise.all([
        ...[...skus].map(async (sku) => {
          const path = hardwareImageFor(sku);
          if (path) {
            const asset = await loadImageAsset(path);
            if (asset) images[sku] = asset;
          }
          const rearPath = hardwareRearImageFor(sku);
          if (rearPath) {
            const rear = await loadImageAsset(rearPath);
            if (rear) rearImages[sku] = rear;
          }
        }),
        ...purchasedProducts(doc).map(async (p) => {
          const asset = await loadImageAsset(getProductIcon(p, "Color", "text"));
          if (asset) brand.productIcons![p] = asset;
        }),
        loadImageAsset("/brand/deck-cover.png").then((a) => { if (a) brand.coverBg = a; }),
        loadImageAsset("/brand/deck-section.jpg").then((a) => { if (a) brand.sectionBg = a; }),
        loadImageAsset("/brand/nutanix-wordmark-white.png").then((a) => { if (a) brand.wordmarkWhite = a; }),
        loadImageAsset("/brand/nutanix-mark-black.png").then((a) => { if (a) brand.markBlack = a; }),
        usesPure ? loadImageAsset("/brand/pure-storage.png").then((a) => { if (a) brand.pureLogo = a; }) : Promise.resolve(),
      ]);
      // The uploaded customer logo is already a data URL; measure it for aspect-safe placement.
      let logoAsset: ImgAsset | null = null;
      if (logo) {
        const dims = await measureDataUrl(logo);
        if (dims) logoAsset = { data: logo, w: dims.w, h: dims.h };
      }
      await exportProposalToPptx(doc, logoAsset, images, brand, rearImages);
    } finally {
      setExporting(null);
    }
  }

  // --- Upload step -----------------------------------------------------------
  // Anti-center-bias (DESIGN_VARIANCE 8): a left-aligned brief on a fractional
  // grid, with the dropzone as the right-hand asset. Collapses to one column
  // under md so it never scrolls sideways on phones.
  if (!doc) {
    return (
      <div className="grid items-stretch gap-6 md:grid-cols-[1.05fr_0.95fr]">
        <input ref={fileInput} type="file" multiple accept="application/json,.json" className="hidden" onChange={onFile} />

        <div className="sizer-rise flex flex-col" style={{ "--index": 0 } as React.CSSProperties}>
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-iris-600">Solution Brief · BOM Deck</p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight text-charcoal-900 md:text-2xl">
                Turn a Sizer export into a customer-ready proposal.
              </h2>
              <p className="mt-1.5 max-w-[46ch] text-sm leading-relaxed text-charcoal-500">
                Drop one Nutanix Sizer scenario, or several to put competing hardware builds side by side. You get an on-brand 2-page brief and a polished deck — editable inline, exportable to PDF and PowerPoint.
              </p>
            </div>
            <HelpPopover />
          </div>

          <ol className="mb-4 divide-y divide-charcoal-100 rounded-2xl border border-charcoal-200 bg-white">
            {UPLOAD_STEPS.map((step, i) => (
              <li
                key={i}
                className="sizer-rise flex items-start gap-3 px-4 py-3"
                style={{ "--index": i + 1 } as React.CSSProperties}
              >
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-iris-50 text-[11px] font-bold text-iris-700 ring-1 ring-iris-100">
                  {i + 1}
                </span>
                <span className="text-[13px] leading-relaxed text-charcoal-600">{step}</span>
              </li>
            ))}
          </ol>

          <div className="mt-auto flex flex-wrap items-center gap-3">
            <button
              onClick={() =>
                loadScenarios([
                  { scenario: buildSampleScenario(defaultSe), sourceFile: null, manifest: null },
                  { scenario: buildSampleAlternateScenario(defaultSe), sourceFile: null, manifest: null },
                ])
              }
              className={`inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-iris-700 ring-1 ring-iris-200 hover:-translate-y-px hover:bg-iris-50 ${TACTILE}`}
            >
              <Sparkles className="h-4 w-4" /> Load {SAMPLE_PROPOSAL_LABEL}
            </button>
            <span className="text-xs text-charcoal-400">No export handy? The sample loads two hardware options to compare.</span>
          </div>

          {error ? (
            <p
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
            >
              <X className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </p>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          onDragOver={onDragOver}
          onDragEnter={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          aria-label="Upload or drop one or more Nutanix Sizer scenario JSON files"
          className={`sizer-rise flex min-h-[16rem] w-full flex-col items-start justify-center gap-4 rounded-2xl border-2 border-dashed p-8 text-left ${TACTILE} active:scale-[0.99] ${
            dragging
              ? "scale-[1.01] border-iris-500 bg-iris-100 ring-4 ring-iris-200/60"
              : `border-charcoal-300 bg-white hover:-translate-y-0.5 hover:border-iris-400 hover:bg-iris-50/40 ${SURFACE_SHADOW} dark:border-iris-500/40 dark:bg-charcoal-50`
          }`}
          style={{ "--index": 1 } as React.CSSProperties}
        >
          <span
            className={`flex h-14 w-14 items-center justify-center rounded-2xl text-iris-600 ${TACTILE} ${dragging ? "scale-110 bg-iris-200" : "bg-iris-100"}`}
          >
            <Upload className="h-7 w-7" strokeWidth={1.75} />
          </span>
          <span className="text-lg font-semibold tracking-tight text-charcoal-900">
            {dragging ? "Drop to build the proposal" : "Drop your Sizer scenarios"}
          </span>
          <span className="max-w-sm text-sm leading-relaxed text-charcoal-500">
            In sizer.nutanix.com, open your scenario, then Actions → Export → JSON. Drag the files here, or click anywhere in this panel to browse.
          </span>
          <span className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-iris-600">
            <FileJson className="h-4 w-4" /> Accepts .json · drop several to compare hardware
          </span>
          <span className="max-w-sm text-[11px] leading-relaxed text-charcoal-400">
            Each file is one option. Wrap an export as {"{ \"option\": {…}, \"sizer\": {…} }"} to give it its own name, summary, differences and slide layout.
          </span>
        </button>
      </div>
    );
  }

  // --- Builder ---------------------------------------------------------------
  // The option the BOM tab is showing. A stale id (after a removal) resolves
  // back to the recommended build rather than blanking the preview.
  const previewAll = previewOptionId === PREVIEW_ALL && doc.hardwareOptions?.length > 1;
  const previewedOption =
    doc.hardwareOptions?.find((o) => o.id === previewOptionId) ?? recommendedOption(doc) ?? null;

  return (
    <div className="space-y-4">
      <input ref={fileInput} type="file" multiple accept="application/json,.json" className="hidden" onChange={onFile} />
      <input ref={addInput} type="file" multiple accept="application/json,.json" className="hidden" onChange={onAddFiles} />
      <input ref={logoInput} type="file" accept="image/*" className="hidden" onChange={onLogo} />

      <div className={`sizer-rise flex flex-wrap items-center gap-3 rounded-2xl border border-charcoal-200 bg-white p-3 ${SURFACE_SHADOW}`} style={{ "--index": 0 } as React.CSSProperties}>
        <div className="flex items-center gap-2.5">
          <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-iris-50 text-iris-600">
            <FileJson className="h-5 w-5" strokeWidth={1.75} />
            <span className="sizer-breathe absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-mantis ring-2 ring-white" aria-hidden />
          </span>
          <div>
            <EditableText
              inline
              value={doc.meta.customer}
              className="text-sm font-semibold tracking-tight text-charcoal-900"
              onCommit={(v) =>
                patch((d) => {
                  const dealType = dealTypeOf(d);
                  if (d.meta.title === dealTitle(dealType, d.meta.customer)) {
                    d.meta.title = dealTitle(dealType, v);
                  }
                  const prev = d.meta.customer;
                  if (d.review && prev && v && prev !== v) {
                    const swap = (str: string) => str.split(prev).join(v);
                    const rv = d.review;
                    d.review = {
                      ...rv,
                      title: swap(rv.title),
                      purpose: swap(rv.purpose),
                      assumptions: rv.assumptions.map(swap),
                    };
                  }
                  d.meta.customer = v;
                  return d;
                })
              }
            />
            <p className="text-xs text-charcoal-500">
              {doc.scenario.totals.clusters} clusters · {doc.scenario.totals.nodes} nodes · {doc.scenario.totals.cores} cores
              {doc.hardwareOptions?.length > 1 ? ` · ${doc.hardwareOptions.length} hardware options` : ""}
            </p>
          </div>
        </div>
        <span className="flex flex-1 items-center justify-center gap-1.5 text-xs text-charcoal-500">
          <Pencil className="h-3.5 w-3.5 text-iris-500" /> Click any text on the page to edit it.
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {logo ? (
            <span className="flex items-center gap-2 rounded-lg border border-charcoal-300 bg-white px-2 py-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logo} alt="logo" className="h-6 w-auto max-w-[90px] object-contain" />
              <button onClick={() => setLogo(null)} className={`rounded bg-transparent text-charcoal-400 hover:text-rose-600 ${TACTILE}`} aria-label="Remove logo">
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ) : (
            <Button tone="secondary" className={TACTILE} onClick={() => logoInput.current?.click()}>
              <span className="flex items-center gap-1.5"><ImagePlus className="h-4 w-4" strokeWidth={1.75} /> Customer logo</span>
            </Button>
          )}
          <Button tone="secondary" className={TACTILE} onClick={() => addInput.current?.click()}>
            <span className="flex items-center gap-1.5"><Plus className="h-4 w-4" strokeWidth={1.75} /> Add hardware</span>
          </Button>
          <Button tone="secondary" className={TACTILE} onClick={() => fileInput.current?.click()}>
            <span className="flex items-center gap-1.5"><RefreshCw className="h-4 w-4" strokeWidth={1.75} /> Start over</span>
          </Button>
          <Button className={TACTILE} onClick={() => exportPdf("pdf")} disabled={exporting !== null}>
            <span className="flex items-center gap-1.5">{exporting === "pdf" ? <WorkingDots /> : <FileDown className="h-4 w-4" strokeWidth={1.75} />} 2-Pager PDF</span>
          </Button>
          <Button className={TACTILE} onClick={() => exportPdf("review")} disabled={exporting !== null}>
            <span className="flex items-center gap-1.5">{exporting === "review" ? <WorkingDots /> : <ClipboardCheck className="h-4 w-4" strokeWidth={1.75} />} Config Review PDF</span>
          </Button>
          <Button className={TACTILE} onClick={exportPptx} disabled={exporting !== null}>
            <span className="flex items-center gap-1.5">{exporting === "pptx" ? <WorkingDots /> : <Download className="h-4 w-4" strokeWidth={1.75} />} BOM .pptx</span>
          </Button>
          <HelpPopover />
        </div>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[380px_1fr]">
        {/* Editor — flows the full height of the page (no internal scroll cap). */}
        <div className="sizer-rise space-y-3 pr-1" style={{ "--index": 1 } as React.CSSProperties}>
          {error ? (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs leading-relaxed text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
            >
              <X className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </p>
          ) : null}

          <Section title="Hardware options" icon={<Server className="h-4 w-4" />} defaultOpen>
            <HardwareOptionsEditor
              doc={doc}
              patch={patch}
              onAdd={() => addInput.current?.click()}
              previewOptionId={previewOptionId}
              onPreview={setPreviewOptionId}
            />
          </Section>

          <Section title="Current environment" icon={<Boxes className="h-4 w-4" />} defaultOpen>
            <CurrentEnvironmentEditor
              environment={doc.environment}
              onSet={(env) => patch((d) => setEnvironment(d, env))}
            />
          </Section>

          <Section title="Deal type" icon={<FileText className="h-4 w-4" />} defaultOpen>
            {/* Switching the deal type reframes the customer-facing copy. */}
            <div>
              <p className="mb-1 text-[11px] font-semibold text-charcoal-600">Deal type</p>
              <div className="grid grid-cols-3 gap-2">
                {([
                  ["new", "Full platform"],
                  ["externalStorage", "External storage"],
                  ["refresh", "Refresh"],
                ] as const satisfies readonly (readonly [DealType, string])[]).map(([type, label]) => {
                  const selected = dealTypeOf(doc) === type;
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setDoc((d) => (d ? applyDealType(d, type) : d))}
                      aria-pressed={selected}
                      className={toggleClass(selected)}
                    >
                      <span className={`flex h-4 w-4 items-center justify-center rounded-full border ${selected ? "border-iris-500 bg-iris-500 text-white" : "border-charcoal-300"}`}>
                        {selected ? <Check className="h-3 w-3" /> : null}
                      </span>
                      {label}
                      {type === "refresh" ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={CONCEPT_ICONS.refreshUpgrade} alt="" className="ml-auto h-5 w-5 shrink-0 object-contain" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-[11px] text-charcoal-400">
                {dealTypeOf(doc) === "refresh"
                  ? "Refresh frames the narrative around an existing Nutanix customer moving onto new hardware. Upload the customer's Nutanix Collector or Insights-derived export under Current environment to show current versus future state."
                  : "External storage reframes the narrative around Nutanix compute (AHV) running against an external enterprise array."}
              </p>
              {dealTypeOf(doc) === "externalStorage" ? (
                <div className="mt-2">
                  <p className="mb-1 text-[11px] font-semibold text-charcoal-600">External storage array</p>
                  <div className="grid grid-cols-2 gap-2">
                    {EXTERNAL_STORAGE_VENDORS.map((v) => {
                      const selected = (doc.options?.externalStorageVendor ?? "Pure Storage") === v;
                      return (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setDoc((d) => (d ? applyDealMode(d, true, v) : d))}
                          aria-pressed={selected}
                          className={toggleClass(selected)}
                        >
                          <span className={`flex h-4 w-4 items-center justify-center rounded-full border ${selected ? "border-iris-500 bg-iris-500 text-white" : "border-charcoal-300"}`}>
                            {selected ? <Check className="h-3 w-3" /> : null}
                          </span>
                          {v}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          </Section>

          <Section
            title="Disaster recovery"
            // eslint-disable-next-line @next/next/no-img-element
            icon={<img src={CONCEPT_ICONS.disasterRecovery} alt="" className="h-4 w-4 object-contain" />}
            defaultOpen
          >
            <DrEditor doc={doc} patch={patch} />
          </Section>

          <Section title="Software scope" icon={<Receipt className="h-4 w-4" />} defaultOpen>
            <SoftwareScopeEditor doc={doc} patch={patch} />

            <div className="space-y-2 border-t border-charcoal-100 pt-3">
              <p className="text-[11px] font-semibold text-charcoal-600">Licensing pages in the .pptx</p>
              <label className="flex items-start gap-2 text-xs font-medium text-charcoal-700">
                <input
                  type="checkbox"
                  checked={doc.options?.includeSoftwareSlides ?? true}
                  onChange={(e) => patch((d) => ((d.options.includeSoftwareSlides = e.target.checked), d))}
                  className="mt-0.5 h-4 w-4 accent-iris-500"
                />
                <span>
                  Support program comparison
                  <span className="block text-[11px] font-normal text-charcoal-400">Coverage and response commitments.</span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-xs font-medium text-charcoal-700">
                <input
                  type="checkbox"
                  checked={doc.options?.includeAllLicensingPages ?? false}
                  onChange={(e) => patch((d) => ((d.options.includeAllLicensingPages = e.target.checked), d))}
                  className="mt-0.5 h-4 w-4 accent-iris-500"
                />
                <span>
                  Every product in the portfolio
                  <span className="block text-[11px] font-normal text-charcoal-400">
                    {doc.options?.includeAllLicensingPages
                      ? "All 11 products get an edition ladder and capability matrix."
                      : "Off: only the products this design licenses get licensing pages."}
                  </span>
                </span>
              </label>
            </div>
          </Section>

          <Section title="Implementation plan" icon={<ListChecks className="h-4 w-4" />} defaultOpen>
            <ImplementationPlanEditor doc={doc} patch={patch} />
          </Section>
        </div>

        {/* Preview */}
        <div className="sizer-rise space-y-3" style={{ "--index": 2 } as React.CSSProperties}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-charcoal-300 bg-charcoal-100 p-1 text-sm">
              <button onClick={() => setTab("twopager")} className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold ${TACTILE} ${tab === "twopager" ? "bg-white text-iris-700 shadow-sm ring-1 ring-iris-200" : "bg-transparent text-charcoal-700 hover:bg-white/60 hover:text-charcoal-900"}`}>
                <FileText className="h-4 w-4" strokeWidth={1.75} /> 2-Pager (PDF)
              </button>
              <button onClick={() => setTab("review")} className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold ${TACTILE} ${tab === "review" ? "bg-white text-iris-700 shadow-sm ring-1 ring-iris-200" : "bg-transparent text-charcoal-700 hover:bg-white/60 hover:text-charcoal-900"}`}>
                <ClipboardCheck className="h-4 w-4" strokeWidth={1.75} /> Config Review (PDF)
              </button>
              <button onClick={() => setTab("bom")} className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold ${TACTILE} ${tab === "bom" ? "bg-white text-iris-700 shadow-sm ring-1 ring-iris-200" : "bg-transparent text-charcoal-700 hover:bg-white/60 hover:text-charcoal-900"}`}>
                <Layers className="h-4 w-4" strokeWidth={1.75} /> BOM Deck
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden items-center gap-1.5 text-[11px] font-medium text-charcoal-400 sm:flex">
                <span className="sizer-breathe h-2 w-2 rounded-full bg-mantis" aria-hidden />
                {exporting ? "Preparing export" : "Live preview"}
              </span>
              {/* Which hardware option the BOM preview is showing. Only earns its
                  place on screen once there is more than one to choose from. */}
              {tab === "bom" && doc.hardwareOptions?.length > 1 ? (
                <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-charcoal-300 bg-white p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setPreviewOptionId(PREVIEW_ALL)}
                    aria-pressed={previewAll}
                    title="Every option, one after another"
                    className={`rounded-lg px-2.5 py-1 font-semibold ${TACTILE} ${
                      previewAll ? "bg-iris-100 text-iris-700 ring-1 ring-iris-200" : "bg-transparent text-charcoal-600 hover:bg-charcoal-100"
                    }`}
                  >
                    {doc.hardwareOptions.length === 2
                      ? doc.hardwareOptions.map((o) => o.label.replace("Option ", "")).join(" + ")
                      : "All options"}
                  </button>
                  {doc.hardwareOptions.map((o) => {
                    const active = !previewAll && previewedOption?.id === o.id;
                    return (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => setPreviewOptionId(o.id)}
                        aria-pressed={active}
                        title={o.name}
                        className={`rounded-lg px-2.5 py-1 font-semibold ${TACTILE} ${
                          active ? "bg-iris-100 text-iris-700 ring-1 ring-iris-200" : "bg-transparent text-charcoal-600 hover:bg-charcoal-100"
                        }`}
                      >
                        <span className="flex items-center gap-1">
                          {optionTitle(o)}
                          {o.recommended ? <Star className="h-3 w-3 fill-current text-iris-500" strokeWidth={1.75} /> : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
              {tab !== "bom" ? (
                <div className="inline-flex items-center gap-1 rounded-xl border border-charcoal-300 bg-white p-1 text-xs">
                  <button onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.1) * 10) / 10))} disabled={zoom <= 0.5} className={`rounded-lg bg-transparent p-1.5 text-charcoal-700 hover:bg-iris-50 hover:text-iris-700 disabled:cursor-not-allowed disabled:opacity-40 ${TACTILE}`} aria-label="Zoom out" title="Zoom out">
                    <ZoomOut className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                  <button onClick={() => setZoom(1)} className={`min-w-[3.5rem] rounded-lg bg-transparent px-2 py-1 text-center font-semibold text-charcoal-800 hover:bg-charcoal-100 ${TACTILE}`} title="Reset to fit width">
                    {Math.round(zoom * 100)}%
                  </button>
                  <button onClick={() => setZoom((z) => Math.min(2, Math.round((z + 0.1) * 10) / 10))} disabled={zoom >= 2} className={`rounded-lg bg-transparent p-1.5 text-charcoal-700 hover:bg-iris-50 hover:text-iris-700 disabled:cursor-not-allowed disabled:opacity-40 ${TACTILE}`} aria-label="Zoom in" title="Zoom in">
                    <ZoomIn className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          {/* Export shimmer scrim: a layout-matched sweep instead of a spinner. */}
          <div className={`relative rounded-2xl ${exporting ? "sizer-shimmer" : ""}`}>
            {tab === "twopager" ? (
              <div className={`rounded-2xl border border-charcoal-200 bg-charcoal-100 p-4 ${SURFACE_SHADOW}`}>
                <PreviewScaler zoom={zoom}>
                  <ProposalTwoPager doc={doc} logo={logo} editable patch={patch} />
                </PreviewScaler>
              </div>
            ) : tab === "review" ? (
              <div className={`rounded-2xl border border-charcoal-200 bg-charcoal-100 p-4 ${SURFACE_SHADOW}`}>
                <PreviewScaler zoom={zoom}>
                  <ProposalConfigReview doc={doc} logo={logo} editable patch={patch} />
                </PreviewScaler>
              </div>
            ) : previewAll ? (
              <div className="space-y-8">
                {doc.hardwareOptions.map((o) => (
                  <section key={o.id} className="space-y-3">
                    <div className="flex items-baseline gap-2 border-b border-charcoal-200 pb-1.5">
                      <h3 className="text-sm font-bold tracking-tight text-charcoal-900">{optionTitle(o)}</h3>
                      <span className="truncate text-xs text-charcoal-500">{o.name}</span>
                      {o.recommended ? (
                        <span className="ml-auto flex items-center gap-1 text-[11px] font-semibold text-iris-700">
                          <Star className="h-3 w-3 fill-current text-iris-500" strokeWidth={1.75} /> Recommended
                        </span>
                      ) : null}
                    </div>
                    <ProposalBomPreview doc={doc} scenario={o.scenario} />
                  </section>
                ))}
              </div>
            ) : (
              <ProposalBomPreview doc={doc} scenario={previewedOption?.scenario} />
            )}
          </div>
        </div>
      </div>

      {/* Mounted directly under <body> so print CSS can drop the page around it. */}
      {exporting === "pdf" || exporting === "review"
        ? createPortal(
            <div ref={printRootRef} className="proposal-print-root" aria-hidden>
              {exporting === "review" ? <ProposalConfigReview doc={doc} logo={logo} /> : <ProposalTwoPager doc={doc} logo={logo} />}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

// Scales the fixed 816px Letter pages to fit the preview column, times an
// optional zoom multiplier. Measures the container with a ResizeObserver (same
// pattern as the QBR slide frame) and reserves the exact scaled box, so nothing
// clips or overlaps below; the container scrolls when zoomed past fit width.
const PROPOSAL_PAGE_W = 816;

function PreviewScaler({ children, zoom = 1 }: { children: React.ReactNode; zoom?: number }) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);
  const [contentH, setContentH] = useState(0);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    const update = () => {
      setFit(Math.min(1, outer.clientWidth / PROPOSAL_PAGE_W));
      setContentH(inner.offsetHeight);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(outer);
    ro.observe(inner);
    return () => ro.disconnect();
  }, []);

  const scale = fit * zoom;
  const scaledW = PROPOSAL_PAGE_W * scale;

  return (
    <div ref={outerRef} className="w-full overflow-auto">
      {/* Reserves the scaled footprint and centers the page when it fits. */}
      <div className="relative mx-auto" style={{ width: scaledW || undefined, height: contentH * scale || undefined }}>
        <div
          ref={innerRef}
          className="absolute left-0 top-0 flex flex-col items-center gap-5 [&>.proposal-page]:shadow-xl"
          style={{ width: PROPOSAL_PAGE_W, transform: `scale(${scale})`, transformOrigin: "top left" }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

// Concise, no-jargon steps for the upload screen's left column.
const UPLOAD_STEPS: string[] = [
  "In Sizer, set the licensing (NCI edition, NCI-VDI or NCI-Edge) — this tool reads it from your export.",
  "Export the scenario as JSON: Actions → Export → JSON.",
  "Drop the file on the right, then review, edit inline, and export to PDF or PowerPoint.",
];

// A small "?" button that reveals plain, no-jargon usage steps. Closes on
// Escape or an outside click, and is fully keyboard reachable.
const HELP_STEPS: string[] = [
  "In Sizer, size the scenario and set the correct Nutanix licensing (NCI edition, NCI-VDI or NCI-Edge). This tool reads the licensing from your export, so set it there first.",
  "Export the scenario as JSON: Actions, then Export, then JSON.",
  "Drag the JSON file onto this page, or click the upload area to browse.",
  "Review the 2-page brief and BOM deck, edit any text inline, then export to PDF or PowerPoint.",
];

function HelpPopover({ align = "right" }: { align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="How to use the Proposal Builder"
        className={`flex h-10 w-10 items-center justify-center rounded-full border border-charcoal-300 bg-white text-iris-600 hover:-translate-y-px hover:border-iris-400 hover:bg-iris-50 hover:text-iris-700 ${TACTILE}`}
      >
        <HelpCircle className="h-6 w-6" strokeWidth={1.75} />
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label="How to use the Proposal Builder"
          className={`absolute z-30 mt-2 w-80 rounded-xl border border-charcoal-200 bg-white p-4 shadow-xl ${align === "right" ? "right-0" : "left-0"}`}
        >
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-semibold text-charcoal-900">How to use this tool</p>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close help" className="rounded-md bg-transparent p-0.5 text-charcoal-400 hover:text-charcoal-700">
              <X className="h-4 w-4" />
            </button>
          </div>
          <ol className="space-y-2">
            {HELP_STEPS.map((step, i) => (
              <li key={i} className="flex gap-2.5 text-xs leading-relaxed text-charcoal-600">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-iris-100 text-[11px] font-semibold text-iris-700">
                  {i + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
          <p className="mt-3 rounded-lg bg-iris-50 px-2.5 py-2 text-[11px] leading-relaxed text-iris-700">
            Tip: external storage builds are detected automatically and reframe the copy and logos.
          </p>
        </div>
      ) : null}
    </div>
  );
}

function Section({ title, icon, defaultOpen, children }: { title: string; icon: React.ReactNode; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(defaultOpen ?? false);
  return (
    <div className="overflow-hidden rounded-2xl border border-charcoal-200 bg-white">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={`flex w-full items-center justify-between bg-transparent px-3.5 py-3 text-left hover:bg-charcoal-50 ${TACTILE}`}>
        <span className="flex items-center gap-2 text-sm font-semibold tracking-tight text-charcoal-800">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-iris-50 text-iris-600">{icon}</span>
          {title}
        </span>
        <ChevronDown className={`h-4 w-4 text-charcoal-400 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${open ? "rotate-180 text-iris-500" : ""}`} strokeWidth={1.75} />
      </button>
      {open ? <div className="space-y-3 border-t border-charcoal-100 px-3.5 py-3.5">{children}</div> : null}
    </div>
  );
}

function structuredCloneSafe<T>(obj: T): T {
  if (typeof structuredClone === "function") return structuredClone(obj);
  return JSON.parse(JSON.stringify(obj));
}

function Field({ label, value, onChange, helper }: { label: string; value: string; onChange: (v: string) => void; helper?: string }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-charcoal-700">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} className="w-full" />
      {helper ? <span className="block text-[11px] text-charcoal-400">{helper}</span> : null}
    </label>
  );
}

// The deck's Implementation Plan slide: one lane per workstream. It starts
// blank because delivery differs on every deal; anything left empty is still
// placed on the slide as an empty text box to finish in PowerPoint.
function ImplementationPlanEditor({ doc, patch }: { doc: ProposalDoc; patch: (u: (d: ProposalDoc) => ProposalDoc) => void }) {
  const plan = implementationPlanOf(doc);
  const edit = (mut: (p: ImplementationPlan) => void) =>
    patch((d) => {
      const next = structuredCloneSafe(implementationPlanOf(d));
      mut(next);
      d.implementation = next;
      return d;
    });

  return (
    <div className="space-y-2.5">
      <p className="text-[11px] leading-relaxed text-charcoal-500">
        Blank by default. Each workstream is a column on the slide; empty fields stay as editable text boxes in the .pptx.
      </p>
      {plan.phases.map((phase, i) => (
        <div key={i} className="space-y-1.5 rounded-xl border border-charcoal-200 bg-white p-2.5">
          <div className="flex items-center gap-2">
            <span className="flex h-5 shrink-0 items-center rounded bg-charcoal-200 px-1.5 text-[10px] font-extrabold text-charcoal-700">
              {String(i + 1).padStart(2, "0")}
            </span>
            <input
              value={phase.title}
              onChange={(e) => edit((p) => (p.phases[i].title = e.target.value))}
              placeholder="Workstream title"
              aria-label={`Workstream ${i + 1} title`}
              className="min-w-0 flex-1 text-xs font-semibold"
            />
            {plan.phases.length > 1 ? (
              <button
                type="button"
                onClick={() => edit((p) => p.phases.splice(i, 1))}
                className={`rounded bg-transparent text-charcoal-400 hover:text-rose-600 ${TACTILE}`}
                aria-label={`Remove workstream ${i + 1}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
          <input
            value={phase.subtitle}
            onChange={(e) => edit((p) => (p.phases[i].subtitle = e.target.value))}
            placeholder="Subtitle (optional)"
            aria-label={`Workstream ${i + 1} subtitle`}
            className="w-full text-xs"
          />
          <textarea
            value={phase.items.join("\n")}
            onChange={(e) => edit((p) => (p.phases[i].items = e.target.value.split("\n")))}
            placeholder="Steps, one per line"
            aria-label={`Workstream ${i + 1} steps`}
            rows={3}
            className="w-full resize-y text-xs"
          />
        </div>
      ))}
      {plan.phases.length < IMPLEMENTATION_MAX_PHASES ? (
        <button
          type="button"
          onClick={() => edit((p) => p.phases.push(blankImplementationPhase()))}
          className={`flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-charcoal-300 bg-white px-3 py-2 text-xs font-semibold text-charcoal-600 hover:-translate-y-px hover:border-iris-400 hover:bg-iris-50/50 hover:text-iris-700 ${TACTILE}`}
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2} /> Add workstream
        </button>
      ) : null}
      <Field label="Footnote (optional)" value={plan.note} onChange={(v) => edit((p) => (p.note = v))} />
    </div>
  );
}

// Manage the proposed hardware builds: rename them, pick which one the proposal
// recommends, and drop the ones that did not make the cut. One option is always
// recommended, and the last remaining option cannot be removed — a proposal has
// to describe some hardware.
// Per-option pitch, differentiators and deck layout. Uploaded option bundles
// pre-fill these; the computed differences are read-only and always current.
function OptionDetailsEditor({
  doc,
  optionId,
  patch,
}: {
  doc: ProposalDoc;
  optionId: string;
  patch: (u: (d: ProposalDoc) => ProposalDoc) => void;
}) {
  const option = doc.hardwareOptions.find((o) => o.id === optionId);
  if (!option) return null;
  const layout = optionLayoutOf(option);
  const computed = optionDifferences(doc, option);
  const edit = (fn: (o: (typeof doc.hardwareOptions)[number]) => void) =>
    patch((d) => {
      const target = d.hardwareOptions.find((x) => x.id === optionId);
      if (target) fn(target);
      return d;
    });

  return (
    <details className="group mt-2 border-t border-charcoal-100 pt-1.5">
      <summary className="flex cursor-pointer list-none items-center gap-1 text-[11px] font-semibold text-charcoal-600 hover:text-iris-700">
        <ChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
        Details, differences &amp; slides
      </summary>
      <div className="mt-2 space-y-2">
        <label className="block space-y-0.5">
          <span className="text-[10px] text-charcoal-500">Option name in the deck</span>
          <input
            value={option.customLabel ?? ""}
            onChange={(e) => edit((o) => (o.customLabel = e.target.value || undefined))}
            placeholder={option.label}
            maxLength={28}
            className="w-full text-xs"
          />
        </label>
        <textarea
          value={option.summary ?? ""}
          onChange={(e) => edit((o) => (o.summary = e.target.value))}
          placeholder="Why propose this build (optional)"
          aria-label={`${optionTitle(option)} summary`}
          rows={2}
          className="w-full resize-y text-xs"
        />
        <textarea
          value={(option.differences ?? []).join("\n")}
          onChange={(e) => edit((o) => (o.differences = e.target.value.split("\n")))}
          placeholder="Key differences, one per line (optional)"
          aria-label={`${optionTitle(option)} differences`}
          rows={2}
          className="w-full resize-y text-xs"
        />
        {computed.length ? (
          <ul className="space-y-0.5 text-[10px] leading-snug text-charcoal-500">
            {computed.map((c) => (
              <li key={c}>· {c}</li>
            ))}
          </ul>
        ) : null}
        <div>
          <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-charcoal-500">Slides in this option&apos;s section</p>
          <div className="flex flex-wrap gap-1.5">
            {OPTION_SECTIONS.map((s) => (
              <button
                key={s.key}
                type="button"
                aria-pressed={layout[s.key]}
                onClick={() => edit((o) => (o.layout = { ...optionLayoutOf(o), [s.key]: !layout[s.key] }))}
                className={toggleClass(layout[s.key])}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </details>
  );
}

function HardwareOptionsEditor({
  doc,
  patch,
  onAdd,
  previewOptionId,
  onPreview,
}: {
  doc: ProposalDoc;
  patch: (u: (d: ProposalDoc) => ProposalDoc) => void;
  onAdd: () => void;
  previewOptionId: string | null;
  onPreview: (id: string) => void;
}) {
  const options = doc.hardwareOptions ?? [];
  const multi = options.length > 1;

  return (
    <div className="space-y-2.5">
      <p className="text-[11px] leading-relaxed text-charcoal-500">
        {multi
          ? "The deck opens with a side-by-side comparison, then gives each build its own section: summary, clusters, node specs and Bill of Materials. The recommended option drives the executive summary and the per-core licensing quantity."
          : "Add a second Sizer export (for example Nutanix NX against Dell XC) to propose an alternative build. The deck compares them side by side, then gives each its own section."}
      </p>

      <div className="space-y-2">
        {options.map((o) => {
          const t = o.scenario.totals;
          const previewing = previewOptionId === o.id;
          return (
            <div
              key={o.id}
              className={`rounded-xl border p-2.5 ${
                o.recommended ? "border-iris-200 bg-iris-50/60" : "border-charcoal-200 bg-white"
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-5 shrink-0 items-center rounded px-1.5 text-[10px] font-extrabold ${
                    o.recommended ? "bg-iris-600 text-white" : "bg-charcoal-200 text-charcoal-700"
                  }`}
                >
                  {o.label.replace("Option ", "")}
                </span>
                <EditableText
                  inline
                  value={o.name}
                  className="min-w-0 flex-1 truncate text-xs font-semibold text-charcoal-800"
                  onCommit={(v) =>
                    patch((d) => {
                      const target = d.hardwareOptions.find((x) => x.id === o.id);
                      if (target) target.name = v || target.name;
                      return d;
                    })
                  }
                />
                {multi ? (
                  <button
                    onClick={() => patch((d) => removeHardwareOption(d, o.id))}
                    className={`rounded bg-transparent text-charcoal-400 hover:text-rose-600 ${TACTILE}`}
                    aria-label={`Remove ${optionTitle(o)}`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              <p className="mt-1 text-[11px] text-charcoal-500">
                {t.clusters} clusters · {t.nodes} nodes · {fmtCompact(t.cores)} cores · {fmtCompact(t.ramGiB)} GB
              </p>
              {o.sourceFile ? (
                <p className="truncate text-[10px] text-charcoal-400" title={o.sourceFile}>
                  {o.sourceFile}
                </p>
              ) : null}

              {multi ? (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => patch((d) => setRecommendedOption(d, o.id))}
                    aria-pressed={o.recommended}
                    disabled={o.recommended}
                    className={`${toggleClass(o.recommended)} disabled:cursor-default`}
                  >
                    <Star className={`h-3 w-3 ${o.recommended ? "fill-current text-iris-500" : "text-charcoal-400"}`} strokeWidth={1.75} />
                    {o.recommended ? "Recommended" : "Recommend"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onPreview(o.id)}
                    aria-pressed={previewing}
                    className={toggleClass(previewing)}
                  >
                    <Layers className="h-3 w-3" strokeWidth={1.75} />
                    Preview
                  </button>
                </div>
              ) : null}

              <OptionDetailsEditor doc={doc} optionId={o.id} patch={patch} />
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onAdd}
        className={`flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-charcoal-300 bg-white px-3 py-2 text-xs font-semibold text-charcoal-600 hover:-translate-y-px hover:border-iris-400 hover:bg-iris-50/50 hover:text-iris-700 ${TACTILE}`}
      >
        <Plus className="h-3.5 w-3.5" strokeWidth={2} /> Add another Sizer export
      </button>

      {multi ? (
        <div className="rounded-xl border border-charcoal-200 bg-white p-2.5">
          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-iris-700">Side by side</p>
          <dl className="space-y-1">
            {optionComparison(doc)
              .filter((m) => m.label !== "Platform" && m.label !== "Node models")
              .map((m) => (
                <div key={m.label} className="flex items-baseline gap-2 border-b border-charcoal-100 pb-1 last:border-0">
                  <dt className={`w-24 shrink-0 text-[10px] ${m.differs ? "font-semibold text-iris-700" : "text-charcoal-500"}`}>{m.label}</dt>
                  <dd className="flex min-w-0 flex-1 gap-2">
                    {m.values.map((v, i) => (
                      <span
                        key={i}
                        className={`min-w-0 flex-1 truncate text-[10px] ${
                          options[i]?.recommended ? "font-semibold text-charcoal-900" : "text-charcoal-500"
                        }`}
                        title={v}
                      >
                        {v}
                      </span>
                    ))}
                  </dd>
                </div>
              ))}
          </dl>
        </div>
      ) : null}
    </div>
  );
}

// Thousands separators for the compact option summaries.
const fmtCompact = (n: number) => Math.round(n).toLocaleString("en-US");

// The three inventory exports the Simple Sizer parser understands. Detection is
// manual — the workbooks look similar enough that guessing is unreliable — so
// the SE tells us which one they are handing over.
const ENV_SOURCES: { value: SizerSource; label: string }[] = [
  { value: "collector_excel", label: "Collector" },
  { value: "rvtools", label: "RVTools" },
  { value: "liveoptics", label: "LiveOptics" },
];

// Full provenance labels for the parsed summary.
const ENV_SOURCE_LABEL: Record<SizerSource, string> = {
  collector_excel: "Nutanix Collector",
  rvtools: "VMware RVTools",
  liveoptics: "Dell LiveOptics",
};

const MAX_ENV_BYTES = 30 * 1024 * 1024; // 30 MB, matching the Simple Sizer cap.

// The customer's estate as it runs today, parsed from a Nutanix Collector,
// VMware RVTools or Dell LiveOptics Excel export. This is separate from the
// proposed-hardware Sizer JSON above: it describes what the customer has now and
// anchors a "Current environment" deck section against the proposed build.
//
// Privacy is the point here. The workbook is read entirely in this browser via
// the Simple Sizer's parser and is never uploaded, so a customer's inventory
// never reaches the server or the network — the same promise the Simple Sizer
// makes on screen.
function CurrentEnvironmentEditor({
  environment,
  onSet,
}: {
  environment: CurrentEnvironment | null;
  onSet: (env: CurrentEnvironment | null) => void;
}) {
  const [source, setSource] = useState<SizerSource>("collector_excel");
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function ingest(file: File) {
    if (parsing) return;
    // Same gate as the Simple Sizer: only real .xlsx/.xls workbooks. A raw
    // Collector ZIP or a CSV can't be read here, and saying so up front beats a
    // cryptic parser error further down.
    if (!/\.(xlsx|xls)$/i.test(file.name)) {
      setError("That needs to be an .xlsx or .xls export. ZIPs and CSVs aren't supported here.");
      return;
    }
    if (file.size === 0) {
      setError("That file is empty. Re-export from the source tool and try again.");
      return;
    }
    if (file.size > MAX_ENV_BYTES) {
      setError("That file is over 30 MB. Trim the export or split it before uploading.");
      return;
    }

    setParsing(true);
    setError(null);
    try {
      // Parsed here in the browser. The workbook bytes are never uploaded, so a
      // customer's inventory never reaches the server or the network at all.
      const bytes = await file.arrayBuffer();
      // Yield a frame first so the reading state paints before the parse blocks
      // the main thread — a large export takes a moment.
      await new Promise((resolve) => window.setTimeout(resolve, 0));

      const parsed = parseSizerWorkbook(bytes, source, file.name, file.size);
      if (!parsed.clusterDetails.length) {
        throw new Error("No clusters were found in that file. Check that it's the full export and matches the selected export type.");
      }
      onSet({ parsed, sourceFile: file.name, source: parsed.source });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong reading the file.");
    } finally {
      setParsing(false);
    }
  }

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void ingest(file);
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void ingest(file);
  }

  return (
    <div className="space-y-3">
      <input ref={inputRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={onPick} />

      <p className="text-[11px] leading-relaxed text-charcoal-500">
        Add the customer&apos;s estate as it runs today, from a Nutanix Collector, VMware RVTools or Dell LiveOptics export.
        It anchors a Current environment section against the proposed build. Optional — a proposal is complete without it.
      </p>

      {/* Privacy promise, kept accurate: this parse happens in the browser and
          nothing is uploaded. Mirrors the Simple Sizer's on-screen copy. */}
      <p className="flex items-start gap-2 rounded-xl border border-charcoal-200 bg-charcoal-50 px-3 py-2 text-[11px] leading-relaxed text-charcoal-600">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mantis" strokeWidth={1.75} />
        <span>
          <span className="font-semibold text-charcoal-800">Your file never leaves this machine.</span> The workbook is read
          in your browser, not uploaded to a server. Nothing is stored, so closing this tab discards it.
        </span>
      </p>

      {environment ? (
        <EnvironmentSummary
          environment={environment}
          onRemove={() => {
            onSet(null);
            setError(null);
          }}
        />
      ) : (
        <>
          {/* Manual source pick, using the shared chip styling so it reads the
              same as the licensing and deal-type selectors above. */}
          <div>
            <p className="mb-1 text-[11px] font-semibold text-charcoal-600">
              Export type <span className="font-normal text-charcoal-400">(match your file)</span>
            </p>
            <div className="grid grid-cols-3 gap-2">
              {ENV_SOURCES.map((s) => {
                const selected = source === s.value;
                return (
                  <button key={s.value} type="button" onClick={() => setSource(s.value)} aria-pressed={selected} className={toggleClass(selected)}>
                    <span className={`flex h-4 w-4 items-center justify-center rounded-full border ${selected ? "border-iris-500 bg-iris-500 text-white" : "border-charcoal-300"}`}>
                      {selected ? <Check className="h-3 w-3" /> : null}
                    </span>
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>

          {parsing ? (
            <EnvironmentReadingSkeleton />
          ) : (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                if (!dragging) setDragging(true);
              }}
              onDragEnter={(e) => {
                e.preventDefault();
                if (!dragging) setDragging(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                setDragging(false);
              }}
              onDrop={onDrop}
              aria-label="Upload or drop a Collector, RVTools or LiveOptics Excel export"
              className={`flex w-full flex-col items-start gap-2 rounded-xl border-2 border-dashed p-4 text-left ${TACTILE} active:scale-[0.99] ${
                dragging
                  ? "scale-[1.005] border-iris-500 bg-iris-100 ring-4 ring-iris-200/60"
                  : "border-charcoal-300 bg-white hover:-translate-y-px hover:border-iris-400 hover:bg-iris-50/40"
              }`}
            >
              <span className={`flex h-9 w-9 items-center justify-center rounded-lg text-iris-600 ${TACTILE} ${dragging ? "scale-105 bg-iris-200" : "bg-iris-100"}`}>
                <FileSpreadsheet className="h-5 w-5" strokeWidth={1.75} />
              </span>
              <span className="text-xs font-semibold text-charcoal-800">
                {dragging ? "Drop to read the estate" : "Drop an Excel export, or click to browse"}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] text-charcoal-400">
                <Upload className="h-3 w-3" strokeWidth={1.75} /> .xlsx or .xls, up to 30 MB
              </span>
            </button>
          )}

          {error ? (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs leading-relaxed text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
            >
              <X className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}

// Compact read-out of a parsed estate. Hairline-ruled rows rather than a grid of
// boxes, matching the rest of the editor column. Every figure is read straight
// off the ParsedEnvironment so it can never disagree with the Simple Sizer.
function EnvironmentSummary({ environment, onRemove }: { environment: CurrentEnvironment; onRemove: () => void }) {
  const p = environment.parsed;
  const rows: { k: string; v: string; sub?: string }[] = [
    { k: "Source", v: ENV_SOURCE_LABEL[environment.source] },
    { k: "Clusters", v: fmtInt(p.clusters) },
    { k: "Hosts", v: fmtInt(p.hosts) },
    {
      k: "VMs",
      v: fmtInt(p.all.vms),
      sub: p.powerStateKnown ? `${fmtInt(p.poweredOn.vms)} on · ${fmtInt(p.poweredOff.vms)} off` : "power state not in export",
    },
    { k: "Total cores", v: fmtInt(p.totalCpuCores) },
    { k: "Memory", v: fmtRam(p.totalMemoryGiB) },
  ];

  return (
    <div className="rounded-xl border border-iris-200 bg-iris-50/60 p-2.5">
      <div className="flex items-center gap-2">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white text-iris-600 ring-1 ring-iris-200">
          <FileSpreadsheet className="h-3 w-3" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1 truncate text-xs font-semibold text-charcoal-800" title={environment.sourceFile}>
          {environment.sourceFile}
        </span>
        <button
          type="button"
          onClick={onRemove}
          className={`rounded bg-transparent text-charcoal-400 hover:text-rose-600 ${TACTILE}`}
          aria-label="Remove current environment"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <dl className="mt-2 divide-y divide-charcoal-100 border-t border-charcoal-200/70 text-[11px]">
        {rows.map((r) => (
          <div key={r.k} className="flex items-baseline justify-between gap-3 py-1.5">
            <dt className="shrink-0 text-charcoal-500">{r.k}</dt>
            <dd className="min-w-0 text-right">
              <span className="font-semibold tabular-nums text-charcoal-900">{r.v}</span>
              {r.sub ? <span className="ml-1.5 text-[10px] font-normal text-charcoal-400">{r.sub}</span> : null}
            </dd>
          </div>
        ))}
      </dl>

      <p className="mt-2 text-[10px] leading-relaxed text-charcoal-400">
        Read and held in this browser tab only. It will anchor the Current environment deck section.
      </p>
    </div>
  );
}

// Loading state for the estate parse: a shimmer skeleton over the breathing
// dots, never a generic spinner (per the design skill).
function EnvironmentReadingSkeleton() {
  return (
    <div className="rounded-xl border border-charcoal-200 bg-white p-4" aria-busy="true" aria-live="polite">
      <div className="flex items-center gap-2">
        <WorkingDots className="text-iris-500" />
        <span className="text-xs font-medium text-charcoal-600">Reading the export</span>
      </div>
      <div className="mt-3 space-y-2">
        <div className="sizer-shimmer h-2.5 w-2/3 rounded-full bg-charcoal-100" />
        <div className="sizer-shimmer h-2.5 w-1/2 rounded-full bg-charcoal-100" />
        <div className="sizer-shimmer h-2.5 w-3/4 rounded-full bg-charcoal-100" />
      </div>
    </div>
  );
}

// Flows and replica capacity come from the Sizer export. The replication the
// design was built with is the one thing the export omits, so it is one choice.
function DrEditor({ doc, patch }: { doc: ProposalDoc; patch: (u: (d: ProposalDoc) => ProposalDoc) => void }) {
  const flows = drFlowsOf(doc);
  const issues = drLicensingIssues(doc, flows);
  const replication = drReplicationOf(doc);

  if (!flows.length) {
    return (
      <p className="text-[11px] leading-relaxed text-charcoal-500">
        The Sizer export has no DR replicas, so the deck carries no replication slide.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <label className="block space-y-0.5">
        <span className="text-[10px] text-charcoal-500">Replication, as built in Sizer</span>
        <select
          value={replication ?? ""}
          onChange={(e) => patch((d) => ((d.drReplication = (e.target.value || undefined) as ReplicationType | undefined), d))}
          className="w-full text-xs"
        >
          <option value="">Not specified</option>
          {REPLICATION_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label} ({t.rpo})</option>)}
        </select>
      </label>
      {flows.map((f) => (
        <div key={drFlowKey(f)} className="rounded-xl border border-charcoal-200 bg-white p-2.5">
          <p className="text-xs font-semibold text-charcoal-800">
            {f.source} <span className="text-iris-500">→</span> {f.target}
          </p>
          <p className="mt-0.5 text-[11px] text-charcoal-500">
            {fmtInt(f.vms)} VMs · {fmtInt(f.vCpus)} vCPU · {fmtRam(f.ramGiB)} RAM · {fmtStorage(f.storageTiB)} protected
          </p>
        </div>
      ))}
      {replication ? (
        <p className="text-[10px] text-charcoal-400">Licensing: {replicationRequirement(basePlatformLine(doc), replication)}</p>
      ) : null}
      {issues.length ? (
        <ul role="alert" className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] leading-snug text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          {issues.map((issue) => <li key={issue}>{issue}</li>)}
        </ul>
      ) : null}
      <SoftwareOptionsLink />
    </div>
  );
}

// Every licensing claim in the builder traces back to this page.
function SoftwareOptionsLink() {
  return (
    <a href={SOFTWARE_OPTIONS_URL} target="_blank" rel="noreferrer" className="block text-[10px] font-medium text-iris-600 hover:underline">
      Source: Nutanix Cloud Platform software options
    </a>
  );
}

// The recommended option's software lives on the doc; an alternate's on its
// option. Alternates are edited through a doc-shaped view of their own scope,
// so one editor (and its Edge / VDI checks) serves every option.
function optionScopeView(d: ProposalDoc, optionId: string): ProposalDoc | null {
  const o = d.hardwareOptions.find((x) => x.id === optionId);
  if (!o || o.recommended) return null;
  const lic = o.licensing ?? defaultLicensing(o.scenario);
  return { ...d, scenario: o.scenario, licensing: { ...d.licensing, termYears: lic.termYears, lines: lic.lines }, meta: { ...d.meta, supportTerm: lic.supportTerm } };
}

function SoftwareScopeEditor({ doc, patch }: { doc: ProposalDoc; patch: (u: (d: ProposalDoc) => ProposalDoc) => void }) {
  const [optionId, setOptionId] = useState<string | null>(null);
  const multi = doc.hardwareOptions.length > 1;
  const current = doc.hardwareOptions.find((o) => o.id === optionId) ?? recommendedOption(doc);
  const view = current ? optionScopeView(doc, current.id) : null;
  const scopedPatch = (u: (d: ProposalDoc) => ProposalDoc) =>
    patch((d) => {
      const v = current ? optionScopeView(d, current.id) : null;
      if (!v || !current) return u(d);
      const next = u(v);
      const target = d.hardwareOptions.find((x) => x.id === current.id);
      if (target) target.licensing = { termYears: next.licensing.termYears, lines: next.licensing.lines, supportTerm: next.meta.supportTerm };
      return d;
    });
  const shown = view ?? doc;
  const edit = view ? scopedPatch : patch;

  return (
    <div className="space-y-2">
      {multi ? (
        <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-charcoal-300 bg-white p-1 text-xs" role="tablist" aria-label="Software scope for">
          {doc.hardwareOptions.map((o) => {
            const active = current?.id === o.id;
            return (
              <button
                key={o.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setOptionId(o.id)}
                className={`rounded-lg px-2.5 py-1 font-semibold ${TACTILE} ${active ? "bg-iris-100 text-iris-700 ring-1 ring-iris-200" : "bg-transparent text-charcoal-600 hover:bg-charcoal-100"}`}
              >
                <span className="flex items-center gap-1">
                  {optionTitle(o)}
                  {o.recommended ? <Star className="h-3 w-3 fill-current text-iris-500" strokeWidth={1.75} /> : null}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
      <LicensingEditor doc={shown} patch={edit} />
      <Field label="Support term" value={shown.meta.supportTerm} onChange={(v) => edit((d) => ((d.meta.supportTerm = v), d))} />
      {multi ? (
        <p className="text-[10px] leading-relaxed text-charcoal-400">
          Each option starts from the editions, quantities and terms in its own Sizer export.
        </p>
      ) : null}
    </div>
  );
}

function LicensingEditor({ doc, patch }: { doc: ProposalDoc; patch: (u: (d: ProposalDoc) => ProposalDoc) => void }) {
  const lines = doc.licensing.lines;
  const scenario = doc.scenario;
  const clusterNames = scenario.clusters.map((c) => c.name);
  const multiCluster = clusterNames.length > 1;
  const baseLines = lines.filter((l) => isBasePlatform(l.product));
  const addonLines = lines.filter((l) => !isBasePlatform(l.product));

  // Edge / VDI rules and notes show when any cluster is on that platform; an
  // add-on is only off-limits when every cluster is.
  const edgeBase = baseLines.some((l) => l.product === "EdgeInfrastructure");
  const vdiBase = baseLines.some((l) => l.product === "EUC");
  const allEdge = baseLines.length > 0 && baseLines.every((l) => l.product === "EdgeInfrastructure");
  const allVdi = baseLines.length > 0 && baseLines.every((l) => l.product === "EUC");
  const edgeIssues = [...licenseCoverageIssues(doc), ...edgeLicensingIssues(doc), ...vdiLicensingIssues(doc)];

  const setLines = (u: (ls: LicenseLine[], d: ProposalDoc) => LicenseLine[]) =>
    patch((d) => {
      d.licensing.lines = u(d.licensing.lines, d);
      const nci = primaryBaseLine(d.licensing.lines.filter((l) => l.product === "CloudInfrastructure"), d.scenario);
      if (nci) d.meta.edition = nci.tier as EditionKey;
      return d;
    });

  const updateLine = (id: string, mut: (l: LicenseLine) => void) =>
    setLines((ls, d) =>
      ls.map((l) => {
        if (l.id !== id) return l;
        const before = l.qty;
        const next = { ...l };
        mut(next);
        // NCM-Edge is quoted at the same quantity as the NCI-Edge it manages.
        if (next.product === "EdgeInfrastructure") {
          const ncmEdge = ls.find((x) => x.product === "EdgeManager" && lineClusters(x, d.scenario).join() === lineClusters(next, d.scenario).join());
          if (ncmEdge && ncmEdge.qty === before) ncmEdge.qty = next.qty;
        }
        return next;
      }),
    );
  const setTerm = (n: number) =>
    patch((d) => ((d.licensing.termYears = Math.max(1, Math.round(n) || 1)), d));

  // Add-on chips toggle a product on (scoped to the clusters that can run it)
  // or off (every line of it).
  const toggleAddon = (product: LicenseProductKey) =>
    setLines((ls, d) => (ls.some((l) => l.product === product) ? ls.filter((l) => l.product !== product) : addAddonLine(ls, d.scenario, product)));

  // The NCM chip offers whichever NCM variants pair with the base platforms in use.
  const addonChoices = LICENSE_PRODUCT_ORDER.flatMap((p) => (p === "CloudManager" ? managerChoices(lines) : [p]));

  return (
    <div className="rounded-2xl border border-charcoal-200 bg-charcoal-50/60 p-3.5">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-bold uppercase tracking-wide text-iris-700">Included software</p>
        <label className="flex items-center gap-1.5 text-xs font-medium text-charcoal-600">
          Term
          <input type="number" min={1} value={doc.licensing.termYears} onChange={(e) => setTerm(Number(e.target.value))} className="w-14 text-center" />
          yrs
        </label>
      </div>

      {multiCluster ? (
        <p className="mb-2 text-[11px] leading-snug text-charcoal-500">
          Each cluster takes one base platform. Tap a cluster on a base line to move it there, or tap a selected one to license it on its own line
          (e.g. a witness on NCI-Edge). Quantities still at their default follow the clusters in scope.
        </p>
      ) : null}

      <div className="space-y-2">
        {[...baseLines, ...addonLines].map((l) => {
          const cat = LICENSE_CATALOG[l.product];
          const base = isBasePlatform(l.product);
          const conceptIcon = productConceptIcon(l.product);
          const covered = lineClusters(l, scenario);
          const removable = !base || baseLines.length > 1;
          const inScope =
            l.unit === "cores" ? `${fmtInt(clusterCores(scenario, covered))} cores in scope` : l.unit === "VMs" ? `${fmtInt(defaultQtyFor(scenario, "VMs", covered))} VMs quoted by Sizer in scope` : null;
          return (
            <div key={l.id} className={`rounded-xl border p-2.5 ${base ? "border-iris-200 bg-iris-50/60" : "border-charcoal-200 bg-white"}`}>
              <div className="flex items-center gap-2">
                {/* Brand icon where one exists; NCI-VDI, NDL, Agent Gateway and Edge use a concept icon, else a text badge. */}
                {hasBrandIcon(l.product) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={getProductIcon(l.product, "Color", "abbreviated")} alt={cat.label} className="h-5 w-5 shrink-0 object-contain" />
                ) : conceptIcon ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={conceptIcon} alt={cat.label} className="h-5 w-5 shrink-0 object-contain" />
                ) : (
                  <span className="flex h-5 shrink-0 items-center rounded bg-iris-600 px-1.5 text-[10px] font-extrabold text-white">{cat.label}</span>
                )}
                <span className="text-xs font-semibold text-charcoal-800">{cat.label}{base ? " (base)" : ""}</span>
                <span className="ml-auto truncate text-[11px] text-charcoal-500">{cat.category}</span>
                {removable ? (
                  <button
                    onClick={() => setLines((ls, d) => removeLicenseLine(ls, d.scenario, l.id))}
                    className={`rounded bg-transparent text-charcoal-400 hover:text-rose-600 ${TACTILE}`}
                    aria-label="Remove line"
                    title={base ? "Remove this base line; its clusters move to the main base platform" : "Remove line"}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              {base ? (
                <div className="mt-1.5 grid grid-cols-3 gap-1.5" role="group" aria-label="Base platform">
                  {BASE_PLATFORMS.map((p) => {
                    const selected = l.product === p;
                    return (
                      <button key={p} type="button" onClick={() => setLines((ls, d) => setLinePlatform(ls, d.scenario, l.id, p))} aria-pressed={selected} className={toggleClass(selected)}>
                        <span className={`flex h-3.5 w-3.5 items-center justify-center rounded-full border ${selected ? "border-iris-500 bg-iris-500 text-white" : "border-charcoal-300"}`}>
                          {selected ? <Check className="h-2.5 w-2.5" /> : null}
                        </span>
                        {LICENSE_CATALOG[p].label}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {/* Tier descriptor, e.g. "NCI Pro: Rich data services, resilience and management features". */}
              <p className="mt-1 text-[11px] leading-snug text-charcoal-500">
                <span className="font-semibold text-iris-700">{cat.label} {l.tier}:</span> {licenseBlurb(l.product, l.tier)}
              </p>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-charcoal-500">Tier / edition</span>
                  <select value={l.tier} onChange={(e) => updateLine(l.id, (x) => { x.tier = e.target.value; x.unit = licenseUnit(x.product, x.tier); })} className="w-full text-xs">
                    {cat.tiers.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-charcoal-500">Quantity ({l.unit})</span>
                  <input type="number" min={0} value={l.qty} onChange={(e) => updateLine(l.id, (x) => { x.qty = Number(e.target.value) || 0; })} className="w-full text-xs" />
                </label>
              </div>

              {multiCluster ? (
                <div className="mt-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-charcoal-500">Clusters</span>
                    {covered.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => setLines((ls, d) => splitLineByCluster(ls, d.scenario, l.id))}
                        className={`rounded bg-transparent text-[10px] font-semibold text-iris-700 hover:underline ${TACTILE}`}
                        title="One line per cluster, so each can take its own tier and quantity"
                      >
                        Split by cluster
                      </button>
                    ) : null}
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-1">
                    {clusterNames.map((n) => {
                      const on = covered.includes(n);
                      const title = base
                        ? on
                          ? covered.length > 1 ? `License ${n} on its own line` : `${n} is licensed here`
                          : `Move ${n} to this base platform`
                        : on
                          ? covered.length > 1 ? `Remove ${n} from this line` : `${n} is the only cluster on this line`
                          : `Add ${n} to this line`;
                      return (
                        <button
                          key={n}
                          type="button"
                          aria-pressed={on}
                          title={title}
                          onClick={() => setLines((ls, d) => toggleLineCluster(ls, d.scenario, l.id, n))}
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${TACTILE} ${on ? "border-iris-300 bg-iris-100 text-iris-700" : "border-charcoal-200 bg-white text-charcoal-400 hover:text-charcoal-700"}`}
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>
                  {inScope ? <p className="mt-0.5 text-[10px] text-charcoal-400">{inScope}</p> : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <p className="mb-1 mt-3 text-[11px] font-semibold text-charcoal-600">Add-on software <span className="font-normal text-charcoal-400">(tap to include)</span></p>
      <div className="flex flex-wrap gap-1.5">
        {addonChoices.map((p) => {
          const added = addonLines.some((l) => l.product === p);
          const unavailable = !added && ((allEdge && EDGE_UNSUPPORTED_ADDONS.includes(p)) || (allVdi && VDI_UNSUPPORTED_ADDONS.includes(p)));
          return (
            <button
              key={p}
              type="button"
              onClick={() => toggleAddon(p)}
              aria-pressed={added}
              disabled={unavailable}
              title={unavailable ? `Not available with ${allEdge ? "NCI-Edge" : "NCI-VDI"}` : undefined}
              className={`${toggleClass(added)} disabled:cursor-not-allowed disabled:opacity-40`}
            >
              {added ? <Check className="h-3 w-3 text-iris-500" /> : <span className="text-charcoal-400">+</span>}
              {LICENSE_CATALOG[p].label}
            </button>
          );
        })}
      </div>

      {edgeBase ? (
        <ul className="mt-3 space-y-0.5 rounded-xl border border-charcoal-200 bg-white p-2.5 text-[11px] leading-snug text-charcoal-500">
          <li>· Licensed per VM, for clusters running up to {EDGE_LIMITS.maxVmsPerCluster} concurrently powered-on VMs.</li>
          <li>
            · Up to {EDGE_LIMITS.maxNodesPerCluster} nodes and {EDGE_LIMITS.maxVmsPerCluster} VMs per cluster, {EDGE_LIMITS.maxMemoryPerVmGiB} GB memory allocation per VM.
          </li>
          <li>· Term license, {EDGE_LIMITS.minTermMonths} months to 5 years, on a dedicated Edge cluster with no core-based licensing.</li>
          <li>· {EDGE_LIMITS.includedNusTiBPerCluster} TiB of Unified Storage included per cluster; more is a per-TiB add-on.</li>
          <li>· Nutanix system VMs (CVMs, PCVMs, FSVMs) need no license; non-Nutanix system VMs such as vSphere vCLS do.</li>
          <li>· Disaster Recovery sites require separate licensing.</li>
          <li>· No Cloud Native or Database Service add-ons. Advanced Replication and Security add-on features require Ultimate. No add-ons on NCI-Edge Pro.</li>
        </ul>
      ) : null}

      {vdiBase ? (
        <ul className="mt-3 space-y-0.5 rounded-xl border border-charcoal-200 bg-white p-2.5 text-[11px] leading-snug text-charcoal-500">
          <li>· Licensed per user, on the peak number of concurrent user sessions.</li>
          <li>· Term license, 6 months to 5 years, on a dedicated VDI cluster with no core-based licensing; no non-VDI workloads.</li>
          <li>· Unified Storage built in (Starter 5 TiB, Pro 50 GB per user, Ultimate 100 GB per user), more as a per-TiB add-on.</li>
          <li>· No additional license cost for the DR site. Public cloud use requires Ultimate.</li>
          <li>· No Cloud Native or Database Service add-ons. Advanced Replication and Security add-on features require Ultimate. No add-ons on VDI Pro.</li>
        </ul>
      ) : null}

      {edgeIssues.length ? (
        <ul role="alert" className="mt-2 space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] leading-snug text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          {edgeIssues.map((issue) => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      ) : null}

      <p className="mt-2 text-[11px] text-charcoal-500">Scope only. Commercial pricing is handled in a separate quote.</p>
      <SoftwareOptionsLink />
    </div>
  );
}
