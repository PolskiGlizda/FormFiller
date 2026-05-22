import { buildFormStructure, submitForm, resolveOverrides } from "./src/filler";
import type { ConfigOverrides, ResolvedOverrides } from "./src/filler";
import { TUI } from "./src/tui";
import type { ExportEntry } from "./src/tui";

const submissions = Number(process.env.SUBMISSIONS ?? 1);
const submitForms = process.env.SUBMIT_FORM === "true";
const url         = process.env.FORM_URL!;

// Phase 1: load config and build form structure before the TUI starts so that
// disambiguation prompts can use normal stdin (not raw mode).
const configFile = Bun.file("config.json");
const rawConfig: ConfigOverrides = await configFile.exists()
  ? Object.fromEntries(
      Object.entries(await configFile.json() as Record<string, unknown>)
        .filter(([, v]) => Array.isArray(v) && (v as unknown[]).length > 0)
        .map(([k, v]) => [k, (v as unknown[]).map(String)])
    )
  : {};

process.stdout.write("Analyzing form structure…\n");
const structure = await buildFormStructure(url);
const overrides: ResolvedOverrides = await resolveOverrides(rawConfig, structure.fields);

const tui = new TUI(submissions, submitForms);
tui.start();

// Phase 2: submit N times concurrently via plain HTTP POST — no browser at all
function runSubmission(id: number) {
  tui.clearAnswers(id);
  tui.updateProgress(id, { current: 0, total: 0, status: "filling", label: "" });
  return submitForm(
    structure,
    submitForms,
    overrides,
    (current, total, label) => tui.updateProgress(id, { current, total, label, status: "filling" }),
    (label, value)          => tui.addAnswer(id, label, value),
  )
    .then(() => tui.updateProgress(id, { status: submitForms ? "submitted" : "done" }))
    .catch(e  => {
      tui.updateProgress(id, { status: "failed" });
      throw Object.assign(e, { index: id });
    });
}

tui.setExportCallback(async (data: ExportEntry[]) => {
  const ts       = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const filename = `formfiller-${ts}.json`;
  await Bun.write(filename, JSON.stringify(data, null, 2));
  return filename;
});

tui.setRepeatCallback(() => {
  tui.setDone(null);
  Promise.allSettled(Array.from({ length: submissions }, (_, i) => runSubmission(i + 1)))
    .then(() => tui.setDone(tui.summary()));
});

tui.setRetryCallback((ids) => {
  tui.setDone(null);
  Promise.allSettled(ids.map(id => runSubmission(id)))
    .then(() => tui.setDone(tui.summary()));
});

await Promise.allSettled(Array.from({ length: submissions }, (_, i) => runSubmission(i + 1)));

tui.setDone(tui.summary());

// TUI stays open — user exits with q
