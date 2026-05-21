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
| `q` / `Ctrl+C` | Quit |

The left panel lists all submissions and their progress. The right panel shows the answers generated for the selected submission. The TUI stays open after all submissions complete so you can review answers before exiting.

## How it works

For each submission the bot:

1. Opens a headless Chromium browser and navigates to the form
2. Auto-detects every question's type (radio, checkbox, dropdown, text, date, time)
3. Picks a random answer for each field — for selection fields from the options on the page, for text fields based on the label (age, email, etc.)
4. Submits the form (if `SUBMIT_FORM=true`)

All submissions run concurrently, each in its own browser instance.
