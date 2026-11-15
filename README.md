**English** · [繁體中文](README.zh-TW.md)

# mousecal

A static web page that measures how many degrees your mouse sensor is rotated and shows you how to correct
it. It is for people who swipe the mouse "horizontally" and see the pointer drift up or down by a few
degrees.

The page measures the angle in the browser (pointer lock, raw movement where available), then offers two
fixes:

- **Windows:** a downloaded launcher (`mousecal-setup-<angle>.cmd`, built in the browser) that installs
  [Raw Accel](https://github.com/RawAccelOfficial/rawaccel) and sets its "Degrees of rotation". Usually no
  reboot is needed. (The old "paste a command into Win+R" way is still there, collapsed under Advanced.)
- **Mac / no install:** a diagram that shows how many degrees, and in which direction, to rotate the mouse
  body.

Then you measure again; within 1 deg (Windows path) or 2 deg (physical path) it says it is fixed. The page
is Traditional Chinese (Taiwan) by default with an English toggle.

Raw Accel is **not redistributed** here. `setup.ps1` downloads it from its official GitHub release and
verifies the SHA256 before using it.

## At a glance

| | |
| --- | --- |
| Problem | A "horizontal" swipe drifts up or down by a few degrees. |
| What I built | A static page that measures that angle in the browser and offers two fixes: a Windows launcher that sets Raw Accel's rotation, or a diagram for rotating the mouse body. |
| Result | The analysis recovers synthetic +5 / -3 / 0 degree swipes within 0.3 degrees (with noise, 60 / 144 Hz event rates). A fix counts as done within 1 deg (Windows) or 2 deg (physical). |
| Stack | Plain HTML, CSS and ES modules; Node's built-in test runner; PowerShell 5.1 and 7; Cloudflare Workers static assets. |
| Status | Active. |

## How it works

```
   horizontal swipe
          |
          v
   +--------------+   pointer lock, raw movement where available
   |   browser    |------------------------------+
   +--------------+                              |
                                        theta = atan2(-dy, dx)
                                                 |
                 +-------------------------------+
                 |                               |
                 v                               v
    Windows: Raw Accel                 Mac / no install:
    "Degrees of rotation"              rotate the mouse body
                 |                               |
                 +--------------+----------------+
                                v
                measure again: 1 deg (Windows) / 2 deg (physical)
```

`theta = atan2(-dy, dx)` in degrees, folded to (-90, 90]; screen y points down. Positive theta means a
"horizontal" right swipe drifts **up** (counter-clockwise).

Raw Accel's "Degrees of rotation" is clockwise-positive on screen, so the value to set is `+theta`.
`setup.ps1` adds the measured angle to the rotation the driver already applies, because the browser measures
the already-corrected motion.

Physically, `+theta` means the sensor's x axis sits theta clockwise from the hand's true horizontal: rotate
the mouse body counter-clockwise by theta seen from above (clockwise when theta is negative). Rotating only
the mousepad does nothing.

## The engineering story

**Symptom.** A "horizontal" swipe moves the pointer up or down by a few degrees. The page measures the
angle; the fix removes it.

**Measurement.** The page takes pointer lock and uses raw movement where the browser provides it.
`analysis.js` holds the pure functions: stroke segmentation, statistics, `trimTail` / `analyzeTimed` (timed
recordings), `verdict`, `isShaky`, the CSV export helpers and `rawAccelSettings`. The tests recover
synthetic +5 / -3 / 0 degree swipes within 0.3 degrees, with noise, at 60 / 144 Hz event rates.

**Repeatability.** Consecutive swipes are not independent: the hand drifts slowly, so the old error
`1.2533 * std / sqrt(n)` was 2 to 3 times too small. The error is now the larger of that value and a time-block
estimate (median of each 2 s block, `blockSe`). The hand also sits a little differently each time the user
takes hold of the mouse again. So the page measures in rounds of 10 s and averages them (`combineRuns`,
`sessionResult`). The combined error is `sqrt(max(between^2, within^2) / k)`, so three rounds that agree by
luck do not show a tiny error. The page stops when the error is 0.5 deg or less after at least 3 rounds, or
after 8 rounds. The user can also stop from round 3. Monte Carlo tests (drifting hand, grip offset per round)
check that the shown error matches the real scatter.

**Cause.** The sensor's x axis sits a few degrees off the hand's true horizontal. Windows adds a second
error source: "Enhance pointer precision" is mouse acceleration, and games that read the cursor instead of
raw input would still get it, which spoils the measurement.

**Fix.** Two paths: rotate in software (Raw Accel, Windows) or rotate the mouse body (any OS). A real
Windows install also turns "Enhance pointer precision" off and saves the three original values.

**Why a downloaded launcher.** The first version told people to paste a PowerShell one-liner (`irm` +
`[scriptblock]::Create`) into the Win+R dialog. That is exactly the "ClickFix" pattern real malware uses, so
Microsoft Defender has detections for it (`Behavior:Win32/ClickFix`, `SuspClickFix`, "Suspicious command in
RunMRU") and content blockers such as uBlock Origin block pages that do it. The main flow is now an ordinary
file the user downloads and opens, which can be read in Notepad. It is not code signed (owner decision), so
Windows SmartScreen shows "Windows protected your PC": the page tells the user to press "More info" then
"Run anyway".

**What stays open.** Easy Anti-Cheat games ignore Raw Accel while running
([#304](https://github.com/RawAccelOfficial/rawaccel/issues/304),
[#306](https://github.com/RawAccelOfficial/rawaccel/issues/306),
[#318](https://github.com/RawAccelOfficial/rawaccel/issues/318)); those players should use the physical path.
Windows Defender sometimes flags the Raw Accel zip
([#290](https://github.com/RawAccelOfficial/rawaccel/issues/290)); the script only proceeds when the official
SHA256 matches. With plain pointer lock (no raw input) the result may include OS mouse acceleration, and the
page says so. Rotation corrects the average angle; if right and left strokes differ a lot (wrist arc) the
page warns.

## Build / run

No build step for the page: serve the directory over http(s), not `file://` (`<script type="module">`).

```
node --test test/*.mjs
node tools/build-setup.mjs
```

`node tools/build-setup.mjs` regenerates `setup.ps1`, `settings-template.js` and `setup-hash.js` from
`tools/setup.src.ps1`, `tools/settings.template.json` and `tools/zip-files.txt`. `MOUSECAL_BUILD_OUT=<dir>`
writes them elsewhere (the tests use that). `setup.ps1` is generated as pure ASCII: Chinese text becomes
`\uXXXX` escapes that the script decodes at run time.

Always deploy `setup.ps1` and `setup-hash.js` together: the launcher refuses a `setup.ps1` whose SHA256
differs from `SETUP_SHA256` (`.gitattributes` marks `setup.ps1` as `-text` so git never changes its line
endings; the hash is of the exact bytes). `node --test test/*.mjs` fails when the committed generated files
are stale.

Deploy to Cloudflare Workers static assets: the directory containing `index.html` is the assets directory.
Minimal `wrangler.jsonc`:

```jsonc
{
  "name": "mousecal",
  "compatibility_date": "2026-10-01",
  "assets": { "directory": "." }
}
```

`.assetsignore` keeps `test/`, `tools/`, `README.md` etc. out of the upload; `_headers` serves `setup.ps1`
as `text/plain; charset=utf-8`.

**Forking:** change `SITE_BASE` in `commands.js` and `$SiteBase` near the top of `tools/setup.src.ps1`, then
run `node tools/build-setup.mjs`. `node --test test/site.test.mjs` checks that both constants agree and the
advanced PowerShell command fits the Win+R dialog (< 259 characters).

## Install on Windows

The main button builds the text of `mousecal-setup-<angle>.cmd` in the browser (`launcherCmd` in
`commands.js`, Blob + `<a download>`); the uninstall button builds `mousecal-uninstall.cmd` and honours the
"restore pointer precision" checkbox. The file is pure ASCII with CRLF line endings.

The launcher tells whether it is elevated with `fltmc.exe` (full path), relaunches itself once with
`-Verb RunAs` and the argument `mousecal-elevated` if it is not, creates a fresh
`%ProgramData%\mousecal-dl-<guid>` with an administrators-only ACL, downloads `<SITE_BASE>/setup.ps1` with
`System.Net.WebClient`, compares its SHA256 with `SETUP_SHA256` from `setup-hash.js`, and runs the file only
if the hash matches. A mismatch prints a bilingual message, runs nothing and deletes the folder.

`setup.ps1` verifies the pinned Raw Accel v1.7.1 zip and each of its 24 files, writes `settings.json`,
installs the driver, restarts the mouse devices and registers the task `RawAccel Apply Settings`. It turns
"Enhance pointer precision" off and saves the original values for uninstall, and a failure after the files
are copied is rolled back. Each run stages in its own `.staging\<guid>` folder under `Global\mousecal-setup`.

Full flow, parameters, exit codes, ACLs and the upstream installer: [docs/installer.md](docs/installer.md).

## One-click link

A real install registers the `mousecal://` URL protocol (`HKLM\SOFTWARE\Classes\mousecal`; files
`handler.vbs`, `handler.ps1` and a copy of `setup.ps1` in `<ProgramFilesDir>\RawAccel\mousecal\`, writable
by administrators only). Later re-measure and apply (`mousecal://apply?m=<deg>`), or uninstall
(`mousecal://uninstall`; `?epp=1` also restores "Enhance pointer precision"), are one click. Every action
asks for confirmation, then UAC.

The handler uses **VBScript** (`wscript.exe` + `handler.vbs`). Microsoft has deprecated VBScript and may
ship Windows builds without it; if the one-click buttons stop working, use the copy-command method on the
website, which needs neither the handler nor VBScript.

The handler logs values only (no personal data) to `%LOCALAPPDATA%\mousecal\handler.log`, per user; delete
it by hand if you want.

Accepted link shapes, what is installed and the exact limits: [docs/one-click-link.md](docs/one-click-link.md).

## Security

- The launcher runs the `setup.ps1` served by the site, so the site is the trust root, as with any
  installer. Mitigations: HTTPS on the owner's domain, the script is open source on GitHub, the launcher
  checks the download against `SETUP_SHA256` (a half-deployed site or a swapped file is refused), everything
  `setup.ps1` downloads is pinned by SHA256 (the zip and each file inside it) or must carry a Microsoft
  signature, and you can read both files first or run `setup.ps1` with `-DryRun`. The launcher is not code
  signed.
- Nothing is executed from a user-writable location while elevated: the zip is hashed in memory and staged
  in an administrators-only folder; the validator script and DLLs it loads live there or under Program
  Files.
- Known limit (accepted): `Global\mousecal-setup` is a plain named mutex, so another local process can
  create it first and make real runs report "another mousecal setup is running" (denial of service only; it
  cannot make setup do anything). Reboot or end that process to clear it.
- `-DryRun` is exempt: it never elevates, changes nothing, and stages in `%TEMP%`. Real runs never execute
  or load anything from `%TEMP%`.

Full list, including the ownership marker and the protocol: [docs/security.md](docs/security.md).

## Repo layout

| File | Purpose |
| --- | --- |
| `index.html`, `style.css` | The page. Self-contained; only Google Fonts are loaded externally. |
| `app.js` | Pointer-lock measurement, live trail, result, re-measure, copy buttons. |
| `analysis.js` | Pure functions (ES module, no DOM): stroke segmentation, statistics (`blockSe`), `trimTail` / `analyzeTimed` (timed recordings), `combineRuns` / `sessionResult` (multi-round sessions), `verdict`, `isShaky`, CSV export helpers, `rawAccelSettings`. |
| `store.js` | Pure helpers for the per-browser convenience record (`localStorage`: language, last result, path, pending flag). It is never used to compute a rotation. |
| `commands.js` | The **one** place the page knows its own address (`SITE_BASE`), the `.cmd` launcher text (`launcherCmd`) and the advanced PowerShell commands. |
| `i18n.js` | All strings (zh-TW and English). |
| `settings-template.js` | Generated: Raw Accel default settings, used by the "Advanced" section. |
| `setup-hash.js` | Generated: `export const SETUP_SHA256 = '...'`, the SHA256 of the `setup.ps1` deployed with the page. |
| `setup.ps1` | Generated, ASCII-only installer / uninstaller (see [docs/installer.md](docs/installer.md)). |
| `_headers`, `.assetsignore` | Cloudflare static-assets config. |
| `tools/setup.src.ps1` | **Source of truth** for `setup.ps1`. |
| `tools/settings.template.json` | Raw Accel default `settings.json` (single source for the template). |
| `tools/zip-files.txt` | SHA256 of every file in `RawAccel_v1.7.1.zip` (embedded into `setup.ps1`). |
| `tools/build-setup.mjs` | Builds `setup.ps1`, `settings-template.js` and `setup-hash.js` from the files above (`MOUSECAL_BUILD_OUT=<dir>` writes them elsewhere; the tests use that). |
| `test/` | `analysis.test.mjs`, `store.test.mjs`, `site.test.mjs`, `launcher.test.mjs` (node, no dependencies) and `setup.test.ps1`. |

## Tests

```
node --test test/*.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File test\setup.test.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File setup.ps1 -DryRun -NoPause -Measured 2.3
```

Use the glob `node --test test/*.mjs` (a bare `node --test` or `test/` also picks up `setup.test.ps1`, which
is not a node test). `launcher.test.mjs` only looks at the generated launcher text (CRLF, ASCII, no
`irm`/`iex`, hash, arguments, uninstall variant) and runs the build into a temp folder; no launcher is ever
run by a test.

`analysis.test.mjs` recovers synthetic +5 / -3 / 0 degree swipes (with noise, 60 / 144 Hz event rates)
within 0.3 degrees. Set `MOUSECAL_SAMPLE_CSV` to a capture CSV to also check real data. `setup.test.ps1` is
offline and never installs anything (the system-changing functions are not called). Its `mousecal://` tests
redirect the registry key to a throw-away `HKCU:\Software\mousecal-test-<random>` key (removed at the end),
stub the folder lock (`icacls`), `Start-Process` and every dialog, and run `handler.vbs` under `cscript` with
the final `Run` swapped for a print; the real `HKLM:\SOFTWARE\Classes\mousecal` is never written.

## Limits and open items

- With plain pointer lock (no raw input) the result may include OS mouse acceleration; the page says so and
  tells Windows users to switch off "Enhance pointer precision".
- Some Easy Anti-Cheat games ignore Raw Accel while running (see Raw Accel issues
  [#304](https://github.com/RawAccelOfficial/rawaccel/issues/304),
  [#306](https://github.com/RawAccelOfficial/rawaccel/issues/306),
  [#318](https://github.com/RawAccelOfficial/rawaccel/issues/318)). Those players should use the physical
  path.
- Windows Defender sometimes flags the Raw Accel zip
  ([#290](https://github.com/RawAccelOfficial/rawaccel/issues/290)); the script only proceeds when the
  official SHA256 matches.
- Rotation corrects the average angle. If right and left strokes differ a lot (wrist arc) the page warns.

## License

MIT licensed, see `LICENSE`. By [Hydr0neFN](https://github.com/Hydr0neFN).
