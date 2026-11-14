# Installer and setup.ps1

This file holds the detailed install flow that used to sit in `README.md`. The facts are unchanged; only
the place is different.

## Launcher

The main button builds the text of `mousecal-setup-<angle>.cmd` in the browser (`launcherCmd` in
`commands.js`, Blob + `<a download>`; the uninstall button builds `mousecal-uninstall.cmd` and honours the
"restore pointer precision" checkbox). The file is pure ASCII with CRLF line endings; Chinese messages are
printed through PowerShell from `\uXXXX` escapes so no code page can garble them. It starts with a comment
header (what it is, the measured angle, the source URL, this repository, the expected SHA256) and then:

1. `fltmc.exe` (full path) tells whether it is already elevated. If not, it relaunches itself once with
   `-Verb RunAs` and the argument `mousecal-elevated`; if that argument is present and it is still not
   administrator, or the UAC prompt is declined, it prints a bilingual message and waits for a key (it never
   relaunches twice, never closes silently).
2. From here everything is ONE elevated `powershell.exe -Command` line (cmd has nothing left to re-read). It
   creates a brand-new `%ProgramData%\mousecal-dl-<guid>` with
   `[IO.Directory]::CreateDirectory(path, DirectorySecurity)`: the ACL (protected, owner Administrators, only
   Administrators + SYSTEM with full control) exists from the moment the folder exists, there is no shared
   `%ProgramData%\mousecal` root and no `icacls` step. It refuses a path that already exists or is a link.
3. Downloads `<SITE_BASE>/setup.ps1` there with `System.Net.WebClient` (system proxy, TLS 1.2).
4. SHA256 via `System.Security.Cryptography.SHA256`, compared with `SETUP_SHA256`, the hash baked into the
   launcher from `setup-hash.js`. A mismatch prints a bilingual message
   (「下載的檔案和網站上的版本不一致，已停止。請重新整理網頁再下載一次。」), runs nothing, and the folder is
   deleted.
5. `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe -NoProfile -ExecutionPolicy Bypass -File <that file> -Measured <deg> -NoPause`
   (or `-Uninstall [-RestorePointerPrecision] -NoPause`).
6. Deletes the folder (links inside are removed, never followed) and does one single pause (「按任意鍵關閉」);
   `-NoPause` stops setup.ps1 from pausing too.

`setup.ps1` itself is generated the same way: pure ASCII, with Chinese text as `\uXXXX` escapes that the
script decodes at run time, so it works however the download is decoded (no charset header needed).

There is no `irm`, `iex`, `[scriptblock]::Create` or Win+R in this flow. The hash is also shown in small text
under Advanced on the page. The hash proves the file equals the one deployed with the page; the trust root is
still the site.

**Advanced: PowerShell command.** For people who prefer a terminal there is a collapsed "Advanced: install
with a PowerShell command" box with the old one-liner (copy only, never copied automatically) and a warning
that some antivirus programs treat pasted commands as suspicious. The command is:

```
powershell -NoProfile -ExecutionPolicy Bypass -Command "try{& ([scriptblock]::Create((irm https://<site>/setup.ps1))) -Measured 8.2}catch{$_;Read-Host 'Press Enter'}"
```

The `try/catch` keeps the Win+R window open with the error visible if the download itself fails; the script
reports its own errors and waits for Enter by itself. The command stays under the 259 character Run-dialog
limit.

The one-click link (`mousecal://apply?m=...`) is unchanged: the "Apply the fix" button opens it for people
who already installed once; if nothing happens, a "No reaction? Download the installer" button appears after
3 seconds (nothing is downloaded automatically). The footer uninstall button works the same way. See
[one-click-link.md](one-click-link.md).

## Parameters

`-Measured <deg>` (the angle the page measured), `-Rotation <deg>` (absolute value, manual use; exactly one of
the two is required), `-Uninstall`, `-RestorePointerPrecision` (only with `-Uninstall`), `-DryRun`, `-NoPause`
(also `MOUSECAL_NO_PAUSE=1`). Numbers are parsed with the invariant culture; a comma is rejected. It works in
Windows PowerShell 5.1 and PowerShell 7, needs an administrator terminal, uses TLS 1.2 and has no telemetry.

## New rotation

The browser measures the already-corrected motion, so with `-Measured` the script reads the rotation the
running driver applies right now (`DriverConfig.GetActive()` from Raw Accel's own `wrapper.dll`) and sets
`new = active + measured` (or just `measured` if no driver runs). It prints `current X -> new Y` and refuses
(exit 3) if `|new| > 45`. The website therefore stores no state.

## Install steps

Install, in this order:

1. Refuses (exit 6) while a listed game / anti-cheat process runs (CS2, Apex, VALORANT/League, Fortnite, Rust,
   Rocket League, EasyAntiCheat, FACEIT, BattlEye, Perfect World Arena; the last three groups are best-effort
   names). `-DryRun` only warns; `vgc` (Riot Vanguard's permanent service) only warns.
2. Checks .NET Framework >= 4.7.2 and the VC++ x64 runtime (Microsoft's installer is downloaded only if
   missing, into the admin-only staging folder, and must carry a valid Microsoft signature before it runs).
3. Downloads `RawAccel_v1.7.1.zip` **into memory**, aborts unless its SHA256 equals
   `770FE3AE0919CA3C4D412F58C985EB27F5434DECAD809F7E8206DE4E8852EEC4`, then extracts it straight from that
   buffer into `C:\Program Files\RawAccel\.staging` (exact DACL: only Administrators and SYSTEM can write).
   **Every one of the 24 files** is hashed against `tools/zip-files.txt` before it is written; extra, missing
   or altered files abort with exit 4. `driver\rawaccel.sys` must also have a valid Authenticode signature.
4. Computes the new rotation and generates `settings.json` (existing file: only `"Degrees of rotation"`
   changes, everything else stays; otherwise the default template, no acceleration). It is validated with Raw
   Accel's own `DriverConfig.Convert` in a Windows PowerShell 5.1 child, using the staged DLLs.
5. From here on it is transactional. Copies the verified files to `C:\Program Files\RawAccel\RawAccel\`,
   re-checks their hashes, writes the ownership marker `.mousecal-installed`, backs up and writes
   `settings.json` and validates it again with the installed `wrapper.dll`.
6. Runs the verified `installer.exe` (from the staging folder) hidden if the `rawaccel` filter is not yet in
   `UpperFilters`. The installer copies `rawaccel.sys` to `system32\drivers`, creates the service and adds the
   filter last, then waits for a key. The script polls for filter + driver file + service key, then stops it.
7. Re-checks for games, restarts the mouse devices (`pnputil /restart-device`) so the filter attaches without
   a reboot, then health-checks the mouse devices. If a device is in an error state and the driver is not
   running, **everything is rolled back** (driver uninstalled, files and settings restored) and the script
   exits 8.
8. Registers the task `RawAccel Apply Settings`: runs as SYSTEM, at startup (15 s delay) and at every logon
   (10 s delay), directly `writer.exe "<settings.json>"` (session 0, so no window and no VBS). A task or VBS
   left by an older version is replaced; on failure it is restored.
9. If the driver runs and no game runs, applies immediately with `writer.exe` (exit code must be 0) and reads
   the active rotation back before saying "active now, no reboot". Otherwise it asks for a reboot; the task
   applies the settings by itself afterwards. Exit code is 0 either way. Any failure after step 5 rolls back.

## Pointer precision ("measure first")

Windows' "Enhance pointer precision" is mouse acceleration, and games that read the cursor instead of raw
input would still get it, which spoils the measurement. So a real install turns it off: it reads
`HKCU\Control Panel\Mouse` `MouseSpeed` / `MouseThreshold1` / `MouseThreshold2`; if `MouseSpeed` is not `0` it
saves the three original values in the marker
(`"pointerPrecision":{"MouseSpeed":"1","MouseThreshold1":"6","MouseThreshold2":"10"}`), sets all three to
`"0"` and applies that at once with `SystemParametersInfo(SPI_SETMOUSE, 0, int[3]{0,0,0},
SPIF_UPDATEINIFILE | SPIF_SENDCHANGE)` (an in-memory P/Invoke, nothing compiled into `%TEMP%`). It is part of
the transaction: a later failure puts the values this run found back. On a re-run an already saved original
is kept, never replaced by the `0`s the tool wrote. It only happens when the elevated user is the signed-in
desktop user (the token's user SID must equal the owner of `explorer.exe` in this session, via
`Win32_Process` / `GetOwnerSid`); a standard user who typed an administrator's password into UAC gets a
warning to turn it off themselves in Mouse settings > Pointer Options. `-DryRun` only prints it. `-Uninstall
-RestorePointerPrecision` writes the saved values back (and applies them with `SPI_SETMOUSE`) when the marker
has them and the same-user check passes; without the switch, or without saved values, "Enhance pointer
precision" is left as it is and the output says so. Functions: `Get-PointerPrecision`,
`Set-PointerPrecisionOff`, `Restore-PointerPrecision`, `Test-SameInteractiveUser`.

## Re-runs, rollback and uninstall

Re-running keeps ownership: an existing valid marker is carried forward (its flags are never downgraded) and
a rollback puts the original marker back byte for byte. Existing files that differ from the official ones are
copied to the admin-only staging folder before being replaced and restored if the run fails; if a rollback
step fails, the message says the rollback was INCOMPLETE. The driver state is decided by CIM and, failing
that, by a successful `GetActive()` read; with `-Measured` and an undeterminable state the script stops with
exit 1 and changes nothing. The task runs as SYSTEM, addressed by its SID (`S-1-5-18`), so it works on any
Windows language.

`-Uninstall` removes only what this script installed. With a valid marker it first removes the driver (the
installed `uninstaller.exe` if it matches the pinned hash, otherwise one from a freshly downloaded and fully
verified official zip, staged in the admin-only folder) and only then the scheduled task and legacy VBS, so a
failed driver removal leaves a working setup. Then it restarts the mouse devices and deletes the files it
installed (the pinned list plus `settings.json` and its backups) and the marker. Anything else in the folder
is left and reported. If Raw Accel was already on the PC (no marker), only the task / VBS are removed and you
are told to use Raw Accel's own uninstaller.

`-DryRun` downloads, hashes (zip and every file), extracts to a temp folder, reads the active rotation and
generates and validates the settings, then prints every action it would take. It changes nothing else.

## Concurrency and permissions

A real run takes the named mutex `Global\mousecal-setup`; a second run exits with code 1 ("another mousecal
setup is running"). Each run stages in its own `.staging\<guid>` folder and removes only that one; stale
`.staging\<guid>` folders of crashed runs are deleted whatever is inside them (links removed, never followed),
right after `.staging` is locked and while holding the mutex. A `.staging` that is itself a link aborts the
run (exit 1); `.staging` and each run folder get the same exact DACL.

`<ProgramFiles>\RawAccel` (the folder itself), `...\RawAccel\RawAccel` and `...\mousecal` get an exact DACL:
a fresh protected ACL with only SYSTEM full control, Administrators full control and Users read & execute
(SIDs; every other entry, such as Everyone, a single user or a deny, is removed), owner Administrators;
everything below the last two is reset to inherit exactly that. The root is locked before `.staging` is
created (and stays tightened even if setup stops early or is rolled back; this is intended), the app dir
before any file is copied, and again after `settings.json` is written, even if the folders pre-existed with
user write access. Junctions / symlinks found inside the app or handler folder are deleted (never followed)
before any recursive operation; a link as the folder itself aborts the run. Elevated runs only search the
Windows and Program Files module folders (not `Documents\WindowsPowerShell\Modules`). `writer.exe` is stopped
(and the run rolled back) if it takes longer than 30 s. So editing `settings.json`, or saving from the Raw
Accel GUI, needs an administrator.

If the driver profiles have different rotations, `-Measured` and the one-click button refuse (exit 3);
`-Rotation <deg>` still sets them all. After the mouse devices are restarted, any mouse that was OK before and
is not OK now, or is missing and does not reappear within 10 s, undoes the install (exit 8), even when the
driver reports Running. If this run restarted the mouse devices, a rollback restarts them again.

## Exit codes

Exit codes (when run as a file): 0 ok, 1 other error, 2 not admin, 3 bad arguments, 4 hash mismatch, 5 invalid
signature, 6 game / anti-cheat running, 7 prerequisite missing, 8 driver install failed (rolled back). When
pasted as a script block it never calls `exit` (that would close the terminal); it sets `$LASTEXITCODE`. The
window ends with "Press Enter to close" when interactive.

For tests, set `$env:MOUSECAL_NO_MAIN = '1'` and dot-source `setup.ps1` to load only the functions.

## What the upstream installer does (v1.7.1)

`installer.exe` copies `driver\rawaccel.sys` (relative to its working directory) to
`%systemroot%\system32\drivers`, creates or updates the demand-start kernel service `rawaccel`, and adds
`rawaccel` to the mouse class `UpperFilters` **last**, then waits for a key. `uninstaller.exe` removes the
`UpperFilters` entry **first**, renames the `.sys` to `.sys.tmp` (deleted at reboot), does not delete the
service key, and also waits for a key. That is why completion is detected by observing the registry and
files.
