**English** · [繁體中文](README.zh-TW.md)

# mousecal

You swipe the mouse straight sideways and the pointer creeps uphill. This static web page measures by how many degrees, then helps you correct it: in software on Windows, or by turning the mouse in your hand on anything else.

The page speaks Traditional Chinese by default, with an English toggle. The address it is deployed at is `SITE_BASE` in `commands.js`.

![The result panel: +4.2 degrees plus or minus 0.4, with a protractor and the sentence "When you swipe right, your pointer drifts UP by 4.2 deg"](docs/img/result.png)

*The page with an invented demo result, not a real measurement.*

## Measuring

Click the box and sweep left and right the way you normally aim. Each round lasts 10 seconds; take hold of the mouse again between rounds. After at least 3 rounds the page stops once the error is 0.5 deg or less, and gives up trying at 8 rounds.

`theta = atan2(-dy, dx)`, folded to (-90, 90] with screen y pointing down. Positive means a right swipe drifts **up**.

## Fixing

- **Windows:** download `mousecal-setup-<angle>.cmd`. It installs [Raw Accel](https://github.com/RawAccelOfficial/rawaccel) and sets its "Degrees of rotation" to your angle (Raw Accel counts clockwise on screen as positive, so the value is `+theta`). It usually needs no reboot, and it adds to any rotation the driver already applies, because the browser measures motion that is already corrected.
- **Mac, or no install:** turn the mouse body by theta, counter-clockwise seen from above if theta is positive. Rotating only the mousepad does nothing.

Then measure again. Within 1 deg (software) or 2 deg (turning the mouse) the page calls it fixed.

Raw Accel is not redistributed here. `setup.ps1` downloads the pinned v1.7.1 zip from its official GitHub release and checks the SHA256 of the zip and of each of its 24 files.

## What the downloaded file does

```mermaid
flowchart TD
  A["mousecal-setup-4.2.cmd<br>built in your browser"] --> B["asks for admin rights (UAC)"]
  B --> C["makes a new admins-only folder"]
  C --> D["downloads setup.ps1 from the site"]
  D --> E{"SHA256 matches<br>the one in the file?"}
  E -- no --> F["runs nothing, deletes the folder"]
  E -- yes --> G["setup.ps1 installs Raw Accel,<br>writes the rotation"]
```

It also turns Windows "Enhance pointer precision" off (that is mouse acceleration, and it spoils the measurement) and saves your old values for uninstall. A failure after the files are copied is rolled back. It registers a `mousecal://` link so that the next re-measure and apply, or uninstall, is one click with a confirmation.

**Trust.** The site is the trust root, as with any installer: the launcher is not code signed and runs what the site serves, after the hash check. Both files are plain text. Read them, or run `setup.ps1 -DryRun`, which downloads and verifies everything and changes nothing. Details: [security](docs/security.md) · [installer](docs/installer.md) · [one-click link](docs/one-click-link.md).

### Why a download and not a one-liner

The first version had people paste a PowerShell one-liner into Win+R. That is exactly what "ClickFix" malware asks its victims to do: Microsoft Defender has detections for it and uBlock Origin blocked the page. The one-liner is still there, collapsed under Advanced.

## The error bar that lied

The first error estimate treated every swipe as independent. They are not, because the hand drifts slowly, and the shown error was 2 to 3 times too small. It now takes the larger of the old value and an estimate from 2-second blocks. The hand also sits a little differently each time you grab the mouse, which is why it measures in several rounds and does not let three lucky rounds that agree claim a tiny error. Monte Carlo tests with a drifting hand check that the shown error matches the real scatter.

## Limits

- There are open Raw Accel reports of it doing nothing in Fortnite, Apex Legends and Rust ([#304](https://github.com/RawAccelOfficial/rawaccel/issues/304), [#306](https://github.com/RawAccelOfficial/rawaccel/issues/306), [#318](https://github.com/RawAccelOfficial/rawaccel/issues/318)). Turn the mouse instead.
- Windows Defender has flagged the v1.7.1 zip ([#290](https://github.com/RawAccelOfficial/rawaccel/issues/290)). The script only continues when the official SHA256 matches.
- Without raw input in pointer lock, the result can include the OS's mouse acceleration. The page says so.
- Rotation corrects the average angle. If left and right strokes differ a lot (a wrist arc), the page warns you.
- The one-click link relies on VBScript, which Microsoft has deprecated. If the buttons stop working, use the download or the command.

## Working on it

No build step for the page: serve the folder over http (ES modules do not load from `file://`).

```bash
node --test test/*.mjs         # page logic and launcher text; no launcher is ever run
node tools/build-setup.mjs     # regenerates setup.ps1, settings-template.js, setup-hash.js
powershell -NoProfile -ExecutionPolicy Bypass -File test\setup.test.ps1   # Windows
```

`tools/setup.src.ps1` is the source of `setup.ps1`; do not edit the generated files. The site runs on Cloudflare Pages (project `mousecal`). To deploy, copy `index.html`, `style.css`, the web modules (`*.js`), `setup.ps1`, `_headers` and `fonts/` into `dist/`, then run `npx wrangler pages deploy dist --project-name mousecal`. `_headers` serves `setup.ps1` as plain text.

**Forking:** change `SITE_BASE` in `commands.js` and `$SiteBase` near the top of `tools/setup.src.ps1`, then rebuild. `test/site.test.mjs` checks that the two agree and that the Win+R command stays under 259 characters.

Apache-2.0 licensed, see [LICENSE](LICENSE). By [Hydr0neFN](https://github.com/Hydr0neFN). Versions before this change stay available under MIT.
