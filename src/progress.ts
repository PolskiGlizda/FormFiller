type Status = "waiting" | "filling" | "done" | "submitted" | "failed";

type State = {
  index: number;
  current: number;
  total: number;
  status: Status;
  label: string;
};

const BAR_WIDTH = 28;

const c = {
  reset:   "\x1b[0m",
  bold:    "\x1b[1m",
  dim:     "\x1b[2m",
  red:     "\x1b[31m",
  green:   "\x1b[32m",
  yellow:  "\x1b[33m",
  cyan:    "\x1b[36m",
  white:   "\x1b[37m",
} as const;

function barColor(status: Status): string {
  if (status === "submitted") return c.green;
  if (status === "done")      return c.yellow;
  if (status === "failed")    return c.red;
  if (status === "filling")   return c.cyan;
  return c.dim;
}

function formatBar(current: number, total: number, status: Status): string {
  const pct = total ? current / total : 0;
  const filled = Math.round(pct * BAR_WIDTH);
  const fill  = barColor(status) + "█".repeat(filled) + c.reset;
  const empty = c.dim + "░".repeat(BAR_WIDTH - filled) + c.reset;
  return fill + empty;
}

function formatLine(s: State): string {
  const id  = c.bold + c.white + `#${s.index}`.padEnd(4) + c.reset;
  const bar = formatBar(s.current, s.total, s.status);
  const pct = s.total ? Math.round((s.current / s.total) * 100) : 0;

  const pctColor = s.status === "failed" ? c.red
    : s.status === "submitted"           ? c.green
    : s.status === "done"                ? c.yellow
    : c.cyan;
  const pctStr = pctColor + `${pct}%`.padStart(4) + c.reset;

  const count = c.dim + (s.total ? `(${s.current}/${s.total})`.padEnd(10) : "".padEnd(10)) + c.reset;

  let status: string;
  if (s.status === "waiting")   status = c.dim    + "waiting"           + c.reset;
  else if (s.status === "done") status = c.yellow  + "✓ filled (not sent)" + c.reset;
  else if (s.status === "submitted") status = c.green + "✓ submitted"   + c.reset;
  else if (s.status === "failed")    status = c.red   + "✗ failed"      + c.reset;
  else status = c.cyan + s.label.replace(/\s+/g, " ").trim().slice(0, 24) + c.reset;

  return `${id} [${bar}] ${pctStr} ${count} ${status}`;
}

export class ProgressDisplay {
  private states: State[];
  private linesRendered = 0;

  constructor(count: number) {
    this.states = Array.from({ length: count }, (_, i) => ({
      index: i + 1,
      current: 0,
      total: 0,
      status: "waiting",
      label: "",
    }));
  }

  update(index: number, patch: Partial<Omit<State, "index">>) {
    Object.assign(this.states[index - 1], patch);
    this.render();
  }

  private render() {
    if (this.linesRendered > 0) {
      process.stdout.write(`\x1b[${this.linesRendered}A`);
    }
    for (const s of this.states) {
      process.stdout.write(`\x1b[2K${formatLine(s)}\n`);
    }
    this.linesRendered = this.states.length;
  }

  summary(): { done: number; failed: number; total: number } {
    return {
      done: this.states.filter((s) => s.status === "done" || s.status === "submitted").length,
      failed: this.states.filter((s) => s.status === "failed").length,
      total: this.states.length,
    };
  }
}
