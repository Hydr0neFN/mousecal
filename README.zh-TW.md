[English](README.md) · **繁體中文**

# mousecal

一個靜態網頁，量出你的滑鼠感應器轉了幾度，並告訴你怎麼修正。給那種「明明橫著揮，游標卻偏上或偏下幾度」的人用。

網頁在瀏覽器裡量角度（用指標鎖定，能用原始移動資料就用），量完給兩種修法：

- **Windows：** 按「下載安裝程式」下載一個小啟動檔（`mousecal-setup-<角度>.cmd`，網頁在瀏覽器裡產生），它會安裝
  [Raw Accel](https://github.com/RawAccelOfficial/rawaccel) 並設定「Degrees of rotation」。通常不用重開機。
  （舊的「把指令貼進 Win+R」做法還在，收在「進階」裡。）
- **Mac／不想安裝：** 用圖示告訴你要把滑鼠本體轉幾度、往哪個方向轉。

修完再量一次：Windows 路徑在 1 度以內、轉動滑鼠在 2 度以內，就會顯示修好了。預設語言是繁體中文（臺灣），
可以切換成英文。

Raw Accel 不由本專案散布。`setup.ps1` 從 Raw Accel 官方 GitHub 發行頁下載，使用前核對 SHA256。

## 專案一眼看

| | |
| --- | --- |
| 問題 | 橫向揮滑鼠，游標卻往上或往下偏幾度。 |
| 做了什麼 | 一個靜態網頁，在瀏覽器裡量出這個角度，並提供兩種修法：Windows 上用小啟動檔設定 Raw Accel 的旋轉角，其他系統用圖示告訴你要把滑鼠本體轉幾度。 |
| 結果 | 分析能從 +5 / -3 / 0 度的合成揮動中還原角度，誤差在 0.3 度內（含雜訊，60 / 144 Hz 事件率）。修正後 1 度（Windows 路徑）或 2 度（轉滑鼠）以內就算完成。 |
| 技術 | 純 HTML、CSS、ES module；Node 內建測試器；PowerShell 5.1 與 7；Cloudflare Workers 靜態資源。 |
| 狀態 | 維護中。 |

## 運作方式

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

`theta = atan2(-dy, dx)`，單位是度，換算後落在 (-90, 90]；螢幕的 y 軸向下。theta 為正，代表「橫向」往右
揮時游標往上偏（逆時針）。

Raw Accel 的「Degrees of rotation」在螢幕上是順時針為正，所以要填的值就是 `+theta`。`setup.ps1` 會把量到的
角度加到驅動程式目前套用的旋轉上，因為瀏覽器量到的是已經修正過的移動。

實際轉法：`+theta` 表示感應器的 x 軸比手掌真正的水平線順時針偏了 theta，所以從上往下看，把滑鼠本體逆時針
轉 theta（theta 是負的就順時針轉）。只轉滑鼠墊沒有用。

## 工程筆記

**症狀。** 橫著揮滑鼠，游標卻往上或往下偏幾度。這個網頁負責量角度，動手修的是後面的安裝或轉動滑鼠。

**量測。** 網頁取得指標鎖定，瀏覽器有原始移動資料就用。`analysis.js` 放的是純函式：筆畫切段、統計、
`trimTail` / `analyzeTimed`（計時錄製）、`verdict`、`isShaky`、CSV 匯出工具和 `rawAccelSettings`。測試能從
+5 / -3 / 0 度的合成揮動中還原角度，誤差 0.3 度內（含雜訊，60 / 144 Hz 事件率）。

**重複量的穩定度。** 前後幾次揮動會互相影響：手會慢慢飄，所以舊的誤差公式 `1.2533 * std / sqrt(n)` 會低估
2 到 3 倍。現在的誤差是這個值和時間分段估計（每 2 秒一段取中位數，`blockSe`）兩個數字裡比較大的那個。每次重新
握滑鼠，手的角度也會差一點，所以網頁改成每輪 10 秒、量幾輪再平均（`combineRuns`、`sessionResult`）。合併後的
誤差是 `sqrt(max(between^2, within^2) / k)`，就算三輪剛好都很接近，也不會顯示小得離譜的誤差。誤差在 0.5 度
以內而且至少量了 3 輪就自動停；最多量 8 輪。從第 3 輪起，使用者也可以自己按停。Monte Carlo 測試（手會飄、
每輪握法有偏差）會檢查網頁顯示的誤差，和實際量出來的差異對不對得上。

**原因。** 感應器的 x 軸比手掌真正的水平線偏了幾度。Windows 還多一個誤差來源：「增強指標的精確度」其實是
滑鼠加速，只讀游標、不讀原始輸入的遊戲照樣會吃到，量出來的角度就歪了。

**修法。** 兩條路：在軟體裡轉（Windows 用 Raw Accel），或直接把滑鼠本體轉一個角度（任何系統都行）。
Windows 真正安裝時也會關掉「增強指標的精確度」，並把原來三個值記下來。

**為什麼改成下載啟動檔。** 第一版是請人把一行 PowerShell（`irm` + `[scriptblock]::Create`）貼進 Win+R。那正好
是惡意程式常用的「ClickFix」手法，所以 Microsoft Defender 有偵測（`Behavior:Win32/ClickFix`、`SuspClickFix`、
「Suspicious command in RunMRU」），uBlock Origin 這類內容阻擋外掛也會擋。現在主要流程改成下載一個普通檔案
再打開，用記事本就看得到內容。它沒有程式碼簽章（這是刻意的），所以 Windows SmartScreen 會顯示「Windows 已保護
您的電腦」：網頁會請使用者按「其他資訊」→「仍要執行」。

**還沒解決的。** 部分 Easy Anti-Cheat 遊戲執行時會忽略 Raw Accel（[#304](https://github.com/RawAccelOfficial/rawaccel/issues/304)、
[#306](https://github.com/RawAccelOfficial/rawaccel/issues/306)、
[#318](https://github.com/RawAccelOfficial/rawaccel/issues/318)），這些玩家請改用轉滑鼠的方式。Windows Defender
有時會把 Raw Accel 的 zip 判成有毒（[#290](https://github.com/RawAccelOfficial/rawaccel/issues/290)）；腳本只有
在官方 SHA256 對得上時才會繼續。只用指標鎖定、沒有原始輸入時，量到的角度可能包含系統的滑鼠加速，網頁會提醒
這一點。旋轉修正的是平均角度；左右揮動差很多（手腕畫弧）時，網頁會警告。

## 建置與執行

網頁本身不用建置：用 http(s) 提供這個目錄，不要用 `file://`，因為頁面用的是 `<script type="module">`。

```
node --test test/*.mjs
node tools/build-setup.mjs
```

`node tools/build-setup.mjs` 會從 `tools/setup.src.ps1`、`tools/settings.template.json` 和
`tools/zip-files.txt` 重新產生 `setup.ps1`、`settings-template.js` 和 `setup-hash.js`。
`MOUSECAL_BUILD_OUT=<dir>` 會把它們寫到別的地方（測試就是這樣用）。`setup.ps1` 產生時只含 ASCII：中文會變成
`\uXXXX` 跳脫序列，由腳本在執行時解回來。

`setup.ps1` 和 `setup-hash.js` 一定要一起部署：啟動檔會比對 SHA256，和 `SETUP_SHA256` 不同的 `setup.ps1`
一律不執行（`.gitattributes` 把 `setup.ps1` 標成 `-text`，git 才不會改到它的換行；雜湊算的是實際位元組）。
送進版控的產生檔如果過期，`node --test test/*.mjs` 會失敗。

部署到 Cloudflare Workers 靜態資源：放 `index.html` 的目錄就是 assets 目錄。最小的 `wrangler.jsonc`：

```jsonc
{
  "name": "mousecal",
  "compatibility_date": "2026-10-01",
  "assets": { "directory": "." }
}
```

`.assetsignore` 會把 `test/`、`tools/`、`README.md` 等排除在上傳之外；`_headers` 讓 `setup.ps1` 以
`text/plain; charset=utf-8` 送出。

**Fork：** 改 `commands.js` 的 `SITE_BASE` 和 `tools/setup.src.ps1` 開頭的 `$SiteBase`，再跑
`node tools/build-setup.mjs`。`node --test test/site.test.mjs` 會檢查這兩個常數一致，而且進階 PowerShell
指令塞得進 Win+R 對話框（少於 259 個字元）。

## Windows 安裝

主按鈕會在瀏覽器裡組出 `mousecal-setup-<角度>.cmd` 的內容（`commands.js` 的 `launcherCmd`，用 Blob +
`<a download>`）；解除安裝按鈕組出 `mousecal-uninstall.cmd`，並依「還原指標精確度」勾選框決定要不要加參數。
檔案是純 ASCII、CRLF 換行。

啟動檔先用 `fltmc.exe`（完整路徑）確認有沒有系統管理員權限，沒有的話帶 `-Verb RunAs` 和參數
`mousecal-elevated` 重開自己一次；接著在 `%ProgramData%\mousecal-dl-<guid>` 建一個全新的資料夾（只有系統管理員
和 SYSTEM 能存取），用 `System.Net.WebClient` 下載 `<SITE_BASE>/setup.ps1`，把 SHA256 和 `setup-hash.js` 裡的
`SETUP_SHA256` 比對，對得上才執行。對不上就顯示雙語訊息、什麼都不跑，並把資料夾刪掉。

`setup.ps1` 會驗證釘住版本的 Raw Accel v1.7.1 zip 和裡面 24 個檔案，寫入 `settings.json`，安裝驅動程式，
重新啟動滑鼠裝置，並註冊工作排程 `RawAccel Apply Settings`。它也會關掉「增強指標的精確度」並記下原始值，
解除安裝時還原；檔案複製之後任何一步失敗都會 rollback。每次執行都在自己的 `.staging\<guid>` 資料夾暫存，並持有
`Global\mousecal-setup` 這個 mutex。

完整流程、參數、結束代碼、ACL 和上游安裝程式：見 [docs/installer.zh-TW.md](docs/installer.zh-TW.md)。

## 一鍵連結

真正安裝過一次之後，安裝程式會註冊 `mousecal://` 網址通訊協定（登錄機碼
`HKLM\SOFTWARE\Classes\mousecal`；`handler.vbs`、`handler.ps1` 和一份 `setup.ps1` 副本放在
`<ProgramFilesDir>\RawAccel\mousecal\`，只有系統管理員能改）。之後重新量測再套用
（`mousecal://apply?m=<角度>`），或解除安裝（`mousecal://uninstall`；`?epp=1` 會一併還原「增強指標的精確度」），
都只要按一下。每個動作都會先跳確認視窗，再跳 UAC。

處理程式靠 **VBScript**（`wscript.exe` + `handler.vbs`）。Microsoft 已經宣布 VBScript 過時，之後的 Windows
版本可能不再內建；一鍵按鈕如果失效，改用網站上的複製指令方式，那種方式不需要處理程式，也不需要 VBScript。

處理程式只會把數值寫進 `%LOCALAPPDATA%\mousecal\handler.log`（每個使用者自己的資料夾，不含個人資料），
要清掉自己刪掉就好。

接受的連結格式、裝了哪些東西、以及各項限制：見 [docs/one-click-link.zh-TW.md](docs/one-click-link.zh-TW.md)。

## 安全性

- 啟動檔執行的是網站送出的 `setup.ps1`，所以跟任何安裝程式一樣，網站就是信任的根。防護措施：站長自己的網域
  走 HTTPS、腳本在 GitHub 上公開、啟動檔拿頁面上部署的 `SETUP_SHA256` 比對下載內容（只部署一半的網站或被
  換掉的檔案都會被擋）、`setup.ps1` 下載的每個東西都用 SHA256 釘住（zip 和裡面每個檔案），或是必須帶
  Microsoft 簽章；你也可以先讀過這兩個檔案，或用 `-DryRun` 跑 `setup.ps1`。啟動檔沒有程式碼簽章。
- 提升權限之後，不會從使用者可寫的位置執行任何東西：zip 在記憶體裡算雜湊，再放到只有系統管理員能寫的
  資料夾；驗證腳本和它載入的 DLL 不是在那裡，就是在 Program Files 下。
- 已知限制（可接受）：`Global\mousecal-setup` 只是一般的具名 mutex，本機其他程式可以搶先建立，讓真正的安裝
  回報「another mousecal setup is running」（只會造成服務中斷，沒辦法讓安裝程式做別的事）。重開機或結束那個
  程式就好。
- `-DryRun` 例外：它不提升權限、不改任何東西，而且在 `%TEMP%` 裡暫存。正式安裝不會從 `%TEMP%` 執行或載入
  任何東西。

完整清單（含擁有權標記和通訊協定）：見 [docs/security.zh-TW.md](docs/security.zh-TW.md)。

## 檔案配置

| 檔案 | 用途 |
| --- | --- |
| `index.html`, `style.css` | 網頁本體。自成一份；只有 Google Fonts 是外部載入。 |
| `app.js` | 指標鎖定量測、即時軌跡、結果、重新量測、複製按鈕。 |
| `analysis.js` | 純函式（ES module，不碰 DOM）：筆畫切段、統計（`blockSe`）、`trimTail` / `analyzeTimed`（計時錄製）、`combineRuns` / `sessionResult`（多輪量測）、`verdict`、`isShaky`、CSV 匯出工具、`rawAccelSettings`。 |
| `store.js` | 每個瀏覽器便利記錄的純輔助函式（`localStorage`：語言、上次結果、路徑、待處理旗標）。從不用來計算旋轉。 |
| `commands.js` | 網頁唯一知道自己網址的地方（`SITE_BASE`）、`.cmd` 啟動檔文字（`launcherCmd`）和進階 PowerShell 指令。 |
| `i18n.js` | 所有字串（zh-TW 和英文）。 |
| `settings-template.js` | 產生檔：Raw Accel 預設設定，「進階」區塊會用。 |
| `setup-hash.js` | 產生檔：`export const SETUP_SHA256 = '...'`，也就是隨網頁部署的 `setup.ps1` 的 SHA256。 |
| `setup.ps1` | 產生檔，只含 ASCII 的安裝／解除安裝程式（見 [docs/installer.zh-TW.md](docs/installer.zh-TW.md)）。 |
| `_headers`, `.assetsignore` | Cloudflare 靜態資源設定。 |
| `tools/setup.src.ps1` | `setup.ps1` 的**來源**。 |
| `tools/settings.template.json` | Raw Accel 預設 `settings.json`（模板的唯一來源）。 |
| `tools/zip-files.txt` | `RawAccel_v1.7.1.zip` 裡每個檔案的 SHA256（會嵌進 `setup.ps1`）。 |
| `tools/build-setup.mjs` | 從上面這些檔案產生 `setup.ps1`、`settings-template.js` 和 `setup-hash.js`（`MOUSECAL_BUILD_OUT=<dir>` 會寫到別的地方；測試就是這樣用）。 |
| `test/` | `analysis.test.mjs`、`store.test.mjs`、`site.test.mjs`、`launcher.test.mjs`（node，無相依套件）和 `setup.test.ps1`。 |

## 測試

```
node --test test/*.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File test\setup.test.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File setup.ps1 -DryRun -NoPause -Measured 2.3
```

要用 glob `node --test test/*.mjs`（只寫 `node --test` 或 `test/` 會把 `setup.test.ps1` 也撿進來，它不是 node
測試）。`launcher.test.mjs` 只看產生的啟動檔文字（CRLF、ASCII、不含 `irm`/`iex`、雜湊、參數、解除安裝版本），
並把建置跑到暫存資料夾；測試不會真的執行啟動檔。

`analysis.test.mjs` 能從 +5 / -3 / 0 度的合成揮動中還原角度，誤差 0.3 度內（含雜訊，60 / 144 Hz 事件率）。
設 `MOUSECAL_SAMPLE_CSV` 指向一份擷取的 CSV，就會一併檢查真實資料。`setup.test.ps1` 離線跑，不會真的安裝任何
東西（不會呼叫會改系統的函式）。它的 `mousecal://` 測試把登錄機碼導到用完就丟的
`HKCU:\Software\mousecal-test-<random>`（跑完刪掉），把資料夾鎖（`icacls`）、`Start-Process` 和每個對話框都
換成替代品，並用 `cscript` 跑 `handler.vbs`，最後的 `Run` 換成印出；真正的
`HKLM:\SOFTWARE\Classes\mousecal` 不會被寫入。

## 已知限制與待處理

- 只用指標鎖定（沒有原始輸入）時，結果可能包含系統的滑鼠加速；網頁會說明，並請 Windows 使用者關掉「增強指標
  的精確度」。
- 部分 Easy Anti-Cheat 遊戲執行時會忽略 Raw Accel（見 Raw Accel issue
  [#304](https://github.com/RawAccelOfficial/rawaccel/issues/304)、
  [#306](https://github.com/RawAccelOfficial/rawaccel/issues/306)、
  [#318](https://github.com/RawAccelOfficial/rawaccel/issues/318)）。這些玩家請改用轉滑鼠的方式。
- Windows Defender 有時會把 Raw Accel 的 zip 判成有毒
  （[#290](https://github.com/RawAccelOfficial/rawaccel/issues/290)）；腳本只有在官方 SHA256 對得上時才會繼續。
- 旋轉修正的是平均角度。左右揮動差很多（手腕畫弧）時，網頁會警告。

## 授權

MIT 授權，見 `LICENSE`。作者：[Hydr0neFN](https://github.com/Hydr0neFN)。
