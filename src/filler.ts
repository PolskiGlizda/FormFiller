import { chromium } from "playwright";
import type { Page, Locator } from "playwright";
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
  const m = String(1  + Math.floor(Math.random() * 12)).padStart(2, "0");
  const d = String(1  + Math.floor(Math.random() * 28)).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function randomTime(): string {
  const h = String(Math.floor(Math.random() * 24)).padStart(2, "0");
  const m = String(Math.floor(Math.random() * 60)).padStart(2, "0");
  return `${h}:${m}`;
}

// ── Field detection + filling ─────────────────────────────────────────────

async function getLabel(container: Locator): Promise<string> {
  const raw = await container.locator("[role=heading]").first().textContent() ?? "";
  return raw.replace(/\s+/g, " ").trim().replace(/\s*\*\s*$/, "");
}

async function fillContainer(page: Page, container: Locator): Promise<{ label: string; value: string }> {
  const label = await getLabel(container);

  // Radio
  if (await container.locator("[role=radio]").count() > 0) {
    const opts = await container.locator("[role=radio]").all();
    const labels = (await Promise.all(opts.map(o => o.getAttribute("aria-label")))).filter(Boolean) as string[];
    const value = pickRandom(labels);
    await container.locator(`[role=radio][aria-label="${value}"]`).click();
    return { label, value };
  }

  // Checkbox
  if (await container.locator("[role=checkbox]").count() > 0) {
    const opts = await container.locator("[role=checkbox]").all();
    const labels = (await Promise.all(opts.map(o => o.getAttribute("aria-label")))).filter(Boolean) as string[];
    const count = Math.ceil(Math.random() * labels.length);
    const chosen = labels.sort(() => Math.random() - 0.5).slice(0, count);
    for (const val of chosen)
      await container.locator(`[role=checkbox][aria-label="${val}"]`).click();
    return { label, value: chosen.join(", ") };
  }

  // Dropdown
  if (await container.locator("[role=listbox]").count() > 0) {
    await container.locator("[role=listbox]").click();
    const opts = await page.locator("[role=option]").all();
    const texts = (await Promise.all(opts.map(o => o.textContent()))).map(t => t?.trim()).filter(Boolean) as string[];
    const value = pickRandom(texts);
    await page.locator("[role=option]", { hasText: value }).first().click();
    return { label, value };
  }

  // Date
  if (await container.locator("input[type=date]").count() > 0) {
    const value = randomDate();
    await container.locator("input[type=date]").fill(value);
    return { label, value };
  }

  // Time
  if (await container.locator("input[type=time]").count() > 0) {
    const value = randomTime();
    await container.locator("input[type=time]").fill(value);
    return { label, value };
  }

  // Text / textarea
  const input = container.locator("input[type=text], input:not([type]), textarea").first();
  const value = randomText(label);
  await input.fill(value);
  return { label, value };
}

async function getQuestionContainers(page: Page): Promise<Locator[]> {
  return page
    .locator("[role=listitem]")
    .filter({
      has: page.locator(
        "[role=radio], [role=checkbox], [role=listbox], input[type=text], input[type=date], input[type=time], textarea, input:not([type])"
      ),
    })
    .all();
}

// ── Public API ────────────────────────────────────────────────────────────

type ProgressCallback = (current: number, total: number, label: string) => void;
type AnswerCallback   = (label: string, value: string) => void;

export async function fillForm(
  config: FormConfig,
  onProgress?: ProgressCallback,
  onAnswer?: AnswerCallback,
): Promise<void> {
  const browser = await chromium.launch({ headless: config.headless });
  const page    = await browser.newPage();

  try {
    await page.goto(config.url, { waitUntil: "networkidle" });

    const containers = await getQuestionContainers(page);
    const total      = containers.length;

    onProgress?.(0, total, "");

    for (let i = 0; i < total; i++) {
      const { label, value } = await fillContainer(page, containers[i]);
      onProgress?.(i + 1, total, label);
      onAnswer?.(label, value);
    }

    if (config.submitForm) {
      await page.locator("[role=button]", { hasText: /prześlij|wyślij|submit/i }).click();
      await page.waitForURL(/\/formResponse/, { timeout: 5000 });
    } else {
      await page.waitForTimeout(1000);
    }
  } finally {
    await browser.close();
  }
}
