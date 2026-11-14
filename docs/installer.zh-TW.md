# 安裝程式與 setup.ps1

這一頁放的是原本在 `README.md` 裡的安裝細節。事實沒有變，只是換了位置。

## 啟動檔

主按鈕會在瀏覽器裡組出 `mousecal-setup-<角度>.cmd` 的內容（`commands.js` 的 `launcherCmd`，用 Blob +
`<a download>`；解除安裝按鈕組出 `mousecal-uninstall.cmd`，並依「還原指標精確度」勾選框決定要不要加參數）。
檔案是純 ASCII、CRLF 換行；中文訊息由 PowerShell 從 `\uXXXX` 跳脫序列印出來，所以不管用哪個代碼頁都不會亂碼。
檔頭是一段註解（這是什麼、量到的角度、來源網址、本專案、預期的 SHA256），接著：

1. `fltmc.exe`（完整路徑）判斷是否已經提升權限。還沒有的話，帶 `-Verb RunAs` 和參數 `mousecal-elevated`
   重開自己一次；如果帶了這個參數卻還是不是系統管理員，或使用者在 UAC 按了取消，就印出雙語訊息並等按鍵
   （不會重開第二次，也不會自己關掉）。
2. 從這裡開始全部是同一行提升權限的 `powershell.exe -Command`（cmd 已經沒有東西要重讀了）。它用
   `[IO.Directory]::CreateDirectory(path, DirectorySecurity)` 建一個全新的
   `%ProgramData%\mousecal-dl-<guid>`：資料夾一存在，ACL 就已經是（受保護、擁有者是 Administrators、
   只有 Administrators + SYSTEM 有完整控制），沒有共用的 `%ProgramData%\mousecal` 根目錄，也沒有 `icacls`
   這一步。路徑已經存在或是連結，一律拒絕。
3. 用 `System.Net.WebClient`（走系統 proxy，TLS 1.2）把 `<SITE_BASE>/setup.ps1` 下載到那裡。
4. 用 `System.Security.Cryptography.SHA256` 算 SHA256，和啟動檔從 `setup-hash.js` 帶進來的 `SETUP_SHA256`
   比對。對不上就印出雙語訊息（「下載的檔案和網站上的版本不一致，已停止。請重新整理網頁再下載一次。」），
   什麼都不跑，並把資料夾刪掉。
5. `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe -NoProfile -ExecutionPolicy Bypass -File <that file> -Measured <deg> -NoPause`
   （或 `-Uninstall [-RestorePointerPrecision] -NoPause`）。
6. 刪掉資料夾（裡面的連結會移除，不會跟進去），然後只暫停一次（「按任意鍵關閉」）；`-NoPause` 會讓
   setup.ps1 也不再暫停。

`setup.ps1` 本身也是這樣產生的：純 ASCII，中文是 `\uXXXX` 跳脫序列，由腳本在執行時解回來，所以下載時用哪種
編碼解讀都不影響（不需要 charset 標頭）。

這個流程裡沒有 `irm`、`iex`、`[scriptblock]::Create`，也沒有 Win+R。雜湊也會用小字顯示在網頁「進階」下方。
雜湊證明檔案和隨網頁部署的那份一樣；信任的根仍然是網站。

**進階：PowerShell 指令。** 給習慣終端機的人，有一個預設收起來的「進階：用 PowerShell 指令安裝」方塊，裡面
是舊的一行指令（只能自己複製，網頁不會自動複製）和一句提醒：有些防毒軟體會把貼上的指令當成可疑行為。指令是：

```
powershell -NoProfile -ExecutionPolicy Bypass -Command "try{& ([scriptblock]::Create((irm https://<site>/setup.ps1))) -Measured 8.2}catch{$_;Read-Host 'Press Enter'}"
```

`try/catch` 讓 Win+R 的視窗留在畫面上，下載本身就失敗時也看得到錯誤；腳本自己會回報錯誤，也會自己等 Enter。
這行指令在 Win+R 對話框的 259 字元上限之內。

一鍵連結（`mousecal://apply?m=...`）沒有變：已經安裝過的人按「套用修正」就會開它；沒反應的話，3 秒後出現
「沒有反應？下載安裝程式」按鈕（不會自動下載）。頁尾的解除安裝按鈕也是同樣的運作方式。見
[one-click-link.zh-TW.md](one-click-link.zh-TW.md)。

## 參數

`-Measured <deg>`（網頁量到的角度）、`-Rotation <deg>`（絕對值，手動用；這兩個必須剛好給一個）、`-Uninstall`、
`-RestorePointerPrecision`（只能配 `-Uninstall`）、`-DryRun`、`-NoPause`（也可以用 `MOUSECAL_NO_PAUSE=1`）。
數字用 invariant culture 解析，逗號一律拒絕。Windows PowerShell 5.1 和 PowerShell 7 都能跑，需要系統管理員
終端機，走 TLS 1.2，不收集任何資料。

## 新的旋轉值

瀏覽器量到的是已經修正過的移動，所以帶 `-Measured` 時，腳本會先讀驅動程式現在套用的旋轉（Raw Accel 自己的
`wrapper.dll` 裡的 `DriverConfig.GetActive()`），再設成 `new = active + measured`（沒有驅動程式在跑就直接用
`measured`）。它會印出 `current X -> new Y`，`|new| > 45` 就拒絕（exit 3）。所以網站本身不存任何狀態。

## 安裝步驟

安裝照這個順序：

1. 清單上的遊戲／反作弊程序在跑就拒絕（exit 6）：CS2、Apex、VALORANT/League、Fortnite、Rust、Rocket League、
   EasyAntiCheat、FACEIT、BattlEye、Perfect World Arena；最後三組是盡量比對的名稱）。`-DryRun` 只警告；
   `vgc`（Riot Vanguard 的常駐服務）也只警告。
2. 檢查 .NET Framework >= 4.7.2 和 VC++ x64 執行階段（只有缺的時候才下載 Microsoft 的安裝程式，放進只有
   系統管理員能寫的暫存資料夾，而且必須帶有效的 Microsoft 簽章才能執行）。
3. 把 `RawAccel_v1.7.1.zip` 下載**進記憶體**，SHA256 不等於
   `770FE3AE0919CA3C4D412F58C985EB27F5434DECAD809F7E8206DE4E8852EEC4` 就中止，然後從這塊緩衝區直接解壓到
   `C:\Program Files\RawAccel\.staging`（DACL 固定：只有 Administrators 和 SYSTEM 能寫）。**24 個檔案每一個**
   都要先對過 `tools/zip-files.txt` 的雜湊才會寫入；多一個、少一個或內容被改，一律以 exit 4 中止。
   `driver\rawaccel.sys` 還必須有有效的 Authenticode 簽章。
4. 算出新的旋轉值並產生 `settings.json`（已經有這個檔案時只改 `"Degrees of rotation"`，其他原封不動；沒有的話
   用預設模板，不開加速）。產生後交給 Raw Accel 自己的 `DriverConfig.Convert`，在 Windows PowerShell 5.1
   子行程裡用暫存的 DLL 驗證。
5. 從這裡開始走交易式流程。把驗證過的檔案複製到 `C:\Program Files\RawAccel\RawAccel\`，再驗一次雜湊，寫入擁有權
   標記 `.mousecal-installed`，備份並寫入 `settings.json`，再用裝好的 `wrapper.dll` 驗一次。
6. 如果 `UpperFilters` 裡還沒有 `rawaccel`，就隱藏執行驗證過的 `installer.exe`（從暫存資料夾）。安裝程式把
   `rawaccel.sys` 複製到 `system32\drivers`、建立服務，最後才加上 filter，然後等按鍵。腳本輪詢 filter +
   驅動檔案 + 服務機碼，到齊後把它停掉。
7. 再檢查一次有沒有遊戲在跑，重新啟動滑鼠裝置（`pnputil /restart-device`），讓 filter 不必重開機就接上，
   然後對滑鼠裝置做健康檢查。如果有裝置處於錯誤狀態、驅動程式又沒在跑，**全部 rollback**（移除驅動、還原檔案和
   設定），腳本以 exit 8 結束。
8. 註冊工作排程 `RawAccel Apply Settings`：以 SYSTEM 身分執行，開機時（延遲 15 秒）和每次登入時（延遲 10 秒）
   直接跑 `writer.exe "<settings.json>"`（session 0，所以沒有視窗，也不用 VBS）。舊版本留下的工作或 VBS 會被
   換掉；失敗時會還原。
9. 如果驅動程式在跑、又沒有遊戲在跑，就立刻用 `writer.exe` 套用（結束代碼必須是 0），並讀回目前生效的旋轉值，
   才說「已生效，不用重開機」。否則請使用者重開機，之後工作排程會自己套用設定。兩種情況的結束代碼都是 0。
   第 5 步之後任何失敗都會 rollback。

## 指標精確度（先量再修）

Windows 的「增強指標的精確度」就是滑鼠加速，而只讀游標、不讀原始輸入的遊戲照樣會吃到，量出來的角度就歪了。
所以正式安裝會把它關掉：讀 `HKCU\Control Panel\Mouse` 的 `MouseSpeed` / `MouseThreshold1` /
`MouseThreshold2`；`MouseSpeed` 不是 `0` 的話，把三個原始值記進標記檔
（`"pointerPrecision":{"MouseSpeed":"1","MouseThreshold1":"6","MouseThreshold2":"10"}`），三個都設成 `"0"`，
再用 `SystemParametersInfo(SPI_SETMOUSE, 0, int[3]{0,0,0}, SPIF_UPDATEINIFILE | SPIF_SENDCHANGE)` 立刻套用
（在記憶體裡做 P/Invoke，不會在 `%TEMP%` 編譯出任何東西）。這一步算在交易裡：之後失敗會把這次執行讀到的值
放回去。重跑安裝時，已經存下來的原始值會保留，不會被工具寫進去的 `0` 蓋掉。只有在提升權限的使用者就是目前
登入桌面的使用者時才會動（token 的使用者 SID 必須等於這個 session 裡 `explorer.exe` 的擁有者，透過
`Win32_Process` / `GetOwnerSid` 判斷）；如果是一般使用者在 UAC 輸入了管理員密碼，會收到警告，請他自己到
「滑鼠設定 > 指標選項」關掉。`-DryRun` 只會印出這一步。`-Uninstall -RestorePointerPrecision` 會在標記檔裡有
原始值、而且同使用者檢查通過時，把值寫回去（並用 `SPI_SETMOUSE` 套用）；沒加這個參數，或沒有存到原始值，
「增強指標的精確度」就維持原狀，輸出也會說明。函式：`Get-PointerPrecision`、`Set-PointerPrecisionOff`、
`Restore-PointerPrecision`、`Test-SameInteractiveUser`。

## 重跑、rollback 與解除安裝

重跑會保留擁有權：既有的有效標記會帶過來（旗標只升不降），rollback 會把原本的標記一個位元組都不差地放回去。和官方版本
不同的既有檔案，會先複製到只有系統管理員能寫的暫存資料夾再被取代，失敗時還原；如果 rollback 本身有一步失敗，訊息會
說明 rollback 不完整（INCOMPLETE）。驅動程式狀態先用 CIM 判斷，判斷不出來時，以成功的 `GetActive()` 讀值為準；
帶 `-Measured` 又判斷不出狀態的話，腳本以 exit 1 停下，什麼都不改。工作排程以 SYSTEM 身分執行，用 SID
（`S-1-5-18`）指定，所以任何語言的 Windows 都適用。

`-Uninstall` 只移除這支腳本自己裝的東西。有有效標記時，先移除驅動（裝好的 `uninstaller.exe` 如果雜湊對得上
就用它，否則從重新下載、完整驗證過的官方 zip 取一份，暫存在只有系統管理員能寫的資料夾），然後才移除工作排程和
舊的 VBS，這樣即使移除驅動失敗，原本的安裝還能用。接著重新啟動滑鼠裝置，刪掉它裝的檔案（釘住的那份清單加上
`settings.json` 和它的備份）和標記檔。資料夾裡其他東西會留著並列出來。如果電腦上本來就有 Raw Accel（沒有
標記），只會移除工作排程／VBS，並請你改用 Raw Accel 自己的解除安裝程式。

`-DryRun` 會下載、算雜湊（zip 和每個檔案）、解壓到暫存資料夾、讀目前生效的旋轉值、產生並驗證設定，然後列出
它會做的每一個動作。其他什麼都不改。

## 並行與權限

正式安裝會取得具名 mutex `Global\mousecal-setup`；第二次執行會以 exit 1 結束（「another mousecal setup is
running」）。每次執行都在自己的 `.staging\<guid>` 資料夾暫存，也只刪自己那一個；當掉的執行留下的
`.staging\<guid>` 會整批刪掉，不管裡面有什麼（連結移除，不會跟進去），時機是在 `.staging` 上鎖之後、還持有
mutex 的時候。`.staging` 本身如果是連結，整個執行中止（exit 1）；`.staging` 和每個執行資料夾的 DACL 都一樣。

`<ProgramFiles>\RawAccel`（資料夾本身）、`...\RawAccel\RawAccel` 和 `...\mousecal` 都套用同一份固定的 DACL：一份全新的
受保護 ACL，只有 SYSTEM 完整控制、Administrators 完整控制、Users 讀取與執行（用 SID；其他項目，例如
Everyone、單一使用者或拒絕項目，全部移除），擁有者是 Administrators；最後兩個資料夾以下全部重設成只繼承這份
設定。根目錄在 `.staging` 建立前就上鎖（就算 setup 提早停止、或後來 rollback 了，也維持收緊，這是刻意的），app 目錄在複製
任何檔案前上鎖，寫完 `settings.json` 後再上鎖一次，即使資料夾原本就存在、一般使用者可寫也一樣。app 或 handler
資料夾裡找到的 junction／symlink 會在遞迴操作前刪掉（不會跟進去）；資料夾本身是連結就中止。提升權限後只搜尋
Windows 和 Program Files 的模組資料夾（不搜 `Documents\WindowsPowerShell\Modules`）。`writer.exe` 跑超過 30 秒
就會被停掉（並 rollback）。所以要改 `settings.json`，或從 Raw Accel GUI 存檔，都需要系統管理員權限。

驅動程式的設定檔如果各自有不同的旋轉值，`-Measured` 和一鍵按鈕會拒絕（exit 3）；`-Rotation <deg>` 還是會全部
設定。滑鼠裝置重新啟動後，原本正常、現在不正常，或是消失後 10 秒內沒回來的滑鼠，都會撤銷這次安裝（exit 8），
即使驅動程式回報 Running 也一樣。如果這次執行重啟過滑鼠裝置，rollback 時會再重啟一次。

## 結束代碼

結束代碼（以檔案執行時）：0 成功，1 其他錯誤，2 沒有系統管理員權限，3 參數錯誤，4 雜湊不符，5 簽章無效，
6 遊戲／反作弊程序在跑，7 缺少必要元件，8 驅動程式安裝失敗（已 rollback）。貼成 script block 執行時不會呼叫 `exit`
（那會把終端機關掉），而是設定 `$LASTEXITCODE`。互動執行時視窗最後會停在「Press Enter to close」。

測試時，設 `$env:MOUSECAL_NO_MAIN = '1'` 再 dot-source `setup.ps1`，就只會載入函式。

## 上游安裝程式做了什麼（v1.7.1）

`installer.exe` 把 `driver\rawaccel.sys`（相對於它的工作目錄）複製到 `%systemroot%\system32\drivers`，建立或更新
需求啟動的核心服務 `rawaccel`，然後**最後**才把 `rawaccel` 加進滑鼠類別的 `UpperFilters`，接著等按鍵。
`uninstaller.exe` 則**先**移除 `UpperFilters` 項目，把 `.sys` 改名成 `.sys.tmp`（重開機時刪掉），不刪服務機碼，
也是等按鍵。所以要靠觀察登錄機碼和檔案來判斷完成了沒有。
