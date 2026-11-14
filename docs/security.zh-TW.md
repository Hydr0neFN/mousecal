# 安全性

這一頁放的是原本在 `README.md` 裡的安全說明。事實沒有變。

- 啟動檔執行的是網站送出的 `setup.ps1`，所以跟任何安裝程式一樣，網站就是信任的根。防護措施：站長自己的網域
  走 HTTPS、腳本在 GitHub 上公開、啟動檔拿頁面上部署的 `setup.ps1` 的 SHA256 比對下載內容（只部署一半的網站
  或被換掉的檔案都會被擋）、setup.ps1 下載的每個東西都用 SHA256 釘住（zip 和裡面每個檔案），或是必須帶
  Microsoft 簽章；你也可以先讀過這兩個檔案，或用 `-DryRun` 跑 setup.ps1。啟動檔沒有程式碼簽章。
- 啟動檔是在 `%ProgramData%` 下一個全新的、只有系統管理員能寫的資料夾（`mousecal-dl-<guid>`）裡下載、驗證
  並執行 setup.ps1，不會用 `%TEMP%` 或 Downloads 資料夾，因為它做的時候已經提升權限了。
- 提升權限之後，不會從使用者可寫的位置執行任何東西：zip 在記憶體裡算雜湊，再放到只有系統管理員能寫的
  資料夾；驗證腳本和它載入的 DLL 不是在那裡，就是在 Program Files 下。
- 已知限制（可接受）：安裝用的 mutex `Global\mousecal-setup` 只是一般的具名 mutex，本機其他程式可以搶先建立，
  讓真正的安裝回報「another mousecal setup is running」（只會造成服務中斷，沒辦法讓安裝程式做別的事）。重開機
  或結束那個程式就好。
- `-DryRun` 例外：它不提升權限、不改任何東西，而且在 `%TEMP%` 裡暫存。正式安裝不會從 `%TEMP%` 執行或載入
  任何東西。
- 解除安裝只動擁有權標記裡寫的、這支工具裝的東西。標記檔是
  `<ProgramFilesDir>\RawAccel\RawAccel\.mousecal-installed`，JSON 內容
  `{"tool":"mousecal","installedDriver":true,"createdAppDir":true,"version":"1"}`（純文字 `mousecal` 也接受，
  當成舊版標記，代表兩個旗標都是 true）；安裝時若關掉「增強指標的精確度」，裡面還會多一組
  `"pointerPrecision":{"MouseSpeed":"1","MouseThreshold1":"6","MouseThreshold2":"10"}`（原始值）。
- `mousecal://` 網址通訊協定（見 [one-click-link.zh-TW.md](one-click-link.zh-TW.md)）每次都會先確認，只支援
  套用（|m| <= 20，結果在 +-45 以內）和解除安裝，組任何命令列之前先驗過連結，而且它的檔案和登錄機碼只有
  系統管理員寫得進去。
- Raw Accel 是第三方的核心驅動程式（有 Microsoft 簽章）。有些反作弊程式不喜歡這類驅動程式；見
  [已知限制與待處理](../README.zh-TW.md#已知限制與待處理)。
