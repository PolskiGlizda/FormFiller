# FormFiller

Automated Google Forms filler with a lazygit-style TUI. Submits any number of concurrent responses with randomly generated answers, auto-detecting all field types directly from the form.

![FormFiller demo](demo.gif)

## Requirements

- [Bun](https://bun.sh) v1.3+
- Node.js (required by Playwright to download browser binaries)

## Setup

```bash
bun install
npx playwright install chromium
```

Copy the example env file and fill in your values:

```bash
cp .env.example .env
```

## Configuration

### Environment variables

All runtime configuration lives in `.env`:

| Variable | Description |
|---|---|
| `FORM_URL` | Full URL of the Google Form to fill |
| `SUBMISSIONS` | Number of concurrent submissions to run |
| `SUBMIT_FORM` | Set to `true` to actually submit, `false` to fill only |

### Pinning field answers (`config.json`)

Create a `config.json` in the project root to control what values specific fields can receive. Each key is a case-insensitive substring matched against field labels; each value is an array of allowed answers — one is picked randomly per submission.

```json
{
  "consent": ["Yes"],
  "gender": ["Male", "Female"],
  "rating": ["4", "5"],
  "age": ["20", "21", "22", "23", "24", "25"]
}
```

A single-element array pins the field to a fixed value. Fields with no matching key remain fully random.

If a key matches more than one field label, FormFiller will list the matches before the TUI starts and ask which fields the override should apply to:

```
Config key "age" matches 2 fields:
  1. Your age
  2. Guardian's age
  Apply to which? (comma-separated numbers or "all"):
```

See `config.example.json` for a reference template.

## Usage

```bash
bun start
```

### TUI controls

| Key | Action |
|---|---|
| `↑` / `k` | Select previous submission |
| `↓` / `j` | Select next submission |
| `[` / `PgUp` | Scroll answer list up |
| `]` / `PgDn` | Scroll answer list down |
| `s` | Export all answers to a JSON file |
| `r` | Run a new batch of N submissions |
| `R` | Retry all failed submissions |
| `q` / `Ctrl+C` | Quit |

The left panel lists all submissions and their progress. The right panel shows the answers generated for the selected submission — scroll it with `[`/`]` to review the full list. The TUI stays open after all submissions complete so you can review answers before exiting.

Pressing `r` resets all submission slots and starts a fresh batch of N, clearing previous answers and progress.

When one or more submissions fail, `R  retry failed` appears in the status bar. Pressing `R` re-runs only the failed ones concurrently, clearing their previous answers and starting fresh.

Pressing `s` at any time writes a `formfiller-<timestamp>.json` file in the current directory containing every submission's status and full answer list.

## How it works

1. Reads `config.json` if present and resolves field overrides (with interactive disambiguation if a key matches multiple fields).
2. Opens a headless Chromium browser once and reads the form's embedded `FB_PUBLIC_LOAD_DATA_` variable to extract every field's entry ID, type, and options — no form interaction required.
3. Closes the browser.
4. Runs N submissions concurrently, each as a direct HTTP POST to the form's `/formResponse` endpoint — no browser per submission.

For each submission the bot picks a random answer for every field — from the pinned options if configured, from the detected choices for selection fields (radio, checkbox, dropdown), from a label-aware generator for text fields, and appropriate random values for date and time fields.
