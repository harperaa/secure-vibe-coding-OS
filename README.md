# Secure Vibe Coding OS - More Secure Next.js SaaS Starter Kit

A modern, production-ready and security hardened SaaS starter template for building full-stack applications using Next.js 16, Convex, Clerk, and Clerk Billing. The easiest and most secure way to start accepting payments with beautiful UI and seamless integrations.

[🌐 Live Demo](https://secure-vibe-coding-os.vercel.app/) – Try the app in your browser!

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

![Secure Vibe Coding OS landing page (dark theme)](public/hero-section-main-app-dark.png)

## 🎯 What This Is

This Secure Vibe Coding OS is part of the [Secure Vibe Coding Masterclass](https://allenharper.com) by [Dr. Allen Harper](https://www.linkedin.com/in/drallenharper/). 

See two sample course modules, in the docs folder.

## Table of Contents

- [Features](#features)
- [Quick Start](#quick-start) — prerequisites, `/install`, content modules, secrets mode, headless and manual install
- [Basic Use](#basic-use)
  - [Run locally](#run-locally)
  - [Everyday git workflow](#everyday-git-workflow)
  - [Deploy to dev](#deploy-to-dev-deploy-to-dev)
  - [Deploy to production](#deploy-to-production-deploy-to-prod)
  - [Add a content module](#add-a-content-module-add-module)
  - [Port an existing site](#port-an-existing-site-port-old-site)
  - [Blog](#blog)
- [Advanced](#advanced)
  - [Security Configuration](#security-configuration)
  - [Architecture](#architecture)
  - [Secrets rotation and migration](#secrets-rotation-and-migration)
  - [Post-quantum SSH for GitHub](#post-quantum-ssh-for-github)
  - [Keeping Your OS Updated](#keeping-your-os-updated)
  - [Continual Learning System](#continual-learning-system)
  - [Project Structure](#project-structure)
  - [Environment Variables](#environment-variables)
  - [Scripts](#scripts)
  - [Customization](#customization)
  - [Production Deployment](#production-deployment)
- [Why More Secure Starter DIY?](#why-more-secure-starter-diy)
- [Contributing](#contributing)
- [License](#license)

## Features

- 🚀 **Next.js 16 with App Router** - Latest React framework with server components
- ⚡️ **Turbopack** - Ultra-fast development with hot module replacement
- 🎨 **TailwindCSS v4** - Modern utility-first CSS with custom design system
- 🔐 **Clerk Authentication** - Complete user management with social logins
- 💳 **Clerk Billing** - Integrated subscription management and payments
- 🗄️ **Convex Real-time Database** - Serverless backend with real-time sync
- 🛡️ **Protected Routes** - Authentication-based route protection
- 👑 **Admin Pages** - Environment-based admin role with Security Monitoring dashboard (admin-only access)
- 🔒 **CSRF Protection** - Built-in Cross-Site Request Forgery protection with HMAC-SHA256
- 🔐 **Security Headers** - Automatic security headers (CSP, X-Frame-Options, HSTS)
- 🧬 **Post-quantum readiness** - Hybrid post-quantum key exchange (`X25519MLKEM768`) where the platform supports it; which links are hybrid, which are still classical and vendor-dependent, and the plan are in [`docs/security/POST-QUANTUM.md`](docs/security/POST-QUANTUM.md)
- 🚦 **Rate Limiting** - IP-based rate limiting (5 requests/minute) to prevent abuse
- ✅ **Input Validation** - Zod-based validation with XSS sanitization
- 🛡️ **Secure Error Handling** - Environment-aware error responses (no data leakage)
- 📊 **Security Monitoring Dashboard** - Admin-only real-time security event tracking with severity levels, event filtering, and comprehensive attack detection
- 🔑 **Doppler Secrets Management** - Single source of truth for env vars across local, Vercel, Convex, and CI; runtime fetch on Vercel (only `DOPPLER_TOKEN` lives there); one-command incident rotation via `/rotate`
- 💰 **Payment Gating** - Subscription-based content access
- 🎭 **Beautiful 404 Page** - Custom animated error page
- 🌗 **Dark/Light Theme** - System-aware theme switching
- 📱 **Responsive Design** - Mobile-first approach with modern layouts
- ✨ **Custom Animations** - React Bits and Framer Motion effects
- 🧩 **shadcn/ui Components** - Modern component library with Radix UI
- 📊 **Interactive Dashboard** - Complete admin interface with charts
- 🔗 **Webhook Integration** - Automated user and payment sync
- 🚢 **Vercel Ready** - One-click deployment
- 📝 **SEO & LLM SEO Optimized Blog Engine** - Markdown-based blog with AI crawler optimization, llms.txt, sitemap generation, and RSS feed

![Security Monitoring dashboard (admin only)](public/security-dashboard.png)

<details>
<summary><b>Tech Stack</b></summary>

#### Frontend
- **Next.js 16** - React framework with App Router
- **TailwindCSS v4** - Utility-first CSS framework
- **shadcn/ui** - Modern component library
- **Radix UI** - Accessible component primitives
- **Framer Motion** - Smooth animations and transitions
- **Motion Primitives** - Advanced animation components
- **Lucide React & Tabler Icons** - Beautiful icon libraries
- **Recharts** - Data visualization components
- **React Bits** - Custom animation components

#### Backend & Services
- **Convex** - Real-time database and serverless functions
- **Clerk** - Authentication and user management
- **Clerk Billing** - Subscription billing and payments
- **Svix** - Webhook handling and validation

#### Development & Deployment
- **TypeScript** - Type safety throughout
- **Vercel** - Deployment platform
- **Turbopack** - Fast build tool

</details>

---

## Quick Start

The whole path from an empty folder to a live production site is four commands. Each step is optional until you need it: you can stay on local development as long as you like.

```mermaid
flowchart LR
    A["/install<br/>keys, Convex, secrets,<br/>content modules"] --> B["npm run dev<br/>build locally at<br/>localhost:3000"]
    B --> C["/deploy-to-dev<br/>Vercel + Clerk/Convex<br/>dev instances"]
    C --> D["/deploy-to-prod<br/>custom domain, Clerk prod,<br/>Convex prod, Stripe"]
    B -. "/add-module, /create-blog,<br/>/port-old-site" .-> B
```

### Prerequisites

- Node.js 18+ 
- Clerk account for authentication and billing
- Convex account for database

### Install with `/install` (Recommended)

If you have [Claude Code](https://claude.ai/claude-code) installed, run the `/install` command for a guided, automated setup:

```bash
claude
# Then type: /install
```

You'll receive a claim URL to create your Clerk account after setup completes.

After installation, your app runs locally at the provided URL (typically `http://localhost:3000`). Develop and customize your app here — no deployment is needed until you're ready to share it with others.

<details>
<summary><b>What <code>/install</code> does</b></summary>

This will:
- Create a Clerk application automatically (no account needed upfront)
- Generate all required secrets
- Configure `.env.local` with all environment variables
- Set up Convex project interactively
- Create the webhook endpoint
- Set Convex environment variables
- Ask which optional content modules to install (see below)

</details>

<details>
<summary><b>Content modules (optional pages — pick what you want)</b></summary>

This repository's `main` branch is the reference website, so it has every module
below installed. Your own site is whatever you choose in `/install`, whatever
the repo has installed. The default is **minimal**: a login homepage and a blank
dashboard page, with the other modules removed.
The secure backend — Clerk auth, Convex, rate limiting, CSRF protection, input
validation, and the admin security monitoring dashboard — is always installed in
full; modules only add **pages and content** on top of it:

| Module | What it adds |
|--------|--------------|
| `homepage-content` | Full marketing landing page: hero, security promo, features, testimonials, FAQs, CTA, footer |
| `blog` | MDX blog with categories, tags, search, RSS feed, and 3 sample posts |
| `dashboard-sample` | Demo dashboard: KPI cards, interactive chart, data table |
| `pricing` | Clerk Billing pricing section + payment-gated dashboard page |

`/install` asks which to include. Add any of them later — nothing is lost by
starting minimal: see [Add a content module](#add-a-content-module-add-module).

</details>

<details>
<summary><b>Secrets mode: Doppler (recommended) or legacy <code>.env.local</code></b></summary>

This template supports two flows for environment variables. Pick one when running `/install`.

#### Doppler mode (recommended)

[Doppler](https://docs.doppler.com/docs/start) is the single source of truth for all secrets across local dev, Vercel, Convex, and CI. The architecture is a **runtime fetch**: only `DOPPLER_TOKEN` lives in Vercel — actual app values are pulled from Doppler at build time and at function cold start. This means:

- Rotate any secret in Doppler → next cold start uses the new value (zero redeploy for server secrets).
- If Vercel is compromised, run `/rotate` — revokes the Vercel-side token in 5 seconds and walks per-credential rotation.
- One CLI-driven setup; no dashboard clicks required.

```bash
# Local dev (two terminals):
npm run convex:doppler   # Convex dev with Doppler env injected
npm run dev:doppler      # Next.js dev with Doppler env injected

# Sync Doppler dev secrets into Convex env:
npm run sync:convex
```

#### Legacy `.env.local` mode

Values live in `.env.local` (gitignored), pushed to Vercel via `vercel env add` at deploy time. Use this if you don't want to use a secrets manager:

```bash
# Local dev (two terminals):
npm run convex            # Convex dev
npm run dev               # Next.js dev
```

`/install` asks which mode you want. The presence of `.doppler.yaml` in the repo signals Doppler mode for everything downstream (`/deploy-to-dev`, `/deploy-to-prod`, CI). For incident response in Doppler mode, run `/rotate`.

**Doppler CLI install:** on **macOS** the helper tries `brew install dopplerhq/cli/doppler` first; if brew is missing or fails (e.g. outdated Xcode Command Line Tools), it automatically falls back to Doppler's official `curl | sudo sh` installer. On **Linux** it uses the curl installer directly. On **Windows** it tries `winget install Doppler.doppler` first (currently fails — Doppler isn't in the winget repo yet) and then `scoop install doppler` if scoop is already installed. If neither works, you'll see a clear error with three paths: install [scoop](https://scoop.sh) and re-run, run `/install` from a WSL shell, or download a release binary from https://github.com/DopplerHQ/cli/releases. We don't auto-install scoop because that requires changing PowerShell's execution policy — that's a decision you should make consciously.

Already on legacy mode? See [Secrets rotation and migration](#secrets-rotation-and-migration) for `/migrate-to-doppler` and `/rotate`.

</details>

<details>
<summary><b>Headless / CLI install (no Claude Code)</b></summary>

Every step is also scriptable, so a driver script or CI job can install the
framework and choose features purely from the command line:

```bash
npm install
node scripts/setup.mjs init --site-name="My Site" --admin-email="me@example.com"   # own Clerk keys: NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY / CLERK_SECRET_KEY env vars, Doppler dev or .env.local
node scripts/modules.mjs install homepage-content blog pricing --apply-edits   # pick your features
node scripts/setup.mjs convex-setup --project-name="My Site"
node scripts/setup.mjs configure --admin-email="me@example.com"   # Clerk secret key picked up from Doppler/.env.local
node scripts/setup.mjs write-install-summary --modules-installed="homepage-content,blog,pricing" --modules-skipped="dashboard-sample"
```

`node scripts/modules.mjs list` shows all modules and their install status;
`--apply-edits` applies each module's nav/section wiring automatically (safe on a
fresh clone — on customized repos use `/add-module`, which adapts the edits).

</details>

<details>
<summary><b>Manual installation (every step by hand)</b></summary>

1. Download and set up the starter template:

```bash
# Download the template files to your project directory
# Then navigate to your project directory and install dependencies
git clone https://github.com/harperaa/secure-vibe-coding-OS.git [project-name]
cd [project-name]
npm install #or pnpm / yarn / bun
```

2. Set up your environment variables:

```bash
cp .env.example .env.local
```

3. Configure your environment variables (complete each step/setting in order in the `.env.local` file ):

```bash
# a. Site Branding (Name your site)
NEXT_PUBLIC_SITE_NAME=YOUR SITE NAME HERE

# b. Clerk Authentication & Billing
# Sign up and get these from your Clerk dashboard at https://dashboard.clerk.com
# Select "Create application", Name it, hit "Create application"
# Then on Overview page > scroll down to "2. Set your Clerk API keys" > copy/paste here.
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_your_clerk_publishable_key_here
CLERK_SECRET_KEY=sk_test_your_clerk_secret_key_here

# c. Setup your JWT template Clerk Frontend API URL in Clerk 
# Dashboard > Configure > JWT Templates > Add new template > select convex from Template dropdown > save
# Copy the URL from the issuer field and paste it here, ensure it ends with .dev
NEXT_PUBLIC_CLERK_FRONTEND_API_URL=https://your-clerk-frontend-api-url.clerk.accounts.dev

# d. Convex Configuration
# Sign up and get these from your Convex dashboard at https://dashboard.convex.dev
# Create new project, then goto Settings > Project Settings > Lost Access
# Copy/paste/execute command: npx convex dev --configure=existing --team your_team_name --project your_project_name
CONVEX_DEPLOYMENT=your_convex_deployment_here
NEXT_PUBLIC_CONVEX_URL=https://your-convex-url.convex.cloud

# e. confirm the above values are updated automatically in .env.local by the convex script.  

# f. Set the Convex Environment variable for NEXT_PUBLIC_CLERK_FRONTEND_API_URL
# Click link in terminal from running convex config, to set the NEXT_PUBLIC_CLERK_FRONTEND_API_URL there.
# Use value from above for NEXT_PUBLIC_CLERK_FRONTEND_API_URL

# g. CSRF Protection
# Generate these secrets using: node -p "require('crypto').randomBytes(32).toString('base64url')"
CSRF_SECRET=<32-byte-base64url-string>
SESSION_SECRET=<32-byte-base64url-string>

# g2. Security Log Key (same value must also be set in Convex env; `npm run setup` does both)
SECURITY_LOG_KEY=<32-byte-base64url-string>

# Clerk Redirect URLs (leave these for now)
# These ensure users are redirected to dashboard after authentication
NEXT_PUBLIC_CLERK_SIGN_IN_FORCE_REDIRECT_URL=/dashboard
NEXT_PUBLIC_CLERK_SIGN_UP_FORCE_REDIRECT_URL=/dashboard
NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL=/dashboard
NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL=/dashboard
```

4. Terminate and Re-Initialize Convex (leave it running in the background):
```bash
npx convex dev
```

5. Convex Webhook Secret
- Get the site url from your Convex dashboard at https://dashboard.convex.dev
- Select your new project
- > Settings > URL & Deploy Key > Show development credentials > HTTP Actions URL (copy that URL)
- Goto Clerk dashboard > Configure > Webhooks > Add Endpoint > Paste in the above Convex HTTP Actions URL and append endpoint
- ex. {HTTP Actions URL}/clerk-users-webhook
- Search for and enable the following events: 
- Enable events: `user.created`, `user.updated`, `user.deleted`, `paymentAttempt.updated`
- Copy the webhook signing secret to your Convex environment variables
- Note: CLERK_WEBHOOK_SECRET should be set in your Convex dashboard environment variables (not here)

6. Set up Convex environment variables in your Convex dashboard:

```bash
# In Convex Dashboard Environment Variables
CLERK_WEBHOOK_SECRET=whsec_your_webhook_secret_here
NEXT_PUBLIC_CLERK_FRONTEND_API_URL=https://your-clerk-frontend-api-url.clerk.accounts.dev
ADMIN_EMAIL=your-admin-email@example.com
```

**Note:** The `ADMIN_EMAIL` must match the email address you use to sign up/sign in, and Clerk must show that address as verified. The Clerk webhook records the verification status on the user row (`emailVerified` in the Convex `users` table); a row with `emailVerified: false` never grants admin. Rows created before this check existed have no `emailVerified` field and keep the older email-only rule, so on an existing deployment refresh the admin's row after upgrading: change something on the admin's Clerk profile (or resend a `user.updated` event from the Clerk webhook settings), then confirm the row shows `emailVerified: true` in the Convex dashboard (Data → `users`). Turning on webhook events alone does not refresh existing rows. Only this user will see the "Administration" section in the sidebar and have access to the Security Monitoring dashboard. If `ADMIN_EMAIL` is not configured, the app will throw an error when accessing admin features.

7. Setup Clerk Subscriptons (Required for template to work)
- Clerk dashboard > Subscriptions > Create a Plan > Add User Plan > Name the plan > Set the Monthly base fee 
- Hit Save button  
- If you installed the pricing module, list the plan's slug in `app/dashboard/payment-gated/page.tsx` (subscribers to an unlisted plan see the upgrade card)
- Hit Enable Billing button at top of screen (very important)

</details>

---

## Basic Use

### Run locally

Start the development server:

```bash
npm run dev
```

Your application will be available at `http://localhost:3000`.

In Doppler mode use `npm run dev:doppler` and `npm run convex:doppler` instead; in legacy mode run `npm run convex` alongside `npm run dev` (see [Secrets mode](#quick-start)).

### Everyday git workflow

Secure Vibe Coding OS ships with 12 slash commands that cover the full development lifecycle. Run them from Claude Code (`claude` in your terminal).

```mermaid
flowchart LR
    A["/create-feature-branch"] --> B["write code"]
    B --> C["/commit"]
    C --> D["/push<br/>preview URL"]
    D --> E["/security-assessment"]
    E --> F["/create-pull-request"]
    F --> G{"CI: lint → test →<br/>security → build"}
    G -->|all pass + review| H["main"]
    D -. optional .-> T["/merge-to-testing<br/>shared testing branch"]
```

```
/create-feature-branch user-login     ← start
  ... write code ...
/commit                               ← save
/push                                 ← sync to GitHub, get preview URL
  ... test on preview URL ...
/security-assessment                  ← assess before PR
/create-pull-request                  ← open PR for review
```

<details>
<summary><b>All workflow commands, CI and GitHub Actions secrets</b></summary>

```
/create-feature-branch [purpose]   Start new work from latest main
/commit                            Stage all and commit with strong message
/push                              Push branch to GitHub
/merge-to-testing                  Add feature branch to testing environment
/create-pull-request               Sync with main, open PR via GitHub CLI
/stash-push                        Temporarily save uncommitted changes
/stash-pop                         Restore most recently stashed changes
/sync-feature-branch               Rebase feature branch on latest main
/sync-testing-branch               Merge main into testing (safe for shared branch)
/status                            Plain-English summary of current state
/security-assessment               Run comprehensive security assessment via agents
                                   (includes a read-only post-quantum phase; --pq=off skips it)
/pq-migrate [scan|migrate]         Post-quantum key exchange check of the site, vendors and repo:
                                   scan is read-only, migrate applies only fixes you confirm;
                                   results tracked in docs/security/pq-status.json (gitignored)
```

Every push and PR automatically runs the CI pipeline (lint → test → security → build) defined in `.github/workflows/ci.yml`. All four jobs must pass before merging to `main`.

**GitHub Actions secrets:** template clones do not inherit secrets. Set `DOPPLER_TOKEN` (Doppler-mode CI builds) and optionally `CLAUDE_CODE_OAUTH_TOKEN` (Claude PR review + `@claude` mentions) under **Settings → Secrets and variables → Actions**. Without `CLAUDE_CODE_OAUTH_TOKEN`, the Claude review jobs are **skipped** — that is not a passed review. Full table and token setup steps: [`DEPLOYMENT.md` → GitHub Actions secrets](DEPLOYMENT.md#github-actions-secrets).

For a detailed guide on branch strategy, commit conventions, CI/CD pipeline design, and deployment environments, see [`docs/git_cicd_workflow_guide.pdf`](docs/git_cicd_workflow_guide.pdf).

</details>

### Deploy to dev (`/deploy-to-dev`)

When you're ready for others to see your app, deploy to Vercel with a single command. This uses your existing Clerk and Convex **development** instances — the same ones you see locally:

```bash
claude
# Then type: /deploy-to-dev
```

Your app will be fully functional on Vercel with a small Clerk development badge. After the initial deployment, updating your site is just `git push origin main` — Vercel automatically rebuilds on every push.

<details>
<summary><b>What <code>/deploy-to-dev</code> automates, and its prerequisites</b></summary>

This is **fully automated** — no manual steps required (assuming `gh` and `vercel` are already authenticated). It uses your existing Clerk dev keys and Convex dev instance.

**What gets automated:**
- Private GitHub repo creation + remote reconfiguration
- Vercel project linking
- All environment variables set on Vercel (read from `.env.local`)
- Production deployment to Vercel
- Post-deploy post-quantum report (`node scripts/pq-check.mjs`): new sites get hybrid post-quantum key exchange where the platform supports it (Node 24 pinned by `engines` and `.nvmrc`); the report shows which vendor links are still classical and never blocks the deploy

**Prerequisites:** `gh auth login`, plus the Vercel CLI installed once globally **from outside this repo** (`cd ~ && npm i -g vercel`, then `vercel login`). The repo's `.npmrc` enforces `strict-allow-scripts`, which blocks `vercel` from installing the CLI inside the project. The command checks and tells you if either is missing.

</details>

### Deploy to production (`/deploy-to-prod`)

When you want to collect real credit cards, remove the Clerk dev badge, and have users depend on your app, run the production deployment. **Delay this step** until you've validated your site and are confident you want to finalize it — it requires a Stripe account, a custom domain, and several manual configuration steps:

```bash
claude
# Then type: /deploy-to-prod
```

<details>
<summary><b>Prerequisites, manual steps, and what <code>/deploy-to-prod</code> automates</b></summary>

**Prerequisites (must have before running):**
- A custom domain you own (e.g., `myapp.com`) — Clerk production requires this, `*.vercel.app` is not accepted
- A Stripe account — for Clerk Billing integration
- Google OAuth credentials (optional) — for Google social login

| Manual Step | Where | Time |
|-------------|-------|------|
| Create Clerk production instance | Clerk Dashboard (with your custom domain) | ~1 min |
| Copy & paste 2 Clerk production keys | Clerk Dashboard → API Keys | ~30 sec |
| Connect Stripe to Clerk | Clerk Dashboard → Billing | ~2 min |
| Google OAuth setup (optional) | Google Cloud Console + Clerk Dashboard | ~5-10 min |

**What gets automated:**
- GitHub repo creation (if not already done)
- Clerk production key validation + JWT template creation
- Frontend API URL derivation from production publishable key
- Convex production deploy key generation
- Convex function deployment to production
- Production webhook creation via Svix
- All Convex and Vercel production env vars
- `vercel.json` with Convex build command
- Production deployment to Vercel

Alternatively, run the setup script directly:

```bash
npm install
node scripts/setup.mjs init --site-name="My App" --admin-email="you@example.com"
node scripts/setup.mjs convex-setup --project-name="My App"
node scripts/setup.mjs configure --admin-email="you@example.com"
```

For the step-by-step manual walkthrough (dev vs prod instances, webhooks, Stripe test mode, going live), see [Production Deployment](#production-deployment) in the Advanced section.

</details>

### Add a content module (`/add-module`)

Modules (`homepage-content`, `blog`, `dashboard-sample`, `pricing`) only add pages and content; see [Content modules](#quick-start) for what each one adds. Add any of them later:

```bash
claude
# Then type: /add-module          (interactive picker)
# or:        /add-module blog     (install one directly)
```

### Port an existing site (`/port-old-site`)

If you have an existing application you want to move onto this Secure Vibe Coding OS baseline, run `/port-old-site` and pass the path to the old repo. Both **absolute** and **relative** paths work:

```bash
claude
# Then type:
/port-old-site /Users/me/code/old-site
# or relative to your current directory:
/port-old-site ../old-site
```

The command runs a multi-phase, security-first port that **never weakens this template's security posture**.

<details>
<summary><b>How the port works: phases, living plan, per-phase gate, preserved security posture</b></summary>

It walks you through:

**Phase 0 — Pre-flight & discovery (read-only).** Confirms this directory is a Secure Vibe Coding OS install (looks for `app/`, `convex/`, `.claude/skills/security/`, `docs/INSTALL.md`, env mode), resolves the old-site path you passed, and verifies it is **reachable** from the Claude Code session and contains real codebase markers (`package.json`, `next.config.*`, `requirements.txt`, `go.mod`, etc.). Then it does a brief read of the old site and asks you to confirm "is this the right site?" *before* the deep read. After your yes, it produces a full summary (purpose, pages, data model, auth, payments, integrations) and a per-phase work plan.

**Living plan: `docs/PORT-PLAN.md`.** The full plan is written to `docs/PORT-PLAN.md` as a checkbox-driven living document. Tasks flip from `- [ ]` to `- [x] (date)` as work completes. The file survives across sessions — if you re-run `/port-old-site` later, it detects the existing plan and asks whether to continue or start over (start-over archives, never deletes). You always approve the plan before any work begins.

**Phase execution: one phase per branch, with a user-test gate.**

- **Phase 1 — Homepage.** Updates `app/layout.tsx` metadata (title, description, OG), rewrites every section under `app/(landing)/` to match the old site's product, and **regenerates every landing image** via `scripts/generate-image.js`. The hero banner is required to project what the *backend* of the application looks like (data tables, charts, dashboards, queues — relevant to the old site's domain).
- **Phase 2 — Blog.** Removes the three placeholder posts under `content/blog/` and uses `/create-blog` to generate 10 articles tailored to the old site's product domain. You approve the topic list first.
- **Phase 3 — Dashboard relevance.** Keeps the dashboard layout, auth gates, and admin/security features intact; changes only what is *shown* (`section-cards.tsx` labels & icons, `chart-area-interactive.tsx` axes, `data.json` rows, `data-table.tsx` columns) so the dashboard makes sense for your domain. The Security Monitoring dashboard and admin gating are explicitly off-limits in this phase.
- **Phase 4+ — One backend page per phase.** Each authenticated/backend page from the old site becomes its own phase: dedicated branch, schema additions in `convex/schema.ts`, Convex queries/mutations with full validator coverage, Clerk-based auth, server-side validation, rate limiting, CSRF, error handling, security event logging, and at minimum one happy-path + one auth-failure test.

**Per-phase gate.** At the end of every phase, the command runs `npx tsc --noEmit` (and Convex typecheck for backend changes), then **stops and asks you to test locally**. Only after you reply "Accepted" does it `/commit` and `/create-pull-request` and move to the next phase. You can also pause; the plan's resume notes are updated so a later session picks up exactly where you left off.

**Security posture is preserved.** Throughout, the command:

- Maps work to the right skill in `.claude/skills/security/` (input validation, rate limiting, CSRF, auth, payments, AI/chat, headers, dependencies, error handling, testing, logging) and consults it before touching an attack surface.
- Refuses to copy the old site's server code, middleware, auth code, or env loading verbatim — re-implements equivalent functionality on this stack.
- Refuses to port `dangerouslySetInnerHTML` on user content, raw SQL with string concatenation, password storage, or `NEXT_PUBLIC_*` secrets without first proposing the secure remap.
- Never adds new external script/image domains, auth bypasses, or feature flags without explicit confirmation, and logs every accepted insecure-by-default deviation in the plan's **Deviations log**.
- Honors all project conventions: no hardcoded secrets, no `@ts-ignore`, no direct pushes to `main` (every phase opens a PR), and respects whichever env mode you picked at install (Doppler or `.env.local`).

If you cancel mid-port, the plan stays in place. Re-running `/port-old-site <path>` later finds it and offers to resume.

</details>

### Blog

The starter kit includes a full-featured, SEO and LLM-optimized blog engine built for maximum discoverability by both search engines and AI crawlers like ChatGPT, Claude, and Perplexity.

The easiest way to create a blog post is with the `/create-blog` Claude Code command:

```bash
claude
# Then type: /create-blog "How to implement rate limiting in Next.js"
```

<details>
<summary><b>What <code>/create-blog</code> does, and generating images</b></summary>

This command:
1. **Gathers requirements** — asks for topic, audience, category, and key points
2. **Generates SEO-optimized content** — full MDX article with proper heading hierarchy, summary section, and LLM-friendly structure
3. **Creates an AI banner image** — generates a 16:9 banner using Gemini Pro via `scripts/generate-image.js` and saves it to `public/blog/images/`
4. **Saves everything** — writes the MDX file to `content/blog/` with complete frontmatter and the image in the correct location

The banner image is generated automatically using the Gemini Pro API. You'll need a `GEMINI_API_KEY` in your `.env.local` — get one free at [Google AI Studio](https://aistudio.google.com/app/api-keys). This same key is also used by the `/technical-diagram` command to generate Nano Banana Pro architecture diagrams.

You can also generate images independently:

```bash
node scripts/generate-image.js "Your prompt here" "public/blog/images/output.png" --aspect-ratio 16:9
```

</details>

<details>
<summary><b>Blog content location and creating a post manually</b></summary>

#### Blog Content Location

Blog posts are stored as Markdown/MDX files in:

```
/content/blog/
├── your-first-post.mdx
├── another-post.mdx
└── ...
```

#### Creating a Blog Post Manually

Create a new `.mdx` file in `/content/blog/` with the following frontmatter:

```markdown
---
title: "Your Post Title"
description: "A clear, concise description for SEO (150-160 characters)"
date: "2026-01-08"
author: "Your Name"
category: "Security"
tags: ["tag1", "tag2", "tag3"]
image: "/blog/images/your-image.png"
---

## Summary

A 2-3 sentence summary of your article. LLMs extract this first, so make it count.

## Your Content Here

Write your content using standard Markdown syntax...
```

</details>

<details>
<summary><b>Blog features, LLM SEO, sitemap, images and blog env vars</b></summary>

#### Blog Features

- **Static Site Generation (SSG)** - All posts pre-rendered at build time for fast loading
- **Full-text Search** - Client-side search across all posts
- **Categories & Tags** - Filter posts by category or tag
- **Table of Contents** - Auto-generated from headings with scroll tracking
- **Related Posts** - Automatically suggests related articles
- **Reading Time** - Estimated reading time for each post
- **Social Sharing** - Twitter, LinkedIn, and copy link buttons
- **RSS Feed** - Available at `/feed.xml`
- **Dark Mode** - Full dark mode support with prose styling

#### LLM SEO Optimization

The blog is optimized for AI crawlers with:

| File | Purpose |
|------|---------|
| `/public/llms.txt` | Guides AI crawlers to your most important content |
| `/public/sitemap.xml` | Auto-generated sitemap with all blog URLs |
| `/public/robots.txt` | Explicitly allows GPTBot, ClaudeBot, PerplexityBot |
| `/feed.xml` | RSS feed for content syndication |

**Key optimizations:**
- Server-side rendered content (AI crawlers don't execute JavaScript)
- JSON-LD structured data (TechArticle schema) on every post
- Clear heading hierarchy (H1 → H2 → H3)
- Summary sections for easy LLM extraction
- Consistent terminology for strong embeddings

#### Generating the Sitemap

The sitemap is automatically generated before each build via the `prebuild` script. You can also generate it manually:

```bash
npm run generate:sitemap
```

This creates:
- `/public/sitemap.xml` - All blog posts, categories, and tags
- `/public/robots.txt` - AI crawler permissions (if not exists)

#### Adding Blog Images

Blog images are stored in `/public/blog/images/` and referenced in frontmatter:

```yaml
image: "/blog/images/my-post-image.png"
```

The `/create-blog` command generates banner images automatically. To generate one manually:

```bash
node scripts/generate-image.js "Professional blog header about your topic, modern tech style, no text" "public/blog/images/your-slug.png" --aspect-ratio 16:9
```

Requires `GEMINI_API_KEY` in `.env.local`. Get your key at [Google AI Studio](https://aistudio.google.com/app/api-keys), then add to `.env.local`:

```bash
GEMINI_API_KEY=your_gemini_api_key_here
```

#### Environment Variables for Blog

Set your site URL for proper sitemap and meta tag generation:

```bash
NEXT_PUBLIC_SITE_URL=https://yourdomain.com
```

</details>

---

## Advanced

Reference material: how the security layers work, secrets rotation, updates, the learning system, and the full manual production walkthrough. Expand what you need.

### Security Configuration

Every API request passes through layered defenses. Route protection and security headers come from `proxy.ts`; each API route then opts in to the wrappers it needs, and every violation is logged to the admin Security Monitoring dashboard.

```mermaid
flowchart LR
    R["Incoming request"] --> P["proxy.ts<br/>Clerk route protection +<br/>security headers (CSP, HSTS, ...)"]
    P --> RL["withRateLimit<br/>5 req/min per IP"]
    RL --> CS["withCsrf<br/>HMAC-SHA256 token"]
    CS --> V["validateRequest<br/>Zod + XSS sanitization"]
    V --> H["Your handler"]
    H --> E["errorHandler<br/>no internals in prod"]
    RL -. violation .-> L[("Convex security log")]
    CS -. violation .-> L
    V -. violation .-> L
    L --> D["/dashboard/security<br/>(admin only)"]
```

<details>
<summary><b>CSRF protection: secrets, how it works, API route and frontend usage</b></summary>

#### CSRF Protection

This application includes built-in CSRF (Cross-Site Request Forgery) protection for all state-changing operations. To enable CSRF protection, you need to configure two secret keys:

1. **Generate CSRF secrets:**

```bash
# Generate CSRF_SECRET
node -p "require('crypto').randomBytes(32).toString('base64url')"

# Generate SESSION_SECRET
node -p "require('crypto').randomBytes(32).toString('base64url')"

# Generate SECURITY_LOG_KEY
node -p "require('crypto').randomBytes(32).toString('base64url')"
```

2. **Add to `.env.local`:**

```bash
CSRF_SECRET=your_generated_csrf_secret_here
SESSION_SECRET=your_generated_session_secret_here
SECURITY_LOG_KEY=your_generated_security_log_key_here
```

3. **Mirror the log key into Convex** (the server sends it on every security-log write and Convex rejects anything else):

```bash
npx convex env set SECURITY_LOG_KEY your_generated_security_log_key_here
```

#### How CSRF Protection Works

- CSRF tokens are automatically generated and bound to the session using HMAC-SHA256: a token is `<random>.<HMAC(random + sessionId, CSRF_SECRET)>`, and `withCsrf` recomputes the HMAC for the request's session cookie (`temp-session`, or `session`), so a token issued to another session or minted without `CSRF_SECRET` is rejected
- Tokens are stored in HTTP-only, SameSite=Strict cookies (`__Host-XSRF-TOKEN` in production, so a sibling subdomain cannot overwrite it; `XSRF-TOKEN` in development)
- Frontend applications should fetch tokens from `/api/csrf` before making POST requests
- Tokens are single-use and cleared after validation

#### Using CSRF Protection in Your API Routes

To protect an API route with CSRF validation:

```typescript
import { withCsrf } from '@/lib/withCsrf';
import { NextRequest, NextResponse } from 'next/server';

async function myProtectedHandler(request: NextRequest) {
  // Your API logic here
  return NextResponse.json({ success: true });
}

// Wrap your handler with withCsrf
export const POST = withCsrf(myProtectedHandler);
```

#### Frontend Usage

```typescript
// Fetch CSRF token
const response = await fetch('/api/csrf', { credentials: 'include' });
const { csrfToken } = await response.json();

// Use token in POST request
await fetch('/api/your-endpoint', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-CSRF-Token': csrfToken
  },
  credentials: 'include',
  body: JSON.stringify(data)
});
```

</details>

<details>
<summary><b>Rate limiting: usage, custom limits, combining with CSRF, testing</b></summary>

#### Rate Limiting

The application includes built-in rate limiting to protect against brute force attacks and abuse. Rate limiting is configured per IP address:

- **Limit**: 5 requests per minute per IP address
- **Response**: HTTP 429 (Too Many Requests) when limit exceeded

#### Using Rate Limiting in Your API Routes

To protect an API route with rate limiting:

```typescript
import { withRateLimit } from '@/lib/withRateLimit';
import { NextRequest, NextResponse } from 'next/server';

async function sensitiveHandler(request: NextRequest) {
  // Your API logic here
  return NextResponse.json({ success: true });
}

// Wrap your handler with withRateLimit
export const POST = withRateLimit(sensitiveHandler);
```

A route with more legitimate traffic than 5 requests per minute (for example one the client calls on every token refresh) can pass its own limit. Routes without options keep sharing the default bucket:

```typescript
// 60 requests per 60 seconds per IP, in a bucket separate from the default
export const GET = withRateLimit(tokenHandler, { points: 60, duration: 60 });
```

#### Combining Rate Limiting with CSRF Protection

For maximum security, you can combine both protections:

```typescript
import { withRateLimit } from '@/lib/withRateLimit';
import { withCsrf } from '@/lib/withCsrf';
import { NextRequest, NextResponse } from 'next/server';

async function protectedHandler(request: NextRequest) {
  // Your API logic here
  return NextResponse.json({ success: true });
}

// Apply both rate limiting and CSRF protection
export const POST = withRateLimit(withCsrf(protectedHandler));
```

**Note**: Rate limiting tracks by IP address using the `x-forwarded-for` header (for proxies/load balancers) or `x-real-ip` as fallback.

#### Testing Rate Limiting

A test script is provided to verify rate limiting is working correctly on your protected endpoints:

```bash
# Test the default test endpoint (uses port 3000)
node scripts/test-rate-limit.js

# Specify a custom port if your dev server runs on a different port
node scripts/test-rate-limit.js --port=3003

# Test your custom protected endpoint
node scripts/test-rate-limit.js /api/your-custom-route
```

**Expected Results:**
- First 5 requests: HTTP 200 (Success)
- Requests 6-10: HTTP 429 (Rate Limited)

The script will display color-coded results showing which requests succeeded and which were rate limited. Wait 60 seconds between test runs for the rate limit to reset.

</details>

<details>
<summary><b>Input validation and XSS prevention</b></summary>

#### Input Validation & XSS Prevention

The application uses Zod schemas for type-safe input validation and XSS prevention. All user input is validated and sanitized before processing.

#### XSS Sanitization

User input is automatically sanitized to prevent Cross-Site Scripting (XSS) attacks by removing dangerous characters:

- **Removed**: `<` `>` `"` `&`
- **Preserved**: `'` (apostrophes for names like O'Neal, D'Angelo, etc.)

**Note**: React automatically escapes JSX output, so this is defense-in-depth protection.

#### Using Validation Schemas

Import pre-built schemas from `@/lib/validation`:

```typescript
import {
  emailSchema,
  safeTextSchema,
  safeLongTextSchema,
  createPostSchema
} from '@/lib/validation';
```

#### Example: Validated API Route

```typescript
import { NextRequest, NextResponse } from 'next/server';
import { withRateLimit } from '@/lib/withRateLimit';
import { withCsrf } from '@/lib/withCsrf';
import { validateRequest } from '@/lib/validateRequest';
import { createPostSchema } from '@/lib/validation';

async function createPostHandler(request: NextRequest) {
  const body = await request.json();

  // Validate and sanitize input
  const validation = validateRequest(createPostSchema, body);

  if (!validation.success) {
    return validation.response; // Returns 400 with error details
  }

  // validation.data is type-safe and XSS-sanitized
  const { title, content, tags } = validation.data;

  // Save to database (data is already sanitized)
  // ...

  return NextResponse.json({ success: true });
}

// Apply all security layers
export const POST = withRateLimit(withCsrf(createPostHandler));
```

#### Available Schemas

- **`emailSchema`** - Email validation with sanitization
- **`safeTextSchema`** - Short text (max 100 chars)
- **`safeLongTextSchema`** - Long text (max 5000 chars)
- **`usernameSchema`** - Alphanumeric usernames
- **`urlSchema`** - HTTPS URLs only
- **`contactFormSchema`** - Complete contact form
- **`createPostSchema`** - User-generated content
- **`updateProfileSchema`** - Profile updates

See `lib/validation.ts` for all available schemas and create custom ones as needed.

#### Example: Convex Mutation with Validation

```typescript
// convex/posts.ts
import { mutation } from "./_generated/server";
import { createPostSchema } from "../lib/validation";

export const createPost = mutation({
  handler: async (ctx, args) => {
    const validation = createPostSchema.safeParse(args);

    if (!validation.success) {
      throw new Error("Invalid input");
    }

    // validation.data is sanitized
    await ctx.db.insert("posts", validation.data);
  }
});
```

</details>

<details>
<summary><b>Security headers and secure error handling</b></summary>

#### Additional Security Headers

The application automatically sets the following security headers on all responses:

- `X-Content-Type-Options: nosniff` - Prevents MIME type sniffing
- `X-Frame-Options: DENY` - Prevents clickjacking attacks
- `Content-Security-Policy` - Controls resource loading
- `X-Robots-Tag: noindex, nofollow` - Prevents indexing of protected routes
- `Strict-Transport-Security` - Forces HTTPS in production (HSTS)

#### Secure Error Handling

The application includes secure error handling to prevent information leakage:

- **Development**: Full error details and stack traces for debugging
- **Production**: Generic error messages, no internal details exposed

#### Using Error Handlers

Import error handlers from `@/lib/errorHandler`:

```typescript
import {
  handleApiError,
  handleValidationError,
  handleForbiddenError,
  handleUnauthorizedError,
  handleNotFoundError
} from '@/lib/errorHandler';

async function myApiHandler(request: NextRequest) {
  try {
    // Your API logic here
    const result = await performOperation();
    return NextResponse.json({ success: true, result });
  } catch (error) {
    // Secure error handling (hides stack traces in production)
    return handleApiError(error, 'my-api-route');
  }
}
```

**Available Error Handlers:**
- `handleApiError(error, context)` - HTTP 500 for unexpected errors
- `handleValidationError(message, details)` - HTTP 400 for validation failures
- `handleForbiddenError(message)` - HTTP 403 for authorization failures
- `handleUnauthorizedError(message)` - HTTP 401 for authentication failures
- `handleNotFoundError(resource)` - HTTP 404 for missing resources

</details>

<details>
<summary><b>Security Monitoring Dashboard: access, shared runtime package, retention, logging, event types</b></summary>

#### Security Monitoring Dashboard

The application includes a comprehensive real-time security monitoring dashboard accessible at `/dashboard/security`. This feature provides visibility into all security events across your application with advanced filtering and analysis capabilities.

**Admin Only:** The Security Monitoring dashboard is only accessible to the admin user (configured via `ADMIN_EMAIL` environment variable in Convex dashboard). Admin users see an "Administration" section in the sidebar containing the Security Monitoring link. Non-admin users will not see this section and will receive an "Access Denied" message if they navigate directly to `/dashboard/security`.

#### Key Features

- **Real-time Event Tracking** - Monitor security events as they happen
- **Severity Classification** - Events categorized as Critical, High, Medium, or Low
- **Event Type Filtering** - Filter by specific attack types (rate limiting, CSRF, XSS, prompt injection, etc.)
- **Date Range Selection** - View events from last 24 hours, 7 days, 30 days, or custom ranges
- **Status Management** - Track open (unread) vs closed (read) events
- **Detailed Event Metadata** - View origin, IP address, fingerprint, endpoint, and error details
- **Attack Detection** - Automatic detection of 19+ attack types including:
  - Origin mismatch
  - Rate limit exceeded
  - CSRF validation failed
  - XSS attempts
  - Prompt injection attempts
  - JWT validation failures
  - Fingerprint manipulation
  - Unauthorized access
  - And more...

#### Accessing the Dashboard

1. Ensure `ADMIN_EMAIL` is set in your Convex dashboard environment variables
2. Sign in with the email address matching `ADMIN_EMAIL`
3. Navigate to the "Security Monitoring" link in the "Administration" section of the sidebar

#### Shared runtime package

The runtime security code no app should change ships as the npm package [`secure-vibe-runtime`](packages/secure-vibe-runtime): Doppler secrets loading, CSRF token generation and validation, the rate-limit and CSRF route wrappers, and the security log's schema fragment, logger, exact counters, and identifier redaction. The files under `lib/` and `convex/lib/` are one-line re-exports, so existing imports such as `@/lib/withRateLimit` keep working. A fix to any of these reaches every app with:

```bash
npm update secure-vibe-runtime
node scripts/deploy.mjs convex-deploy-functions   # only when the release notes say the schema fragment changed
```

The package source lives in `packages/secure-vibe-runtime` and is published by the release flow with the same version as the template.

#### Retention and Limits

The log records violations from callers who are not signed in (blocked origins, CSRF failures, rate limits hit before sign-in), so the write mutation cannot require a user session. Instead it requires a shared key: `SECURITY_LOG_KEY` is held by the Next.js server and mirrored into Convex env, and `logSecurityViolation` rejects any call that does not present it. Someone who only knows the public Convex URL cannot add rows. The key is still a secret that can leak, so treat the table as attacker-influenceable input rather than a trustworthy audit trail, and three further controls bound the damage:

- **Paginated, index-backed reads.** The event list is paginated (25 at a time, "Load more" for the next page) and every filter combination the feed offers has its own index ending in timestamp, so a filtered view is one index range read one page at a time. Nothing is filtered in JavaScript and there is no over-read window, so the cost of a page is the same at 100 events or 100,000.
- **Exact counts.** The summary tiles come from `securityEventCounts`, one small document per UTC hour maintained on every insert, delete, and read-state change, so totals are exact for any window and cost at most one read per hour in it. Windows are hour-aligned and the tile says since when. Upgrading from 7.2.0 or earlier: run `npx convex run security:rebuildSecurityEventCounts '{}'` once to count existing rows. Full detail in `docs/security/AUDIT_LOGGING.md`.
- **Retention.** A daily Convex cron (`convex/crons.ts`) deletes events older than 90 days in batches of 200, rescheduling itself until the backlog is drained. Change `RETENTION_DAYS` in `convex/security.ts` to adjust the window.
- **Size caps.** Every caller-supplied field is truncated before insert (2,000 characters for the two free-text fields, 256 for the rest) and PII is masked. The read and delete batch sizes are derived from the resulting worst-case row size so that a flood of maximum-size rows still fits Convex's per-transaction read budget.

**Upgrading from 7.2.0 or earlier:** the key is new. `/install` generates it for fresh projects; an existing deployment must add it on both sides or security-log writes fail closed (the wrappers log `SECURITY_LOG_KEY is not set` to the server console and the request itself still succeeds). Doppler mode: `doppler secrets set SECURITY_LOG_KEY="$(node -p "require('crypto').randomBytes(32).toString('base64url')")" --config <dev|prd>` then `node scripts/sync-convex-env.mjs --config <dev|prd>`. Legacy mode: add it to `.env.local`, `npx convex env set SECURITY_LOG_KEY <value>` for dev, and re-run `/deploy-to-prod` Phases 9 and 10 for production. Rotate it with `/rotate`.

#### Logging Security Events

Security events are automatically logged when using the built-in security middlewares (`withRateLimit`, `withCsrf`, etc.). You can also manually log events using the security logger:

```typescript
import { logSecurity } from '@/convex/lib/securityLogger';

// In a Convex mutation
await logSecurity(
  ctx,
  projectId,
  "xss_attempt",
  "high",
  {
    endpoint: "/api/submit",
    ipAddress: request.headers.get('x-forwarded-for'),
    errorMessage: "XSS pattern detected in user input",
    requestPayload: JSON.stringify(body)
  }
);
```

#### Testing Security Events

Security events are automatically logged when violations occur in the real middleware. The easiest way to test is to trigger actual rate limit violations.

**Testing Rate Limiting (Recommended):**

```bash
# Start the dev server first
npm run dev

# Run the rate limit test script
node scripts/test-rate-limit.js

# Specify a custom port (default is 3000)
node scripts/test-rate-limit.js --port=3001
```

**What happens:**
1. The script sends 10 rapid requests to `/api/test-rate-limit`
2. First 5 requests succeed (HTTP 200)
3. Remaining 5 requests are rate-limited (HTTP 429)
4. Each rate limit violation is logged to the security dashboard
5. Events appear in `/dashboard/security` with type `rate_limit_exceeded`

**Viewing Security Events:**
1. Sign in to the application
2. Navigate to `/dashboard/security`
3. View logged rate limit violations and other security events
4. Filter by severity, event type, or date range

**Note:** Events are logged automatically by the middleware - no manual logging required.

#### Event Types

The dashboard tracks the following security event types:

- `origin_mismatch` - Request from unauthorized origin
- `rate_limit_exceeded` - Too many requests from single IP
- `invalid_api_key` - Invalid API key provided
- `fingerprint_change` - Browser fingerprint changed mid-session
- `suspicious_activity` - Anomaly detection triggered
- `jwt_validation_failed` - JWT token validation error
- `unauthorized_access` - Access to protected resource without auth
- `input_validation_failed` - Input validation rejected malicious data
- `replay_detected` - Replay attack detected
- `csrf_validation_failed` - CSRF token validation failed
- `xss_attempt` - Cross-site scripting attempt detected
- `prompt_injection_attempt` - AI prompt injection detected
- `fingerprint_manipulation` - Browser fingerprint tampering
- `http_origin_blocked` - Blocked origin in HTTP request
- And more...

#### Dashboard Views

**Summary Cards:**
- Total Events - Overview of all security events
- Critical Events - Immediate action required
- High Events - Authentication failures
- Medium Events - Rate limiting violations
- Low Events - Informational events
- Overall Status - Current security posture

**Event Feed:**
- Chronological list of security events
- Expandable details for each event
- Request payload viewing
- Mark as read/unread functionality
- End-user information when available

</details>

<details>
<summary><b>Security auditing: dependency checks and fixing vulnerabilities</b></summary>

#### Running Security Checks

Use the provided script to audit dependencies and check for vulnerabilities:

```bash
# Run comprehensive security check
bash scripts/security-check.sh

# Or manually:
npm audit --production
npm outdated
```

#### Fixing Vulnerabilities

```bash
# Automatic fixes (minor/patch updates)
npm audit fix

# Force major version updates (review breaking changes!)
npm audit fix --force
```

**Recommendation**: Run `npm audit` regularly and before deploying to production.

</details>

### Architecture

<details>
<summary><b>Key routes, authentication flow, payment flow, database schema</b></summary>

#### Key Routes
- `/` - Beautiful landing page with pricing
- `/dashboard` - Protected user dashboard
- `/dashboard/payment-gated` - Subscription-protected content
- `/clerk-users-webhook` - Clerk webhook handler

#### Authentication Flow
- Seamless sign-up/sign-in with Clerk
- Automatic user sync to Convex database
- Protected routes with middleware
- Social login support
- Automatic redirects to dashboard after auth

#### Payment Flow
- Custom Clerk pricing table component
- Subscription-based access control
- Real-time payment status updates
- Webhook-driven payment tracking

#### Database Schema
```typescript
// Users table
users: {
  name: string,
  externalId: string // Clerk user ID
}

// Payment attempts tracking
paymentAttempts: {
  payment_id: string,
  userId: Id<"users">,
  payer: { user_id: string },
  // ... additional payment data
}
```

</details>

<details>
<summary><b>Security Skills (Claude Code skills package)</b></summary>

#### Security Skills

Security architecture is implemented through specialized Claude Code skills managed as a separate package:

- **Package**: [secure-claude-skills](https://github.com/harperaa/secure-claude-skills)
- **npm**: `npx secure-claude-skills init`
- **Location**: `.claude/skills/security/` (managed as git subtree)

The skills are synchronized with the main package using git subtree. To update:

```bash
# Pin to a reviewed commit, never a moving branch. Files under .claude/ execute
# as instructions in every session, so tracking `main` means whoever controls
# that repo controls what runs on your machine. Bump this SHA deliberately,
# after reading the diff.
git subtree pull --prefix=.claude/skills/security \
  https://github.com/harperaa/secure-claude-skills.git \
  c0b4abbf50f2 --squash
```

</details>

### Secrets rotation and migration

Doppler mode (see [Secrets mode](#quick-start)) adds two commands: `/migrate-to-doppler` moves an existing `.env.local` repo onto Doppler, and `/rotate` handles incident response.

<details>
<summary><b>Migrate an existing repo onto Doppler (<code>/migrate-to-doppler</code>)</b></summary>

Already running in legacy `.env.local` mode and want to consolidate? `/migrate-to-doppler` walks an existing repo from scattered env-var management (`.env.local` + Vercel env + Convex env) into Doppler-mode (Doppler is the single source of truth; only `DOPPLER_TOKEN` is left in Vercel).

```bash
claude
# Then type:
/migrate-to-doppler
```

The flow is staged so nothing destructive happens without your confirmation:

1. **Phase 0 — Preflight.** Bootstraps Doppler if `.doppler.yaml` is missing (creates the project, `dev`/`prd` configs, drives `doppler login`, pins the repo). Probes for the optional tools — `vercel`, `npx convex env`, `gh` — and tells you up-front which sources will be migrated based on what's available.
2. **Phase 1 — Inventory (read-only).** Gathers every key found in `.env.local`, Convex env, and all three Vercel targets (production / preview / development). Displays a count-only table to keep secrets off the screen, plus an explicit **conflicts list** when the same key has different values across sources (with truncated previews) so you can see exactly what will land in Doppler. The full inventory is also written to `/tmp/doppler-migration-inventory.json` for offline review.
3. **Phase 2 — Confirm.** `AskUserQuestion` gate before *any* Doppler write — push or cancel.
4. **Phase 3 — Migrate (idempotent, non-destructive).** Pushes the union of `.env.local` + Convex + Vercel-Development + Vercel-Preview into Doppler `dev`, and Vercel-Production into Doppler `prd`. The merge rule is **most-local wins** (`.env.local` overrides Vercel-Development, etc.) so your local source of truth is honored. Re-running just overwrites the same keys.
5. **Phase 4 — Cleanup (destructive, gated).** Only after the migration succeeds and you confirm a second `AskUserQuestion`, removes the now-redundant copies from Vercel and Convex env. Leaves `DOPPLER_TOKEN` (and a small allowlist of routing IDs like `CONVEX_DEPLOYMENT`) intact. Optionally pushes a fresh service token to GitHub Actions as `DOPPLER_TOKEN` via `gh`.

The end state matches a clean `/install` in Doppler mode: only `DOPPLER_TOKEN` in Vercel, app values fetched at build time and runtime from Doppler, `.doppler.yaml` pinning the repo to the `dev` config, and CI authenticated via a service token.

</details>

<details>
<summary><b>Incident-response rotation (<code>/rotate</code>)</b></summary>

`/rotate` is the Doppler-mode incident-response command. It's designed around the principle **containment first, remediation second**: revoke the Vercel-side `DOPPLER_TOKEN` *first* so any attacker stops being able to read Doppler, *then* walk you through rotating the underlying credentials at their sources. Doppler-mode only — legacy `.env.local` flows must be rotated manually.

```bash
claude
# Then type:
/rotate
```

The walkthrough:

1. **Step 0 — Scope.** Asks three questions via `AskUserQuestion`: which environment is affected (`dev`, `prd`, or `Both`), what's suspected compromised (Vercel-side token / developer machine / a single leaked secret / unknown — assume worst case), and whether to rotate `SESSION_SECRET` (which logs every active user out — recommended for unknown / Vercel-side compromise).
2. **Step 1 — Containment (seconds).** Revokes the existing `vercel-runtime-<config>` Doppler service token and issues a fresh one, then atomically replaces `DOPPLER_TOKEN` in Vercel for the affected target. Within seconds, the stolen token can no longer fetch from Doppler — even before any underlying secret is rotated.
3. **Step 2 — Force a fresh runtime fetch.** Triggers a redeploy so warm Vercel function instances pick up the new token (otherwise some still hold cached values from the old one).
4. **Step 3+ — Per-credential rotation.** Walks each underlying credential (Clerk Secret / Webhook Secret, Convex Deploy Key, payment provider keys, `SESSION_SECRET`, `CSRF_SECRET`, `REVALIDATE_TOKEN`, third-party API keys) — rotates it at the source, sets the new value in Doppler with `doppler secrets set ... --config <ENV>`, and confirms the rotation propagated. Each credential is its own gated step so you can pause if a step requires dashboard access or vendor support.

The Doppler-mode runtime-fetch architecture is what makes this possible: rotating a secret in Doppler is enough to update production — no redeploy needed for server-side values, since the next cold start fetches fresh.

</details>

### Post-quantum SSH for GitHub

GitHub over SSH supports hybrid post-quantum key exchange (`mlkem768x25519-sha256`), but macOS's `/etc/ssh/crypto/apple.conf` puts classical `ecdh-sha2-nistp256` first, so `git push` stays classical unless you opt in. GitHub over HTTPS (HTTPS remotes, `gh`, the API) is classical today, so **use SSH remotes for GitHub**. Background: [docs/security/POST-QUANTUM.md](docs/security/POST-QUANTUM.md).

<details>
<summary><b>Opt in to hybrid post-quantum SSH (step by step)</b></summary>

Nothing in this repo edits your SSH config; make these changes yourself.

1. Set up SSH access to GitHub if you haven't: [add an SSH key to your GitHub account](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/adding-a-new-ssh-key-to-your-github-account), then check that `ssh -T git@github.com` replies "You've successfully authenticated". Only then switch the remote: `git remote set-url origin git@github.com:<owner>/<repo>.git`.
2. Check your client with `ssh -V`.
3. Add a GitHub-only block to `~/.ssh/config`, **above** any `Host *` or other block that also matches `github.com`. SSH uses the first value it finds for each setting, so an earlier `KexAlgorithms` line would win; if an earlier `Host github.com` block exists, add the line to that block instead. Scoping it to GitHub leaves your other servers' settings alone.
   - **OpenSSH 9.9 or later:**
     ```
     Host github.com
       KexAlgorithms ^mlkem768x25519-sha256,sntrup761x25519-sha512
     ```
     Both names are new in 9.9: an older client rejects the whole config file and cannot connect.
   - **OpenSSH 9.0 to 9.8:** `KexAlgorithms ^sntrup761x25519-sha512@openssh.com` instead.
   - **Older than 9.0:** upgrade OpenSSH.
4. Verify. `ssh -G github.com | grep -i '^kexalgorithms'` shows the effective list, which should start with `mlkem768x25519-sha256`. Then check the negotiated algorithm:
   ```bash
   ssh -v -T git@github.com 2>&1 | grep 'kex: algorithm'
   ```
   It should print `mlkem768x25519-sha256` (or `sntrup761x25519-sha512@openssh.com` on 9.0 to 9.8) instead of `ecdh-sha2-nistp256`. Key exchange happens before login, so this line appears even when authentication fails; step 1's check is what confirms you can push.

</details>

### Keeping Your OS Updated

Secure Vibe Coding OS is a **living template** that receives regular updates including:
- 🛡️ New security features and hardening improvements
- 📚 Additional course modules and learning materials
- 🔧 Enhanced Claude Code commands and agents
- 🐛 Bug fixes and dependency updates
- ⚡ Performance optimizations

The template includes specialized pull commands to help you selectively update different parts of your installation:

| Command | Updates | Safety Level | Use When |
|---------|---------|--------------|----------|
| `/pull-repo-safe` | Entire repository | ✅ Safe (preview first) | General updates to core template |
| `/pull-security-skills` | Security skills only | ✅ Safe (merge with squash) | Security feature updates |
| `/pull-commands` | Claude commands only | ✅ Safe (shows incoming diff, requires confirmation) | Command updates only |
| `/pull-agents` | Claude agents only | ✅ Safe (shows incoming diff, requires confirmation) | Agent updates only |

<details>
<summary><b>Option 1: Safe full update (<code>/pull-repo-safe</code>, recommended)</b></summary>

Use this when you've customized your app and want to safely merge template updates:

```bash
# From your project root, use the Claude Code command:
/pull-repo-safe
```

**What happens:**
1. Fetches latest changes from the main repository
2. Shows you exactly what changed (file-by-file diff)
3. Detects if you have uncommitted local changes
4. Provides step-by-step merge instructions
5. Lets you decide what to merge

**Example workflow:**
```bash
# Step 1: Check for updates
/pull-repo-safe

# Step 2: Review the changes shown
# Read the diffs carefully

# Step 3: Commit your local changes
git add . && git commit -m 'Save my customizations'

# Step 4: Merge the updates
git merge origin/main

# Step 5: Resolve any conflicts (if they occur)
# - Edit conflicted files
# - git add <resolved-files>
# - git commit -m 'Merge template updates'
```

💡 **Let Claude Code help you merge:**
```
Ask Claude: "Commit my current changes, then merge the updates from origin/main,
resolving any conflicts while preserving my customizations"
```

</details>

<details>
<summary><b>Options 2–4: update security skills, commands, or agents only</b></summary>

#### Option 2: Update Security Skills Only

Security skills are updated frequently with new security patterns and best practices:

```bash
/pull-security-skills
```

**What happens:**
1. Checks for local changes in `.claude/skills/security/`
2. Shows you what you've modified (if anything)
3. Pulls latest security skills using git subtree
4. Merges changes with `--squash` flag (keeps history clean)

**If conflicts occur:**
```bash
# Manual resolution:
git status                                    # See conflicted files
# Edit files to resolve conflicts
git add .                                     # Stage resolved files
git commit -m 'Merge security skills updates' # Complete the merge

# Or ask Claude Code:
"Review the merge conflicts and resolve them intelligently,
preserving my customizations while integrating new features"
```

#### Option 3: Update Commands Only

Use this to get the latest Claude Code commands without touching your app code:

```bash
/pull-commands
```

**⚠️ Warning:** This will overwrite any local changes in `.claude/commands/`

**What happens:**
1. Checks for uncommitted changes in `.claude/commands/`
2. Shows you what you've modified locally
3. Shows the **incoming** diff from upstream — what the update would change,
   with any new execution paths (new `allowed-tools`, network calls, hook or
   settings writes) called out individually
4. Requires explicit confirmation; you can apply all, some, or nothing
5. Applies only what you approved, staged but not committed, so you get one
   more review before it enters history

**After successful update:**
```bash
git commit -m "Update Claude Code commands from template"

# Or ask Claude Code:
"Review the updated commands and commit them with a descriptive message"
```

#### Option 4: Update Agents Only

Get the latest Claude Code agents without touching anything else:

```bash
/pull-agents
```

**⚠️ Warning:** This will overwrite any local changes in `.claude/agents/`

**What happens:**
Same as `/pull-commands` but for the `.claude/agents/` folder.

</details>

<details>
<summary><b>Best practices for updating</b></summary>

#### 1. **Commit Before Updating**
Always commit your work before pulling updates:
```bash
git add .
git commit -m "Save my current work before updating"
```

#### 2. **Use Safe Updates for Customized Code**
If you've modified app pages, components, or core functionality:
- ✅ Use `/pull-repo-safe` to preview changes
- ❌ Don't use force update commands

#### 3. **Review Changes Before Merging**
Take time to read the diffs shown by `/pull-repo-safe`:
- Understand what's changing
- Identify potential conflicts with your customizations
- Decide what to merge and what to skip

#### 4. **Update Frequently**
- Check for updates weekly or monthly
- Smaller, frequent updates are easier to merge than large infrequent ones
- Security updates should be applied promptly

#### 5. **Test After Updates**
After merging updates:
```bash
# Reinstall dependencies (if package.json changed)
npm install

# Run type checking
npm run tsc --noEmit

# Test your app locally
npm run dev

# Visit key pages and test functionality
```

#### 6. **Use Version Tags**
Instead of always pulling from `main`, you can pull specific releases:
```bash
git fetch --tags
git merge v2.0.0  # Merge a specific version
```

</details>

<details>
<summary><b>Handling merge conflicts</b></summary>

When conflicts occur, you have options:

#### Manual Resolution
```bash
# 1. See conflicted files
git status

# 2. Open each file and look for conflict markers:
<<<<<<< HEAD
Your customizations
=======
Template updates
>>>>>>> origin/main

# 3. Edit to keep what you want
# 4. Remove conflict markers
# 5. Save the file
# 6. Stage resolved files
git add <resolved-file>

# 7. Complete the merge
git commit -m "Merge template updates"
```

#### Claude Code Assisted Resolution

Ask Claude Code to help:
```
"Review the merge conflicts and resolve them intelligently,
preserving my customizations while integrating new features"
```

Or:
```
"Help me merge the security skills updates"
```

Claude Code can:
- Analyze both versions
- Understand intent
- Preserve your customizations
- Integrate new features
- Resolve conflicts intelligently

</details>

<details>
<summary><b>What gets updated, selective update strategies, and the update checklist</b></summary>

#### What Gets Updated

##### Core Files (Use `/pull-repo-safe`)
- `app/` - Application pages and routes
- `components/` - UI components
- `lib/` - Utility libraries
- `convex/` - Backend functions and schema
- `package.json` - Dependencies

##### Security Skills (Use `/pull-security-skills`)
- `.claude/skills/security/` - All security implementation guides
- New security patterns and best practices
- Updated vulnerability awareness content

##### Commands (Use `/pull-commands`)
- `.claude/commands/` - Claude Code command definitions
- Automation scripts and workflows

##### Agents (Use `/pull-agents`)
- `.claude/agents/` - Specialized Claude Code agents
- Task automation configurations

#### Selective Updates Strategy

You don't have to update everything:

**Conservative approach:**
```bash
# Only update what you need
/pull-security-skills  # Get security updates (important!)
/pull-commands         # Get new commands (optional)
# Skip core template updates if you've heavily customized
```

**Aggressive approach:**
```bash
# Stay current with everything
/pull-repo-safe        # Review and merge all updates
# Follow prompts to merge
```

**Smart approach:**
```bash
# Update frequently used parts, cherry-pick core updates
/pull-security-skills  # Security is critical
/pull-commands         # Commands are easy to update
/pull-agents           # Agents enhance productivity

# For core template:
/pull-repo-safe        # Preview changes
# Cherry-pick specific features you want:
git cherry-pick <commit-hash>
```

#### Update Checklist

Before deploying updated code to production:

- [ ] All updates committed locally
- [ ] `npm install` completed successfully
- [ ] `npm run tsc --noEmit` passes without errors
- [ ] App runs locally without errors (`npm run dev`)
- [ ] Key features tested manually
- [ ] Security updates applied (if any)
- [ ] Environment variables still correct
- [ ] No secrets committed to git

</details>

### Continual Learning System

Secure Vibe Coding OS includes a unique **self-improving learning system** that gets smarter over time as you use it: run `/advise` before a task to reuse what worked, and `/retrospective` after it to capture what you learned.

```mermaid
flowchart LR
    A["/advise<br/>search past lessons"] --> B["Do the work<br/>apply proven params"]
    B --> C["/retrospective<br/>capture learnings"]
    C --> D[(".claude/skills/lessons/")]
    D --> A
```

<details>
<summary><b>How it works and the learning loop</b></summary>

#### How It Works

The system maintains a dynamic lessons library that captures your real-world experiences:

```
.claude/skills/lessons/
├── implementing-rate-limiting/
│   └── SKILL.md          # What worked, what failed, exact parameters
├── fixing-csrf-validation/
│   └── SKILL.md          # Debugging steps, root causes, solutions
├── optimizing-convex-queries/
│   └── SKILL.md          # Performance learnings, query patterns
└── [your-future-lessons]/
    └── SKILL.md          # Grows with every session
```

#### The Learning Loop

**1. Before Starting Work** - Learn from the past
```bash
/advise

# Describe your goal:
> "I need to implement rate limiting on my API endpoints"

# Claude searches past lessons and finds:
# ✅ What worked: withRateLimit HOF pattern
# ❌ What failed: Redis approach (too complex)
# 🔧 Exact params: 5 req/min, IP-based tracking
# 💡 Key insight: Use Map for simple cases
```

**2. During Work** - Apply proven solutions
- Use exact parameters that worked before
- Avoid documented pitfalls from "Failed Attempts" tables
- Build on previous successes instead of starting from scratch

**3. After Completing Work** - Capture your learnings
```bash
/retrospective

# Claude analyzes your session and creates:
# - Detailed documentation of what you accomplished
# - What worked vs. what failed
# - Exact parameters and configurations
# - Lessons learned for next time
# - Creates a PR with your learnings
```

</details>

<details>
<summary><b>Why this matters and benefits over time</b></summary>

#### Why This Matters

**Traditional Development**: Every task starts from zero, same mistakes repeated
```
Task 1: Try A, B, C → C works
Task 2: Try A, B, C → C works again (wasted effort)
Task 3: Try A, B, C → C works again (still wasting time)
```

**With Continual Learning**: Each task makes future tasks faster
```
Task 1: Try A, B, C → C works → Document in lessons
Task 2: Read lesson → Start with C → Success immediately
Task 3: Read lesson → Start with C → Success immediately
```

#### Benefits Over Time

**Week 1**: Empty lessons folder, learning as you go
- Complete first API endpoint (took 2 hours, tried 3 approaches)
- Run `/retrospective` to capture learnings

**Week 2**: Start building lessons library
- Need second API endpoint
- Run `/advise` - finds lesson from Week 1
- Complete in 30 minutes using proven pattern

**Week 4**: Lessons compound
- 5+ documented lessons from various tasks
- Most new work has relevant past experience
- Development speed increases 3-5x on similar tasks
- Team members learn from your documented experiences

**Month 3**: Institutional knowledge base
- 20+ real-world lessons from actual production work
- Exact parameters for common tasks
- Documented pitfalls and how to avoid them
- New team members onboard faster by reading lessons

</details>

<details>
<summary><b>Example lessons</b></summary>

**lessons/implementing-rate-limiting/SKILL.md**:
```markdown
## Failed Attempts ❌
| Attempt | What We Tried | Why It Failed | Lesson Learned |
|---------|---------------|---------------|----------------|
| 1 | Redis-based rate limiter | Too complex for use case | Start simple, add complexity only if needed |
| 2 | Cookie-based tracking | Easily bypassed | Use IP-based for public endpoints |

## What Worked ✅
- withRateLimit HOF with Map-based tracking
- Parameters: limitWindow: 60000, maxRequests: 5
- IP extraction from x-forwarded-for header
```

**lessons/debugging-clerk-webhooks/SKILL.md**:
```markdown
## Root Cause
Webhook secret was set in .env.local instead of Convex dashboard

## Solution
1. Remove CLERK_WEBHOOK_SECRET from .env.local
2. Add to Convex Dashboard → Settings → Environment Variables
3. Restart Convex dev server

## Time Saved Next Time
Original debugging: 3 hours
With this lesson: 5 minutes
```

</details>

<details>
<summary><b>Best practices, integration with security skills, getting started</b></summary>

#### Best Practices for Maximum Learning

**1. Run `/advise` before every non-trivial task**
- Search lessons for similar past work
- Read relevant SKILL.md files
- Start with proven approaches

**2. Run `/retrospective` after completing work**
- Especially after solving difficult problems
- Always after trying multiple approaches
- Document exact parameters that worked

**3. Be specific in lessons**
- Include exact error messages encountered
- Document specific version numbers
- Provide copy-paste ready code examples
- No vague advice - only concrete specifics

**4. Share lessons with your team**
- Lessons are stored in git
- PRs document decision-making process
- Team members review and learn from each other
- Collective knowledge compounds faster

#### Integration with Security Skills

The continual learning system complements the built-in security skills:

**Security Skills** (`.claude/skills/security/`):
- Pre-built best practices and patterns
- General security implementation guides
- Updated by package maintainers

**Your Lessons** (`.claude/skills/lessons/`):
- YOUR specific experiences applying those patterns
- YOUR project's unique challenges and solutions
- YOUR team's specific parameters and configurations
- Updated by YOU as you work

Together, they create a complete knowledge system:
- Start with security best practices
- Learn from your specific implementations
- Build institutional knowledge over time
- Never repeat the same mistake twice

#### Getting Started with Continual Learning

**Day 1**: Just use the system normally
- Complete your tasks as you normally would
- Run `/retrospective` at end of day to capture learnings

**Day 7**: Start seeing benefits
- Run `/advise` before starting similar tasks
- Notice faster completion times on repeated work

**Day 30**: System is significantly smarter
- Substantial lessons library built up
- Most tasks have relevant past experience
- Development velocity noticeably increased

**Day 90**: Institutional knowledge established
- Comprehensive coverage of common tasks
- New team members leverage your experience
- Complex tasks completed in fraction of original time

</details>

**Remember**: Every session you complete makes the NEXT session faster. The system literally gets smarter the more you use it. 🚀

### Project Structure

<details>
<summary><b>Directory layout and key components</b></summary>

```
├── app/
│   ├── (landing)/          # Landing page components
│   │   ├── hero-section.tsx
│   │   ├── features-one.tsx
│   │   ├── pricing.tsx
│   │   └── ...
│   ├── dashboard/          # Protected dashboard
│   │   ├── layout.tsx
│   │   ├── page.tsx
│   │   └── payment-gated/
│   ├── globals.css         # Global styles
│   ├── layout.tsx          # Root layout
│   └── not-found.tsx       # Custom 404 page
├── components/
│   ├── ui/                 # shadcn/ui components
│   ├── custom-clerk-pricing.tsx
│   ├── theme-provider.tsx
│   └── ...
├── convex/                 # Backend functions
│   ├── schema.ts           # Database schema
│   ├── users.ts            # User management
│   ├── paymentAttempts.ts  # Payment tracking
│   └── http.ts             # Webhook handlers
├── lib/
│   └── utils.ts            # Utility functions
└── proxy.ts           # Route protection
```

#### Key Components

##### Landing Page
- **Hero Section** - Animated hero with CTAs
- **Features Section** - Interactive feature showcase
- **Pricing Table** - Custom Clerk billing integration
- **Testimonials** - Social proof section
- **FAQ Section** - Common questions
- **Footer** - Links and information

##### Dashboard
- **Sidebar Navigation** - Collapsible sidebar with user menu
- **Interactive Charts** - Data visualization with Recharts
- **Data Tables** - Sortable and filterable tables
- **Payment Gating** - Subscription-based access control

##### Animations & Effects
- **Splash Cursor** - Interactive cursor effects
- **Animated Lists** - Smooth list animations
- **Progressive Blur** - Modern blur effects
- **Infinite Slider** - Continuous scrolling elements

</details>

### Environment Variables

<details>
<summary><b>Required variables for <code>.env.local</code> and the Convex dashboard</b></summary>

#### Required for .env.local

- `CONVEX_DEPLOYMENT` - Your Convex deployment URL
- `NEXT_PUBLIC_CONVEX_URL` - Your Convex client URL
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` - Clerk publishable key
- `CLERK_SECRET_KEY` - Clerk secret key
- `NEXT_PUBLIC_CLERK_FRONTEND_API_URL` - Clerk frontend API URL (from JWT template)
- `NEXT_PUBLIC_CLERK_SIGN_IN_FORCE_REDIRECT_URL` - Redirect after sign in
- `NEXT_PUBLIC_CLERK_SIGN_UP_FORCE_REDIRECT_URL` - Redirect after sign up
- `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` - Fallback redirect for sign in
- `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` - Fallback redirect for sign up

#### Required for Convex Dashboard

- `CLERK_WEBHOOK_SECRET` - Clerk webhook secret (set in Convex dashboard)
- `NEXT_PUBLIC_CLERK_FRONTEND_API_URL` - Clerk frontend API URL (set in Convex dashboard)
- `ADMIN_EMAIL` - Email address of the admin user who can access Security Monitoring dashboard

See also: the security secrets in [CSRF protection](#security-configuration), the blog variables in [Blog](#blog), and the dev-vs-prod table in [Production Deployment](#production-deployment).

</details>

### Scripts

<details>
<summary><b>npm scripts</b></summary>

- `npm run dev` - Start development server with Turbopack
- `npm run build` - Build for production
- `npm start` - Start production server
- `npm run lint` - Run ESLint
- `npm run generate:sitemap` - Generate sitemap.xml and robots.txt

</details>

### Customization

<details>
<summary><b>Theme, styling, branding and features</b></summary>

#### Theme Customization

The starter kit includes a fully customizable theme system. You can customize colors, typography, and components using:

- **Theme Tools**: [tweakcn.com](https://tweakcn.com/editor/theme?tab=typography), [themux.vercel.app](https://themux.vercel.app/shadcn-themes), or [ui.jln.dev](https://ui.jln.dev/)
- **Global CSS**: Modify `app/globals.css` for custom styling
- **Component Themes**: Update individual component styles in `components/ui/`

#### Styling
- Modify `app/globals.css` for global styles
- Update TailwindCSS configuration
- Customize component themes in `components/ui/`

#### Branding
- Update logo in `components/logo.tsx`
- Modify metadata in `app/layout.tsx`
- Customize color scheme in CSS variables

#### Features
- Add new dashboard pages in `app/dashboard/`
- Extend database schema in `convex/schema.ts`
- Create custom components in `components/`

</details>

### Production Deployment

> **📘 For the recommended deployment path (`/install` → `/deploy-to-dev` → `/deploy-to-prod`) and advanced deployment topics, see [DEPLOYMENT.md](./DEPLOYMENT.md)**

The sections below cover manual production setup for reference. If you have Claude Code, the `/deploy-to-prod` command automates most of these steps.

```mermaid
flowchart TB
    subgraph DEV["Development (local, /deploy-to-dev)"]
        CD["Clerk dev instance<br/>pk_test_ / sk_test_<br/>Stripe test mode"]
        XD["Convex dev deployment<br/>dev:..."]
    end
    subgraph PROD["Production (Vercel, /deploy-to-prod)"]
        CP["Clerk prod instance<br/>pk_live_ / sk_live_<br/>custom domain, Stripe"]
        XP["Convex prod deployment<br/>prod:..."]
    end
    CODE["Same codebase"] -->|".env.local / Doppler dev"| DEV
    CODE -->|"Vercel env / Doppler prd"| PROD
```

<details>
<summary><b>Vercel deployment and manual (self-hosted) build</b></summary>

#### Vercel Deployment (Recommended)

1. Connect your repository to Vercel
2. Set environment variables in Vercel dashboard
3. Deploy automatically on push to main branch

The project is optimized for Vercel with:
- Automatic builds with Turbopack
- Environment variable management
- Edge function support

#### Manual Deployment

Build for production:

```bash
npm run build
npm start
```

</details>

<details>
<summary><b>Understanding development vs production instances</b></summary>

This application uses **separate instances** for development and production. Both can run simultaneously without interfering with each other.

#### Instance Separation

**Clerk:** Has separate Development and Production instances
```
Your Application in Clerk Dashboard
  ├─ Development Instance
  │  ├─ Keys: pk_test_..., sk_test_...
  │  ├─ Users: Test users
  │  └─ Stripe: Test mode
  │
  └─ Production Instance
     ├─ Keys: pk_live_..., sk_live_...
     ├─ Users: Real users
     └─ Stripe: Live mode
```

**Convex:** Has separate Development and Production deployments
```
Your Project in Convex Dashboard
  ├─ dev:your-deployment-name
  │  ├─ URL: https://....convex.cloud
  │  └─ Database: Dev data
  │
  └─ prod:your-deployment-name
     ├─ URL: https://....convex.site
     └─ Database: Prod data
```

#### How Instances Are Selected

**Your application connects to different instances based on environment variables:**

**Local Development (.env.local):**
```bash
# Points to DEV instances
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
CONVEX_DEPLOYMENT=dev:polite-bulldog-532
NEXT_PUBLIC_CONVEX_URL=https://....convex.cloud
```

**Production (Vercel Environment Variables):**
```bash
# Points to PROD instances
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_live_...
CLERK_SECRET_KEY=sk_live_...
CONVEX_DEPLOYMENT=prod:your-deployment-name
NEXT_PUBLIC_CONVEX_URL=https://....convex.site
```

</details>

#### Setting Up Production (Step-by-Step Walkthrough)

> **Tip:** If you have [Claude Code](https://claude.ai/claude-code), the `/deploy-to-prod` command automates most of these steps. See [Deploy to production](#deploy-to-production-deploy-to-prod) above.

Follow this complete guide to deploy your application to production with Clerk, Convex, and Vercel.

<details>
<summary><b>Part 1: Create Clerk production instance</b></summary>

**Step 1: Create Production Instance**

1. Go to **Clerk Dashboard:** https://dashboard.clerk.com
2. **Select your application** (the one you created for development)
3. **Top of page:** Click the **"Development"** toggle/dropdown (top right corner)
4. **Click:** "Create production instance"
5. **Choose:**
   - **"Clone development settings"** (recommended - copies your dev config), OR
   - **"Use default settings"** (start fresh)
6. **Application domain:** Enter your custom domain (e.g., `myapp.com` or `app.mydomain.com`). Clerk requires a domain you own — `*.vercel.app` is not accepted. You can update this later in Clerk Dashboard → Domains.
7. **Click:** "Create Instance"

Clerk creates a separate production instance alongside your dev instance (dev instance is NOT removed).

**Step 2: Get Production API Keys**

1. **Ensure you're viewing Production** (top toggle should say "Production")
2. **Left sidebar:** Click **"API Keys"**
3. **Copy and save these keys:**
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` (starts with `pk_live_...`)
   - `CLERK_SECRET_KEY` (starts with `sk_live_...`)
   - Frontend API URL (e.g., `https://your-prod.clerk.accounts.dev`)

You'll add these to Vercel later.

**Step 3: Configure Production Domain**

1. **Left sidebar:** Click **"Domains"**
2. **Add your production domain:**
   - For Vercel: `your-app.vercel.app` (DNS automatic)
   - For custom domain: Add domain and configure DNS records shown
3. **Wait for DNS propagation** (if custom domain - can take up to 48 hours)

**Step 4: Configure OAuth Providers (If Using Social Login)**

1. **Left sidebar:** Click **"SSO Connections"** or **"Social Connections"**
2. **For each provider you use** (Google, GitHub, etc.):
   - Click the provider
   - **Important:** Production requires YOUR OWN OAuth credentials
   - Click "Use custom credentials"
   - Follow Clerk's provider-specific guide to create OAuth app
   - Add Client ID and Client Secret from the provider
   - Save

**Note:** Development uses Clerk's shared credentials, but production requires your own for security.

**Step 5: Connect Stripe**

1. **Left sidebar:** Click **"Billing"** → **"Settings"**
2. **Click:** "Connect Stripe Account"
3. **Choose:**
   - Connect existing Stripe account (if you have one), OR
   - Create new Stripe account through Clerk
4. **Follow Stripe connection flow**
5. **Important:** Start in **Stripe Test Mode** (toggle at top of Billing page)

**Step 6: Deploy Certificates**

1. **Go to Clerk Dashboard home page**
2. **Review checklist** - it shows remaining steps
3. **Once all green checkmarks appear:**
   - Click **"Deploy certificates"** button
   - This activates your production instance

**✅ Clerk Production Instance is now active!**

</details>

<details>
<summary><b>Part 2: Create Convex production deployment</b></summary>

**Step 1: Generate Production Deploy Key**

1. **Go to Convex Dashboard:** https://dashboard.convex.dev
2. **Select your project**
3. **Left sidebar:** Click **"Settings"** → **"Deploy Keys"**
4. **Click:** "Generate a production deploy key"
5. **Copy the entire key** (format: `prod:xxx|yyy...`)
6. **Save it in `.env.local`** on your own machine as `CONVEX_PROD_DEPLOY_KEY=prod:xxx|yyy...`, then run `chmod 600 .env.local` so only your account can read it

**Important:** This key lets whoever holds it push code to your production backend. Keep it only on your machine: **never add it to Vercel or Doppler**, where the running app can read it, and never save it as `CONVEX_DEPLOY_KEY` in `.env.local` (the Convex CLI reads that name, so `npx convex dev` would push to production). The key is shown only once; if you lose it, generate a new one and revoke the old one.

**Step 2: Deploy Convex Functions to Production (from your machine)**

```bash
node scripts/deploy.mjs convex-deploy-functions
```

This reads `CONVEX_PROD_DEPLOY_KEY`, deploys your functions, and prints the production URLs:
- `prodUrl` (ends with `.convex.cloud`): set it as `NEXT_PUBLIC_CONVEX_URL` in Vercel below
- `prodSiteUrl` (ends with `.convex.site`): needed for webhooks in Part 4

Run it again whenever a change touches `convex/`. Vercel only builds the Next.js app.

</details>

<details>
<summary><b>Part 3: Configure Vercel for production</b></summary>

**Step 1: Create Vercel Project**

1. **Go to:** https://vercel.com
2. **Click:** "Add New Project"
3. **Import your GitHub repository:** `harperaa/secure-vibe-coding-OS`
4. **Click:** "Import"

**Step 2: Configure Build Settings**

**In Vercel project configuration (before first deploy):**

1. **Build Command** - Leave the one from `vercel.json` (no `convex deploy`; Vercel never needs a Convex deploy key):
   ```bash
   node scripts/vercel-prebuild.mjs && npm run build
   ```

2. **Install Command** - Leave as default:
   ```bash
   npm install
   ```

3. **Output Directory** - Leave as default:
   ```
   .next
   ```

4. **Root Directory** - Leave as default (blank)

**Step 3: Add Production Environment Variables**

**In Vercel → Settings → Environment Variables:**

**For each variable below, select "Production" environment:**

```bash
# Convex production URL (prodUrl from Part 2, Step 2)
NEXT_PUBLIC_CONVEX_URL=https://your-prod-deployment.convex.cloud

# Clerk Production Keys (from Part 1, Step 2)
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_live_...
CLERK_SECRET_KEY=sk_live_...
NEXT_PUBLIC_CLERK_FRONTEND_API_URL=https://your-prod.clerk.accounts.dev

# Site Branding
NEXT_PUBLIC_SITE_NAME=Secure Vibe Coding OS

# CSRF Protection (use SAME values from your .env.local)
CSRF_SECRET=<copy-from-your-dev-env>
SESSION_SECRET=<copy-from-your-dev-env>

# Clerk Redirects (same as dev)
NEXT_PUBLIC_CLERK_SIGN_IN_FORCE_REDIRECT_URL=/dashboard
NEXT_PUBLIC_CLERK_SIGN_UP_FORCE_REDIRECT_URL=/dashboard
NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL=/dashboard
NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL=/dashboard
```

**Important:**
- Do NOT add `CONVEX_DEPLOY_KEY` (or `CONVEX_DEPLOYMENT`): the deploy key stays on your machine, and Vercel does not deploy Convex

**Step 4: Deploy to Production**

1. **Click:** "Deploy" button
2. **Watch the deployment logs:** Vercel builds your Next.js app and deploys it (Convex functions were already deployed from your machine in Part 2)

3. **After successful deploy:**
   - Note your production URL: `https://your-app.vercel.app`
   - Visit the URL to verify it's working

</details>

<details>
<summary><b>Part 4: Configure production webhooks</b></summary>

**Step 1: Set Up Clerk Production Webhook**

1. **Clerk Dashboard** → Ensure in **Production** mode (top toggle)
2. **Left sidebar:** Click **"Webhooks"**
3. **Click:** "Add Endpoint"
4. **Endpoint URL** - Enter your Convex production URL + endpoint:
   ```
   https://your-prod-deployment.convex.site/clerk-users-webhook
   ```
5. **Subscribe to events** - Check these:
   - ✅ `user.created`
   - ✅ `user.updated`
   - ✅ `user.deleted`
   - ✅ `paymentAttempt.updated`
6. **Click:** "Create"
7. **Copy the signing secret** (starts with `whsec_...`)

**Step 2: Add Webhook Secret to Convex Production**

1. **Convex Dashboard** → Select your **production deployment** (prod:...)
2. **Left sidebar:** Click **"Settings"** → **"Environment Variables"**
3. **Add these variables:**
   ```bash
   CLERK_WEBHOOK_SECRET=whsec_your_production_secret
   NEXT_PUBLIC_CLERK_FRONTEND_API_URL=https://your-prod.clerk.accounts.dev
   ADMIN_EMAIL=your-admin-email@example.com
   ```
4. **Click:** "Save"

**Step 3: Verify Webhook Connection**

1. Create a test user in your production app
2. Check Convex Dashboard → Production → Data → `users` table
3. User should appear (confirms webhook working)

</details>

<details>
<summary><b>Part 5: Test production (before going live)</b></summary>

**Phase 1: Test Mode Testing**

1. **Verify Stripe is in Test Mode:**
   - Clerk Dashboard (Production) → Billing → Settings
   - Should show "Test Mode" toggle enabled

2. **Visit your production URL:** `https://your-app.vercel.app`

3. **Test user signup/login:**
   - Create account
   - Sign in
   - Verify user appears in Convex production database

4. **Test subscription with Stripe test card:**
   - Go to payment-gated page
   - Click subscribe
   - Use test card: `4242 4242 4242 4242`
   - Any future date, any CVC
   - Complete "payment"

5. **Verify subscription access:**
   - Should redirect to payment-gated content
   - Check Convex → `paymentAttempts` table
   - Subscription should be recorded

6. **Test subscription cancellation:**
   - User profile → Manage subscription
   - Cancel subscription
   - Verify access revoked

**Phase 2: Go Live with Real Payments**

**When everything works in test mode:**

1. **Clerk Dashboard** (Production) → **Billing** → **Settings**
2. **Toggle:** Switch from **Test Mode** to **Live Mode**
3. **Confirm** the switch (Clerk will warn you about real payments)
4. **Test with real card:**
   - Subscribe yourself with a real credit card
   - Verify charge appears in your Stripe dashboard
   - Verify subscription works
   - Cancel subscription (to avoid recurring charges)

5. **You're now live!** 🚀
   - Real users can sign up
   - Real payments are processed
   - Stripe takes their fees (~2.9% + 30¢)

</details>

<details>
<summary><b>Part 6: Ongoing production management</b></summary>

**Monitoring:**
- Clerk Dashboard (Production) → View real users
- Convex Dashboard (Production) → Monitor database
- Stripe Dashboard → Track payments and revenue
- Vercel Dashboard → Monitor deployments and performance

**Updates:**
- Make changes locally (uses dev instances)
- Test thoroughly in development
- Push to GitHub
- Vercel auto-deploys to production
- Both dev and prod run simultaneously

**Key Points:**
- ✅ Production is separate from development
- ✅ Making production doesn't delete development
- ✅ You can develop locally while users use production
- ✅ Each environment is completely isolated

</details>

<details>
<summary><b>Development workflow with both instances</b></summary>

**Typical developer workflow:**

**Morning - Start developing:**
```bash
npm run dev          # Terminal 1 - Next.js dev server
npx convex dev       # Terminal 2 - Convex dev connection
```
→ Uses dev instances, test users, test payments

**Meanwhile:**
- Production app running on Vercel
- Real users using production instances
- Completely isolated from your dev work

**Deploy changes:**
```bash
git add .
git commit -m "New feature"
git push origin main
```
→ Vercel auto-deploys to production
→ Production uses prod instances
→ Dev instances unchanged

**Key Points:**
- ✅ Dev and prod instances never interfere
- ✅ Dev instances exist permanently (not removed when creating prod)
- ✅ Same codebase, different environment variables select which instance
- ✅ You can develop locally while prod serves real users
- ✅ Each instance has separate users, databases, and payment data

</details>

<details>
<summary><b>Environment variables summary (dev vs prod)</b></summary>

**Variables that CHANGE between dev and prod:**
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` (pk_test_ → pk_live_)
- `CLERK_SECRET_KEY` (sk_test_ → sk_live_)
- `CONVEX_DEPLOYMENT` (dev:... → prod:...)
- `NEXT_PUBLIC_CONVEX_URL` (.convex.cloud → .convex.site)

**Variables that STAY THE SAME:**
- `NEXT_PUBLIC_SITE_NAME`
- `CSRF_SECRET`
- `SESSION_SECRET`
- `SECURITY_LOG_KEY` (also mirrored into the production Convex env by `convex-prod-env`)
- All `NEXT_PUBLIC_CLERK_SIGN_*` redirect URLs

</details>

> **📘 For advanced deployment topics including:**
> - 3-environment setup (dev → preview → production)
> - Staging/QA workflows with test branches
> - Database snapshots and rollback strategies
> - Data cloning for testing
> - Emergency hotfix procedures
>
> **See the complete guide: [DEPLOYMENT.md](./DEPLOYMENT.md)**

---

## Why More Secure Starter DIY?

**THE EASIEST TO SET UP. EASIEST IN TERMS OF CODE.**

- ✅ **Clerk + Convex + Clerk Billing** make it incredibly simple
- ✅ **No complex payment integrations** - Clerk handles everything
- ✅ **Real-time user sync** - Webhooks work out of the box
- ✅ **Beautiful UI** - Tailark.com inspired landing page blocks
- ✅ **Production ready** - Authentication, payments, and database included
- ✅ **Type safe** - Full TypeScript support throughout
- ✅ **Security** - Full security support throughout

## Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

This project is licensed under the MIT License.

---

**Stop rebuilding the same foundation over and over.** More Secure Starter DIY eliminates weeks of integration work by providing a complete, production-ready SaaS template with authentication, payments, and real-time data working seamlessly out of the box.

Built with ❤️ using Next.js 16, Convex, Clerk, and modern web technologies.
