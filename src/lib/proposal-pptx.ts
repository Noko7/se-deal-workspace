import { HEALTH, NUTANIX, NUTANIX_FONT } from "./nutanix-brand";
import {
  basePlatformLabel,
  basePlatformLine,
  capacityRows,
  cpuSummary,
  drPairs,
  drReplicationOf,
  formatPct,
  hardwareRollup,
  implementationPlanOf,
  memorySummary,
  nodeCores,
  nodeRawStorageTB,
  optionComparison,
  optionDifferences,
  optionLayoutOf,
  proposalHelpers,
  purchasedProducts,
  recommendedOption,
  replicationRequirement,
  replicationTypeOf,
  storageSummary,
  type CurrentEnvironment,
  type HardwareOption,
  type ProposalDoc,
  dealTypeOf,
  executiveSummaryOf,
  licensingOf,
  licensingDiffers,
  optionTitle,
  storageOf,
  baseLabelOf,
  baseLabelsOf,
  primaryBaseLine,
  lineScopeLabel,
} from "./proposal-doc";
import {
  environmentClusters,
  environmentRollup,
  hostGroups,
  migrationComparison,
  osDistribution,
} from "./proposal-environment";
import { fmtRam } from "./sizer-format";
import { sizerLicenseParts, type DrFlow, type ProposalCluster, type ProposalScenario } from "./sizer-import";
import { isBasePlatform, LICENSE_CATALOG, licenseSkuCode, type LicenseProductKey } from "./license-catalog";
import { drivesPerNode, emptyDriveSlots, platformSpecFor } from "./hardware-images";
import type { ProductKey } from "./nutanix-icons";
import { allLicensingPages, licensingPagesFor, PRODUCT_LICENSING, type ProductLicensing } from "./product-editions";
import type { Cell } from "./nci-editions";
import { blankImplementationPlan, NCI_EDITIONS_SOURCE as SOFTWARE_OPTIONS_URL, SUPPORT_PROGRAMS } from "./nci-editions";
import { TRAINING_BOOTCAMP, TRAINING_CLOSING, TRAINING_COURSES, TRAINING_COURSES_INTRO, TRAINING_RESOURCES } from "./proposal-training";

// An image plus its intrinsic pixel dimensions, so the exporter can place it at
// the correct aspect ratio (no stretching / squashing) regardless of the box.
export type ImgAsset = { data: string; w: number; h: number };

export type ProposalBrandImages = {
  productIcons?: Partial<Record<ProductKey, ImgAsset>>; // purchased-product icons
  coverBg?: ImgAsset; // Nutanix brand-template title background (16:9)
  sectionBg?: ImgAsset; // brand-template section-divider background (16:9)
  wordmarkWhite?: ImgAsset; // white NUTANIX wordmark (for dark covers)
  markBlack?: ImgAsset; // black Nutanix "X" mark (for light content slides)
  pureLogo?: ImgAsset; // external-storage partner (Pure Storage) logo
};

// Client-side .pptx exporter for the proposal deck, built on pptxgenjs in the
// official Nutanix brand style (16:9, Montserrat, brand palette).
//
// Layout rules this file holds itself to:
//   * Every stacked block derives its y from a declared row pitch, and every
//     row's content height is provably shorter than that pitch. Nothing is
//     eyeballed, so no two text boxes can collide.
//   * Filled containers are used only where elevation means something. Grouping
//     is done with hairline rules and negative space instead of boxing
//     everything in rounded cards.
//   * Purple is the single accent. Coral appears only to flag a genuine
//     exception (a resource sized past 100%).

const { fmtInt, tb } = proposalHelpers;

const PAGE_W = 13.333;
const PAGE_H = 7.5;
const MARGIN = 0.68;
const CONTENT_W = PAGE_W - MARGIN * 2;

// Vertical anchors shared by every content slide.
const RULE_Y = 1.62; // hairline under the slide title
const BODY_TOP = 1.86; // first line of slide content
const BODY_BOTTOM = 6.74; // last pixel content may occupy, above the footer
const BODY_H = BODY_BOTTOM - BODY_TOP;

// Neutral fills. Kept deliberately close to white so tinted blocks read as a
// change in paper rather than as a coloured card.
const TINT = "F7F5FE"; // faintest purple wash, for selected rows / zebra striping
const TRACK = "ECEAF4"; // utilization bar track

// Cluster capacity block. This is the part of the deck most likely to be read
// closely, so its geometry is declared rather than eyeballed. Each row stacks:
//   label 0.22  |  value + percentage 0.40  |  bar 0.10  |  detail 0.20
// which is 1.02in at its tallest, inside a 1.18in pitch. That 0.16in clearance
// is what guarantees no bar or caption can reach the row beneath it.
const CAP_ROW_PITCH = 1.18;
const CAP_LABEL_H = 0.22;
const CAP_VALUE_H = 0.4;
const CAP_BAR_OFFSET = 0.7; // from row top
const CAP_DETAIL_OFFSET = 0.84;

// Capability matrices are paginated by hand rather than by pptxgenjs autoPage,
// which spills overflow onto a bare slide with no title, rule or page number.
// 17 rows at 0.24in plus the header fit the body area with room for a wrap.
const MATRIX_ROWS_PER_PAGE = 17;

// Footnote band under licensing slides: the linked source line sits on the
// bottom, above the page footer; a long footnote stacks above it and costs the
// capability table one row per wrapped line.
const SOURCE_NOTE_BOTTOM = PAGE_H - 0.58;
const SOURCE_LINE_H = 0.22;
const FOOTNOTE_LINE_H = 0.15;
const FOOTNOTE_CHARS_PER_LINE = 180; // 8.5pt across the content width
const SOURCE_NOTE_INLINE_CHARS = 120;
const footnoteLines = (text: string) => (text.length > SOURCE_NOTE_INLINE_CHARS ? Math.ceil(text.length / FOOTNOTE_CHARS_PER_LINE) : 0);

const PART_WORDS = ["one", "two", "three", "four", "five", "six", "seven"];

// How the uploaded export is described on the current-estate slides.
const ENV_SOURCE_LABEL: Record<CurrentEnvironment["source"], string> = {
  collector_excel: "Nutanix Collector",
  rvtools: "RVTools",
  liveoptics: "LiveOptics",
};

type Slide = {
  addText: (t: unknown, o: unknown) => void;
  addShape: (s: unknown, o: unknown) => void;
  addTable: (rows: unknown, o: unknown) => void;
  addImage: (o: unknown) => void;
  background?: unknown;
};

export async function exportProposalToPptx(
  doc: ProposalDoc,
  logo: ImgAsset | null,
  nodeImages: Record<string, ImgAsset>,
  brand: ProposalBrandImages = {},
  nodeRearImages: Record<string, ImgAsset> = {},
): Promise<void> {
  const mod = await import("pptxgenjs");
  const PptxGenJS = mod.default;
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.author = "Nutanix SE Workspace";
  pptx.company = "Nutanix";
  pptx.title = `Solution Proposal for ${doc.meta.customer}`;

  const SHAPE = pptx.ShapeType;

  // Options always exist for documents built by buildProposalDoc; fall back to a
  // synthetic single option so an older saved doc still exports.
  const options: HardwareOption[] =
    doc.hardwareOptions?.length > 0
      ? doc.hardwareOptions
      : [
          {
            id: "hw_legacy",
            label: "Option A",
            name: `${doc.meta.vendor} platform`,
            vendor: doc.meta.vendor,
            sourceFile: null,
            recommended: true,
            scenario: doc.scenario,
          },
        ];
  const multiOption = options.length > 1;
  const recommended = recommendedOption(doc) ?? options[0];

  // --- primitives ------------------------------------------------------------

  type Box = { x: number; y: number; w: number; h: number };

  // Place an image contained within a box at its true aspect ratio (never
  // stretched). Aligns within the leftover space of the box.
  const placeImage = (
    slide: Slide,
    img: ImgAsset | null | undefined,
    box: Box,
    halign: "left" | "center" | "right" = "center",
    valign: "top" | "middle" | "bottom" = "middle",
  ) => {
    if (!img || !img.w || !img.h) return;
    const ar = img.w / img.h;
    let w = box.w;
    let h = w / ar;
    if (h > box.h) {
      h = box.h;
      w = h * ar;
    }
    const x = halign === "left" ? box.x : halign === "right" ? box.x + box.w - w : box.x + (box.w - w) / 2;
    const y = valign === "top" ? box.y : valign === "bottom" ? box.y + box.h - h : box.y + (box.h - h) / 2;
    slide.addImage({ data: img.data, x, y, w, h });
  };

  const hairline = (slide: Slide, x: number, y: number, w: number, color: string = NUTANIX.line) =>
    slide.addShape(SHAPE.line, { x, y, w, h: 0, line: { color, width: 0.75 } });

  // Small uppercase kicker in the accent colour. Used instead of coloured bars
  // and filled headers to introduce a block.
  const eyebrow = (slide: Slide, text: string, x: number, y: number, w: number, color: string = NUTANIX.purple) =>
    slide.addText(text.toUpperCase(), {
      x,
      y,
      w,
      h: 0.24,
      fontFace: NUTANIX_FONT.heading,
      fontSize: 9,
      bold: true,
      color,
      charSpacing: 2,
      valign: "middle",
    });

  let page = 0;
  const newSlide = () => {
    page += 1;
    return pptx.addSlide() as unknown as Slide;
  };

  // Section dividers are numbered in the order they are emitted, because the
  // current-estate section only exists when an environment export was uploaded.
  let partIndex = 0;
  const nextPart = () => `Part ${PART_WORDS[partIndex++] ?? String(partIndex)}`;

  // Standard content-slide chrome: kicker, title, optional subtitle, brand mark,
  // hairline, and footer. No filled header band — the rule carries the structure.
  const addChrome = (slide: Slide, kicker: string, title: string, subtitle?: string) => {
    eyebrow(slide, kicker, MARGIN, 0.46, 7.5);
    slide.addText(title, {
      x: MARGIN,
      y: 0.72,
      w: 9.6,
      h: 0.52,
      fontFace: NUTANIX_FONT.heading,
      fontSize: 25,
      bold: true,
      color: NUTANIX.ink,
      valign: "middle",
    });
    if (subtitle) {
      slide.addText(subtitle, {
        x: MARGIN,
        y: 1.26,
        w: 9.6,
        h: 0.28,
        fontFace: NUTANIX_FONT.body,
        fontSize: 11,
        color: NUTANIX.slate,
        valign: "middle",
      });
    }
    placeImage(slide, brand.markBlack, { x: PAGE_W - MARGIN - 0.56, y: 0.52, w: 0.56, h: 0.46 }, "right", "middle");
    hairline(slide, MARGIN, RULE_Y, CONTENT_W);
    slide.addText(`Nutanix Confidential  ·  ${doc.meta.customer}`, {
      x: MARGIN,
      y: PAGE_H - 0.44,
      w: 8,
      h: 0.26,
      fontFace: NUTANIX_FONT.body,
      fontSize: 8,
      color: NUTANIX.slate,
      valign: "middle",
    });
    slide.addText(String(page), {
      x: PAGE_W - MARGIN - 0.6,
      y: PAGE_H - 0.44,
      w: 0.6,
      h: 0.26,
      align: "right",
      fontFace: NUTANIX_FONT.body,
      fontSize: 8,
      color: NUTANIX.slate,
      valign: "middle",
    });
  };

  // Full-bleed divider that breaks the deck into readable parts.
  const addDivider = (kicker: string, title: string, blurb?: string) => {
    const slide = newSlide();
    slide.background = { color: NUTANIX.deepPurple };
    if (brand.sectionBg) slide.addImage({ data: brand.sectionBg.data, x: 0, y: 0, w: PAGE_W, h: PAGE_H });
    else if (brand.coverBg) slide.addImage({ data: brand.coverBg.data, x: 0, y: 0, w: PAGE_W, h: PAGE_H });

    // Left-weighted composition: the title sits on the first third, never centred.
    slide.addText(kicker.toUpperCase(), {
      x: 1.0,
      y: 3.06,
      w: 8,
      h: 0.28,
      fontFace: NUTANIX_FONT.body,
      fontSize: 11,
      color: NUTANIX.purpleBright,
      charSpacing: 3,
      valign: "middle",
    });
    // Option names run long ("Nutanix NX-8170A-G10 + NX-1175S-G10"), so the
    // title steps down in size to stay on one line inside its box.
    slide.addText(title, {
      x: 1.0,
      y: 3.42,
      w: 11.3,
      h: 0.92,
      fontFace: NUTANIX_FONT.display,
      fontSize: title.length > 44 ? 24 : title.length > 32 ? 30 : 40,
      color: "FFFFFF",
      valign: "middle",
    });
    slide.addShape(SHAPE.rect, { x: 1.0, y: 4.46, w: 1.5, h: 0.035, fill: { color: NUTANIX.purple }, line: { type: "none" } });
    if (blurb) {
      slide.addText(blurb, {
        x: 1.0,
        y: 4.7,
        w: 7.6,
        h: 0.7,
        fontFace: NUTANIX_FONT.body,
        fontSize: 13,
        color: NUTANIX.lavender,
        lineSpacingMultiple: 1.2,
        valign: "top",
      });
    }
  };

  // A horizontal strip of figures separated by hairlines rather than boxed into
  // cards. Numbers lead with weight; purple stays on the rule above them.
  const addMetricBand = (slide: Slide, y: number, metrics: { v: string; l: string }[]) => {
    if (!metrics.length) return;
    const colW = CONTENT_W / metrics.length;
    slide.addShape(SHAPE.rect, { x: MARGIN, y, w: CONTENT_W, h: 0.03, fill: { color: NUTANIX.purple }, line: { type: "none" } });
    metrics.forEach((m, i) => {
      const x = MARGIN + i * colW;
      if (i > 0) {
        slide.addShape(SHAPE.line, { x, y: y + 0.18, w: 0, h: 1.0, line: { color: NUTANIX.line, width: 0.75 } });
      }
      slide.addText(m.v, {
        x: x + 0.22,
        y: y + 0.24,
        w: colW - 0.44,
        h: 0.52,
        fontFace: NUTANIX_FONT.heading,
        fontSize: 24,
        bold: true,
        color: NUTANIX.ink,
        valign: "middle",
      });
      slide.addText(m.l.toUpperCase(), {
        x: x + 0.22,
        y: y + 0.8,
        w: colW - 0.44,
        h: 0.26,
        fontFace: NUTANIX_FONT.body,
        fontSize: 8.5,
        color: NUTANIX.slate,
        charSpacing: 1.4,
        valign: "middle",
      });
    });
  };

  // A utilization gauge. Square ends keep the geometry honest at small fills —
  // a rounded cap on a 2%-wide bar reads as a blob and overstates the value.
  const addUtilizationBar = (slide: Slide, x: number, y: number, w: number, pct: number) => {
    const H = 0.1;
    slide.addShape(SHAPE.rect, { x, y, w, h: H, fill: { color: TRACK }, line: { type: "none" } });
    const over = pct > 100;
    const fillW = (Math.min(Math.max(pct, 0), 100) / 100) * w;
    // A zero-width shape is skipped outright rather than drawn as a sliver.
    if (fillW <= 0.005) return;
    slide.addShape(SHAPE.rect, {
      x,
      y,
      w: fillW,
      h: H,
      fill: { color: over ? NUTANIX.coral : NUTANIX.purple },
      line: { type: "none" },
    });
  };

  const tableHeader = (labels: string[], aligns: ("left" | "right" | "center")[] = []) =>
    labels.map((h, ci) => ({
      text: h,
      options: {
        bold: true,
        color: NUTANIX.ink,
        fill: { color: "FFFFFF" },
        fontFace: NUTANIX_FONT.body,
        fontSize: 10,
        align: aligns[ci] ?? (ci === 0 ? "left" : "left"),
        valign: "middle",
        border: [
          { type: "none" },
          { type: "none" },
          { type: "solid", color: NUTANIX.purple, pt: 1.25 },
          { type: "none" },
        ],
      },
    }));

  // --- 1. Cover --------------------------------------------------------------
  {
    const slide = newSlide();
    slide.background = { color: NUTANIX.deepPurple };
    if (brand.coverBg) {
      slide.addImage({ data: brand.coverBg.data, x: 0, y: 0, w: PAGE_W, h: PAGE_H });
    } else {
      slide.addShape(SHAPE.rect, { x: 0, y: 0, w: PAGE_W, h: PAGE_H, fill: { color: NUTANIX.deepPurple }, line: { type: "none" } });
    }
    placeImage(slide, brand.wordmarkWhite, { x: 1.0, y: 0.7, w: 3.4, h: 0.5 }, "left", "middle");
    placeImage(slide, logo, { x: PAGE_W - 1.0 - 3.0, y: 0.62, w: 3.0, h: 0.7 }, "right", "middle");

    slide.addText(dealTypeOf(doc) === "refresh" ? "REFRESH PROPOSAL" : doc.options?.externalStorage ? "STORAGE PROPOSAL" : "SOLUTION PROPOSAL", {
      x: 1.0,
      y: 2.62,
      w: 11,
      h: 0.34,
      fontFace: NUTANIX_FONT.body,
      fontSize: 13,
      color: NUTANIX.purpleBright,
      charSpacing: 3.4,
      valign: "middle",
    });
    slide.addText(doc.meta.customer, {
      x: 1.0,
      y: 3.04,
      w: 11.3,
      h: 1.16,
      fontFace: NUTANIX_FONT.heading,
      fontSize: 42,
      bold: true,
      color: "FFFFFF",
      valign: "middle",
    });
    slide.addShape(SHAPE.rect, { x: 1.0, y: 4.32, w: 1.5, h: 0.035, fill: { color: NUTANIX.purple }, line: { type: "none" } });
    slide.addText(`${doc.meta.opportunityName ? doc.meta.opportunityName + "  ·  " : ""}${doc.meta.dateLabel}`, {
      x: 1.0,
      y: 4.54,
      w: 11,
      h: 0.32,
      fontFace: NUTANIX_FONT.body,
      fontSize: 13,
      color: NUTANIX.lavender,
      valign: "middle",
    });
    const contactLines = doc.contacts
      .filter((c) => c.name || c.email)
      .map((c) => `${c.name}${c.title ? ", " + c.title : ""}${c.email ? "  ·  " + c.email : ""}${c.phone ? "  ·  " + c.phone : ""}`);
    slide.addText(contactLines.join("\n") || `Prepared by ${doc.meta.preparedBy}`, {
      x: 1.0,
      y: 5.12,
      w: 11,
      h: 1.1,
      fontFace: NUTANIX_FONT.body,
      fontSize: 12,
      color: NUTANIX.lilac,
      lineSpacingMultiple: 1.24,
      valign: "top",
    });
  }

  // --- 2. Executive summary --------------------------------------------------
  // Narrative on a comfortable measure at the left; what is licensed on the
  // right. With several options the right column lists each option's software
  // and terms, and the figures below become a per-option table, so no number
  // is left without the option it describes.
  {
    const slide = newSlide();
    addChrome(slide, "Overview", "Executive Summary", doc.meta.opportunityName ?? undefined);

    const summary = executiveSummaryOf(doc);
    const summaryH = multiOption ? 2.5 : 2.2;
    slide.addText(summary, {
      x: MARGIN,
      y: BODY_TOP,
      w: 7.7,
      h: summaryH,
      fontFace: NUTANIX_FONT.body,
      fontSize: summary.length > 640 ? 11.5 : summary.length > 460 ? 12.5 : 13.5,
      color: NUTANIX.ink,
      lineSpacingMultiple: 1.25,
      valign: "top",
    });

    // "Licensed as": one line per base platform ("NCI Ultimate", then
    // "+ NCI-Edge Starter"), so a mixed design never breaks mid-name, and each
    // entry is as tall as its lines. Text boxes are sized to their content
    // because PowerPoint only applies shrink-to-fit once the text is edited.
    const asideX = MARGIN + 8.3;
    const asideW = CONTENT_W - 8.3;
    const textX = asideX + 0.24;
    const textW = asideW - 0.24;
    const shown = options.slice(0, 3);
    const termsOf = (years: number, support: string) => `${years}-year subscription  ·  ${support}`;
    // Characters per line at a font size, for Montserrat across textW.
    const perLine = (pt: number, bold: boolean) => Math.floor(textW / ((pt / 72) * (bold ? 0.62 : 0.54)));
    const linesFor = (text: string, pt: number, bold: boolean) => Math.max(1, Math.ceil(text.length / perLine(pt, bold)));
    const lineH = (pt: number) => (pt / 72) * 1.25;

    type Entry = { title: string | null; bases: string[]; terms: string };
    const entries: Entry[] = multiOption
      ? shown.map((o) => {
          const lic = licensingOf(doc, o);
          const bases = baseLabelsOf(lic.lines, o.scenario);
          return { title: optionTitle(o), bases: bases.length ? bases : [basePlatformLabel(doc)], terms: termsOf(lic.termYears, lic.supportTerm) };
        })
      : [{ title: null, bases: (() => { const b = baseLabelsOf(doc.licensing.lines, doc.scenario); return b.length ? b : [basePlatformLabel(doc)]; })(), terms: termsOf(doc.licensing.termYears, doc.meta.supportTerm) }];

    // Styles from roomiest to most compact; the first that fits above the
    // figures below is used.
    const limit = (multiOption ? 4.62 : 4.66) - 0.14;
    const styles = multiOption
      ? [
          { title: 11, base: 13, terms: 9.5, gap: 0.14 },
          { title: 10, base: 11.5, terms: 9, gap: 0.08 },
          { title: 9, base: 10, terms: 8.5, gap: 0.04 },
        ]
      : [
          { title: 0, base: 20, terms: 11, gap: 0 },
          { title: 0, base: 16, terms: 10, gap: 0 },
          { title: 0, base: 13, terms: 9.5, gap: 0 },
        ];
    const entryH = (e: Entry, st: (typeof styles)[number]) =>
      (e.title ? lineH(st.title) + 0.02 : 0) +
      e.bases.reduce((h, b, i) => h + linesFor(i ? `+ ${b}` : b, st.base, true) * lineH(st.base), 0) +
      0.04 +
      linesFor(e.terms, st.terms, false) * lineH(st.terms) +
      st.gap;
    const top = BODY_TOP + 0.32;
    const style = styles.find((st) => top + entries.reduce((h, e) => h + entryH(e, st), 0) <= limit) ?? styles[styles.length - 1];
    const contentH = entries.reduce((h, e) => h + entryH(e, style), 0);

    slide.addShape(SHAPE.rect, { x: asideX, y: BODY_TOP, w: 0.035, h: 0.32 + contentH, fill: { color: NUTANIX.purple }, line: { type: "none" } });
    eyebrow(slide, "Licensed as", textX, BODY_TOP, textW);
    let y = top;
    for (const e of entries) {
      if (e.title) {
        const h = lineH(style.title);
        slide.addText(e.title, { x: textX, y, w: textW, h, fontFace: NUTANIX_FONT.heading, fontSize: style.title, bold: true, color: NUTANIX.purple, valign: "middle", margin: 0 });
        y += h + 0.02;
      }
      e.bases.forEach((b, i) => {
        const text = i ? `+ ${b}` : b;
        const h = linesFor(text, style.base, true) * lineH(style.base);
        slide.addText(text, { x: textX, y, w: textW, h, fontFace: NUTANIX_FONT.heading, fontSize: style.base, bold: true, color: NUTANIX.ink, valign: "top", margin: 0 });
        y += h;
      });
      y += 0.04;
      const th = linesFor(e.terms, style.terms, false) * lineH(style.terms);
      slide.addText(e.terms, { x: textX, y, w: textW, h: th, fontFace: NUTANIX_FONT.body, fontSize: style.terms, color: NUTANIX.gray, valign: "top", margin: 0 });
      y += th + style.gap;
    }

    if (multiOption) {
      // Header 0.34 + up to 3 rows at 0.34: ends by 5.98, inside BODY_BOTTOM.
      const header = tableHeader(["Option", "Hardware", "Nodes", "CPU cores", "Memory", "Usable", "Raw", "Clusters"], ["left", "left", "right", "right", "right", "right", "right", "right"]);
      const rows = shown.map((o, ri) => {
        const t = o.scenario.totals;
        const cell = (text: string, opt: Record<string, unknown> = {}) => ({
          text,
          options: { fill: { color: ri % 2 ? TINT : "FFFFFF" }, fontFace: NUTANIX_FONT.body, fontSize: 10.5, color: NUTANIX.ink, valign: "middle", align: "right", ...opt },
        });
        return [
          cell(`${optionTitle(o)}${o.recommended ? "  (recommended)" : ""}`, { align: "left", bold: true, color: o.recommended ? NUTANIX.purple : NUTANIX.ink }),
          cell(o.name, { align: "left" }),
          cell(fmtInt(t.nodes)),
          cell(fmtInt(t.cores)),
          cell(`${fmtInt(t.ramGiB)} GB`),
          cell(storageOf(o.scenario).usableTiB != null ? tb(storageOf(o.scenario).usableTiB as number) : "n/a"),
          cell(tb(storageOf(o.scenario).rawTiB)),
          cell(fmtInt(t.clusters)),
        ];
      });
      slide.addTable([header, ...rows], {
        x: MARGIN,
        y: 4.62,
        w: CONTENT_W,
        colW: [2.3, 3.07, 0.8, 1.0, 1.2, 1.2, 1.4, 1.0],
        border: { type: "solid", color: "FFFFFF", pt: 0 },
        rowH: 0.34,
        autoPage: false,
      });
    } else {
      const t = recommended.scenario.totals;
      addMetricBand(slide, 4.66, [
        { v: fmtInt(t.nodes), l: "Total nodes" },
        { v: fmtInt(t.cores), l: "CPU cores" },
        { v: `${fmtInt(t.ramGiB)} GB`, l: "Memory" },
        ...storageMetrics(recommended),
        { v: fmtInt(t.clusters), l: "Clusters" },
      ]);
      slide.addText(`Figures describe the proposed ${recommended.name} build.`, {
        x: MARGIN,
        y: 5.94,
        w: CONTENT_W,
        h: 0.28,
        fontFace: NUTANIX_FONT.body,
        fontSize: 9.5,
        color: NUTANIX.slate,
        valign: "middle",
      });
    }
  }

  // --- 3. Where the customer is today ----------------------------------------
  // Only when an environment export was uploaded. Without one the deck reads
  // exactly as it did before, rather than carrying empty scaffolding.
  if (doc.environment) addCurrentEnvironmentSection(doc.environment);

  // --- 4. The design ---------------------------------------------------------
  addDivider(
    nextPart(),
    "The proposed design",
    multiOption
      ? `${options.length} hardware builds sized against the same workload. Each build follows in its own section.`
      : "Cluster topology, capacity and headroom for the sized workload.",
  );

  if (multiOption) {
    // Each build is a self-contained section (summary, clusters, nodes, BOM)
    // behind its own divider, so competing builds such as Nutanix NX and Dell
    // XC never interleave.
    addOptionComparison();
    for (const option of options) {
      const layout = optionLayoutOf(option);
      addOptionDivider(option);
      if (layout.differences) addOptionDifferences(option);
      if (layout.summary) addSolutionSummary(option);
      if (layout.clusters) for (const cluster of option.scenario.clusters) addClusterSlide(option, cluster);
      if (layout.dr) addDrSlide(option);
      if (layout.nodeSpecs) addNodeSpecSlides(option);
      if (layout.bom) addBomSlide(option);
    }
  } else {
    const layout = optionLayoutOf(recommended);
    if (layout.differences) addOptionDifferences(recommended);
    if (layout.summary) addSolutionSummary(recommended);
    if (layout.clusters) for (const cluster of recommended.scenario.clusters) addClusterSlide(recommended, cluster);
    if (layout.dr) addDrSlide(recommended);
    if (layout.nodeSpecs || layout.bom) {
      addDivider(nextPart(), "The platform", "Node specifications and the components that make up each build.");
      if (layout.nodeSpecs) addNodeSpecSlides(recommended);
      if (layout.bom) addBomSlide(recommended);
    }
  }

  // The option's pitch, SE-written differentiators, then the computed deltas
  // against the recommended build. Skipped when there is nothing to say.
  function addOptionDifferences(option: HardwareOption) {
    const summary = option.summary?.trim() ?? "";
    const items = [...(option.differences ?? []).map((d) => d.trim()).filter(Boolean), ...optionDifferences(doc, option)];
    if (!summary && !items.length) return;
    const slide = newSlide();
    addChrome(
      slide,
      multiOption ? `${optionTitle(option)}${option.recommended ? " · Recommended" : ""}` : "Solution",
      option.recommended ? "Why this option" : "What's different",
      option.recommended || !multiOption ? option.name : `${option.name}  ·  compared with ${optionTitle(recommended)}`,
    );
    let top = BODY_TOP;
    if (summary) {
      slide.addText(summary, {
        x: MARGIN,
        y: top,
        w: 10.4,
        h: 0.9,
        fontFace: NUTANIX_FONT.body,
        fontSize: 13,
        color: NUTANIX.ink,
        lineSpacingMultiple: 1.2,
        valign: "top",
        fit: "shrink",
      });
      top += 1.06;
    }
    const shown = items.slice(0, 9);
    if (!shown.length) return;
    const PITCH = Math.min(0.62, (BODY_BOTTOM - top - 0.1) / shown.length);
    shown.forEach((text, i) => {
      const y = top + i * PITCH;
      hairline(slide, MARGIN, y, 10.4, NUTANIX.mist);
      slide.addText(String(i + 1).padStart(2, "0"), {
        x: MARGIN,
        y: y + 0.06,
        w: 0.6,
        h: PITCH - 0.12,
        fontFace: NUTANIX_FONT.heading,
        fontSize: 11,
        bold: true,
        color: NUTANIX.purple,
        valign: "middle",
      });
      slide.addText(text, {
        x: MARGIN + 0.7,
        y: y + 0.06,
        w: 9.7,
        h: PITCH - 0.12,
        fontFace: NUTANIX_FONT.body,
        fontSize: 11.5,
        color: NUTANIX.ink,
        valign: "middle",
        fit: "shrink",
      });
    });
    hairline(slide, MARGIN, top + shown.length * PITCH, 10.4, NUTANIX.mist);
  }

  // One row per cluster pair: the two clusters, a replication arrow each way
  // carrying what that direction protects, and the replication and RPO the
  // design uses. Metro adds the Witness above the pair. Skipped when Sizer
  // modelled no DR for this option.
  function addDrSlide(option: HardwareOption) {
    const dr = option.scenario.dr;
    if (!dr?.flows.length) return;
    const MAX_PAIRS = 2;
    const allPairs = drPairs(dr.flows);
    const pairs = allPairs.slice(0, MAX_PAIRS);
    const protectedVms = dr.flows.reduce((s, f) => s + f.vms, 0);
    const replication = drReplicationOf(doc);
    const type = replication ? replicationTypeOf(replication) : null;
    const metro = replication === "metro";
    const slide = newSlide();
    addChrome(
      slide,
      multiOption ? `${optionTitle(option)} · Resilience` : "Resilience",
      "Disaster Recovery and Replication",
      `${type ? `${type.label} · ${type.rpo}` : `${dr.flows.length} replication ${dr.flows.length === 1 ? "flow" : "flows"}`} · ${fmtInt(protectedVms)} VMs protected`,
    );

    const FOOT_H = 0.92; // facts line, licensing line, source line
    const pitch = (BODY_BOTTOM - FOOT_H - BODY_TOP) / pairs.length;
    const boxW = 2.7;
    const witnessH = metro ? 0.56 : 0;
    const witnessGap = metro ? 0.32 : 0;
    const linkX = MARGIN + boxW + 0.2;
    const linkW = CONTENT_W - 2 * boxW - 0.4;
    const rightX = MARGIN + CONTENT_W - boxW;

    const clusterBox = (x: number, y: number, h: number, kicker: string, name: string) => {
      slide.addShape(SHAPE.rect, { x, y, w: boxW, h, fill: { color: TINT }, line: { color: NUTANIX.mist, width: 0.75 } });
      slide.addText(kicker, { x: x + 0.18, y: y + 0.1, w: boxW - 0.36, h: 0.24, fontFace: NUTANIX_FONT.body, fontSize: 8, bold: true, color: NUTANIX.purple, charSpacing: 1.2, valign: "middle" });
      slide.addText(name, { x: x + 0.18, y: y + 0.36, w: boxW - 0.36, h: h - 0.46, fontFace: NUTANIX_FONT.heading, fontSize: 14, bold: true, color: NUTANIX.ink, valign: "top", fit: "shrink" });
    };
    const flowLabel = (f: DrFlow) => `${fmtInt(f.vms)} VMs · ${fmtInt(f.vCpus)} vCPU · ${fmtRam(f.ramGiB)} RAM · ${tb(f.storageTiB)}`;

    pairs.forEach((p, i) => {
      const rowY = BODY_TOP + i * pitch;
      const boxY = rowY + witnessH + witnessGap;
      const boxH = Math.min(1.7, pitch - 0.24 - witnessH - witnessGap);
      if (metro) {
        const wx = linkX + linkW / 2 - 1.35;
        slide.addShape(SHAPE.rect, { x: wx, y: rowY, w: 2.7, h: witnessH, fill: { color: "FFFFFF" }, line: { color: NUTANIX.purple, width: 1 } });
        slide.addText(
          [
            { text: "WITNESS", options: { bold: true, color: NUTANIX.purple, fontSize: 8, charSpacing: 1.2, breakLine: true } },
            { text: "Third failure domain · automates failover", options: { color: NUTANIX.gray, fontSize: 9 } },
          ],
          { x: wx, y: rowY, w: 2.7, h: witnessH, fontFace: NUTANIX_FONT.body, align: "center", valign: "middle" },
        );
        // Stops at the top of the forward flow label so it never crosses text.
        const labelTop = boxY + boxH / 2 - 0.6;
        slide.addShape(SHAPE.line, { x: wx + 1.35, y: rowY + witnessH, w: 0, h: Math.max(0.08, labelTop - rowY - witnessH), line: { color: NUTANIX.purple, width: 0.75, dashType: "dash" } });
      }
      clusterBox(MARGIN, boxY, boxH, metro ? "SITE A" : "SOURCE", p.a);
      clusterBox(rightX, boxY, boxH, metro ? "SITE B" : p.reverse ? "SITE B" : "DR TARGET", p.b);

      const midY = boxY + boxH / 2;
      const fwdY = midY - 0.3;
      const revY = midY + 0.3;
      slide.addText(flowLabel(p.forward), { x: linkX, y: fwdY - 0.3, w: linkW, h: 0.26, fontFace: NUTANIX_FONT.body, fontSize: 9, color: NUTANIX.ink, align: "center", valign: "bottom", fit: "shrink" });
      slide.addShape(SHAPE.line, { x: linkX + 0.1, y: fwdY, w: linkW - 0.2, h: 0, line: { color: NUTANIX.purple, width: 1.5, endArrowType: "triangle" } });
      slide.addText(type ? `${type.label}  ·  ${type.rpo}` : "Replication as built in Nutanix Sizer", {
        x: linkX,
        y: midY - 0.16,
        w: linkW,
        h: 0.32,
        fontFace: NUTANIX_FONT.heading,
        fontSize: 11,
        bold: true,
        color: NUTANIX.purple,
        align: "center",
        valign: "middle",
        fit: "shrink",
      });
      if (p.reverse) {
        slide.addShape(SHAPE.line, { x: linkX + 0.1, y: revY, w: linkW - 0.2, h: 0, line: { color: NUTANIX.purple, width: 1.5, beginArrowType: "triangle" } });
        slide.addText(flowLabel(p.reverse), { x: linkX, y: revY + 0.04, w: linkW, h: 0.26, fontFace: NUTANIX_FONT.body, fontSize: 9, color: NUTANIX.ink, align: "center", valign: "top", fit: "shrink" });
      }
    });

    const footY = BODY_BOTTOM - FOOT_H;
    const oh = dr.overhead;
    const facts = [
      ...(oh ? [`Capacity Sizer reserved for DR replicas: ${fmtInt(oh.cores)} physical cores · ${fmtRam(oh.ramGiB)} RAM · ${tb(oh.storageTiB)} storage`] : []),
      ...(dr.localSnapshotWorkloads ? [`Local snapshots on ${fmtInt(dr.localSnapshotWorkloads)} workloads`] : []),
      ...(allPairs.length > MAX_PAIRS ? [`${allPairs.length - MAX_PAIRS} more site ${allPairs.length - MAX_PAIRS === 1 ? "pair" : "pairs"} in the sizing`] : []),
    ];
    hairline(slide, MARGIN, footY, CONTENT_W, NUTANIX.mist);
    if (facts.length) {
      slide.addText(facts.join("   ·   "), { x: MARGIN, y: footY + 0.06, w: CONTENT_W, h: 0.28, fontFace: NUTANIX_FONT.body, fontSize: 9.5, color: NUTANIX.ink, valign: "middle", fit: "shrink" });
    }
    if (replication) {
      const optionBase = primaryBaseLine(licensingOf(doc, option).lines, option.scenario);
      slide.addText(`Licensing: ${replicationRequirement(optionBase, replication)}. Quoted: ${basePlatformLabelOf(option)}.`, {
        x: MARGIN,
        y: footY + 0.34,
        w: CONTENT_W,
        h: 0.26,
        fontFace: NUTANIX_FONT.body,
        fontSize: 9.5,
        color: NUTANIX.gray,
        valign: "middle",
        fit: "shrink",
      });
    }
    addSourceNote(slide, "Flows and replica capacity from the Nutanix Sizer export.", footY + 0.88);
  }

  // Linked source line for anything drawn from the software options page, at
  // the bottom of the footnote band. A short lead shares the link's line; a
  // long one (capability footnotes) gets its own box directly above it.
  function addSourceNote(slide: Slide, lead: string, bottom = SOURCE_NOTE_BOTTOM) {
    const linkRun = { text: "Source: Nutanix Cloud Platform software options", options: { color: NUTANIX.purple, hyperlink: { url: SOFTWARE_OPTIONS_URL, tooltip: SOFTWARE_OPTIONS_URL } } };
    const style = { x: MARGIN, w: CONTENT_W, fontFace: NUTANIX_FONT.body, fontSize: 8.5, color: NUTANIX.slate };
    const inline = lead.length <= SOURCE_NOTE_INLINE_CHARS;
    slide.addText([...(inline && lead ? [{ text: `${lead}  `, options: {} }] : []), linkRun], { ...style, y: bottom - SOURCE_LINE_H, h: SOURCE_LINE_H, valign: "middle" });
    if (!inline) {
      const h = footnoteLines(lead) * FOOTNOTE_LINE_H;
      slide.addText(lead, { ...style, y: bottom - SOURCE_LINE_H - h, h, valign: "bottom" });
    }
  }

  // Option sections open on the option's own name, set large and bold so
  // "Option A" and "Option B" are told apart at a glance; the hardware sits
  // beneath it. Rows: kicker 0.3, title 1.2, hardware 0.6, rule, facts 0.5.
  function addOptionDivider(option: HardwareOption) {
    const t = option.scenario.totals;
    const facts = [
      option.vendor,
      `${fmtInt(t.clusters)} ${t.clusters === 1 ? "cluster" : "clusters"}`,
      `${fmtInt(t.nodes)} ${t.nodes === 1 ? "node" : "nodes"}`,
      `${fmtInt(t.cores)} cores`,
      `${fmtInt(t.ramGiB)} GB memory`,
      basePlatformLabelOf(option),
    ];
    const slide = newSlide();
    slide.background = { color: NUTANIX.deepPurple };
    if (brand.sectionBg) slide.addImage({ data: brand.sectionBg.data, x: 0, y: 0, w: PAGE_W, h: PAGE_H });
    else if (brand.coverBg) slide.addImage({ data: brand.coverBg.data, x: 0, y: 0, w: PAGE_W, h: PAGE_H });
    const title = optionTitle(option);
    slide.addText(option.recommended ? "RECOMMENDED" : "ALTERNATIVE", { x: 1.0, y: 2.36, w: 8, h: 0.3, fontFace: NUTANIX_FONT.body, fontSize: 11, color: NUTANIX.purpleBright, charSpacing: 3, valign: "middle" });
    slide.addText(title, { x: 1.0, y: 2.7, w: 11.3, h: 1.2, fontFace: NUTANIX_FONT.heading, fontSize: title.length > 18 ? 44 : 60, bold: true, color: "FFFFFF", valign: "middle", fit: "shrink" });
    slide.addText(option.name, { x: 1.0, y: 3.94, w: 11.3, h: 0.6, fontFace: NUTANIX_FONT.display, fontSize: option.name.length > 44 ? 18 : 24, color: NUTANIX.lavender, valign: "middle" });
    slide.addShape(SHAPE.rect, { x: 1.0, y: 4.7, w: 1.5, h: 0.035, fill: { color: NUTANIX.purple }, line: { type: "none" } });
    slide.addText(facts.join("  ·  "), { x: 1.0, y: 4.9, w: 10.5, h: 0.5, fontFace: NUTANIX_FONT.body, fontSize: 13, color: NUTANIX.lavender, valign: "top" });
  }

  // Usable and raw side by side, each labeled, so neither is mistaken for the other.
  function storageMetrics(option: HardwareOption): { v: string; l: string }[] {
    const st = storageOf(option.scenario);
    return [
      ...(st.usableTiB != null ? [{ v: tb(st.usableTiB), l: `Usable storage (RF${st.rf})` }] : []),
      { v: tb(st.rawTiB), l: "Raw storage" },
    ];
  }

  // "NCI Ultimate · 5-year term" for an option's own software scope.
  function basePlatformLabelOf(option: HardwareOption): string {
    const lic = licensingOf(doc, option);
    return `${baseLabelOf(lic.lines, option.scenario) ?? basePlatformLabel(doc)} · ${lic.termYears}-year term`;
  }

  function addNodeSpecSlides(option: HardwareOption) {
    const seen = new Set<string>();
    for (const cluster of option.scenario.clusters) {
      for (const m of cluster.models) {
        if (seen.has(m.sku)) continue;
        seen.add(m.sku);
        addNodeSpecSlide(option, m);
      }
    }
  }

  // --- current estate --------------------------------------------------------
  //
  // Everything here is read from the uploaded Collector / RVTools / LiveOptics
  // export via proposal-environment.ts. Where that export could not supply a
  // figure the helpers return null, and these slides print "Not in export"
  // rather than a zero that would read as a measurement.
  function addCurrentEnvironmentSection(environment: CurrentEnvironment) {
    const sourceLabel = ENV_SOURCE_LABEL[environment.source] ?? "environment export";
    addDivider(
      nextPart(),
      "Where you are today",
      `The current estate as reported by ${sourceLabel}, and how the proposal compares.`,
    );
    addEnvironmentOverview(environment, sourceLabel);
    addEnvironmentHardware(environment, sourceLabel);
    addEnvironmentClusters(environment, sourceLabel);
    addMigrationComparison(environment);
  }

  // A function declaration, not a const arrow: the estate section is emitted
  // above this point in the file and would hit the temporal dead zone.
  function pctOrUnknown(v: number | null): string {
    return v == null ? "Not in export" : `${formatPct(v)}%`;
  }

  function addEnvironmentOverview(environment: CurrentEnvironment, sourceLabel: string) {
    const slide = newSlide();
    const r = environmentRollup(environment);
    addChrome(slide, "Current estate", "Environment Overview", `${sourceLabel}  ·  ${environment.sourceFile}`);

    addMetricBand(slide, BODY_TOP + 0.06, [
      { v: fmtInt(r.clusters), l: "Clusters" },
      { v: fmtInt(r.hosts), l: "Hosts" },
      { v: fmtInt(r.vms), l: "Virtual machines" },
      { v: fmtInt(r.cpuCores), l: "CPU cores" },
      { v: fmtRam(r.memoryGiB), l: "Memory" },
    ]);

    const colGap = 0.5;
    const colW = (CONTENT_W - colGap) / 2;
    const rx = MARGIN + colW + colGap;
    const top = BODY_TOP + 1.5;

    // Left: guest OS mix. Declared pitch of 0.44 against 0.36 of content.
    eyebrow(slide, "Guest operating systems", MARGIN, top, colW);
    hairline(slide, MARGIN, top + 0.3, colW, NUTANIX.mist);
    const os = osDistribution(environment, 6);
    if (!os.length) {
      slide.addText("No guest operating system detail in this export.", {
        x: MARGIN, y: top + 0.44, w: colW, h: 0.3,
        fontFace: NUTANIX_FONT.body, fontSize: 11, italic: true, color: NUTANIX.slate, valign: "middle",
      });
    }
    const OS_PITCH = 0.44;
    os.forEach((o, i) => {
      const y = top + 0.44 + i * OS_PITCH;
      slide.addText(o.name, {
        x: MARGIN, y, w: colW * 0.62, h: 0.26,
        fontFace: NUTANIX_FONT.body, fontSize: 11, color: NUTANIX.ink, valign: "middle",
      });
      slide.addText(`${fmtInt(o.count)}  ·  ${formatPct(o.pct)}%`, {
        x: MARGIN + colW * 0.62, y, w: colW * 0.38, h: 0.26, align: "right",
        fontFace: NUTANIX_FONT.body, fontSize: 10.5, color: NUTANIX.gray, valign: "middle",
      });
      const barW = colW * (Math.min(Math.max(o.pct, 0), 100) / 100);
      slide.addShape(SHAPE.rect, { x: MARGIN, y: y + 0.28, w: colW, h: 0.055, fill: { color: TRACK }, line: { type: "none" } });
      if (barW > 0.005) {
        slide.addShape(SHAPE.rect, { x: MARGIN, y: y + 0.28, w: barW, h: 0.055, fill: { color: NUTANIX.purple }, line: { type: "none" } });
      }
    });

    // Right: how hard the estate is actually working, plus the shape of it.
    eyebrow(slide, "Observed load", rx, top, colW);
    hairline(slide, rx, top + 0.3, colW, NUTANIX.mist);
    const facts: [string, string][] = [
      ["Host CPU utilization", pctOrUnknown(r.cpuUtilPct)],
      ["Host memory utilization", pctOrUnknown(r.memoryUtilPct)],
      ["vCPU allocated", fmtInt(r.vcpuAllocated)],
      ["vCPU per physical core", `${r.vcpuPerCoreRatio.toFixed(1)}:1`],
      ["Powered on / off", environment.parsed.powerStateKnown ? `${fmtInt(r.poweredOnVms)} / ${fmtInt(r.poweredOffVms)}` : "Not in export"],
      ["Snapshots", r.snapshots == null ? "Not in export" : fmtInt(r.snapshots)],
      ["Datacenters", r.datacenters == null ? "Not in export" : fmtInt(r.datacenters)],
    ];
    const FACT_PITCH = 0.44;
    facts.forEach(([label, value], i) => {
      const y = top + 0.44 + i * FACT_PITCH;
      slide.addText(label, {
        x: rx, y, w: colW * 0.6, h: 0.32,
        fontFace: NUTANIX_FONT.body, fontSize: 11, color: NUTANIX.gray, valign: "middle",
      });
      slide.addText(value, {
        x: rx + colW * 0.6, y, w: colW * 0.4, h: 0.32, align: "right",
        fontFace: NUTANIX_FONT.heading, fontSize: 12, bold: true, color: NUTANIX.ink, valign: "middle",
      });
      if (i < facts.length - 1) hairline(slide, rx, y + FACT_PITCH - 0.06, colW, NUTANIX.mist);
    });
  }

  function addEnvironmentHardware(environment: CurrentEnvironment, sourceLabel: string) {
    const slide = newSlide();
    const groups = hostGroups(environment);
    addChrome(slide, "Current estate", "Existing Host Hardware", `${groups.length} distinct configuration${groups.length === 1 ? "" : "s"} across ${fmtInt(environmentRollup(environment).hosts)} hosts`);

    if (!groups.length) {
      slide.addText("No per-host hardware detail in this export.", {
        x: MARGIN, y: BODY_TOP + 0.4, w: CONTENT_W, h: 0.4,
        fontFace: NUTANIX_FONT.heading, fontSize: 15, bold: true, color: NUTANIX.ink, valign: "middle",
      });
      slide.addText(`${sourceLabel} did not include the host inventory columns this section needs.`, {
        x: MARGIN, y: BODY_TOP + 0.86, w: 7.4, h: 0.6,
        fontFace: NUTANIX_FONT.body, fontSize: 11.5, color: NUTANIX.gray, lineSpacingMultiple: 1.25, valign: "top",
      });
      return;
    }

    const aligns: ("left" | "right")[] = ["left", "left", "right", "right", "right", "right", "right"];
    const header = tableHeader(
      ["Hardware", "CPU", "Hosts", "Sockets", "Cores/host", "Memory/host", "Total cores"],
      aligns,
    );
    const body = groups.map((g, ri) =>
      [
        g.vendorModel,
        g.cpuModel,
        fmtInt(g.hosts),
        fmtInt(g.socketsPerHost),
        fmtInt(g.coresPerHost),
        fmtRam(g.ramPerHostGiB),
        fmtInt(g.totalCores),
      ].map((c, ci) => ({
        text: c,
        options: {
          color: ci === 0 ? NUTANIX.ink : NUTANIX.gray,
          fill: { color: ri % 2 ? TINT : "FFFFFF" },
          fontFace: NUTANIX_FONT.body,
          fontSize: 10,
          bold: ci === 0,
          align: aligns[ci],
          valign: "middle",
        },
      })),
    );
    slide.addTable([header, ...body], {
      x: MARGIN, y: BODY_TOP, w: CONTENT_W,
      colW: [3.1, 2.9, 0.85, 0.95, 1.2, 1.35, 1.623],
      border: { type: "solid", color: "FFFFFF", pt: 0 },
      rowH: 0.34,
      autoPage: true, autoPageRepeatHeader: true, autoPageHeaderRows: 1,
    });
  }

  function addEnvironmentClusters(environment: CurrentEnvironment, sourceLabel: string) {
    const lines = environmentClusters(environment);
    if (!lines.length) return;
    const slide = newSlide();
    addChrome(slide, "Current estate", "Existing Clusters", `${fmtInt(lines.length)} cluster${lines.length === 1 ? "" : "s"} in ${sourceLabel}`);

    const aligns: ("left" | "right")[] = ["left", "right", "right", "right", "right", "right", "left"];
    const header = tableHeader(["Cluster", "Hosts", "VMs", "Cores", "Memory", "CPU used", "Hardware"], aligns);
    const body = lines.map((c, ri) =>
      [
        c.datacenter ? `${c.name}  (${c.datacenter})` : c.name,
        fmtInt(c.hosts),
        fmtInt(c.vms),
        fmtInt(c.cores),
        fmtRam(c.memoryGiB),
        pctOrUnknown(c.cpuUtilPct),
        c.hardware,
      ].map((cell, ci) => ({
        text: cell,
        options: {
          color: ci === 0 ? NUTANIX.ink : NUTANIX.gray,
          fill: { color: ri % 2 ? TINT : "FFFFFF" },
          fontFace: NUTANIX_FONT.body,
          fontSize: 10,
          bold: ci === 0,
          align: aligns[ci],
          valign: "middle",
        },
      })),
    );
    slide.addTable([header, ...body], {
      x: MARGIN, y: BODY_TOP, w: CONTENT_W,
      colW: [2.75, 0.85, 0.9, 1.0, 1.3, 1.25, 3.923],
      border: { type: "solid", color: "FFFFFF", pt: 0 },
      rowH: 0.34,
      autoPage: true, autoPageRepeatHeader: true, autoPageHeaderRows: 1,
    });
  }

  // The bridge slide: today against the recommended build. Same column grammar
  // as the hardware-options comparison so the deck does not change shape here.
  function addMigrationComparison(environment: CurrentEnvironment) {
    const slide = newSlide();
    const rows = migrationComparison(environment, recommended.scenario);
    addChrome(
      slide,
      "Current estate",
      "Today Versus the Proposal",
      multiOption ? `Compared against ${optionTitle(recommended)}, ${recommended.name}` : recommended.name,
    );

    const labelW = 2.9;
    const colW = (CONTENT_W - labelW) / 3;
    const headings = ["Today", "Proposed", "Change"];
    headings.forEach((h, i) => {
      const x = MARGIN + labelW + i * colW;
      slide.addShape(SHAPE.rect, {
        x: x + 0.14, y: BODY_TOP + 0.08, w: colW - 0.28, h: 0.03,
        fill: { color: i === 1 ? NUTANIX.purple : NUTANIX.line }, line: { type: "none" },
      });
      slide.addText(h, {
        x: x + 0.14, y: BODY_TOP + 0.18, w: colW - 0.28, h: 0.32,
        fontFace: NUTANIX_FONT.heading, fontSize: 13, bold: true,
        color: i === 1 ? NUTANIX.purple : NUTANIX.ink, valign: "middle",
      });
    });

    // Footnotes reserve their own strip, so the rows can never grow into them.
    const notes = [...new Set(rows.map((r) => r.note).filter((n): n is string => Boolean(n)))];
    // 8.5pt body text runs about 170 characters across the content width; each
    // note gets the lines it needs so a long basis caveat never overflows.
    const noteH = notes.map((n) => 0.15 * Math.max(1, Math.ceil(n.length / 170)) + 0.08);
    const notesH = notes.length ? noteH.reduce((a, b) => a + b, 0) + 0.12 : 0;
    const ROWS_TOP = BODY_TOP + 0.66;
    const PITCH = Math.min(0.58, (BODY_BOTTOM - notesH - 0.1 - ROWS_TOP) / Math.max(1, rows.length));

    rows.forEach((r, ri) => {
      const y = ROWS_TOP + ri * PITCH;
      hairline(slide, MARGIN, y, CONTENT_W, NUTANIX.line);
      slide.addText(r.metric, {
        x: MARGIN, y: y + 0.06, w: labelW - 0.2, h: PITCH - 0.12,
        fontFace: NUTANIX_FONT.body, fontSize: 11, color: NUTANIX.gray, valign: "middle",
      });
      [r.current, r.proposed, r.delta ?? "n/a"].forEach((v, ci) => {
        slide.addText(v, {
          x: MARGIN + labelW + ci * colW + 0.14, y: y + 0.06, w: colW - 0.28, h: PITCH - 0.12,
          fontFace: ci === 2 ? NUTANIX_FONT.body : NUTANIX_FONT.heading,
          fontSize: ci === 2 ? 10.5 : 12,
          bold: ci === 1,
          italic: ci === 2,
          color: ci === 1 ? NUTANIX.ink : NUTANIX.gray,
          valign: "middle",
        });
      });
    });
    hairline(slide, MARGIN, ROWS_TOP + rows.length * PITCH, CONTENT_W);

    let noteY = BODY_BOTTOM - notesH + 0.12;
    notes.forEach((n, i) => {
      slide.addText(n, {
        x: MARGIN, y: noteY, w: CONTENT_W, h: noteH[i],
        fontFace: NUTANIX_FONT.body, fontSize: 8.5, color: NUTANIX.slate, valign: "top", margin: 0,
      });
      noteY += noteH[i];
    });
  }

  // --- option comparison -----------------------------------------------------
  function addOptionComparison() {
    const slide = newSlide();
    addChrome(
      slide,
      "Hardware",
      "Hardware Options",
      `${options.length} builds for the same workload. ${optionTitle(recommended)} is recommended`,
    );

    const metrics = optionComparison(doc);
    const labelW = 2.5;
    const colW = (CONTENT_W - labelW) / options.length;

    // Column headers carry the option identity; the recommendation is marked by
    // a purple rule and tinted column rather than a loud filled block.
    options.forEach((o, i) => {
      const x = MARGIN + labelW + i * colW;
      if (o.recommended) {
        slide.addShape(SHAPE.rect, { x, y: BODY_TOP, w: colW, h: BODY_BOTTOM - BODY_TOP - 0.3, fill: { color: TINT }, line: { type: "none" } });
      }
      slide.addShape(SHAPE.rect, {
        x: x + 0.14,
        y: BODY_TOP + 0.08,
        w: colW - 0.28,
        h: 0.03,
        fill: { color: o.recommended ? NUTANIX.purple : NUTANIX.line },
        line: { type: "none" },
      });
      slide.addText(optionTitle(o), {
        x: x + 0.14,
        y: BODY_TOP + 0.18,
        w: colW - 0.28,
        h: 0.34,
        fontFace: NUTANIX_FONT.heading,
        fontSize: 15,
        bold: true,
        color: o.recommended ? NUTANIX.purple : NUTANIX.ink,
        valign: "middle",
      });
      slide.addText(o.recommended ? "Recommended" : o.vendor, {
        x: x + 0.14,
        y: BODY_TOP + 0.54,
        w: colW - 0.28,
        h: 0.26,
        fontFace: NUTANIX_FONT.body,
        fontSize: 9,
        bold: o.recommended,
        color: o.recommended ? NUTANIX.purple : NUTANIX.slate,
        charSpacing: 1.2,
        valign: "middle",
      });
    });

    // Declared pitch, content proven shorter: rows hold 10.5pt text in a 0.34in
    // box inside a 0.52in pitch, so adjacent rows cannot touch.
    const ROWS_TOP = BODY_TOP + 0.96;
    const PITCH = Math.min(0.52, (BODY_BOTTOM - 0.34 - ROWS_TOP) / metrics.length);
    metrics.forEach((m, ri) => {
      const y = ROWS_TOP + ri * PITCH;
      hairline(slide, MARGIN, y, CONTENT_W, NUTANIX.line);
      // Rows where the builds disagree carry the accent, so the eye lands on
      // what actually separates them.
      slide.addText(m.label, {
        x: MARGIN,
        y: y + 0.06,
        w: labelW - 0.2,
        h: PITCH - 0.12,
        fontFace: NUTANIX_FONT.body,
        fontSize: 10,
        bold: m.differs,
        color: m.differs ? NUTANIX.purple : NUTANIX.gray,
        valign: "middle",
      });
      m.values.forEach((v, ci) => {
        const o = options[ci];
        slide.addText(v, {
          x: MARGIN + labelW + ci * colW + 0.14,
          y: y + 0.06,
          w: colW - 0.28,
          h: PITCH - 0.12,
          fontFace: NUTANIX_FONT.body,
          fontSize: 10.5,
          bold: o?.recommended,
          color: o?.recommended ? NUTANIX.ink : NUTANIX.gray,
          valign: "middle",
        });
      });
    });
    hairline(slide, MARGIN, ROWS_TOP + metrics.length * PITCH, CONTENT_W);
  }

  // --- per-option solution summary ------------------------------------------
  function addSolutionSummary(option: HardwareOption) {
    const slide = newSlide();
    const subtitle = doc.options?.externalStorage
      ? `${option.name}  ·  External storage: ${doc.options.externalStorageVendor}`
      : `${option.name}  ·  ${licensingOf(doc, option).supportTerm}`;
    addChrome(
      slide,
      multiOption ? `${optionTitle(option)}${option.recommended ? " · Recommended" : ""}` : "Solution",
      "Nutanix Solution Summary",
      subtitle,
    );

    const rollup = hardwareRollup(option.scenario);
    const header = tableHeader(
      ["Hardware", "Nodes", "CPU", "Cores", "RAM (GB)", "Raw Storage (TB)"],
      ["left", "right", "left", "right", "right", "right"],
    );
    const aligns: ("left" | "right")[] = ["left", "right", "left", "right", "right", "right"];
    const body = rollup.map((r, ri) =>
      [r.sku, String(r.nodes), r.cpuSummary, fmtInt(r.cores), fmtInt(r.ramGiB), r.rawStorageTB.toFixed(1)].map((c, ci) => ({
        text: c,
        options: {
          color: ci === 0 ? NUTANIX.ink : NUTANIX.gray,
          fill: { color: ri % 2 ? TINT : "FFFFFF" },
          fontFace: NUTANIX_FONT.body,
          fontSize: 10.5,
          bold: ci === 0,
          align: aligns[ci],
          valign: "middle",
        },
      })),
    );
    slide.addTable([header, ...body], {
      x: MARGIN,
      y: BODY_TOP,
      w: CONTENT_W,
      colW: [3.0, 0.95, 3.85, 1.15, 1.35, 1.67],
      border: { type: "solid", color: "FFFFFF", pt: 0 },
      rowH: 0.46,
      autoPage: false,
    });

    const t = option.scenario.totals;
    addMetricBand(slide, 4.9, [
      { v: fmtInt(t.clusters), l: "Clusters" },
      { v: fmtInt(t.nodes), l: "Nodes" },
      { v: fmtInt(t.cores), l: "CPU cores" },
      { v: `${fmtInt(t.ramGiB)} GB`, l: "Memory" },
      ...storageMetrics(option),
    ]);

    if (doc.options?.externalStorage) {
      if (doc.options.externalStorageVendor === "Pure Storage" && brand.pureLogo) {
        slide.addText("Primary storage delivered by", {
          x: MARGIN,
          y: 6.24,
          w: 2.6,
          h: 0.36,
          fontFace: NUTANIX_FONT.body,
          fontSize: 10,
          color: NUTANIX.slate,
          valign: "middle",
        });
        placeImage(slide, brand.pureLogo, { x: MARGIN + 2.7, y: 6.2, w: 2.2, h: 0.44 }, "left", "middle");
      } else {
        slide.addText(`Primary storage delivered by an external ${doc.options.externalStorageVendor} array over NVMe/TCP.`, {
          x: MARGIN,
          y: 6.24,
          w: CONTENT_W,
          h: 0.36,
          fontFace: NUTANIX_FONT.body,
          fontSize: 10,
          italic: true,
          color: NUTANIX.slate,
          valign: "middle",
        });
      }
    }
  }

  // --- per-cluster slide -----------------------------------------------------
  function addClusterSlide(option: HardwareOption, cluster: ProposalCluster) {
    const slide = newSlide();
    // The kicker already carries the option identity, so the subtitle stays on
    // what is specific to this cluster.
    const kicker = multiOption ? `${optionTitle(option)} · Cluster` : "Cluster";
    const subtitleParts = [
      cluster.solutionType,
      `${cluster.nodes} ${cluster.nodes === 1 ? "node" : "nodes"}`,
      [...new Set(cluster.models.map((m) => m.sku))].join(" + "),
    ].filter(Boolean);
    addChrome(slide, kicker, cluster.name, subtitleParts.join("  ·  "));

    const colGap = 0.52;
    const colW = (CONTENT_W - colGap) / 2;
    const rx = MARGIN + colW + colGap;

    // Left — capacity and utilization.
    eyebrow(slide, "Cluster capacity", MARGIN, BODY_TOP, colW);
    hairline(slide, MARGIN, BODY_TOP + 0.3, colW, NUTANIX.mist);

    const rowsTop = BODY_TOP + 0.44;
    capacityRows(cluster).forEach((row, i) => {
      const y = rowsTop + i * CAP_ROW_PITCH;

      slide.addText(row.label, {
        x: MARGIN,
        y,
        w: colW,
        h: CAP_LABEL_H,
        fontFace: NUTANIX_FONT.body,
        fontSize: 10,
        color: NUTANIX.slate,
        valign: "middle",
      });

      // Value and percentage share one line: the figure reads left, how much of
      // it is consumed reads right, and the bar below spans the same measure.
      slide.addText(row.value, {
        x: MARGIN,
        y: y + CAP_LABEL_H,
        w: colW * 0.6,
        h: CAP_VALUE_H,
        fontFace: NUTANIX_FONT.heading,
        fontSize: 19,
        bold: true,
        color: NUTANIX.ink,
        valign: "middle",
      });
      if (row.pctLabel) {
        const over = (row.pct ?? 0) > 100;
        slide.addText(`${row.pctLabel} utilized`, {
          x: MARGIN + colW * 0.6,
          y: y + CAP_LABEL_H,
          w: colW * 0.4,
          h: CAP_VALUE_H,
          align: "right",
          fontFace: NUTANIX_FONT.body,
          fontSize: 11,
          bold: over,
          // Coral is legible as a bar but not as body text, so an over-subscribed
          // figure is called out in the deeper alert tone instead.
          color: over ? HEALTH.bad : NUTANIX.gray,
          valign: "middle",
        });
        addUtilizationBar(slide, MARGIN, y + CAP_BAR_OFFSET, colW, row.pct as number);
      }

      if (row.detail) {
        slide.addText(row.detail, {
          x: MARGIN,
          y: y + CAP_DETAIL_OFFSET,
          w: colW,
          h: 0.2,
          fontFace: NUTANIX_FONT.body,
          fontSize: 8.5,
          color: NUTANIX.slate,
          valign: "middle",
        });
      }

      // Divider sits inside the pitch clearance, never against the next label.
      if (i < 2) hairline(slide, MARGIN, y + CAP_ROW_PITCH - 0.1, colW, NUTANIX.mist);
    });

    if (cluster.failover.nMinus1 != null) {
      const n2 = cluster.failover.nMinus2;
      slide.addText(
        `Resiliency: ${formatPct(cluster.failover.nMinus1)}% utilized at N-1${n2 != null ? `  ·  ${formatPct(n2)}% at N-2` : ""}`,
        {
          x: MARGIN,
          y: rowsTop + 3 * CAP_ROW_PITCH + 0.06,
          w: colW,
          h: 0.3,
          fontFace: NUTANIX_FONT.body,
          fontSize: 10,
          italic: true,
          color: NUTANIX.slate,
          valign: "middle",
        },
      );
    }

    // Right — the node models that make up the cluster. Pitch adapts to the
    // model count so a four-model cluster cannot run off the bottom.
    eyebrow(slide, "Recommended hardware", rx, BODY_TOP, colW);
    hairline(slide, rx, BODY_TOP + 0.3, colW, NUTANIX.mist);

    const modelsTop = BODY_TOP + 0.44;
    const modelsBottom = BODY_BOTTOM - 0.34; // reserve the license footnote line
    const count = Math.max(1, cluster.models.length);
    const pitch = Math.min(1.34, (modelsBottom - modelsTop) / count);
    const specFont = pitch < 1.0 ? 8.5 : 9.5;

    cluster.models.forEach((m, i) => {
      const y = modelsTop + i * pitch;
      slide.addText(`${m.nodes}× ${m.sku}`, {
        x: rx,
        y,
        w: colW,
        h: 0.32,
        fontFace: NUTANIX_FONT.heading,
        fontSize: 14,
        bold: true,
        color: NUTANIX.ink,
        valign: "middle",
      });
      const specs = [`CPU  ${cpuSummary(m)}`, `Memory  ${memorySummary(m)}`, `Storage  ${storageSummary(m)}`];
      slide.addText(
        specs.map((s) => ({
          text: s,
          options: {
            fontSize: specFont,
            color: NUTANIX.gray,
            fontFace: NUTANIX_FONT.body,
            breakLine: true,
            paraSpaceAfter: 3,
          },
        })),
        { x: rx, y: y + 0.32, w: colW, h: pitch - 0.42, valign: "top" },
      );
      if (i < count - 1) hairline(slide, rx, y + pitch - 0.08, colW, NUTANIX.mist);
    });

    if (cluster.license) {
      const lic = sizerLicenseParts(cluster.license);
      const parts = [
        lic.product,
        lic.qty,
        cluster.license.termMonths ? `${cluster.license.termMonths} months` : null,
      ].filter(Boolean);
      slide.addText(`Licensed: ${parts.join("  ·  ")}`, {
        x: rx,
        y: BODY_BOTTOM - 0.3,
        w: colW,
        h: 0.3,
        fontFace: NUTANIX_FONT.body,
        fontSize: 10,
        italic: true,
        color: NUTANIX.slate,
        valign: "middle",
      });
    }
  }

  // --- platform: node spec sheets --------------------------------------------
  function addNodeSpecSlide(option: HardwareOption, m: ProposalCluster["models"][number]) {
    const slide = newSlide();
    const plat = platformSpecFor(m.sku);
    const genLabel = plat ? `${plat.family}  ·  ${plat.generation}  ·  ${plat.formFactor}` : "Configure-to-order platform specification";
    addChrome(slide, multiOption ? `${optionTitle(option)} · Node` : "Node", m.sku, genLabel);

    const frontImg = nodeImages[m.sku];
    const rearImg = nodeRearImages[m.sku];
    const hasImg = Boolean(frontImg || rearImg);

    const used = drivesPerNode(m.drives);
    const empty = emptyDriveSlots(m.sku, m.drives);
    const bays = plat?.maxDriveBays ?? null;

    // The spec table always keeps to the left column. Letting it span the full
    // width when no render exists would put it underneath the platform
    // reference block, which lives in the right column either way.
    const specW = 6.5;
    const specs: [string, string][] = [
      ["Server Compute", cpuSummary(m)],
      ["Memory", memorySummary(m)],
      ["Storage Capacity", storageSummary(m)],
      ["Network", m.nic ?? "N/A"],
      ["Nodes / Block", String(m.nodesInBlock)],
      ["Cores / Node", String(nodeCores(m) || "N/A")],
      ["Raw Storage / Node", `${nodeRawStorageTB(m).toFixed(2)} TB`],
    ];
    if (bays != null) specs.push(["Drive Bays", `${used} of ${bays} populated${empty != null ? `  ·  ${empty} empty` : ""}`]);
    if (m.gpu) specs.push(["GPU", m.gpu]);

    const header = tableHeader(["Specification", "Detail"]);
    const body = specs.map((row, ri) =>
      row.map((c, ci) => ({
        text: c,
        options: {
          color: ci === 0 ? NUTANIX.ink : NUTANIX.gray,
          fill: { color: ri % 2 ? TINT : "FFFFFF" },
          fontFace: NUTANIX_FONT.body,
          fontSize: 10,
          bold: ci === 0,
          valign: "middle",
        },
      })),
    );
    slide.addTable([header, ...body], {
      x: MARGIN,
      y: BODY_TOP,
      w: specW,
      colW: [2.15, specW - 2.15],
      border: { type: "solid", color: "FFFFFF", pt: 0 },
      rowH: 0.42,
      autoPage: false,
    });

    const rx = MARGIN + 6.9;
    const rw = CONTENT_W - 6.9;
    let refTop = BODY_TOP;
    if (hasImg) {
      eyebrow(slide, "Product diagram", rx, BODY_TOP, rw);
      let iy = BODY_TOP + 0.34;
      if (frontImg) {
        slide.addText("Front", { x: rx, y: iy, w: rw, h: 0.2, fontFace: NUTANIX_FONT.body, fontSize: 8.5, color: NUTANIX.slate, valign: "middle" });
        placeImage(slide, frontImg, { x: rx, y: iy + 0.22, w: rw, h: 0.95 }, "center", "middle");
        iy += 1.24;
      }
      if (rearImg) {
        slide.addText("Rear", { x: rx, y: iy, w: rw, h: 0.2, fontFace: NUTANIX_FONT.body, fontSize: 8.5, color: NUTANIX.slate, valign: "middle" });
        placeImage(slide, rearImg, { x: rx, y: iy + 0.22, w: rw, h: 0.95 }, "center", "middle");
        iy += 1.24;
      }
      refTop = iy + 0.16;
    }

    if (plat) {
      const rows: [string, string][] = [
        ["Form factor", plat.formFactor],
        ["CPU", plat.cpu],
        ["Cores/CPU", plat.coreRange],
        ["Memory", plat.memoryRange],
        ["Storage", plat.storage],
      ];
      if (plat.gpu) rows.push(["GPU", plat.gpu]);
      if (bays != null) rows.push(["Drive bays", `${bays} (${empty ?? 0} unused)`]);
      rows.push(["Best for", plat.useCases]);

      // Without renders the right column is free, so the reference starts at the
      // top of the content area and can afford a larger size.
      const py = hasImg ? refTop : BODY_TOP;
      const boxH = BODY_BOTTOM - py;
      const fs = hasImg ? 8.5 : 10;
      eyebrow(slide, "Platform reference", rx, py, rw);
      hairline(slide, rx, py + 0.28, rw, NUTANIX.mist);
      slide.addText(
        rows.flatMap((r) => [
          { text: `${r[0]}   `, options: { bold: true, fontFace: NUTANIX_FONT.body, fontSize: fs, color: NUTANIX.purple, breakLine: false } },
          { text: r[1], options: { fontFace: NUTANIX_FONT.body, fontSize: fs, color: NUTANIX.ink, breakLine: true, paraSpaceAfter: hasImg ? 2 : 5 } },
        ]),
        { x: rx, y: py + 0.38, w: rw, h: Math.max(0.5, boxH - 0.44), valign: "top" },
      );
    }
  }

  // Bill of materials, one per proposed option.
  function addBomSlide(option: HardwareOption) {
    const slide = newSlide();
    addChrome(
      slide,
      multiOption ? `${optionTitle(option)} · Components` : "Components",
      "Bill of Materials",
      `${option.name}  ·  aggregated hardware and software line items`,
    );
    // The software scope is the source of truth for licenses whenever it has a
    // base platform; Sizer's own NCI line would otherwise duplicate it and
    // ignore an edition the SE changed.
    const licenses = licenseBomLines(doc, option);
    const hw = aggregateComponents(option.scenario, "hardware");
    const licenseCodes = new Set(licenses.map((l) => l.code));
    const sw = aggregateComponents(option.scenario, "software", { includeSizerLicense: !basePlatformLine(doc) }).filter(
      (c) => !licenseCodes.has(c.code),
    );
    const rows = [...hw, ...licenses, ...sw];

    if (!rows.length) {
      // Sample scenarios and some OEM exports carry no component detail. Say so
      // plainly rather than printing an empty grid.
      slide.addText("No component-level detail in this Sizer export.", {
        x: MARGIN,
        y: BODY_TOP + 0.4,
        w: CONTENT_W,
        h: 0.4,
        fontFace: NUTANIX_FONT.heading,
        fontSize: 15,
        bold: true,
        color: NUTANIX.ink,
        valign: "middle",
      });
      slide.addText(
        "Sizer omits the component breakdown for this scenario type. The configured hardware is described on the Solution Summary and node specification slides.",
        { x: MARGIN, y: BODY_TOP + 0.86, w: 7.4, h: 0.8, fontFace: NUTANIX_FONT.body, fontSize: 11.5, color: NUTANIX.gray, lineSpacingMultiple: 1.25, valign: "top" },
      );
      return;
    }

    const header = tableHeader(["Code", "Description", "Qty"], ["left", "left", "right"]);
    const body = rows.map((r, ri) =>
      [r.code, r.description, r.qty || !r.pending ? fmtInt(r.qty) : "TBD"].map((c, ci) => ({
        text: c,
        options: {
          color: ci === 0 ? NUTANIX.ink : NUTANIX.gray,
          fill: { color: ri % 2 ? TINT : "FFFFFF" },
          fontFace: NUTANIX_FONT.body,
          fontSize: 9,
          bold: ci === 0,
          valign: "middle",
          align: ci === 2 ? "right" : "left",
        },
      })),
    );
    slide.addTable([header, ...body], {
      x: MARGIN,
      y: BODY_TOP,
      w: CONTENT_W,
      colW: [2.5, 8.15, 1.32],
      border: { type: "solid", color: "FFFFFF", pt: 0 },
      rowH: 0.26,
      autoPage: true,
      autoPageRepeatHeader: true,
      autoPageHeaderRows: 1,
    });
  }

  // --- 5. Software and licensing --------------------------------------------
  addDivider(
    nextPart(),
    "Software and licensing",
    "What the design licenses, how each product is metered, and what every edition includes.",
  );

  // One scope slide while every option licenses the same software; one per
  // option once editions, quantities or terms differ between them.
  if (multiOption && licensingDiffers(doc)) for (const o of options) addSoftwareScope(o);
  else addSoftwareScope(recommended);

  // A licensing page per product any option quotes (the recommended option's
  // tier is the one marked), then the capability matrix.
  const quoted = [recommended, ...options].flatMap((o) => licensingOf(doc, o).lines);
  const pages = doc.options?.includeAllLicensingPages
    ? allLicensingPages().map((licensing) => ({
        licensing,
        selectedTier: quoted.find((l) => l.product === licensing.product)?.tier ?? "",
      }))
    : licensingPagesFor(quoted.filter((l, i) => quoted.findIndex((x) => x.product === l.product) === i).map((l) => ({ product: l.product, tier: l.tier })));

  for (const { licensing, selectedTier } of pages) {
    addLicensingLadder(licensing, selectedTier);
    addLicensingMatrix(licensing, selectedTier);
  }

  if (doc.options?.includeSoftwareSlides ?? true) addSupportPrograms();

  function addSoftwareScope(option: HardwareOption) {
    const lic = licensingOf(doc, option);
    const perOption = multiOption && licensingDiffers(doc);
    const slide = newSlide();
    addChrome(
      slide,
      perOption ? `${optionTitle(option)} · Software` : "Software",
      "Included Software",
      `${basePlatformLabelOf(option)}  ·  ${lic.supportTerm}`,
    );

    // Product lockups run as a band across the top of the content area.
    const prods = purchasedProducts({ ...doc, licensing: { ...doc.licensing, lines: lic.lines } }).filter((p) => brand.productIcons?.[p]);
    let tableY = BODY_TOP;
    if (prods.length) {
      let ix = MARGIN;
      const iconBoxW = Math.min(2.0, CONTENT_W / prods.length - 0.2);
      for (const p of prods) {
        if (ix + iconBoxW > MARGIN + CONTENT_W) break;
        placeImage(slide, brand.productIcons?.[p], { x: ix, y: BODY_TOP, w: iconBoxW, h: 0.62 }, "left", "middle");
        ix += iconBoxW + 0.22;
      }
      hairline(slide, MARGIN, BODY_TOP + 0.82, CONTENT_W, NUTANIX.mist);
      tableY = BODY_TOP + 1.0;
    }

    const header = tableHeader(["Software", "Metering", "Tier / edition", "Quantity"], ["left", "left", "left", "right"]);
    const body = lic.lines.map((l, ri) => {
      const cat = LICENSE_CATALOG[l.product];
      const scope = lineScopeLabel(l, option.scenario);
      const cells: { text: string | { text: string; options: Record<string, unknown> }[]; opt: Record<string, unknown> }[] = [
        {
          // A line licensing only some clusters names them under the product.
          text: scope
            ? [
                { text: cat.label, options: { bold: true, color: NUTANIX.ink, breakLine: true } },
                { text: scope, options: { bold: false, color: NUTANIX.gray, fontSize: 9 } },
              ]
            : cat.label,
          opt: { bold: true, color: NUTANIX.ink },
        },
        { text: cat.category, opt: { color: NUTANIX.gray } },
        { text: l.tier, opt: { color: NUTANIX.ink } },
        { text: `${fmtInt(l.qty)} ${l.unit}`, opt: { align: "right", color: NUTANIX.ink } },
      ];
      return cells.map((c) => ({
        text: c.text,
        options: {
          fill: { color: ri % 2 ? TINT : "FFFFFF" },
          fontFace: NUTANIX_FONT.body,
          fontSize: 11,
          valign: "middle",
          ...c.opt,
        },
      }));
    });
    slide.addTable([header, ...body], {
      x: MARGIN,
      y: tableY,
      w: CONTENT_W,
      colW: [2.0, 4.6, 2.9, 2.47],
      border: { type: "solid", color: "FFFFFF", pt: 0 },
      rowH: 0.42,
      autoPage: false,
    });

    addSourceNote(slide, "Software scope, metered as Nutanix publishes each product. Commercial pricing is in a separate quote.");
  }

  // The tier ladder. Tiers stack as full-width rows on a 2fr/4fr/5fr split
  // rather than a row of equal cards, so the page works for one, two or three
  // tiers without the layout changing character.
  function addLicensingLadder(lic: ProductLicensing, selectedTier: string) {
    const slide = newSlide();
    addChrome(slide, `Licensing · ${lic.abbrev}`, `${lic.name} Editions`, lic.meter);

    const n = lic.tiers.length;
    const pitch = Math.min(1.68, (BODY_H - 0.5) / n);
    const nameW = 2.3;
    const taglineW = 4.3;
    const idealW = CONTENT_W - nameW - taglineW - 0.5;

    lic.tiers.forEach((tier, i) => {
      const y = BODY_TOP + i * pitch;
      const selected = tier === selectedTier;
      if (selected) {
        slide.addShape(SHAPE.rect, { x: MARGIN, y, w: CONTENT_W, h: pitch - 0.14, fill: { color: TINT }, line: { type: "none" } });
        slide.addShape(SHAPE.rect, { x: MARGIN, y, w: 0.045, h: pitch - 0.14, fill: { color: NUTANIX.purple }, line: { type: "none" } });
      } else {
        hairline(slide, MARGIN, y, CONTENT_W, NUTANIX.mist);
      }

      slide.addText(tier.toUpperCase(), {
        x: MARGIN + 0.26,
        y: y + 0.16,
        w: nameW,
        h: 0.42,
        fontFace: NUTANIX_FONT.heading,
        fontSize: 17,
        bold: true,
        color: selected ? NUTANIX.purple : NUTANIX.ink,
        valign: "middle",
      });
      if (selected) {
        slide.addText("QUOTED IN THIS DESIGN", {
          x: MARGIN + 0.26,
          y: y + 0.58,
          w: nameW,
          h: 0.24,
          fontFace: NUTANIX_FONT.body,
          fontSize: 8,
          bold: true,
          color: NUTANIX.purple,
          charSpacing: 1.2,
          valign: "middle",
        });
      }
      slide.addText(lic.tagline[tier] ?? "", {
        x: MARGIN + nameW + 0.4,
        y: y + 0.16,
        w: taglineW,
        h: pitch - 0.44,
        fontFace: NUTANIX_FONT.heading,
        fontSize: 13,
        bold: true,
        color: NUTANIX.ink,
        lineSpacingMultiple: 1.16,
        valign: "top",
      });
      slide.addText(lic.ideal[tier] ?? "", {
        x: MARGIN + nameW + taglineW + 0.6,
        y: y + 0.18,
        w: idealW,
        h: pitch - 0.44,
        fontFace: NUTANIX_FONT.body,
        fontSize: 11,
        color: NUTANIX.gray,
        lineSpacingMultiple: 1.2,
        valign: "top",
      });
    });

    addSourceNote(slide, "");
  }

  function matrixCell(v: Cell): { text: string; color: string } {
    if (v === true) return { text: "Included", color: "3F5E0A" };
    if (v === false) return { text: "No", color: NUTANIX.slate };
    if (v === "addon") return { text: "Add-on", color: "9A3B27" };
    if (/add-on/i.test(v)) return { text: v, color: "9A3B27" };
    return { text: String(v), color: NUTANIX.ink };
  }

  function paginateSections(lic: ProductLicensing): ProductLicensing["sections"][] {
    // A section taller than a page is split so the table never runs off the slide.
    const rowsPerPage = MATRIX_ROWS_PER_PAGE - footnoteLines(lic.footnote ?? "");
    const maxRows = rowsPerPage - 1;
    const sections = lic.sections.flatMap((s) => {
      if (s.rows.length <= maxRows) return [s];
      const parts: ProductLicensing["sections"] = [];
      for (let i = 0; i < s.rows.length; i += maxRows) {
        parts.push({ title: i ? `${s.title} (cont.)` : s.title, rows: s.rows.slice(i, i + maxRows) });
      }
      return parts;
    });
    const pages: ProductLicensing["sections"][] = [];
    let current: ProductLicensing["sections"] = [];
    let rows = 0;
    for (const section of sections) {
      const needed = 1 + section.rows.length; // section heading + its rows
      if (rows + needed > rowsPerPage && current.length) {
        pages.push(current);
        current = [];
        rows = 0;
      }
      current.push(section);
      rows += needed;
    }
    if (current.length) pages.push(current);
    return pages;
  }

  function addLicensingMatrix(lic: ProductLicensing, selectedTier: string) {
    const pages = paginateSections(lic);
    pages.forEach((sections, pi) => addLicensingMatrixPage(lic, selectedTier, sections, pi, pages.length));
  }

  function addLicensingMatrixPage(
    lic: ProductLicensing,
    selectedTier: string,
    sections: ProductLicensing["sections"],
    pageIndex: number,
    pageCount: number,
  ) {
    const slide = newSlide();
    const selIdx = lic.tiers.indexOf(selectedTier);
    const base = selIdx >= 0 ? `${selectedTier} is quoted in this design` : "Capability summary by edition";
    addChrome(
      slide,
      `Licensing · ${lic.abbrev}`,
      `${lic.name} Capabilities`,
      pageCount > 1 ? `${base}  ·  ${pageIndex + 1} of ${pageCount}` : base,
    );

    const featureW = lic.tiers.length >= 3 ? 5.4 : lic.tiers.length === 2 ? 6.6 : 8.2;
    const tierW = (CONTENT_W - featureW) / lic.tiers.length;

    const header = [
      {
        text: "Capability",
        options: {
          bold: true,
          color: NUTANIX.ink,
          fill: { color: "FFFFFF" },
          fontFace: NUTANIX_FONT.body,
          fontSize: 10,
          valign: "middle",
          border: [{ type: "none" }, { type: "none" }, { type: "solid", color: NUTANIX.purple, pt: 1.25 }, { type: "none" }],
        },
      },
      ...lic.tiers.map((t, ci) => ({
        text: t,
        options: {
          bold: true,
          color: ci === selIdx ? NUTANIX.purple : NUTANIX.ink,
          fill: { color: "FFFFFF" },
          fontFace: NUTANIX_FONT.body,
          fontSize: 10,
          align: "center",
          valign: "middle",
          border: [{ type: "none" }, { type: "none" }, { type: "solid", color: NUTANIX.purple, pt: 1.25 }, { type: "none" }],
        },
      })),
    ];

    const rows: unknown[][] = [];
    for (const section of sections) {
      rows.push([
        {
          text: section.title.toUpperCase(),
          options: {
            bold: true,
            color: NUTANIX.purple,
            fill: { color: "FFFFFF" },
            fontFace: NUTANIX_FONT.heading,
            fontSize: 9,
            charSpacing: 1.4,
            valign: "middle",
            colspan: lic.tiers.length + 1,
          },
        },
      ]);
      for (const r of section.rows) {
        rows.push([
          { text: r.feature, options: { color: NUTANIX.ink, fontFace: NUTANIX_FONT.body, fontSize: 9, valign: "middle" } },
          ...r.cells.map((v, ci) => {
            const c = matrixCell(v);
            const isSel = ci === selIdx;
            return {
              text: c.text,
              options: {
                align: "center",
                valign: "middle",
                color: c.color,
                bold: isSel,
                fill: { color: isSel ? TINT : "FFFFFF" },
                fontFace: NUTANIX_FONT.body,
                fontSize: 9,
              },
            };
          }),
        ]);
      }
    }

    slide.addTable([header, ...rows], {
      x: MARGIN,
      y: BODY_TOP - 0.06,
      w: CONTENT_W,
      colW: [featureW, ...lic.tiers.map(() => tierW)],
      border: { type: "solid", color: NUTANIX.line, pt: 0.5 },
      rowH: 0.24,
      autoPage: false,
      valign: "middle",
    });

    addSourceNote(slide, lic.footnote ?? "");
  }

  function addSupportPrograms() {
    const slide = newSlide();
    addChrome(slide, "Support", "Product Support Programs", "Coverage and response commitments by program");

    // Two programs presented as compared columns over a shared row of labels —
    // the same structure as the hardware comparison, so the deck reads
    // consistently rather than switching to a card grid here.
    const labels = SUPPORT_PROGRAMS[0]?.rows.map((r) => r.label) ?? [];
    const labelW = 3.2;
    const colW = (CONTENT_W - labelW) / SUPPORT_PROGRAMS.length;

    SUPPORT_PROGRAMS.forEach((p, i) => {
      const x = MARGIN + labelW + i * colW;
      slide.addShape(SHAPE.rect, { x: x + 0.14, y: BODY_TOP + 0.08, w: colW - 0.28, h: 0.03, fill: { color: NUTANIX.purple }, line: { type: "none" } });
      slide.addText(p.name, {
        x: x + 0.14,
        y: BODY_TOP + 0.18,
        w: colW - 0.28,
        h: 0.36,
        fontFace: NUTANIX_FONT.heading,
        fontSize: 16,
        bold: true,
        color: NUTANIX.ink,
        valign: "middle",
      });
      slide.addText(p.ideal, {
        x: x + 0.14,
        y: BODY_TOP + 0.6,
        w: colW - 0.28,
        h: 0.8,
        fontFace: NUTANIX_FONT.body,
        fontSize: 10.5,
        color: NUTANIX.gray,
        lineSpacingMultiple: 1.2,
        valign: "top",
      });
    });

    const ROWS_TOP = BODY_TOP + 1.54;
    const PITCH = Math.min(0.62, (BODY_BOTTOM - 0.4 - ROWS_TOP) / Math.max(1, labels.length));
    labels.forEach((label, ri) => {
      const y = ROWS_TOP + ri * PITCH;
      hairline(slide, MARGIN, y, CONTENT_W, NUTANIX.line);
      slide.addText(label, {
        x: MARGIN,
        y: y + 0.06,
        w: labelW - 0.2,
        h: PITCH - 0.12,
        fontFace: NUTANIX_FONT.body,
        fontSize: 11,
        color: NUTANIX.gray,
        valign: "middle",
      });
      SUPPORT_PROGRAMS.forEach((p, ci) => {
        slide.addText(p.rows[ri]?.value ?? "n/a", {
          x: MARGIN + labelW + ci * colW + 0.14,
          y: y + 0.06,
          w: colW - 0.28,
          h: PITCH - 0.12,
          fontFace: NUTANIX_FONT.heading,
          fontSize: 12,
          bold: true,
          color: NUTANIX.ink,
          valign: "middle",
        });
      });
    });
    hairline(slide, MARGIN, ROWS_TOP + labels.length * PITCH, CONTENT_W);

    slide.addText("** 4-hour parts arrival is not available in all locations. Next-business-day delivery varies by region.", {
      x: MARGIN,
      y: PAGE_H - 0.88,
      w: CONTENT_W,
      h: 0.3,
      fontFace: NUTANIX_FONT.body,
      fontSize: 8.5,
      color: NUTANIX.slate,
      valign: "middle",
    });
  }

  // --- 6. Delivery -----------------------------------------------------------
  addDivider(nextPart(), "Getting to production", "The implementation plan and the prerequisites to confirm.");

  // Implementation plan: one vertical lane per workstream, divided by rules.
  // Fields the SE left blank are still placed as empty, styled text boxes, so
  // the plan can be finished directly in PowerPoint.
  {
    const slide = newSlide();
    addChrome(slide, "Delivery", "Implementation Plan");
    const plan = implementationPlanOf(doc);
    const phases = plan.phases.length ? plan.phases : blankImplementationPlan().phases;
    const n = phases.length;
    const colW = CONTENT_W / n;
    phases.forEach((phase, i) => {
      const x = MARGIN + i * colW;
      if (i > 0) slide.addShape(SHAPE.line, { x, y: BODY_TOP, w: 0, h: BODY_H - 0.4, line: { color: NUTANIX.line, width: 0.75 } });
      const innerX = x + (i === 0 ? 0 : 0.28);
      const innerW = colW - (i === 0 ? 0.28 : 0.42);

      slide.addShape(SHAPE.rect, { x: innerX, y: BODY_TOP, w: 0.42, h: 0.03, fill: { color: NUTANIX.purple }, line: { type: "none" } });
      slide.addText(String(i + 1).padStart(2, "0"), {
        x: innerX,
        y: BODY_TOP + 0.12,
        w: innerW,
        h: 0.3,
        fontFace: NUTANIX_FONT.heading,
        fontSize: 11,
        bold: true,
        color: NUTANIX.purple,
        charSpacing: 1.4,
        valign: "middle",
      });
      slide.addText(phase.title, {
        x: innerX,
        y: BODY_TOP + 0.46,
        w: innerW,
        h: 0.56,
        fontFace: NUTANIX_FONT.heading,
        fontSize: 15,
        bold: true,
        color: NUTANIX.ink,
        valign: "top",
      });
      slide.addText(phase.subtitle, {
        x: innerX,
        y: BODY_TOP + 1.04,
        w: innerW,
        h: 0.44,
        fontFace: NUTANIX_FONT.body,
        fontSize: 10,
        italic: true,
        color: NUTANIX.slate,
        lineSpacingMultiple: 1.15,
        valign: "top",
      });
      const items = phase.items.map((s) => s.trim()).filter(Boolean);
      slide.addText(
        (items.length ? items : [""]).map((s) => ({
          text: s,
          options: {
            bullet: { code: "2022", indent: 12 },
            fontSize: 10.5,
            color: NUTANIX.gray,
            fontFace: NUTANIX_FONT.body,
            breakLine: true,
            paraSpaceAfter: 8,
          },
        })),
        { x: innerX, y: BODY_TOP + 1.62, w: innerW, h: BODY_H - 2.0, valign: "top" },
      );
    });
    slide.addText(plan.note, {
      x: MARGIN,
      y: PAGE_H - 0.88,
      w: CONTENT_W,
      h: 0.3,
      fontFace: NUTANIX_FONT.body,
      fontSize: 9.5,
      italic: true,
      color: NUTANIX.slate,
      valign: "middle",
    });
  }

  // Implementation considerations — numbered prerequisites on a narrow measure.
  {
    const slide = newSlide();
    addChrome(slide, "Delivery", "Implementation Considerations", "Networking, power and deployment prerequisites to confirm");
    const items = [
      "Two top-of-rack switches per cluster, per Nutanix physical networking best practice.",
      "At least two 10/25GbE ports per node, plus one 1GbE out-of-band (IPMI) port for Foundation.",
      "Switch ports and SFP+/SFP28 transceivers or twinax cables are required, sourced via the partner.",
      "Nutanix ships C14-to-C13 PDU-style power cables only; PSU redundancy requires 110V where applicable.",
      "Confirm power and cooling headroom in the destination racks.",
      "Confirm Windows and SQL Server licensing with your licensing partner.",
    ];
    const PITCH = Math.min(0.78, (BODY_H - 0.2) / items.length);
    items.forEach((text, i) => {
      const y = BODY_TOP + i * PITCH;
      hairline(slide, MARGIN, y, 9.6, NUTANIX.mist);
      slide.addText(String(i + 1).padStart(2, "0"), {
        x: MARGIN,
        y: y + 0.1,
        w: 0.6,
        h: PITCH - 0.2,
        fontFace: NUTANIX_FONT.heading,
        fontSize: 11,
        bold: true,
        color: NUTANIX.purple,
        valign: "middle",
      });
      slide.addText(text, {
        x: MARGIN + 0.7,
        y: y + 0.1,
        w: 8.9,
        h: PITCH - 0.2,
        fontFace: NUTANIX_FONT.body,
        fontSize: 12,
        color: NUTANIX.ink,
        lineSpacingMultiple: 1.18,
        valign: "middle",
      });
    });
    hairline(slide, MARGIN, BODY_TOP + items.length * PITCH, 9.6, NUTANIX.mist);
  }

  // --- 7. Training ------------------------------------------------------------
  addTrainingSlide();

  // Free bootcamp across the top, the two courses as side-by-side cards with
  // self-paced and instructor-led columns, then further resources. Every name
  // links to its Nutanix page.
  function addTrainingSlide() {
    const slide = newSlide();
    addChrome(slide, "Enablement", "Training and Enablement", "Here are some training options.");
    const link = (text: string, url: string, size: number) => ({
      text,
      options: { bold: true, color: NUTANIX.purple, fontSize: size, hyperlink: { url, tooltip: url } },
    });

    slide.addText([link(TRAINING_BOOTCAMP.name, TRAINING_BOOTCAMP.url, 13)], { x: MARGIN, y: BODY_TOP, w: CONTENT_W, h: 0.28, fontFace: NUTANIX_FONT.heading, valign: "middle" });
    slide.addText(TRAINING_BOOTCAMP.description, { x: MARGIN, y: BODY_TOP + 0.28, w: CONTENT_W, h: 0.38, fontFace: NUTANIX_FONT.body, fontSize: 10.5, color: NUTANIX.ink, valign: "top" });
    slide.addText(TRAINING_COURSES_INTRO, { x: MARGIN, y: BODY_TOP + 0.68, w: CONTENT_W, h: 0.26, fontFace: NUTANIX_FONT.body, fontSize: 10, color: NUTANIX.gray, valign: "middle" });

    // Rows below are budgeted to end by BODY_BOTTOM: cards 2.30, resources 2 x 0.44
    // (each may wrap to two lines), closing line 0.30.
    const cardY = BODY_TOP + 0.98;
    const cardH = 2.3;
    const gap = 0.3;
    const cardW = (CONTENT_W - gap) / 2;
    TRAINING_COURSES.forEach((course, i) => {
      const x = MARGIN + i * (cardW + gap);
      slide.addShape(SHAPE.rect, { x, y: cardY, w: cardW, h: cardH, fill: { color: TINT }, line: { color: NUTANIX.mist, width: 0.75 } });
      slide.addText(course.level.toUpperCase(), { x: x + 0.2, y: cardY + 0.12, w: cardW - 0.4, h: 0.22, fontFace: NUTANIX_FONT.body, fontSize: 8, bold: true, color: NUTANIX.purple, charSpacing: 1.2, valign: "middle" });
      slide.addText([link(course.name, course.url, 12)], { x: x + 0.2, y: cardY + 0.36, w: cardW - 0.4, h: 0.32, fontFace: NUTANIX_FONT.heading, valign: "middle", fit: "shrink" });
      const colW = (cardW - 0.5) / course.formats.length;
      course.formats.forEach((f, j) => {
        const cx = x + 0.2 + j * (colW + 0.1);
        slide.addText(f.title, { x: cx, y: cardY + 0.74, w: colW, h: 0.26, fontFace: NUTANIX_FONT.body, fontSize: 10, bold: true, color: NUTANIX.ink, valign: "middle" });
        slide.addText(
          f.points.map((p, k) => ({ text: p, options: { bullet: { indent: 10 }, breakLine: k < f.points.length - 1 } })),
          { x: cx, y: cardY + 1.0, w: colW, h: cardH - 1.06, fontFace: NUTANIX_FONT.body, fontSize: 9, color: NUTANIX.ink, valign: "top", lineSpacingMultiple: 1.05 },
        );
      });
    });

    const resY = cardY + cardH + 0.1;
    const RES_PITCH = 0.44;
    slide.addText("MORE RESOURCES", { x: MARGIN, y: resY, w: CONTENT_W, h: 0.22, fontFace: NUTANIX_FONT.body, fontSize: 8, bold: true, color: NUTANIX.purple, charSpacing: 1.2, valign: "middle" });
    TRAINING_RESOURCES.forEach((r, i) => {
      slide.addText([link(r.name, r.url, 10.5), { text: `  ${r.note}`, options: { color: NUTANIX.ink, fontSize: 10 } }], {
        x: MARGIN,
        y: resY + 0.24 + i * RES_PITCH,
        w: CONTENT_W,
        h: RES_PITCH - 0.02,
        fontFace: NUTANIX_FONT.body,
        valign: "middle",
        fit: "shrink",
      });
    });
    slide.addText(TRAINING_CLOSING, {
      x: MARGIN,
      y: resY + 0.24 + TRAINING_RESOURCES.length * RES_PITCH,
      w: CONTENT_W,
      h: 0.3,
      fontFace: NUTANIX_FONT.body,
      fontSize: 10,
      color: NUTANIX.gray,
      valign: "middle",
      fit: "shrink",
    });
  }

  // --- 8. Close --------------------------------------------------------------
  {
    const slide = newSlide();
    slide.background = { color: NUTANIX.deepPurple };
    if (brand.coverBg) slide.addImage({ data: brand.coverBg.data, x: 0, y: 0, w: PAGE_W, h: PAGE_H });
    else slide.addShape(SHAPE.rect, { x: 0, y: 0, w: PAGE_W, h: PAGE_H, fill: { color: NUTANIX.deepPurple }, line: { type: "none" } });
    placeImage(slide, brand.wordmarkWhite, { x: 1.0, y: 0.7, w: 3.4, h: 0.5 }, "left", "middle");
    slide.addText("Thank you", {
      x: 1.0,
      y: 3.2,
      w: 9,
      h: 1.0,
      fontFace: NUTANIX_FONT.display,
      fontSize: 44,
      color: "FFFFFF",
      valign: "middle",
    });
    slide.addShape(SHAPE.rect, { x: 1.0, y: 4.3, w: 1.5, h: 0.035, fill: { color: NUTANIX.purple }, line: { type: "none" } });
    slide.addText(doc.meta.customer, {
      x: 1.0,
      y: 4.52,
      w: 9,
      h: 0.4,
      fontFace: NUTANIX_FONT.body,
      fontSize: 15,
      color: NUTANIX.purpleBright,
      valign: "middle",
    });
    const close = doc.contacts.filter((c) => c.name || c.email);
    if (close.length) {
      slide.addText(
        close.map((c) => `${c.name}${c.title ? ", " + c.title : ""}${c.email ? "  ·  " + c.email : ""}`).join("\n"),
        { x: 1.0, y: 5.06, w: 9, h: 0.9, fontFace: NUTANIX_FONT.body, fontSize: 12, color: NUTANIX.lilac, lineSpacingMultiple: 1.24, valign: "top" },
      );
    }
  }

  const fileSuffix = multiOption ? ` (${options.length} hardware options)` : "";
  await pptx.writeFile({ fileName: `Solution Proposal - ${doc.meta.customer}${fileSuffix}.pptx` });
}

// `pending` marks a license the SE has scoped but not yet quantified.
type BomLine = { code: string; description: string; qty: number; pending?: boolean };

// One BOM row per software-scope line (base platform first, then add-ons such
// as NCM). Per-core lines that still track the recommended build's core count
// are re-quantified against this option's cores, so every option's BOM
// licenses the hardware it actually proposes.
// The option's own software scope, base platform first.
function licenseBomLines(doc: ProposalDoc, option: HardwareOption): BomLine[] {
  const lic = licensingOf(doc, option);
  const ordered = [...lic.lines].sort((a, b) => Number(isBasePlatform(b.product)) - Number(isBasePlatform(a.product)));
  return ordered.map((l) => {
    const cat = LICENSE_CATALOG[l.product];
    const name = (PRODUCT_LICENSING as Partial<Record<LicenseProductKey, ProductLicensing>>)[l.product]?.name ?? cat.name ?? cat.label;
    const scope = lineScopeLabel(l, option.scenario);
    return {
      code: licenseSkuCode(l.product, l.tier),
      description: `${name} ${l.tier} subscription, ${lic.termYears}-year term (${l.unit})${scope ? `, for ${scope}` : ""}`,
      qty: l.qty,
      pending: true,
    };
  });
}

function aggregateComponents(
  scenario: ProposalScenario,
  kind: "hardware" | "software",
  { includeSizerLicense = true }: { includeSizerLicense?: boolean } = {},
): BomLine[] {
  const map = new Map<string, BomLine>();
  for (const cluster of scenario.clusters) {
    for (const m of cluster.models) {
      for (const c of m.components) {
        const isSoftware = /^SW-|Term-Months|Foundation|Controller VM|Prism|Support/i.test(c.code);
        const wantSoftware = kind === "software";
        if (Boolean(isSoftware) !== wantSoftware) continue;
        const qty = c.totalQty ?? 0;
        if (!qty && kind === "hardware") continue;
        const prev = map.get(c.code);
        if (prev) prev.qty += qty;
        else map.set(c.code, { code: c.code, description: c.description, qty });
      }
    }
    // Licenses live in cblBudgetaryQuoteInfo -> captured on cluster.license
    if (kind === "software" && includeSizerLicense && cluster.license) {
      const edge = Boolean(cluster.license.edge);
      const code = edge
        ? licenseSkuCode("EdgeInfrastructure", cluster.license.edition)
        : `SW-NCI-${cluster.license.edition.toUpperCase()}`;
      const prev = map.get(code);
      const qty = (edge ? cluster.license.vms : cluster.license.cores) ?? 0;
      if (prev) prev.qty += qty;
      else map.set(code, { code, description: `${edge ? "NCI-Edge" : "NCI"} ${cluster.license.edition} subscription (${edge ? "VMs" : "cores"})`, qty });
    }
  }
  return [...map.values()].sort((a, b) => a.code.localeCompare(b.code));
}
