# 一鍵連結（`mousecal://` 網址通訊協定）

這一頁放的是原本在 `README.md` 裡的通訊協定細節。事實沒有變。

第一次安裝仍然是複製指令。正式安裝會在啟動工作排程之後、立刻套用之前，順便註冊一個網址通訊協定（這一步失敗
只警告，之後任何一步失敗都會 rollback），之後「重新量測、套用」和「解除安裝」在網頁上就只要按一下：

| 連結 | 作用 |
| --- | --- |
| `mousecal://apply?m=<deg>` | 把量到的 `<deg>` 加到目前生效的旋轉上（new = active + m）並套用 |
| `mousecal://uninstall`（或 `?epp=0`） | 執行一般解除安裝；「增強指標的精確度」維持原狀 |
| `mousecal://uninstall?epp=1` | 解除安裝並加 `-RestorePointerPrecision`：把「增強指標的精確度」還原成存下來的原始值 |

`mousecal://apply/?m=8.2` 和 `mousecal:apply?m=8.2` 也接受（各家瀏覽器不一樣）。網頁的「一鍵套用」按鈕用
`applyUrl(theta)` 組連結，解除安裝按鈕用 `uninstallUrl(restore)`（兩個都在 `commands.js`；
`uninstallCommand(restore)` 會加上 ` -RestorePointerPrecision`）。頁尾那個「順便把『增強指標的精確度』還原成
原本的設定」勾選框（預設勾選）就是 `restore` 旗標。按下去之後如果網頁還保有焦點約 1.5 秒，它會說這個工具看起來
沒裝，並指向「第一次安裝」。

裝了哪些東西（全部由提升權限的安裝動作放進只有系統管理員能存取的位置）：

- `<ProgramFilesDir>\RawAccel\mousecal\` 裡的檔案（Administrators + SYSTEM 完整控制，Users 只能讀取和執行）：
  `handler.vbs`、`handler.ps1`，以及 `setup.ps1`，也就是當時正在執行的那份腳本原文（不管是用 `-File` 還是
  貼上的 script block 指令都一樣）。重跑安裝會更新它們。
- 登錄機碼 `HKLM\SOFTWARE\Classes\mousecal`：預設值是 `URL:mousecal Protocol`，`URL Protocol` 值是空的，
  `shell\open\command` = `"<SystemRoot>\System32\wscript.exe" "<dir>\handler.vbs" "%1"`。
- `handler.vbs` 收到原始連結後，只要超過 64 個字元，或含有 `[A-Za-z0-9:/?=.&-]` 以外的字元，就拒絕，而且是在
  組出任何命令列**之前**就擋掉（不會有引號或指令注入），通過了才隱藏啟動 `handler.ps1`。
- `handler.ps1`（`ConvertFrom-MousecalUrl`、`Show-Confirm`、`Show-Result`、`Invoke-Elevated`；用
  `MOUSECAL_NO_MAIN=1` dot-source 它就只載入函式）以一般使用者身分執行：解析連結、有遊戲／反作弊程序在跑就
  停、讀目前生效的旋轉值、新值超過 45 度就拒絕、跳出「current -> new」的「是／否」對話框（預設「否」），
  只有按「是」才會透過 UAC 提升權限，執行**本機**那份 `setup.ps1 -Rotation <新的絕對值> -NoPause`（或
  `-Uninstall -NoPause`），等它跑完，再依結束代碼跳出結果對話框。它用的是絕對旋轉值，所以重試不會把量到的角度
  加兩次。它只把數值（沒有個人資料）寫進 `%LOCALAPPDATA%\mousecal\handler.log`（每個使用者自己有，放在使用者
  自己的設定檔裡，所以提升權限的解除安裝不會動到它）；要清掉自己刪掉就好。

通訊協定的安全限制：

- 每個動作每次都會問（對話框預設「否」），然後再跳 UAC；只按一下什麼都不會發生。
- 只有兩種動作（套用量到的角度、解除安裝；解除安裝連結不吃參數，或只吃 `?epp=0` / `?epp=1`）。其他文字、
  多餘參數、其他數字格式（`^-?\d{1,2}(\.\d{1,2})?$`，invariant culture）、或 `|m| > 20` 一律拒絕；連結超過
  64 個字元，或含有上面那個字元集以外的字元，也一樣拒絕。新的絕對旋轉值上限是 +-45。
- 提升權限那一步只會執行只有系統管理員能寫的資料夾裡那份 `setup.ps1`（處理程式會拒絕其他路徑，以及
  `[A-Za-z0-9.-]` 以外的參數），而且用絕對路徑的 `powershell.exe`；一般使用者改不了那些檔案，也改不了登錄
  機碼。處理程式本身不下載任何東西（提升權限的 setup 照常下載釘住版本的 Raw Accel 檔案）。本機那份副本就是你
  安裝時的版本；要更新就再跑一次安裝指令。
- 網頁只能啟動處理程式，它能接受的只有那兩種連結格式。
- 處理程式靠 **VBScript**（`wscript.exe` + `handler.vbs`）。Microsoft 已經宣布 VBScript 過時，之後的 Windows
  版本可能不再內建；一鍵按鈕如果失效，改用網站上的複製指令方式，那種方式不需要處理程式，也不需要 VBScript。
  由 32 位元的 `wscript.exe` 執行時，64 位元的 PowerShell 會經由 `Sysnative` 啟動。

`-Uninstall` 會移除登錄機碼（只在它的指令還指向這個處理程式時）、三個檔案和資料夾（裡面沒有其他東西的話）。
這些都在驅動程式移除成功之後才做，所以解除安裝失敗時，一鍵連結還留著可以重試。`-DryRun` 會印出登錄機碼、
指令，以及安裝和解除安裝會用到的檔案。
