import { chromium } from "playwright";
import type { FormConfig } from "./types";

// ── Random value generators ───────────────────────────────────────────────

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randomText(label: string): string {
  const l = label.toLowerCase();
  if (/wiek|age|rok|year|num|numer|ile|phone|tel|zip|kod|pesel/.test(l))
    return String(Math.floor(Math.random() * 50) + 18);
  if (/email|mail/.test(l))
    return `user${Math.floor(Math.random() * 9000) + 1000}@example.com`;
  return pickRandom(["lorem", "ipsum", "dolor", "sample", "test"]);
}

function randomDate(): string {
  const y = 2020 + Math.floor(Math.random() * 5);
  const m = String(1 + Math.floor(Math.random() * 12)).padStart(2, "0");
  const d = String(1 + Math.floor(Math.random() * 28)).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function randomTime(): string {
  return `${String(Math.floor(Math.random() * 24)).padStart(2, "0")}:${String(Math.floor(Math.random() * 60)).padStart(2, "0")}`;
}

// ── Types ─────────────────────────────────────────────────────────────────

type FieldKind = "radio" | "checkbox" | "dropdown" | "date" | "time" | "textarea" | "text";

export type FieldStructure = {
  entryId: string;
  label:   string;
  kind:    FieldKind;
  options: string[];
};

export type FormStructure = {
  responseUrl: string;
  fields:      FieldStructure[];
};

type ProgressCallback = (current: number, total: number, label: string) => void;
type AnswerCallback   = (label: string, value: string) => void;

// ── Form structure discovery via FB_PUBLIC_LOAD_DATA_ ────────────────────
// Google Forms embeds all field data (entry IDs, types, options) in a
// global variable before any JS runs. Parsing it is much more reliable than
// filling the form and intercepting the POST.

export async function buildFormStructure(url: string): Promise<FormStructure> {
  const browser = await chromium.launch({ headless: true });
  const page    = await browser.newPage();

  await page.route(/\.(png|jpe?g|gif|webp|ico|woff2?|ttf|otf|mp4|mp3)(\?.*)?$/i, r => r.abort());

  try {
    await page.goto(url, { waitUntil: "load" });

    const fields = await page.evaluate((): FieldStructure[] => {
      const data = (window as any).FB_PUBLIC_LOAD_DATA_;
      if (!data) throw new Error("FB_PUBLIC_LOAD_DATA_ not found");

      const questionList: any[] = data[1][1];

      // Google Forms type codes
      // 0 = short answer, 1 = paragraph, 2 = multiple choice (radio),
      // 3 = dropdown, 4 = checkboxes, 9 = date, 10 = time
      const KIND_MAP: Record<number, string> = {
        0: "text", 1: "textarea", 2: "radio", 3: "dropdown", 4: "checkbox", 9: "date", 10: "time",
      };

      return questionList
        .filter(q => Array.isArray(q) && typeof q[0] === "number" && q[0] > 0)
        .map(q => {
          const entryId = "entry." + q[0];
          const label   = String(q[1] ?? "").replace(/\s+/g, " ").trim();

          // Sub-item [0] holds the input config: [typeCode, choices, ...]
          const inputCfg  = Array.isArray(q[4]) && q[4][0];
          const typeCode  = Array.isArray(inputCfg) ? (inputCfg[0] as number) : -1;
          const rawChoices = Array.isArray(inputCfg) ? inputCfg[1] : null;

          const options: string[] = Array.isArray(rawChoices)
            ? rawChoices.map((c: any) => String(Array.isArray(c) ? c[0] : c)).filter(Boolean)
            : [];

          const kind = (KIND_MAP[typeCode] ?? (options.length > 0 ? "radio" : "text")) as any;

          return { entryId, label, kind, options };
        });
    });

    if (!fields.length) throw new Error("No fields found. Is FORM_URL a valid Google Form?");

    const responseUrl = url.replace(/\/viewform.*$/, "/formResponse");
    return { responseUrl, fields };
  } finally {
    await browser.close();
  }
}

// ── Fast submission via direct HTTP POST (no browser) ─────────────────────

export type ConfigOverrides  = Record<string, string[]>; // config.json shape: label-key → values
export type ResolvedOverrides = Record<string, string[]>; // entryId → values, resolved at startup

async function readline(question: string): Promise<string> {
  const { createInterface } = await import("node:readline");
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(resolve => rl.question(question, a => { rl.close(); resolve(a.trim()); }));
}

export async function resolveOverrides(
  config: ConfigOverrides,
  fields: FieldStructure[],
): Promise<ResolvedOverrides> {
  const resolved: ResolvedOverrides = {};

  for (const [key, values] of Object.entries(config)) {
    const matches = fields.filter(f => f.label.toLowerCase().includes(key.toLowerCase()));

    if (matches.length === 0) {
      console.warn(`config: key "${key}" matched no fields — skipping`);
      continue;
    }

    if (matches.length === 1) {
      resolved[matches[0].entryId] = values;
      continue;
    }

    // Ambiguous — let the user pick
    console.log(`\nConfig key "${key}" matches ${matches.length} fields:`);
    matches.forEach((f, i) => console.log(`  ${i + 1}. ${f.label}`));

    const raw = await readline(`  Apply to which? (comma-separated numbers or "all"): `);
    const selected = raw.toLowerCase() === "all"
      ? matches
      : raw.split(",")
          .map(s => parseInt(s.trim(), 10) - 1)
          .filter(n => Number.isFinite(n) && n >= 0 && n < matches.length)
          .map(n => matches[n]);

    if (selected.length === 0) {
      console.warn(`  No valid selection — skipping "${key}"`);
      continue;
    }

    for (const field of selected) resolved[field.entryId] = values;
  }

  return resolved;
}

function randomValue(field: FieldStructure, overrides: ResolvedOverrides): string {
  const override = overrides[field.entryId];
  if (override) return pickRandom(override);

  switch (field.kind) {
    case "radio":
    case "dropdown": return pickRandom(field.options);
    case "checkbox": {
      const n = Math.ceil(Math.random() * field.options.length);
      return [...field.options].sort(() => Math.random() - 0.5).slice(0, n).join(", ");
    }
    case "date":     return randomDate();
    case "time":     return randomTime();
    default:         return randomText(field.label);
  }
}

export async function submitForm(
  structure:   FormStructure,
  doSubmit:    boolean,
  overrides:   ResolvedOverrides,
  onProgress?: ProgressCallback,
  onAnswer?:   AnswerCallback,
): Promise<void> {
  const { fields, responseUrl } = structure;
  const total = fields.length;

  onProgress?.(0, total, "");

  const body = new URLSearchParams();

  for (let i = 0; i < total; i++) {
    const field = fields[i];
    const value = randomValue(field, overrides);

    if (field.kind === "checkbox") {
      for (const v of value.split(", ")) body.append(field.entryId, v);
    } else {
      body.set(field.entryId, value);
    }

    onProgress?.(i + 1, total, field.label);
    onAnswer?.(field.label, value);
  }

  if (doSubmit) {
    body.set("fvv",         "1");
    body.set("pageHistory", "0");
    body.set("fbzx",        String(Math.floor(Math.random() * 1e16)));

    await fetch(responseUrl, {
      method:  "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Origin":        "https://docs.google.com",
        "Referer":       responseUrl.replace("formResponse", "viewform"),
        "User-Agent":    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
      body: body.toString(),
    });
  }
}
