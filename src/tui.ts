type Status = "waiting" | "filling" | "done" | "submitted" | "failed";
type ProgressState = { current: number; total: number; status: Status; label: string };
type Answer        = { label: string; value: string };

export type ExportEntry = { id: number; status: Status; answers: Answer[] };

const ESC = "\x1b";

function stripAnsi(s: string): string {
  return s.replace(/\x1b\[[0-9;]*m/g, "");
}
const c = {
  reset:       `${ESC}[0m`,
  bold:        `${ESC}[1m`,
  dim:         `${ESC}[2m`,
  red:         `${ESC}[31m`,
  green:       `${ESC}[32m`,
  yellow:      `${ESC}[33m`,
  cyan:        `${ESC}[36m`,
  white:       `${ESC}[37m`,
  brightGreen: `${ESC}[92m`,
  brightRed:   `${ESC}[91m`,
} as const;

// ── Plain-text helpers (no ANSI) ───────────────────────────────────────────

// Fit string to exactly `width` plain-text chars
function fit(s: string, width: number): string {
  s = s.replace(/\s+/g, " ").trim();
  if (s.length > width) return s.slice(0, width - 1) + "…";
  return s.padEnd(width);
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

// Colored cell: plain text padded/truncated to `width`, wrapped in one color
function cell(s: string, width: number, color = ""): string {
  const plain = fit(s, width);
  return color ? `${color}${plain}${c.reset}` : plain;
}

// ── Bar (dual-color, known width) ─────────────────────────────────────────

function barFgColor(status: Status): string {
  if (status === "submitted") return c.green;
  if (status === "done")      return c.yellow;
  if (status === "failed")    return c.red;
  if (status === "filling")   return c.cyan;
  return c.dim;
}

function renderBar(current: number, total: number, status: Status, width: number): string {
  const filled = total ? Math.round((current / total) * width) : 0;
  return barFgColor(status) + "█".repeat(filled) + c.dim + "░".repeat(width - filled) + c.reset;
  // Visual width = filled + (width - filled) = width ✓
}

// ── Status text ───────────────────────────────────────────────────────────

function statusText(s: ProgressState): string {
  if (s.status === "waiting")   return "waiting";
  if (s.status === "done")      return "✓ not sent";
  if (s.status === "submitted") return "✓ submitted";
  if (s.status === "failed")    return "✗ failed";
  return s.label.replace(/\s+/g, " ").trim();
}

function statusColor(s: ProgressState): string {
  if (s.status === "done")      return c.yellow;
  if (s.status === "submitted") return c.green;
  if (s.status === "failed")    return c.red;
  return c.dim;
}

function valueColor(v: string): string {
  if (v === "zdecydowanie tak") return c.brightGreen;
  if (v === "raczej tak")       return c.green;
  if (v === "raczej nie")       return c.yellow;
  if (v === "zdecydowanie nie") return c.brightRed;
  return c.cyan;
}

// ── Line builders ─────────────────────────────────────────────────────────

// Left panel: one line per submission of exactly `w` visible chars
// Layout: cursor(1) space(1) id(3) space(1) [(1) bar(barW) ](1) space(1) pct(4) space(1) status(statusW)
//         = 14 + barW + statusW  →  barW + statusW = w - 14
function buildLeftLine(id: number, s: ProgressState, selected: boolean, w: number): string {
  const avail   = w - 14;
  const barW    = Math.max(6, Math.floor(avail * 0.45));
  const statusW = avail - barW;

  const cursor  = selected ? `${c.bold}${c.cyan}▶${c.reset}` : " ";
  const idCell  = cell(`#${id}`, 3, selected ? c.bold + c.white : c.dim);
  const b       = renderBar(s.current, s.total, s.status, barW);
  const pct     = s.total ? Math.round((s.current / s.total) * 100) : 0;
  const pctCell = cell(`${pct}%`, 4, selected ? c.white : c.dim);
  const stCell  = cell(statusText(s), statusW, statusColor(s));

  return `${cursor} ${idCell} [${b}] ${pctCell} ${stCell}`;
}

// Right panel: one answer line of exactly `w` visible chars
// Layout: label(labelW) + "  →  "(5) + value(valueW)  →  labelW + valueW = w - 5
function buildAnswerLine(label: string, value: string, w: number): string {
  const labelW = clamp(Math.floor(w * 0.42), 8, 34);
  const valueW = w - labelW - 5;

  const lPart = cell(label, labelW, c.dim);
  const vPart = cell(value, valueW, valueColor(value));
  return `${lPart}  →  ${vPart}`;
}

// ── Border helpers (plain text, no ANSI) ──────────────────────────────────

function topBorderSegment(title: string, width: number): string {
  const prefix = `── ${title} `;
  if (prefix.length >= width) return "─".repeat(width);
  return prefix + "─".repeat(width - prefix.length);
}

// ── TUI ───────────────────────────────────────────────────────────────────

export class TUI {
  private progress: Map<number, ProgressState> = new Map();
  private answers:  Map<number, Answer[]>       = new Map();
  private selected      = 1;
  private rManualPos:   number | null = null; // null = auto-scroll to bottom
  private doneMessage: { done: number; failed: number; total: number } | null = null;
  private banner:      string | null = null;
  private readonly count:      number;
  private readonly submitForm: boolean;
  private _dirty    = false;
  private _frame:   ReturnType<typeof setInterval> | null = null;
  private _onRetry:  ((ids: number[]) => void) | null = null;
  private _onRepeat: (() => void) | null = null;
  private _onExport: ((data: ExportEntry[]) => Promise<string>) | null = null;

  constructor(count: number, submitForm: boolean) {
    this.count      = count;
    this.submitForm = submitForm;
    for (let i = 1; i <= count; i++) {
      this.progress.set(i, { current: 0, total: 0, status: "waiting", label: "" });
      this.answers.set(i, []);
    }
  }

  updateProgress(id: number, patch: Partial<ProgressState>) {
    Object.assign(this.progress.get(id)!, patch);
    this._dirty = true;
  }

  addAnswer(id: number, label: string, value: string) {
    this.answers.get(id)!.push({ label, value });
    this._dirty = true;
  }

  clearAnswers(id: number) {
    this.answers.set(id, []);
    this._dirty = true;
  }

  setRetryCallback(cb: (ids: number[]) => void) {
    this._onRetry = cb;
  }

  setRepeatCallback(cb: () => void) {
    this._onRepeat = cb;
  }

  setExportCallback(cb: (data: ExportEntry[]) => Promise<string>) {
    this._onExport = cb;
  }

  start() {
    process.stdout.write(`${ESC}[?25l${ESC}[2J`);
    process.stdout.on("resize", () => this.render());

    // Render loop: coalesces rapid state updates into at most 60fps, keeping the
    // event loop free to process stdin between frames.
    this._frame = setInterval(() => {
      if (this._dirty) { this._dirty = false; this.render(); }
    }, 16);

    if (process.stdin.isTTY) {
      process.stdin.setRawMode(true);
      process.stdin.resume();
      process.stdin.setEncoding("utf8");
      process.stdin.on("data", (key: string) => {
        if (key === "\x03" || key === "q") { this.stop(); process.exit(0); }

        if (key === `${ESC}[A` || key === "k") {
          this.selected = Math.max(1, this.selected - 1);
          this.rManualPos = null;
          this.render();
        }
        if (key === `${ESC}[B` || key === "j") {
          this.selected = Math.min(this.count, this.selected + 1);
          this.rManualPos = null;
          this.render();
        }

        // Export all answers to a file
        if (key === "s" && this._onExport) {
          const data: ExportEntry[] = Array.from({ length: this.count }, (_, i) => ({
            id:      i + 1,
            status:  this.progress.get(i + 1)!.status,
            answers: [...this.answers.get(i + 1)!],
          }));
          this._onExport(data)
            .then(filename => {
              this.setBanner(`Saved → ${filename}`);
              setTimeout(() => this.setBanner(null), 3000);
            })
            .catch(() => {
              this.setBanner("Export failed");
              setTimeout(() => this.setBanner(null), 3000);
            });
        }

        // Repeat — run a full new batch
        if (key === "r") this._onRepeat?.();

        // Retry failed submissions
        if (key === "R") {
          const failedIds = [...this.progress.entries()]
            .filter(([, s]) => s.status === "failed")
            .map(([id]) => id);
          if (failedIds.length > 0) this._onRetry?.(failedIds);
        }

        // Right panel scroll
        if (key === "[" || key === `${ESC}[5~`) {  // [ or Page Up
          const maxR = Math.max(0, (this.answers.get(this.selected)?.length ?? 0) - this.bodyH);
          const cur  = this.rManualPos ?? maxR;
          this.rManualPos = Math.max(0, cur - 1);
          this.render();
        }
        if (key === "]" || key === `${ESC}[6~`) {  // ] or Page Down
          if (this.rManualPos !== null) {
            const maxR = Math.max(0, (this.answers.get(this.selected)?.length ?? 0) - this.bodyH);
            const next = this.rManualPos + 1;
            this.rManualPos = next >= maxR ? null : next;
          }
          this.render();
        }
      });
    }
  }

  stop() {
    if (this._frame) { clearInterval(this._frame); this._frame = null; }
    process.stdout.write(`${ESC}[?25h${ESC}[0m${ESC}[2J${ESC}[H`);
    if (process.stdin.isTTY) { process.stdin.setRawMode(false); process.stdin.pause(); }
  }

  setBanner(msg: string | null) {
    this.banner = msg;
    this._dirty = true;
  }

  setDone(summary: { done: number; failed: number; total: number } | null) {
    this.doneMessage = summary;
    this._dirty = true;
  }

  summary() {
    const states = [...this.progress.values()];
    return {
      done:   states.filter(s => s.status === "done" || s.status === "submitted").length,
      failed: states.filter(s => s.status === "failed").length,
      total:  this.count,
    };
  }

  // ── Layout ──────────────────────────────────────────────────────────────

  private get cols(): number { return process.stdout.columns ?? 80; }
  private get rows(): number { return process.stdout.rows    ?? 24; }

  // Inner content widths. Borders use: │ leftW │ rightW │  → 3 extra cols
  private get leftW():  number { return clamp(Math.floor(this.cols * 0.35), 28, 46); }
  private get rightW(): number { return this.cols - this.leftW - 3; }
  private get bodyH():  number { return this.rows - 3; } // top border + bottom border + status bar

  // ── Render ───────────────────────────────────────────────────────────────

  private render() {
    const { leftW, rightW, bodyH } = this;

    // Left panel lines
    const leftLines = Array.from({ length: this.count }, (_, i) =>
      buildLeftLine(i + 1, this.progress.get(i + 1)!, i + 1 === this.selected, leftW)
    );

    // Right panel lines
    const answers   = this.answers.get(this.selected) ?? [];
    const rightLines = answers.map(a => buildAnswerLine(a.label, a.value, rightW));

    // Scroll: keep selected visible in left; right panel honours manual position or auto-scrolls to bottom
    const lScroll   = clamp(this.selected - 1 - Math.floor(bodyH / 2), 0, Math.max(0, this.count - bodyH));
    const maxRScroll = Math.max(0, rightLines.length - bodyH);
    const rScroll   = this.rManualPos !== null ? clamp(this.rManualPos, 0, maxRScroll) : maxRScroll;

    // Right panel header title (plain text)
    const sel      = this.progress.get(this.selected)!;
    const pct      = sel.total ? Math.round((sel.current / sel.total) * 100) : 0;
    const rTitle   = `#${this.selected}  ${pct}%  (${sel.current}/${sel.total})`;

    const modeColored = this.submitForm ? `${c.green}SUBMIT: on${c.reset}` : `${c.yellow}SUBMIT: off${c.reset}`;

    const out: string[] = [];

    // ── Top border ────────────────────────────────────────────────────────
    out.push(
      `┌${c.dim}${topBorderSegment("Submissions", leftW)}${c.reset}` +
      `┬${c.dim}${topBorderSegment(rTitle, rightW)}${c.reset}┐`
    );

    // ── Body rows ─────────────────────────────────────────────────────────
    for (let row = 0; row < bodyH; row++) {
      const l = leftLines[row + lScroll]  ?? " ".repeat(leftW);
      const r = rightLines[row + rScroll] ?? " ".repeat(rightW);
      out.push(`│${l}│${r}│`);
    }

    // ── Bottom border ─────────────────────────────────────────────────────
    out.push(`└${"─".repeat(leftW)}┴${"─".repeat(rightW)}┘`);

    // ── Banner (shown during structure discovery) ─────────────────────────
    if (this.banner) {
      const msg = `${c.bold}${c.cyan}${this.banner}${c.reset}`;
      const pad = Math.max(0, Math.floor((this.cols - stripAnsi(msg).length) / 2));
      out.push(" ".repeat(pad) + msg);
    }

    // ── Status bar ────────────────────────────────────────────────────────
    const hasFailed = [...this.progress.values()].some(s => s.status === "failed");
    const retryHint = hasFailed ? `    ${c.brightRed}R${c.reset}${c.dim}  retry failed` : "";
    const scrollIndicator = this.rManualPos !== null ? `    ${c.cyan}↑${c.reset}${c.dim} more answers` : "";
    const hints = `${c.dim}↑↓/jk  submissions    [/]  scroll answers    s  export    r  repeat    q  quit${c.reset}${retryHint}${scrollIndicator}`;
    const doneStr = this.doneMessage
      ? `  ${c.bold}done${c.reset} ${c.green}${this.doneMessage.done}${c.reset}/${this.doneMessage.total}` +
        (this.doneMessage.failed > 0 ? `  ${c.red}failed: ${this.doneMessage.failed}${c.reset}` : "")
      : "";
    out.push(` ${modeColored}${doneStr}   ${hints}`);

    process.stdout.write(`${ESC}[H${out.join("\n")}`);
  }
}
