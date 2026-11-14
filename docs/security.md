# Security

This file holds the security notes that used to sit in `README.md`. The facts are unchanged.

- The launcher runs the `setup.ps1` served by the site, so the site is the trust root, as with any installer.
  Mitigations: HTTPS on the owner's domain, the script is open source on GitHub, the launcher checks the
  download against the SHA256 of the `setup.ps1` deployed with the page (a half-deployed site or a swapped
  file is refused), everything setup.ps1 downloads is pinned by SHA256 (the zip and each file inside it) or
  must carry a Microsoft signature, and you can read both files first or run setup.ps1 with `-DryRun`. The
  launcher is not code signed.
- The launcher downloads, verifies and runs setup.ps1 from a brand-new administrators-only folder under
  `%ProgramData%` (`mousecal-dl-<guid>`), never from `%TEMP%` or the Downloads folder, because it is already
  elevated when it does so.
- Nothing is executed from a user-writable location while elevated: the zip is hashed in memory and staged in
  an administrators-only folder; the validator script and DLLs it loads live there or under Program Files.
- Known limit (accepted): the setup mutex `Global\mousecal-setup` is a plain named mutex, so another local
  process can create it first and make real runs report "another mousecal setup is running" (denial of
  service only; it cannot make setup do anything). Reboot or end that process to clear it.
- `-DryRun` is exempt: it never elevates, changes nothing, and stages in `%TEMP%`. Real runs never execute or
  load anything from `%TEMP%`.
- Uninstall touches only what the ownership marker says this tool installed. The marker is
  `<ProgramFilesDir>\RawAccel\RawAccel\.mousecal-installed`, JSON
  `{"tool":"mousecal","installedDriver":true,"createdAppDir":true,"version":"1"}` (the plain text `mousecal`
  is accepted as a legacy marker meaning both flags true); when the install turned off "Enhance pointer
  precision" it also holds `"pointerPrecision":{"MouseSpeed":"1","MouseThreshold1":"6","MouseThreshold2":"10"}`
  (the originals).
- The `mousecal://` URL protocol (see [one-click-link.md](one-click-link.md)) always confirms, supports only
  apply (|m| <= 20, result within +-45) and uninstall, validates the link before building any command line,
  and its files and registry key can only be written by administrators.
- Raw Accel is a third-party kernel driver (Microsoft-signed). Some anti-cheats dislike such drivers; see
  [Limits and open items](../README.md#limits-and-open-items).
