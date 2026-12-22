# ATF Enterprise Regression Runner & ENDUROCADD NX Integration Spec (Phases 5–8)

## 0. Verification status (docs vs app)

| Claim | In repo | Proven on real NX / Windows worker |
|---|---|---|
| `AssertionPack`, disposable fixtures, failure categories, JUnit/Markdown, Mock NX red/green unit test | Yes | Unit tests only |
| `.scr` generator + completion nonce; HTTP JSON-RPC client | Yes | Needs IntelliCAD trial |
| Windows UIA Spy + object repo | Yes (Tests tab) | Needs NX ribbon/MFC trial |
| Windows UIA **replay** + unexpected-modal poll | Yes in **Flows** desktop runner | **Not** in `scripts/atf-run.ts` (flow cases skipped). Worker trial required |
| Live Windows action recorder | **Partial** — Flows **Record UIA** polls focused control; compiles draft flow + object aliases. Not a Win32 hook | Needs NX ribbon trial |
| Spy → checkpoint | **Yes** — Spy **Assert** writes a draft `windows_uia_checkpoint` flow | Needs NX trial |
| Data-driven tables / subflows | **Yes** — flow CSV on the desktop graph; `--flow --row` is an **NX command sweep** (NX nodes only, labeled in the report); `subflow` runs in the desktop runner | Needs NX matrix trial |
| Framing assertions (count, section, length, supports, save/reopen, cut list) | **Yes** — failure names the member and value | Needs NX trial |
| Viewport pick from model properties | **Yes** — projection-only is labeled. A click then calls `nx.getSelection` and compares that fresh set to the expected member | Needs NX trial |

Do not treat this spec as a certificate that TestComplete NX cases have been ported.

### Importing the supplied NX macros

In **Tests → Cases**, create an ENDUROCADD NX case and select **Import bounded NX .scr macro**. Review the displayed source, choose a target and enter a `.dwg` path relative to the open library's `testing/fixtures` directory. Saving imports only; it does not run the script. The importer accepts only the command and prompt sequences represented by the supplied three macros. Other commands, blank prompt lines, malformed sequences, and non-terminal `_STOPSCRIPT` are rejected. The original source is stored in the case and revalidated before desktop or CLI execution. ATF omits a terminal `_STOPSCRIPT` from the generated batch so its completion commands can run after the imported commands.

Run the case only after reviewing the commands and configuring the NX target, fixture, and at least one assertion or golden checkpoint. Manifest-only execution is an error, not a pass. An imported `EXPORTBOM` also requires a workspace-relative CSV or JSON `nxSpec.bomOutputFile` and a golden checkpoint comparing that exact file; a missing output is an infrastructure error. The case editor does not yet configure these comparisons; they must currently be authored in the case JSON. XML BOM comparison is not supported. This path requires the existing host-side `NX_QUERY_MODEL` and `NX_WRITE_MANIFEST` commands; stock IntelliCAD/NX support for these commands has not been verified. This is not a TestComplete project, keyword, COM, JavaScript-suite, or XML BOM importer. Real NX execution remains **not trialled**.

## 1. Design Principles

1. **General-purpose core, deep NX integration:** Test targets, cases, suites, disposable fixtures, failure taxonomy, run provenance, and reporting live in generic modules (`packages/domain/src/testing/`). CAD-specific entity queries, `.scr` generation, and viewport coordinate transforms live in dedicated NX adapter modules.
2. **100% deterministic per-push CI:** Per-push regression suites run headlessly via `scripts/atf-run.ts` with zero LLM calls, LM Studio offline, no frontier keys, and no desktop operator. Failed assertions **never** silently fall back to a Vision/LLM retry.
3. **80/15/5 as overall QA effort planning:** ~80% algorithmic scripts/commands, ~15% supervised local-model Computer Use, ~5% supervised frontier-model Computer Use — used for QA planning and telemetry, not for allowing nondeterministic steps in per-push CI.
4. **One set of assertions, multiple ways to drive NX:** A reusable `AssertionPack` (domain assertions + canonicalised golden checkpoints) executes identically whether NX was driven by `.scr` command replay, deterministic Windows UIA replay, real viewport picking, or an interactive HTTP JSON-RPC bridge.

---

## 2. Failure Taxonomy & Provenance

Every `TestCaseResult` classifies failures into an explicit `FailureCategory`:

| Category | Meaning | CI Exit Code |
|---|---|---|
| `product_failure` | Deterministic assertion, domain invariant, or golden diff failed | `1` |
| `fixture_error` | Seed file missing, unreadable, or failed to copy | `2` |
| `licence_unavailable` | Host/CAD licence checkout failed or expired | `2` |
| `timeout` | Command or session exceeded budget; working copy quarantined | `2` |
| `modal_blocked` | Unexpected blocking MFC/host modal dialog captured by watchdog | `2` |
| `infra_failure` | Process launch error, missing completion manifest, or stale nonce | `2` |
| `aborted` | Operator or CI cancelled the run | `2` |

### Run-Specific Completion Signal (Anti-Stale-File Contract)
Fixed sleeps, bare process exit codes, and pre-existing output files are **never** accepted as proof of command completion.
- Every attempt generates a unique `attemptId` (`ATT-...`) and writes/injects `(runId, caseId, attemptId)` into the execution workspace.
- The NX `.scr` export/query step writes a fresh per-attempt manifest (`completion-<attemptId>.json`) containing `{ runId, caseId, attemptId, completedAt, status, outputs }`.
- The runner rejects missing manifests or mismatched nonces as `infra_failure`.

### Disposable Fixtures & Dirty-Session Quarantine
- Seed drawings (`.dwg`) and reference files live read-only under `<library>/testing/fixtures/`.
- Before each attempt, `prepareDisposableWorkspace()` copies seed files into an isolated temp workspace.
- On **pass**, the temp workspace is cleaned up.
- On **failure**, modified drawings and exports are copied to `<library>/testing/runs/<runId>/artifacts/<caseId>/`.
- On **timeout** after possible drawing mutation, the workspace is moved to `<library>/testing/runs/<runId>/quarantined/<caseId>/` and the affected CAD session is terminated before the next test case starts.

---

## 3. Shared `AssertionPack` & Canonicalised Golden Diff

A reusable `AssertionPack` (`packages/domain/src/testing/domainDiff.ts`) supports:
- **Entity count & filter assertions:** e.g. `Opening O-03: expected 2 joists, found 1` (filtering by `level`, `memberType`, `section`, `parentWall`, `connectivity`).
- **Explicit-unit numeric tolerances:** e.g. `cutLengthMm` within `±1.0 mm` or `angleDeg` within `±0.1 deg`.
- **Uniqueness & relationship invariants:** unique member IDs, valid support references, forbidden side effects.
- **Canonicalised Golden Checkpoints (JSON / CSV / XML / schedules):** strips configured volatile fields (`timestamp`, `generatedAt`, `guid`, `machinePath`) and produces explicit `added`, `removed`, and `changed` diffs.

---

## 4. Three Ways to Drive the Same NX Workflow

1. **Command & Model (`nx_scr` / Mode B, plus optional `nx_rpc` / Mode A):**
   - **Mode B (CLI `.scr` Batch):** Generates a deterministic `.scr` script for IntelliCAD/NX against a disposable `.dwg` copy, executes with timeout watchdog, validates the run-specific completion manifest, and runs the shared `AssertionPack`.
   - **Mode A (Local HTTP JSON-RPC Bridge):** Connects to an in-process NX plugin on `127.0.0.1:<port>` for interactive mid-run queries; includes a built-in Mock NX JSON-RPC server (`nxMockServer.ts`) for ATF self-testing in CI without IntelliCAD installed. `npm run self-check` uses that mock for a missing joist, a cut-length drift, and a stale completion nonce. The harness, not ATF’s summary, decides those probes.
2. **Real Desktop UI (`windows_uia_action` + Modal Watchdog):**
   - Zero-install PowerShell + `.NET UIAutomationClient` replay (`invoke`, `set_value`, `select_item`, `send_keys`, `wait_control`) resolving ranked `UiObject` locators (`AutomationId` + accessible control patterns first).
   - **Unexpected Modal Watchdog (`onUnexpectedWindow` parity):** Detects blocking `#32770` / MFC Assert / host Error dialogs owned by the target process, captures title, static text, and screenshot, handles explicitly expected dialogs, or fails with `modal_blocked`.
3. **Real Viewport Picking (`nx_viewport_pick`):**
   - Sets a reproducible view/camera, resolves the **expected target entity independently** from model state (never from the hit-test), projects model coordinates into viewport screen coordinates inside the NX adapter, performs a point click or a two-corner window drag, sends `NX_SET_SNAP` when the node asks for endpoint or midpoint (and fails if the host has no such command), lists ambiguous member ids, and reads the actual selection set back from NX. IntelliCAD is **not trialled**.

---

## 5. Explicit Vision Step & Trace-to-Script Promotion

- Inside a `TestFlow`, an approved `computer_use_charter` node may handle one difficult UI interaction, record its structured trace + screenshot evidence, and hand off to downstream deterministic `AssertionPack` verification.
- Per-push CI (`scripts/atf-run.ts --deterministic-only`, enabled by default) skips/blocks Vision nodes with zero model calls.
- `compileTraceToFlow()` (`packages/domain/src/testing/traceCompiler.ts`) converts an approved Computer Use trace into a **`draft`** deterministic `TestFlow` (ranked `UiObject` locators + assertion placeholders) for human review before promotion.
