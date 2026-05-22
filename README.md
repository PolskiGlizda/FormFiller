# FormFiller

Automated Google Forms filler with a lazygit-style TUI. Submits any number of concurrent responses with randomly generated answers, auto-detecting all field types directly from the form.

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

All configuration lives in `.env`:

| Variable | Description |
|---|---|
| `FORM_URL` | Full URL of the Google Form to fill |
| `SUBMISSIONS` | Number of concurrent submissions to run |
| `SUBMIT_FORM` | Set to `true` to actually submit, `false` to fill only |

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
| `R` | Retry all failed submissions |
| `q` / `Ctrl+C` | Quit |

The left panel lists all submissions and their progress. The right panel shows the answers generated for the selected submission — scroll it with `[`/`]` to review the full list. The TUI stays open after all submissions complete so you can review answers before exiting.

When one or more submissions fail, `R retry failed` appears in the status bar. Pressing `R` re-runs only the failed ones concurrently, clearing their previous answers and starting fresh.

## How it works

1. Opens a headless Chromium browser once and reads the form's embedded `FB_PUBLIC_LOAD_DATA_` variable to extract every field's entry ID, type, and options — no form interaction required.
2. Closes the browser.
3. Runs N submissions concurrently, each as a direct HTTP POST to the form's `/formResponse` endpoint — no browser per submission.

For each submission the bot picks a random answer for every field — for selection fields (radio, checkbox, dropdown) from the detected options, for text fields based on the label (age, email, etc.), and appropriate random values for date and time fields.
