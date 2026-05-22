import { buildFormStructure, submitForm } from "./src/filler";
import { TUI } from "./src/tui";

const submissions = Number(process.env.SUBMISSIONS ?? 1);
const submitForms = process.env.SUBMIT_FORM === "true";
const url         = process.env.FORM_URL!;

const tui = new TUI(submissions, submitForms);
tui.start();

// Phase 1: open the form once, extract entry IDs — no browser per submission
tui.setBanner("Analyzing form structure…");
const structure = await buildFormStructure(url);
tui.setBanner(null);

// Phase 2: submit N times concurrently via plain HTTP POST — no browser at all
const results = await Promise.allSettled(
  Array.from({ length: submissions }, (_, i) => {
    const id = i + 1;
    tui.updateProgress(id, { status: "filling" });
    return submitForm(
      structure,
      submitForms,
      (current, total, label) => tui.updateProgress(id, { current, total, label, status: "filling" }),
      (label, value)          => tui.addAnswer(id, label, value),
    )
      .then(() => tui.updateProgress(id, { status: submitForms ? "submitted" : "done" }))
      .catch(e  => {
        tui.updateProgress(id, { status: "failed" });
        throw Object.assign(e, { index: id });
      });
  })
);

tui.setDone(tui.summary());

// TUI stays open — user exits with q
