# SAP S/4HANA Clean Core Check — GitHub Action

[![GitHub Marketplace](https://img.shields.io/badge/GitHub%20Marketplace-v1.1.0-blue?logo=github)](https://github.com/marketplace/actions/sap-s-4hana-clean-core-check)

[![SAP Clean Core: MARA](https://erppreflight.com/api/badge/clean-core/mara.svg)](https://erppreflight.com/en/sap/clean-core/mara)
[![SAP Clean Core: BAPI_BILLINGDOC_GETDETAIL](https://erppreflight.com/api/badge/clean-core/bapi-billingdoc-getdetail.svg)](https://erppreflight.com/en/sap/clean-core/bapi-billingdoc-getdetail)
[![SAP Clean Core: I_PRODUCTTP_2](https://erppreflight.com/api/badge/clean-core/i-producttp-2.svg)](https://erppreflight.com/en/sap/clean-core/i-producttp-2)

Deterministic, **zero-setup** GitHub Action that scans **ABAP / abapGit** repositories (or CSV/TXT object lists) against the official **SAP Cloudification Repository** and posts a **Clean Core Score & Cloud Successor summary** directly in your GitHub Actions job summary.

**No API key, no SAP system connection, and no sign-up required** for batches up to 50 SAP objects. Powered by [ERP Preflight](https://erppreflight.com/en) deterministic release intelligence.

---

## Quick Start (Zero Configuration)

Add `.github/workflows/sap-clean-core.yml` to any `abapGit` or SAP repository:

```yaml
name: SAP Clean Core Check

on:
  pull_request:
  push:
    branches: [main]

jobs:
  clean-core:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Run SAP S/4HANA Clean Core Check
        uses: enwecklerpro/sap-clean-core-action@v1
        with:
          path: src
          # Optional quality gate: fail PR if Clean Core score drops below 80%
          min-clean-core-score: '80'
```

### Check an explicit CSV / TXT export from SE80 or ATC

```yaml
      - name: Check SE80 / ATC object export
        uses: enwecklerpro/sap-clean-core-action@v1
        with:
          objects-file: exports/sap-objects.csv
          fail-on-unreleased: 'true'
```

---

## What It Reports

1. **Aggregate Clean Core Score (%)** across all extracted standard SAP tables, BAPIs, function modules, classes, and CDS views.
2. **Official SAP Cloudification Repository verdicts** (`RELEASED`, `SUCCESSOR_AVAILABLE`, `CONCEPT_AVAILABLE`, `NOT_RELEASED_NO_SUCCESSOR`) pinned to an immutable Knowledge Snapshot SHA-256.
3. **Exact Cloud Successors & Migration Guides** (for example: `MARA` → [`I_PRODUCT`](https://erppreflight.com/en/sap/clean-core/i-product), `BAPI_BILLINGDOC_GETDETAIL` → [`I_BILLINGDOCUMENT`](https://erppreflight.com/en/sap/clean-core/i-billingdocument), `BSEG` → [`I_OPERATIONALACCTGDOCITEM`](https://erppreflight.com/en/sap/clean-core/i-operationalacctgdocitem)).
4. **Unverifiable Dynamic Calls & Dynamic SQL (`CLEAN_CORE_DYNAMIC_CALL_UNVERIFIABLE`)** — flags dynamic targets that cannot be verified statically (`CALL FUNCTION lv_name`, `CALL FUNCTION |...|` templates, `SELECT ... FROM (lv_tab)`, `JOIN`/`UPDATE`/`MODIFY`/`INSERT`/`DELETE FROM (lv_tab)`, dynamic `CALL METHOD` / `->(lv_meth)( )`, `CREATE OBJECT ... TYPE (lv_cls)`, `SUBMIT`/`PERFORM (lv_name)`) as file-and-line PR warnings (or a hard gate with `fail-on-dynamic: 'true'`).
5. **GitHub Actions PR Annotations** (`::warning` / `::error`) + Markdown Job Summary table.

---

## Inputs & Outputs

### Inputs

| Input | Default | Description |
| --- | --- | --- |
| `path` | `.` | Directory or file to scan for `.abap`, `.asddls`, `.asbdef` references |
| `objects-file` | `""` | Optional TXT/CSV file of SAP object keys (one per line or comma-separated) |
| `min-clean-core-score` | `0` | Minimum Clean Core percentage (`0`–`100`) required to pass (`0` = report only) |
| `fail-on-unreleased` | `false` | Set to `'true'` to fail the job whenever any unreleased SAP object is found |
| `fail-on-dynamic` | `false` | Set to `'true'` to fail the job whenever any unverifiable dynamic call or dynamic SQL table target is found |
| `max-objects` | `50` | Maximum unique SAP objects to evaluate per run (`1`–`50`) |

### Outputs

| Output | Description |
| --- | --- |
| `clean-core-percent` | Aggregate Clean Core percentage (`0`–`100`) |
| `total-checked` | Number of evaluated SAP objects |
| `released-count` | Officially released ABAP Cloud objects (Tier 1) |
| `successor-available-count` | Unreleased objects with an official SAP successor |
| `not-released-count` | Unreleased objects with no published successor |
| `dynamic-calls-count` | Unverifiable dynamic ABAP calls / dynamic SQL table targets flagged for manual review |
| `report-url` | Interactive [Bulk Clean Core Checker](https://erppreflight.com/en/tools/clean-core-lookup#bulk-check) URL |

---

## Live Clean Core SVG Badges for Your `abapGit` README

Embed live, auto-updating SAP Clean Core badges in any GitHub README or Confluence wiki:

```markdown
[![SAP Clean Core: MARA](https://erppreflight.com/api/badge/clean-core/mara.svg)](https://erppreflight.com/en/sap/clean-core/mara)
```

Replace `mara` with any lower-case hyphenated SAP object slug (e.g. `bseg`, `bapi-material-savedata`, `i-journalentryitem`).

---

## Need Full 21-Engine SAP Preflight Analysis?

This free Action checks up to 50 SAP object references against the SAP Cloudification Repository. For full enterprise preflight audits—including **ABAP AST scanning across unlimited files, OPD/BRFplus output determination, Adobe Forms XDP bindings, Fiori 403 root cause, CTS transport dependencies, Migration Cockpit load validation, and SHA-256 PDF/Excel audit reports**—see:

- **[Inspect 7 Live SAP Failure Scenarios & What-If Simulation (No Login Required)](https://erppreflight.com/en/demo)**
- **[Try the Free Bulk Clean Core Checker (Web, up to 50 Objects)](https://erppreflight.com/en/tools/clean-core-lookup#bulk-check)**
- **[Plans & Single-Project Audit Pass (Starter €29/mo · Pro €99/mo · Invoice/PO for Partners)](https://erppreflight.com/en/pricing)**
- **[View a Sample Preflight Audit Report (HTML/PDF)](https://api.erppreflight.com/api/v1/public/tools/sample-report?locale=en)**
- **[Full CI/CD Integration Guide (CLI, GitHub Actions, GitLab CI)](https://erppreflight.com/en/docs/ci-integration)**
- **[SAP S/4HANA Clean Core & Cloud Successor Cheatsheet (66 objects)](https://github.com/enwecklerpro/sap-s4hana-clean-core-cheatsheet)**

---

*Independent open-source tool by [ERP Preflight](https://erppreflight.com/en). Not affiliated with SAP SE. SAP, ABAP, Fiori, and S/4HANA are trademarks of SAP SE.*
