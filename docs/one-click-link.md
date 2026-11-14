# One-click link (`mousecal://` URL protocol)

This file holds the protocol details that used to sit in `README.md`. The facts are unchanged.

The first install is still the copied command. A real install also registers a URL protocol (right after the
startup task and before the immediate apply; a failure there is only a warning, and a later failure rolls it
back) so that later "re-measure, apply" and "uninstall" are one click on the page:

| Link | Does |
| --- | --- |
| `mousecal://apply?m=<deg>` | adds the measured `<deg>` to the active rotation (new = active + m) and applies it |
| `mousecal://uninstall` (or `?epp=0`) | runs the normal uninstall; "Enhance pointer precision" is left as it is |
| `mousecal://uninstall?epp=1` | uninstall with `-RestorePointerPrecision`: also puts "Enhance pointer precision" back to the saved original |

`mousecal://apply/?m=8.2` and `mousecal:apply?m=8.2` are accepted too (browsers differ). The page's
"One-click apply" button builds the link with `applyUrl(theta)` and the uninstall button with
`uninstallUrl(restore)` (both in `commands.js`; `uninstallCommand(restore)` adds ` -RestorePointerPrecision`).
The footer checkbox "also put 'Enhance pointer precision' back to its original setting" (checked by default)
is that `restore` flag. If the page keeps focus for about 1.5 s after the click, it says the tool does not
look installed and points at "First install".

What is installed (all by the elevated install, in an administrators-only place):

- Files in `<ProgramFilesDir>\RawAccel\mousecal\` (administrators + SYSTEM full control, Users read and
  execute only): `handler.vbs`, `handler.ps1`, and `setup.ps1`, a copy of the exact script text that was
  running (works for `-File` and for the pasted script-block command alike). Re-running the install refreshes
  them.
- Registry `HKLM\SOFTWARE\Classes\mousecal`: default value `URL:mousecal Protocol`, value `URL Protocol`
  empty, and `shell\open\command` = `"<SystemRoot>\System32\wscript.exe" "<dir>\handler.vbs" "%1"`.
- `handler.vbs` receives the raw link and rejects it unless it is at most 64 characters of
  `[A-Za-z0-9:/?=.&-]`, **before** any command line is built (no quote or command injection), then starts
  `handler.ps1` hidden.
- `handler.ps1` (`ConvertFrom-MousecalUrl`, `Show-Confirm`, `Show-Result`, `Invoke-Elevated`; dot-source it
  with `MOUSECAL_NO_MAIN=1`) runs as the normal user: parse the link, stop if a game / anti-cheat process
  runs, read the active rotation, refuse if the new value would exceed 45 degrees, show a Yes/No dialog
  (default No) with "current -> new", and only on Yes start the **local** `setup.ps1 -Rotation <new absolute
  value> -NoPause` (or `-Uninstall -NoPause`) elevated through UAC, wait, and show a result dialog from the
  exit code. It uses the absolute rotation so a retry cannot add the measurement twice. It logs values only
  (no personal data) to `%LOCALAPPDATA%\mousecal\handler.log` (per user, in the user's own profile, so the
  elevated uninstall does not touch it); delete it by hand if you want.

Security limits of the protocol:

- Every action asks for confirmation each time (dialog, default No) and then UAC; nothing happens on a click
  alone.
- Only two actions exist (apply a measured angle, uninstall; the uninstall link takes nothing or exactly
  `?epp=0` / `?epp=1`). Any other text, extra parameter, other number shape
  (`^-?\d{1,2}(\.\d{1,2})?$`, invariant culture), or `|m| > 20` is rejected; so is any link longer than 64
  characters or with a character outside the set above. The new absolute rotation is limited to +-45.
- The elevated step runs only the copy of `setup.ps1` in the administrators-only folder (the handler refuses
  any other path or any argument outside `[A-Za-z0-9.-]`), with an absolute `powershell.exe` path; a standard
  user cannot change those files or the registry key. Nothing is downloaded by the handler itself (the
  elevated setup downloads the pinned Raw Accel files as usual). The local copy is the version you installed;
  to update it, run the install command again.
- A web page can only start the handler, never feed it anything but the two link shapes.
- The handler relies on **VBScript** (`wscript.exe` + `handler.vbs`). Microsoft has deprecated VBScript and
  may ship Windows builds without it; if the one-click buttons stop working, use the copy-command method on
  the website, which needs neither the handler nor VBScript. When a 32-bit `wscript.exe` runs the handler,
  the 64-bit PowerShell is started through `Sysnative`.

`-Uninstall` removes the registry key (only if its command still points at this handler), the three files and
the folder (if nothing else is in it). It does this after the driver removal succeeded, so a failed uninstall
keeps the one-click link for a retry. `-DryRun` prints the registry key, the command and the files for install
and uninstall.
