import { fillForm } from "./src/filler";
import { FormConfigSchema } from "./src/types";
import { TUI } from "./src/tui";

const submissions = Number(process.env.SUBMISSIONS ?? 1);
const submitForm  = process.env.SUBMIT_FORM === "true";

function buildConfig() {
  return FormConfigSchema.parse({
    url:        process.env.FORM_URL!,
    headless:   true,
    submitForm,
  });
}

const tui = new TUI(submissions, submitForm);
tui.start();

const results = await Promise.allSettled(
  Array.from({ length: submissions }, (_, i) => {
    const id = i + 1;
    tui.updateProgress(id, { status: "filling" });
    return fillForm(
      buildConfig(),
      (current, total, label) => tui.updateProgress(id, { current, total, label, status: "filling" }),
      (label, value)          => tui.addAnswer(id, label, value),
    )
      .then(() => tui.updateProgress(id, { status: submitForm ? "submitted" : "done" }))
      .catch((e) => {
        tui.updateProgress(id, { status: "failed" });
        throw Object.assign(e, { index: id });
      });
  })
);

tui.setDone(tui.summary());

// TUI stays open — user exits with q
