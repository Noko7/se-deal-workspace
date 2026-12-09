// Reads one uploaded proposal file into a hardware option. Two shapes are
// accepted, so a batch can mix them freely:
//
//   1. A raw Nutanix Sizer scenario export (top-level `scenario` + `clusters`).
//      The option gets computed defaults for name, vendor and layout.
//
//   2. An option bundle that wraps the export with the option's own details:
//
//      {
//        "option": {
//          "name": "Dell XC670 consolidated",
//          "vendor": "Dell",
//          "recommended": false,
//          "summary": "Fewer, denser nodes for a smaller footprint.",
//          "differences": ["Half the rack units of Option A"],
//          "layout": { "clusters": false }        // or ["summary", "bom"]
//        },
//        "sizer": { ...the Sizer JSON export... }
//      }

import { parseSizerScenario, type ProposalScenario } from "@/lib/sizer-import";
import { OPTION_SECTIONS, type HardwareVendor, type OptionLayout, type OptionManifest, type OptionSectionKey } from "@/lib/proposal-doc";

const VENDORS: HardwareVendor[] = ["Nutanix", "Dell", "Cisco", "HPE", "Lenovo", "Pure", "Fujitsu"];
const SECTION_KEYS = OPTION_SECTIONS.map((s) => s.key);

export type ParsedOptionFile = { scenario: ProposalScenario; manifest: OptionManifest | null };

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function optionalString(o: Record<string, unknown>, key: string): string | undefined {
  const v = o[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string") throw new Error(`"option.${key}" must be text.`);
  return v.trim() || undefined;
}

function parseLayout(v: unknown): Partial<OptionLayout> | undefined {
  if (v === undefined || v === null) return undefined;
  // A list names exactly the sections to include; everything else is off.
  if (Array.isArray(v)) {
    const unknown = v.filter((k) => !SECTION_KEYS.includes(k as OptionSectionKey));
    if (unknown.length) throw new Error(`Unknown "option.layout" section: ${unknown.join(", ")}. Use ${SECTION_KEYS.join(", ")}.`);
    return Object.fromEntries(SECTION_KEYS.map((k) => [k, v.includes(k)])) as OptionLayout;
  }
  if (!isObj(v)) throw new Error(`"option.layout" must be a list of sections or an object of true/false flags.`);
  const out: Partial<OptionLayout> = {};
  for (const [k, flag] of Object.entries(v)) {
    if (!SECTION_KEYS.includes(k as OptionSectionKey)) {
      throw new Error(`Unknown "option.layout" section: ${k}. Use ${SECTION_KEYS.join(", ")}.`);
    }
    if (typeof flag !== "boolean") throw new Error(`"option.layout.${k}" must be true or false.`);
    out[k as OptionSectionKey] = flag;
  }
  return out;
}

function parseManifest(raw: unknown): OptionManifest {
  if (raw === undefined || raw === null) return {};
  if (!isObj(raw)) throw new Error(`"option" must be an object.`);
  const vendor = optionalString(raw, "vendor");
  if (vendor && !VENDORS.includes(vendor as HardwareVendor)) {
    throw new Error(`"option.vendor" must be one of ${VENDORS.join(", ")}.`);
  }
  if (raw.recommended !== undefined && typeof raw.recommended !== "boolean") {
    throw new Error(`"option.recommended" must be true or false.`);
  }
  let differences: string[] | undefined;
  if (raw.differences !== undefined && raw.differences !== null) {
    if (!Array.isArray(raw.differences) || raw.differences.some((d) => typeof d !== "string")) {
      throw new Error(`"option.differences" must be a list of text lines.`);
    }
    differences = (raw.differences as string[]).map((d) => d.trim()).filter(Boolean);
  }
  return {
    name: optionalString(raw, "name"),
    vendor: vendor as HardwareVendor | undefined,
    recommended: raw.recommended as boolean | undefined,
    summary: optionalString(raw, "summary"),
    differences,
    layout: parseLayout(raw.layout),
  };
}

/** Parse one uploaded file's JSON into a scenario plus optional option details. */
export function parseOptionFile(raw: unknown): ParsedOptionFile {
  if (isObj(raw) && "sizer" in raw) {
    const manifest = parseManifest(raw.option);
    return { scenario: parseSizerScenario(raw.sizer), manifest };
  }
  if (isObj(raw) && "option" in raw && !Array.isArray(raw.clusters)) {
    throw new Error(`This option bundle has no "sizer" field. Put the Sizer JSON export under "sizer".`);
  }
  return { scenario: parseSizerScenario(raw), manifest: null };
}
