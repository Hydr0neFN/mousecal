[English](README.md) · **繁體中文**

# mousecal

滑鼠明明橫著揮，游標卻一路往上飄。這個靜態網頁量出它到底歪幾度，再幫你修正：Windows 用軟體修，其他系統就把手上的滑鼠轉一下。

網頁預設繁體中文，上方可切換英文。部署的網址寫在 `commands.js` 的 `SITE_BASE`。

![結果畫面：+4.2 度、誤差 0.4 度，旁邊有量角器，文字寫著「你往右揮時會往上偏 4.2°」](docs/img/result-zh.png)

*畫面上是編造的示範結果，不是實際量到的。*

## 量角度

點一下方框，照平常瞄準的手勢左右揮。一輪 10 秒，輪與輪之間重新握一次滑鼠。至少量 3 輪，誤差降到 0.5 度以下就停，最多量到 8 輪。

`theta = atan2(-dy, dx)`，換算到 (-90, 90]，螢幕的 y 軸向下。正值代表往右揮時游標往**上**偏。

## 修正

- **Windows：** 下載 `mousecal-setup-<角度>.cmd`。它會安裝 [Raw Accel](https://github.com/RawAccelOfficial/rawaccel)，把「Degrees of rotation」設成你的角度（Raw Accel 以螢幕上的順時針為正，所以填的值就是 `+theta`）。通常不用重開機。如果驅動程式本來就有旋轉角度，新量到的值會加上去，因為瀏覽器量到的是已經修正過的移動。
- **Mac，或不想裝東西：** 把滑鼠本體轉 theta 度；theta 為正時，從上往下看是逆時針。只轉滑鼠墊沒有用。

修完再量一次。軟體修在 1 度以內、轉滑鼠在 2 度以內，網頁就判定修好了。

這個專案不散布 Raw Accel。`setup.ps1` 從它的官方 GitHub 發行頁下載固定版本 v1.7.1 的 zip，zip 本身和裡面 24 個檔案都會核對 SHA256。

## 下載的那個檔案做了什麼

```mermaid
flowchart TD
  A["mousecal-setup-4.2.cmd<br>在你的瀏覽器裡產生"] --> B["要求系統管理員權限（UAC）"]
  B --> C["開一個只有管理員能寫的新資料夾"]
  C --> D["從網站下載 setup.ps1"]
  D --> E{"SHA256 跟檔案裡<br>記的一樣嗎？"}
  E -- 不一樣 --> F["什麼都不執行，刪掉資料夾"]
  E -- 一樣 --> G["setup.ps1 安裝 Raw Accel，<br>寫入旋轉角度"]
```

它還會關掉 Windows 的「增強指標的準確性」（那就是滑鼠加速，會讓量測失準），並記下原本的值供解除安裝時還原。檔案複製完之後如果失敗，會整個退回去。安裝後註冊 `mousecal://` 連結，下次重量、套用或解除安裝，按一下確認就好。

**信任問題。** 跟任何安裝程式一樣，最終要信的是網站：啟動檔沒有程式碼簽章，核對雜湊之後，網站給什麼它就執行什麼。兩個檔案都是純文字，可以先看過；也可以跑 `setup.ps1 -DryRun`，它下載、驗證全部做完，系統什麼都不改。細節：[安全性](docs/security.zh-TW.md) · [安裝程式](docs/installer.zh-TW.md) · [一鍵連結](docs/one-click-link.zh-TW.md)。

### 為什麼改成下載檔案

第一版是請使用者把一行 PowerShell 貼進 Win+R。「ClickFix」這類惡意程式叫受害者做的正是同一件事：Microsoft Defender 有專門的偵測，uBlock Origin 也把網頁擋掉。那行指令還留著，收在「進階」裡。

## 騙人的誤差值

最早的誤差算法把每一次揮動當成彼此獨立。實際上手會慢慢飄，所以畫面上的誤差小了 2 到 3 倍。現在改取舊算法和「每 2 秒一段」估計值中較大的那個。每次重新握滑鼠，手的姿勢也會有一點不同，所以要分好幾輪量，也不會因為三輪剛好很接近就宣布誤差極小。測試裡用手會飄的 Monte Carlo 模擬，檢查顯示的誤差跟實際的分散程度對不對得上。

## 限制

- Raw Accel 有幾個尚未解決的回報：在 Fortnite、Apex Legends、Rust 裡沒有作用（[#304](https://github.com/RawAccelOfficial/rawaccel/issues/304)、[#306](https://github.com/RawAccelOfficial/rawaccel/issues/306)、[#318](https://github.com/RawAccelOfficial/rawaccel/issues/318)）。玩這些遊戲就改用轉滑鼠的方法。
- v1.7.1 的 zip 有人回報被 Windows Defender 當成病毒（[#290](https://github.com/RawAccelOfficial/rawaccel/issues/290)）。官方的 SHA256 對得上，腳本才會繼續。
- 指標鎖定拿不到原始移動資料時，量到的值可能混進作業系統的滑鼠加速，網頁會提醒。
- 旋轉只能修正平均角度。左揮和右揮差很多（手腕畫弧）時，網頁會警告。
- 一鍵連結靠 VBScript，而微軟已經宣布淘汰它。按鈕哪天失效了，改用下載檔或指令。

## 開發

網頁不用建置，用 http 提供整個資料夾就好（ES module 不能從 `file://` 載入）。

```bash
node --test test/*.mjs         # 網頁邏輯與啟動檔文字；不會真的執行任何啟動檔
node tools/build-setup.mjs     # 重新產生 setup.ps1、settings-template.js、setup-hash.js
powershell -NoProfile -ExecutionPolicy Bypass -File test\setup.test.ps1   # Windows
```

`setup.ps1` 的原始碼是 `tools/setup.src.ps1`，產生出來的檔案不要手改。網站放在 Cloudflare Pages（專案名稱 `mousecal`）。部署時把 `index.html`、`style.css`、網頁模組（`*.js`）、`setup.ps1`、`_headers` 和 `fonts/` 複製到 `dist/`，再跑 `npx wrangler pages deploy dist --project-name mousecal`。`_headers` 的作用是讓 `setup.ps1` 用純文字格式回傳。

**要 fork：** 改 `commands.js` 的 `SITE_BASE` 和 `tools/setup.src.ps1` 上方的 `$SiteBase`，再重新建置。`test/site.test.mjs` 會檢查兩邊一致，以及 Win+R 指令沒超過 259 個字元。

授權 Apache-2.0，見 [LICENSE](LICENSE)。作者 [Hydr0neFN](https://github.com/Hydr0neFN)。此次變更之前的版本仍可依 MIT 授權使用。
