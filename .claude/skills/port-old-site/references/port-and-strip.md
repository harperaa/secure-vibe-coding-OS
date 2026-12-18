# Port-and-strip — the decision rule

Every route in the old site's inventory (Phase 0.3) gets exactly one decision. Record it in the plan's route classification table.

## The rule

```
Is the route pure CTF scaffolding with no legitimate page?
(flag pages, hint pages, hall of fame, /.git, /.mcp.json, raw internal files,
 debug dumps that exist only to be found)
 ├─ YES → UNPORTED. Exploited-only scorecard row. The new site returns 404.
 └─ NO  → Does the page host a leak or vulnerability?
          ├─ NO  → PORT at the old path and look.
          └─ YES → PORT-AND-STRIP.
Unsure? → PORT-AND-STRIP. Never drop a legitimate page just because it leaked.
```

The failure this prevents: excluding a real page (an order history, an admin document view, a support page) because it was where a flag leaked. That breaks parity, removes a feature users expect and hides the fact that the new site *defends* that page. Port it and prove the defense.

## PORT-AND-STRIP checklist (per route)

- [ ] Served at the **old path** (same URL, same query-string shape where it matters).
- [ ] Same **look**: layout, headings, table columns, empty states — parity-checked like any other page.
- [ ] The **sensitive or vulnerable part removed**: the leaked field, the raw file contents, the internal note, the unfiltered query.
- [ ] A **placeholder** in its place: "Contact support for details." Same position and roughly the same footprint so parity holds (list it as a masked region if it differs visually).
- [ ] **Auth enforced server-side**: Clerk session in the server component / route handler, plus identity and per-row checks in the Convex function. Hiding a link in the UI is not a control.
- [ ] Input validation, rate limiting and CSRF as the `security/` skills require for its surface.
- [ ] An **attack-suite test** for the challenge it hosted: EXPLOITED on old, BLOCKED on new (usually 401/403/404, or the placeholder with no leaked value).
- [ ] A **scorecard row** citing the control file.
- [ ] If the new behavior is *stricter* than the old (e.g. now admin-only), a **DEVIATIONS.md** row.

## UNPORTED checklist

- [ ] New site returns **404** at that path (default Next.js behavior; verify, don't assume — also check `public/` didn't pick up the file).
- [ ] Attack-suite test: EXPLOITED on old, 404 on new.
- [ ] Scorecard row marked "exploited-only (CTF scaffolding, not ported)".
- [ ] Nothing from it copied into the new repo — not the file, not the flag, not the hint text.

## Examples (generic)

| Old route | Why it existed | Decision | New behavior |
|---|---|---|---|
| `/orders/:id` | Real order page; IDOR leaked other users' orders | PORT-AND-STRIP | Same page; owner-only via Convex identity check; 404 for others |
| `/admin/documents/:name` | Real admin docs; path traversal read internal files | PORT-AND-STRIP | Same page; admin gate server-side; allow-listed document IDs only |
| `/admin/logs` | Monitoring page readable by anyone | PORT-AND-STRIP | Same path, admin-only SIEM view (security-positive deviation) |
| `/profile` | Showed a secret field in the HTML | PORT-AND-STRIP | Same page; field removed; "Contact support for details." |
| `/hints`, `/flags`, `/hall-of-fame` | CTF scaffolding | UNPORTED | 404 |
| `/.git/*`, `/.mcp.json`, `/backup.sql` | Exposed raw files | UNPORTED | 404 |
