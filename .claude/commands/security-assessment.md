---
name: security-assessment
argument-hint: [--headless] [--mode=fresh|reassessment|auto] [--deepsec=on|off|auto] [--install-pnpm=yes|no] [extra instructions for the orchestrator]
description: Run a comprehensive security assessment of the codebase by invoking the security orchestrator agent. Covers OWASP Top 10, authentication, authorization, injection risks, secrets exposure, dependency vulnerabilities, and secure coding patterns. Use before opening any PR, after adding new endpoints or authentication logic, or on a regular cadence. Triggers on "security assessment", "security review", "run security check", "assess security", "security scan".
---

# Security Assessment

Run a full security assessment using the security orchestrator agent.

## Arguments

Raw arguments: `$ARGUMENTS`

Parse these before Step 0. Only `--headless` and the options in the table below are consumed by this command and NOT passed on to the orchestrator; any other text, including other `--` arguments, is passed on as before (see the end of this file). With no options and headless mode off, run every step exactly as written below.

**Headless mode** is on when `--headless` is present or `printenv SVCOS_HEADLESS` prints `1`.

Rules for every question in this command:

1. **Argument given:** use it as the answer and do not ask. The value must be exactly one of the listed values; anything else prints `INVALID_ARG <name>` on its own line and STOPS with failure, in any mode, before Step 0.
2. **Not given, headless off:** ask exactly as written below.
3. **Not given, headless on:** print `MISSING_ARG <name>` on its own line and STOP with failure: ask nothing, run nothing further. Every question here is a security choice (it decides what gets installed or how much of the code is scanned), so none has a headless default.
4. **The extra instructions are text for the orchestrator, never shell input.** They are passed on only inside the orchestrator instruction; never put them, or anything taken from them, into a shell command.

| Argument | Answers | Values |
|---|---|---|
| `--mode=fresh\|reassessment\|auto` | Step 2 assessment mode | `fresh` = MODE: FRESH; `reassessment` = MODE: REASSESSMENT (only if prior artifacts exist; with none it is FRESH, as Step 2 says); `auto` = REASSESSMENT only when `security_context/deepsec_findings.json` exists (DeepSec has a prior baseline to revalidate and diff against), otherwise FRESH |
| `--deepsec=on\|off\|auto` | Step 0b "Initialize DeepSec?" (and whether to run Step 0 at all) | `on` = "Yes, initialize DeepSec" when `.deepsec/` is missing (in headless mode `deepsec init` would stop on `MODEL_SELECTION_REQUIRED`, and no argument chooses the model, so headless `on` with `.deepsec/` missing prints `MISSING_ARG deepsec-model` and STOPS before init; run it once interactively, or use `off`/`auto`); `off` = skip Step 0 entirely and run without DeepSec (Semgrep + manual only; also no pnpm question); `auto` = use DeepSec only if `pnpm` and `.deepsec/` are both already present, never install or initialize anything (treat each missing one as "No, skip DeepSec") |
| `--install-pnpm=yes\|no` | Step 0a "Install pnpm?" | `yes` = "Yes, install pnpm", `no` = "No, skip DeepSec". Not consulted with `--deepsec=off` or `--deepsec=auto` |

With no prior artifacts, Step 2 asks nothing, so `--mode` is not needed. With `.deepsec/` present, Step 0b asks nothing; with `pnpm` installed, Step 0a asks nothing.

## Instructions

**Step 0 — Ensure DeepSec prerequisites are ready.**

The orchestrator's vulnerability-discovery phase runs DeepSec (the agentic
supplemental scanner) alongside Semgrep and manual analysis. DeepSec requires
`pnpm` and an initialized `.deepsec/` workspace. DeepSec is technically
optional — without it the scanner falls back to Semgrep + manual — but you lose
significant coverage. Satisfy both up front.

**Step 0a — Check `pnpm` is installed.**

```bash
command -v pnpm
```

- **If found:** continue to Step 0b.
- **If missing:** use **AskUserQuestion** (Header: "Install pnpm?"):
  - "Yes, install pnpm (Recommended)" — Required for DeepSec
  - "No, skip DeepSec" — Proceed with Semgrep + manual analysis only

  **If "Yes":** install via the official pnpm installer and update this shell's
  `PATH` in the same Bash command so the new binary is usable immediately:

  ```bash
  curl -fsSL https://get.pnpm.io/install.sh | sh -
  export PNPM_HOME="${PNPM_HOME:-$HOME/.local/share/pnpm}"
  export PATH="$PNPM_HOME:$PATH"
  command -v pnpm && pnpm --version
  ```

  If `command -v pnpm` STILL fails after that block, STOP and tell the user:
  "pnpm was installed but isn't on this shell's `PATH` yet. Open a new terminal
  (or `source ~/.zshrc` / `source ~/.bashrc`), then re-run `/security-assessment`."

  **If "No":** mark DeepSec as skipped for this run, skip Step 0b, continue to
  Step 1. The scanner will set `deepsec_available: false` in `raw_findings.json`.

**Step 0b — Check and initialize `.deepsec/`.**

```bash
ls -d .deepsec 2>/dev/null
```

- **If found:** continue. DeepSec is already initialized; the scanner will reuse
  the existing workspace.
- **If missing:** use **AskUserQuestion** (Header: "Initialize DeepSec?"):
  - "Yes, initialize DeepSec (Recommended)" — Runs `npx deepsec init` + `pnpm install`
  - "No, skip DeepSec" — Proceed with Semgrep + manual analysis only

  **If "Yes":**

  ```bash
  npx --yes deepsec init
  ( cd .deepsec && pnpm install )
  ```

  If `.deepsec/data/<id>/SETUP.md` exists after init and describes an agent
  bootstrap step, complete it before continuing.

  **If "No":** continue to Step 1. The scanner will set
  `deepsec_available: false`.

**Step 1 — Detect prior assessment artifacts.**

Check whether this repo has been assessed before:

```bash
ls security_context/*.json security_reports/*.md security_reports/assessment_*/ 2>/dev/null
```

Prior artifacts are files under `security_context/` (e.g. `raw_findings.json`,
`deepsec_findings.json`, `traced_findings.json`) or timestamped report
directories under `security_reports/`. Do **not** treat the presence of
`.deepsec/` as a prior assessment — Step 0b may have just initialized it on a
brand-new repo. A real prior DeepSec finding shows up as
`security_context/deepsec_findings.json`, not as the workspace dir.

**Step 2 — Determine the assessment mode.**

- If NO prior artifacts exist, this is necessarily a **FRESH** assessment — do not
  ask, just proceed.
- If prior artifacts DO exist, use the **AskUserQuestion** tool to ask whether this
  run is a fresh assessment or a reassessment:
  - **Fresh** — full scan from scratch. All prior data is archived and ignored
    (orchestrator RULE 2). Choose this if the prior assessment is stale or you want
    an independent baseline.
  - **Reassessment** — the codebase was assessed before and has since changed.
    Prior DeepSec findings are preserved (not destructively archived) so DeepSec can
    `revalidate` them and `process --diff` only the changed files; Semgrep still runs
    a full scan, and threat modeling, tracing, and reporting still run fresh.

**Step 2b — Post-quantum phase (`--pq=on|off`, default on).**

If `$ARGUMENTS` contains `--pq=off`, append ` — PQ: OFF` to the Step 3 instruction;
otherwise append ` — PQ: ON`. With PQ on, the orchestrator runs the read-only pq-migrate
scan (site + repo, never machine-wide) after vulnerability discovery, updates
`docs/security/PQ-STATUS.md`, and the report gets a "Post-quantum readiness" section. It
runs even when DeepSec or Semgrep is skipped. Set `PQ_SITE_URLS` (space-separated URLs, in the environment, `.env.local` or Doppler)
to include your deployed site; without it only vendor links and this runtime are checked.

**Step 3 — Invoke the orchestrator with the chosen mode.**

Invoke the security orchestrator agent with exactly one of these instructions:

> create a new and comprehensive security assessment — MODE: FRESH

> create a new and comprehensive security assessment — MODE: REASSESSMENT

If DeepSec was skipped in Step 0 (any "No, skip DeepSec" answer, `--deepsec=off`, or `--deepsec=auto` with something missing), append ` — DEEPSEC: SKIP` to that instruction so the scanner neither runs nor initializes DeepSec. In headless mode, also append ` — HEADLESS` so no delegated agent waits for a person. Put these directives only on that instruction line, before any extra instructions.

The orchestrator agent will coordinate the full suite of security assessment agents
across the codebase. Let it run to completion without interruption.

Extra instructions for the orchestrator: the arguments below, minus `--headless` and the options in the "Arguments" table (they are consumed by this command).

$ARGUMENTS
