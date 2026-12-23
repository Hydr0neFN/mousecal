// Static checks of the page: copied commands, translations, no leftovers in shipped files.
// Run: node --test test/site.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SITE_BASE, installCommand, uninstallCommand, formatRotation, applyUrl, uninstallUrl, ONE_CLICK_MAX } from '../commands.js';
import * as A from '../analysis.js';
import { STRINGS } from '../i18n.js';
import { serializeStore } from '../store.js';

const { RUNS } = A;

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(web, f), 'utf8');

test('install / uninstall commands fit the Win+R dialog and match the documented shape', () => {
  for (const r of [8.2, -3.1, 0, 45, -45, 12.34]) {
    const c = installCommand(r);
    assert.ok(c.length < 259, `${c.length} chars`);
    assert.ok(c.startsWith('powershell -NoProfile -ExecutionPolicy Bypass -Command "try{& ([scriptblock]::Create((irm '));
    assert.ok(c.endsWith(` -Measured ${formatRotation(r)}}catch{$_;Read-Host 'Press Enter'}"`));
    assert.ok(c.includes(SITE_BASE + '/setup.ps1'));
  }
  assert.equal(installCommand(8.2), "powershell -NoProfile -ExecutionPolicy Bypass -Command \"try{& ([scriptblock]::Create((irm https://mousecal.hydr0negnetwork.de/setup.ps1))) -Measured 8.2}catch{$_;Read-Host 'Press Enter'}\"");
  assert.ok(uninstallCommand().includes(' -Uninstall}catch{') && uninstallCommand().length < 259);
  assert.equal(formatRotation(-0.04), '0.0');
  assert.throws(() => installCommand(45.5));
  assert.throws(() => installCommand(NaN));
});

test('setup.ps1 site constant matches the page constant', () => {
  const m = /\$SiteBase\s*=\s*'([^']+)'/.exec(read('setup.ps1'));
  assert.ok(m, 'no $SiteBase in setup.ps1');
  assert.equal(m[1], SITE_BASE);
});

test('both languages have the same keys, and every key used in index.html exists', () => {
  const zh = Object.keys(STRINGS.zh).sort(), en = Object.keys(STRINGS.en).sort();
  assert.deepEqual(zh, en);
  const html = read('index.html');
  const used = [...html.matchAll(/data-i18n(?:-html)?="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(used.length > 40);
  for (const k of used) assert.ok(k in STRINGS.zh, `missing key ${k}`);
  const app = read('app.js');
  for (const m of app.matchAll(/\bt\('([A-Za-z0-9]+)'/g)) assert.ok(m[1] in STRINGS.zh, `app.js uses missing key ${m[1]}`);
});

test('Chinese strings are Traditional (no common Simplified-only characters); English has no CJK', () => {
  const simplified = /[这个为们测门来时说对问发开关电线级与专东严两丝丢乐习书买乱争亏亚产亲优儿兴养内决况准凉则刚创别动务区医华单卖却厂历县参双变叶号叹启员响围图场坏块处备头夹夺奋妇孙学宁实宝宽对导将层岁带师帮广庆应开张强录总恶惊户执扩扫扬换损摇数断时显晒晚暂书术机杀杂极构样检楼横欢欧归残毕气汇汉沟没泽测济浅测浓温湾满滤灭灯灵点热爱状犹猪献现环琐电画异盖盘睁码础确离种积称穷窃笔签简类粮紧纠红纪约级细织终组结绝绞统继续绿维缘编缩网罗罚职联聪肃脑脚脏舰艺节获蓝虑补袜见观规视览觉计订认讨让训议讯记讲许论设访证评识诉词译试话该详语误说请读调谁谈谢谱贝负贡财责贤败货质购贯贴贵贸费资赏赔赖赚赛赞赵趋跃踪车轮软轻载轿较辅辆输边迁过运还这进远违连迟选递逻遗邮邻郑释针钉钟钢钥钱铁铃铜银链锁锅错键锻镜长闭问闲间闷队阳阴阶际陆陈险随隐难雾静颗领频题颜风飞饭饮馆马驱验骑鱼鲜鸟麦黄齐齿龙]/;
  for (const [k, v] of Object.entries(STRINGS.zh)) assert.ok(!simplified.test(v), `zh.${k} has Simplified characters: ${v}`);
  for (const [k, v] of Object.entries(STRINGS.en).filter(([k]) => k !== 'langBtn')) assert.ok(!/[\u3400-\u9fff]/.test(v), `en.${k} contains CJK`);
});

test('windows-path copy stays within the user-approved claims', () => {
  const all = JSON.stringify(STRINGS);
  assert.ok(/CS2/.test(all));
  assert.ok(/Easy Anti-Cheat/.test(all));
  assert.ok(!/Call of Duty|Warzone/i.test(all));
  for (const n of ['issues/304', 'issues/306', 'issues/318', 'issues/290']) assert.ok(all.includes(n), n);
});

test('shipped files contain no personal names/paths or vendor-specific content', () => {
  const bad = [['Ruanyou', 'yi'].join(''), 'C:\\\\Users', 'C:/Users', ['Ra', 'zer'].join(''), ['Syn', 'apse'].join('')];
  const personal = bad;
  const skipDirs = new Set(['test', 'node_modules', '.git']);
  const files = [];
  (function walk(d) {
    for (const n of readdirSync(d)) {
      const p = path.join(d, n);
      if (statSync(p).isDirectory()) { if (!skipDirs.has(n)) walk(p); } else files.push(p);
    }
  })(web);
  assert.ok(files.length > 8);
  for (const f of files) {
    const txt = readFileSync(f, 'utf8');
    for (const b of personal) assert.ok(!txt.includes(b), `${path.relative(web, f)} contains ${b}`);
  }
});

test('page keeps no record of applied rotation and no "applied" editor (F4)', () => {
  const app = read('app.js'), html = read('index.html');
  assert.ok(!/S\.applied|inpApplied|applied:/.test(app), 'app.js still tracks applied rotation');
  assert.ok(!html.includes('inpApplied'));
  const saved = /localStorage\.setItem\([^)]*JSON\.stringify\(\{([^}]*)\}\)/.exec(app);
  assert.ok(!saved, 'storage is written through serializeStore only');
  const st = read('store.js');
  const ser = /JSON\.stringify\(\{([^}]*)\}\)/.exec(st);
  assert.ok(ser && !/applied|rotation|theta/i.test(ser[1].replace('pendingApply', '')), 'storage holds: ' + (ser && ser[1]));
  // the stored record never feeds the rotation that goes into a command or link
  const m = /function measuredForCommand\(\) \{([\s\S]*?)\n\}/.exec(app);
  assert.ok(m && !/S\.last|S\.before|localStorage|S\.pendingApply/.test(m[1]), 'measuredForCommand reads stored data');
  assert.ok(!installCommand(8.2).includes('-Rotation'));
  assert.ok(installCommand(-45).length < 259 && installCommand(-45).includes('-Measured -45.0}catch{'));
});

test('setup.ps1 is ASCII only and pins every file', () => {
  const s = read('setup.ps1');
  assert.ok(!/[^\x00-\x7F]/.test(s));
  const rows = read('tools/zip-files.txt').trim().split(/\r?\n/);
  assert.equal(rows.length, 24);
  for (const r of rows) assert.ok(s.includes(r), 'setup.ps1 lacks pinned row ' + r);
});

// F6: a failing download must leave the window open with the error visible. The command is
// run exactly as the Win+R dialog would hand it to CreateProcess (verbatim command line), but
// pointed at a host that cannot exist - never at the real site.
test('copied command on a dead host shows the error and waits for Enter (Windows PowerShell 5.1)', { skip: process.platform !== 'win32' }, async () => {
  for (const cmd of [installCommand(-12.3, 'https://mousecal.invalid'), uninstallCommand(false, 'https://mousecal.invalid'), uninstallCommand(true, 'https://mousecal.invalid')]) {
    assert.ok(cmd.length < 259);
    const rest = cmd.slice('powershell '.length);
    const child = spawn('powershell.exe', [rest], { windowsVerbatimArguments: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    const exited = new Promise((res) => child.on('exit', res));
    // wait until the error text appears (Read-Host's prompt itself is not echoed to a pipe)
    const t0 = Date.now();
    while (!/could not be resolved|remote name/i.test(out) && Date.now() - t0 < 20000) await new Promise((r) => setTimeout(r, 200));
        assert.ok(/mousecal.invalid|remote name|resolved|ResponseStatus|Unable|無法/i.test(out), 'no download error shown: ' + out);
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(child.exitCode, null, 'the window would have closed before the user could read the error');
    child.stdin.write(String.fromCharCode(13, 10));
    child.stdin.end();
    await Promise.race([exited, new Promise((r) => setTimeout(r, 10000))]);
    if (child.exitCode === null) child.kill();
    assert.equal(child.exitCode, 0);
  }
});

// ---- mousecal:// one-click links (handler lives in setup.ps1; tested for real in test/setup.test.ps1)
test('one-click links have exactly the shapes the handler accepts', () => {
  const vbsCharset = /^[A-Za-z0-9:/?=.&-]+$/;
  const handlerApply = /^mousecal:(?:\/\/)?apply\/?\?m=(-?[0-9]{1,2}(\.[0-9]{1,2})?)\/?$/;
  for (const th of [8.2, -3.1, 0, 20, -20, 0.04, -0.04, 12.34, 19.96]) {
    const u = applyUrl(th);
    assert.ok(vbsCharset.test(u) && u.length <= 64, u);
    const m = handlerApply.exec(u);
    assert.ok(m, u);
    assert.equal(m[1], formatRotation(th)); // one decimal, same as the install command
    assert.ok(Math.abs(Number(m[1])) <= ONE_CLICK_MAX);
  }
  assert.equal(applyUrl(8.2), 'mousecal://apply?m=8.2');
  assert.equal(applyUrl(-0.04), 'mousecal://apply?m=0.0');
  assert.equal(uninstallUrl(), 'mousecal://uninstall');
  assert.ok(vbsCharset.test(uninstallUrl()));
  // beyond the handler's +-20 limit (also after rounding to one decimal) and non-numbers are refused
  for (const bad of [20.05, -20.06, 21, 45, NaN, Infinity]) assert.throws(() => applyUrl(bad));
});

test('page wiring: one-click apply + uninstall buttons, download fallback, no blur branching', () => {
  const html = read('index.html'), app = read('app.js');
  for (const id of ['btnApply', 'oneClickMsg', 'ocUrl', 'btnOneClickUn', 'oneClickUnMsg', 'unUrl', 'btnCopyInstall', 'btnCopyUninstall', 'cmdInstall', 'cmdUninstall', 'manualSteps', 'unManual', 'remeasureBar', 'welcome', 'btnDownload', 'btnFallbackDownload']) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  assert.ok(/applyUrl\(/.test(app) && /uninstallUrl\(/.test(app));
  // the link is opened without branching on blur / visibility; the download is only offered after 3 s (see launcher.test.mjs)
  assert.ok(!/addEventListener\('blur'|visibilitychange|document\.hidden/.test(app), 'must not branch on blur');
  assert.ok(/FALLBACK_DELAY_MS = 3000/.test(app));
  assert.ok(STRINGS.zh.btnApply === '套用修正' && STRINGS.zh.btnOneClickUn === '解除安裝');
  assert.ok(!html.includes('id="btnOneClick"') && !('firstTitle' in STRINGS.zh), 'separate first-install / one-click buttons are gone');
  // the copy-command flow is still there (now under Advanced as "only copy")
  assert.ok(/copyText\(installCommand\(measuredForCommand\(\)\)/.test(app));
  assert.ok(html.indexOf('id="btnCopyInstall"') > html.indexOf('id="advanced"'));
});

test('setup.ps1 carries the handler: link validation before any command line, only two actions, confirm, local copy', () => {
  const s = read('setup.ps1');
  assert.ok(s.includes('Register-UrlProtocol') && s.includes('Unregister-UrlProtocol'));
  assert.ok(s.includes('HKLM:\\SOFTWARE\\Classes\\mousecal'));
  // the VBS check precedes the line that builds the command
  const vbs = /\$HandlerVbsText = @'\r?\n([\s\S]*?)\r?\n'@/.exec(s);
  assert.ok(vbs, 'no handler.vbs text');
  const v = vbs[1];
  assert.ok(v.indexOf('re.Test(url)') > 0 && v.indexOf('re.Test(url)') < v.indexOf('cmd ='));
  assert.ok(v.includes('"^[A-Za-z0-9:/?=.&-]+$"') && /Len\(url\) > 64/.test(v));
  assert.ok(v.includes('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File'));
  const ps1 = /\$HandlerPs1Text = @'\r?\n([\s\S]*?)\r?\n'@/.exec(s);
  assert.ok(ps1, 'no handler.ps1 text');
  assert.ok(/function ConvertFrom-MousecalUrl/.test(ps1[1]) && /function Show-Confirm/.test(ps1[1]) && /function Show-Result/.test(ps1[1]) && /function Invoke-Elevated/.test(ps1[1]));
  assert.ok(/'YesNo' 'Question' 'Button2'/.test(ps1[1]), 'confirmation must default to No');
  assert.ok(/-Verb RunAs/.test(ps1[1]) && /MOUSECAL_NO_MAIN/.test(ps1[1]));
});

test('docs/one-click-link documents the protocol, its limits and how uninstall removes it', () => {
  const r = read('docs/one-click-link.md');
  for (const needle of ['mousecal://', 'mousecal://apply?m=', 'mousecal://uninstall', 'handler.vbs', 'handler.ps1', 'HKLM\\SOFTWARE\\Classes\\mousecal', 'handler.log']) {
    assert.ok(r.includes(needle), 'docs/one-click-link.md lacks ' + needle);
  }
});

test('docs: node test glob, VBScript deprecation + copy-command fallback, per-user handler log, lock and ACL notes', () => {
  const readme = read('README.md'), r = read('docs/one-click-link.md'), installer = read('docs/installer.md');
  assert.ok(readme.includes('node --test test/*.mjs'), 'test glob missing');
  assert.ok(!readme.includes('node --test test/analysis.test.mjs test/site.test.mjs'), 'old explicit test list still there');
  assert.match(r, /VBScript[\s\S]{0,200}deprecated/);
  assert.match(r, /copy-command method[\s\S]{0,200}neither the handler nor VBScript/);
  assert.ok(r.includes('%LOCALAPPDATA%\\mousecal\\handler.log') && !r.includes('%ProgramData%\\mousecal\\handler.log'), 'handler log location');
  assert.ok(installer.includes('Global\\mousecal-setup') && installer.includes('.staging\\<guid>'), 'mutex / staging notes');
});

test('example result is gone; result / fix stay hidden until a real measurement', () => {
  const html = read('index.html'), app = read('app.js');
  assert.ok(!/example/i.test(app) && !/example/i.test(html));
  assert.ok(!readdirSync(web).includes('example.js'));
  for (const id of ['result', 'fix', 'advanced']) assert.ok(new RegExp(`id="${id}"[^>]*hidden`).test(html), id);
  assert.ok(app.includes("for (const id of ['result', 'fix', 'advanced']) $(id).hidden = !has"));
});

test('instructions no longer mention Esc / Enter; Enter / Space cannot stop a measurement', () => {
  for (const lang of ['zh', 'en']) {
    for (const k of ['ms1', 'ms2', 'ms3', 'padHint', 'statusMeasuring', 'statusReady']) {
      assert.ok(!/Esc|Enter/.test(STRINGS[lang][k]), `${lang}.${k}`);
    }
  }
  assert.ok(!/addEventListener\('keydown', onKey/.test(read('app.js')));
});

test('user-facing zh text has no math notation like |角度| or <=', () => {
  for (const [k, v] of Object.entries(STRINGS.zh)) assert.ok(!/\|[^|]*\||≤|<=|≥/.test(v), `zh.${k}: ${v}`);
});

test('timing: 10 s from the first movement, extension up to 20 s, trimmed analysis', () => {
  const app = read('app.js');
  assert.ok(/BASE_MS = 10000/.test(app) && /MAX_MS = 20000/.test(app));
  assert.ok(/analyzeTimed\(/.test(app));
});

test('sticky bar respects safe-area insets and the page gets bottom padding', () => {
  const css = read('style.css');
  assert.ok(/env\(safe-area-inset-bottom\)/.test(css) && /body\.has-bar\s*\{[^}]*padding-bottom/.test(css));
  assert.ok(/viewport-fit=cover/.test(read('index.html')));
});

test('no pass / fail verdict wording; positive "already fixed" only; number sits under the apply button', () => {
  for (const lang of ['zh', 'en']) {
    for (const k of ['verdictPass', 'verdictFail', 'failNextWin', 'failNextPhys', 'failNextAny', 'warnLow', 'warnInconsistent']) {
      assert.ok(!(k in STRINGS[lang]), `${lang}.${k} should be gone`);
    }
  }
  for (const [k, v] of Object.entries(STRINGS.zh)) assert.ok(!/過關|通過|還沒過|沒有藏東西|合格/.test(v), `zh.${k}: ${v}`);
  for (const [k, v] of Object.entries(STRINGS.en)) assert.ok(!/\bpass\b|\bPass!|Not yet|nothing hidden/i.test(v), `en.${k}: ${v}`);
  assert.equal(STRINGS.zh.discTitle, '這個安裝程式會做什麼');
  assert.equal(STRINGS.zh.goodNow, '已經修好了 ✓');
  assert.equal(STRINGS.zh.applyAmount, '會修正 {r}°');
  assert.equal(STRINGS.zh.applyAmountAgain, '會再微調 {r}°');
  const html = read('index.html'), app = read('app.js');
  assert.ok(!/verdictBox|btnFailApply|failNext/.test(html + app));
  assert.ok(html.indexOf('id="btnApply"') < html.indexOf('id="applyAmount"'));
  assert.ok(/A\.verdict\(th, 'software'\)/.test(app) && /A\.verdict\(th, 'physical'\)/.test(app));
});

test('shaky note: gentle hint with a re-measure button, driven by isShaky, never disables install', () => {
  const html = read('index.html'), app = read('app.js');
  assert.ok(html.includes('id="shakyBox"') && html.includes('id="btnShaky"'));
  assert.ok(/A\.isShaky\(/.test(app) && app.includes("'btnShaky'"));
  assert.equal(STRINGS.zh.shakyNote, '每次揮動或每一輪的結果落差比較大，數字可能不太準。');
  assert.ok(/swipes or the rounds/i.test(STRINGS.en.shakyNote));
  assert.equal(STRINGS.zh.btnShakyRemeasure, '再量一次（建議）');
  assert.ok(!/btnApply'\)\.disabled\s*=.*isShaky/.test(app));
});

test('raw-data CSV download: collapsed developer details, memory only, Blob + download link', () => {
  const html = read('index.html'), app = read('app.js');
  const dev = /<details class="dev">[\s\S]*?<\/details>/.exec(html);
  assert.ok(dev && !/\sopen[\s>]/.test(dev[0].split('>')[0] + '>'), 'closed by default');
  assert.ok(dev[0].includes('id="btnDownloadCsv"') && dev[0].includes('id="csvInfo"'));
  assert.ok(html.indexOf('class="stats"') < html.indexOf('class="dev"'), 'inside the details section');
  assert.equal(STRINGS.zh.btnDownloadCsv, '下載這次的原始資料（CSV）');
  assert.equal(STRINGS.zh.devTitle, '開發者選項');
  assert.ok(/capturesToCsv\(/.test(app) && /captureFilename\(/.test(app) && /new Blob\(/.test(app));
  const store = read('store.js');
  assert.ok(!/capture/.test(store) && !/serializeStore\([^)]*capture/.test(app), 'raw samples are not persisted');
  const save = /function save\(\)[\s\S]*?\n\}/.exec(app)[0];
  assert.ok(!/capture|samples/.test(save));
});

test('uninstall command / link carry the pointer-precision restore option only when asked', () => {
  const plain = uninstallCommand(), restore = uninstallCommand(true);
  assert.equal(uninstallCommand(false), plain);
  assert.ok(plain.includes(' -Uninstall}catch{') && !plain.includes('RestorePointerPrecision'));
  assert.ok(restore.includes(' -Uninstall -RestorePointerPrecision}catch{'), restore);
  assert.ok(plain.length < 259 && restore.length < 259, `${plain.length} / ${restore.length} chars`);
  assert.equal(uninstallCommand('https://x.invalid'), plain, 'only a real true restores');
  assert.equal(uninstallUrl(), 'mousecal://uninstall');
  assert.equal(uninstallUrl(false), 'mousecal://uninstall');
  assert.equal(uninstallUrl(true), 'mousecal://uninstall?epp=1');
  const vbsCharset = /^[A-Za-z0-9:/?=.&-]+$/;
  assert.ok(vbsCharset.test(uninstallUrl(true)) && uninstallUrl(true).length <= 64);
});

test('footer checkbox (checked by default) feeds the uninstall button and the copied command; disclosure line added', () => {
  const html = read('index.html'), app = read('app.js');
  assert.ok(/<input type="checkbox" id="unRestoreEpp" checked>/.test(html));
  assert.ok(html.indexOf('id="unRestoreEpp"') > html.indexOf('<footer') && html.indexOf('id="unRestoreEpp"') < html.indexOf('id="btnOneClickUn"'), 'in the footer uninstall area, above the button');
  assert.equal(STRINGS.zh.unRestoreEpp, '同時把『增強指標的精確度』改回原本的設定');
  assert.ok(/Enhance pointer precision/.test(STRINGS.en.unRestoreEpp));
  assert.equal(STRINGS.zh.disc9, '關掉 Windows 的『增強指標的精確度』（滑鼠加速），讓不讀原始輸入的遊戲也沒有加速；原本的設定會記下來，解除安裝時可以改回。');
  assert.ok(/Enhance pointer precision/.test(STRINGS.en.disc9));
  assert.ok(html.includes('data-i18n="disc9"'));
  assert.ok(/uninstallUrl\(restoreEpp\(\)\)/.test(app) && /uninstallCommand\(restoreEpp\(\)\)/.test(app), 'the one-click button and the copied command both follow the checkbox');
  assert.ok(/'change', \(\) => \{ refreshUninstall\(\)/.test(app));
});

test('copy that fails or is blocked is never reported as copied; the command is shown pre-selected with a Ctrl+C hint', async () => {
  const app = read('app.js');
  // run the real selectNode + copyQuiet against stubs
  const src = /function selectNode[\s\S]*?\n\}\n/.exec(app)[0] + /const CLIPBOARD_TIMEOUT_MS[\s\S]*?\n\}\n/.exec(app)[0];
  const make = ({ write, secure = true, exec = () => false, visible = true }) => {
    const node = { select() {}, focus() {}, offsetParent: visible ? {} : null };
    const nav = write ? { clipboard: { writeText: write } } : {};
    const f = new Function('navigator', 'window', 'document', src + '; return copyQuiet;')(nav, { isSecureContext: secure }, { execCommand: exec });
    return () => f('some command', node);
  };
  assert.equal(await make({ write: async () => {} })(), true, 'resolved write');
  assert.equal(await make({ write: async () => { throw new Error('NotAllowedError'); } })(), false, 'rejected write');
  assert.equal(await make({ write: () => { throw new Error('blocked'); } })(), false, 'synchronous exception');
  assert.equal(await make({ write: () => Promise.reject(new Error('blocked')) })(), false, 'rejected promise');
  assert.equal(await make({ write: () => new Promise(() => {}) })(), false, 'a write that never answers');
  assert.equal(await make({ write: null, exec: () => true, visible: false })(), false, 'execCommand on a hidden node proves nothing');
  assert.equal(await make({ write: null, exec: () => false })(), false, 'execCommand refused');
  assert.equal(await make({ write: null, exec: () => true })(), true, 'execCommand on the visible, selected node');
  assert.equal(await make({ write: async () => { throw new Error('x'); }, exec: () => true })(), true, 'falls back to execCommand when the API fails');
  // the "copied" message is tied to the real outcome
  assert.ok(/say\(msgEl, ok \? 'copied' : 'copySelected'\)/.test(app) && /await copyQuiet\(/.test(app));
  const html = read('index.html');
  assert.equal((html.match(/class="small-note copy-hint" hidden data-i18n="copyHint"/g) || []).length, 1, 'a hint above the (advanced) command boxes');
  assert.equal(STRINGS.zh.copyHint, '請按 Ctrl+C 複製');
  assert.ok(/\$\('psBox'\)\.querySelector\('\.copy-hint'\)\.hidden = ok/.test(app), 'the hint follows the real copy outcome');
  // the notes no longer promise a copy
  assert.ok(!/複製好|同時複製好/.test(STRINGS.zh.ocNote + STRINGS.zh.unOneNote) && !/is copied at the same moment/.test(STRINGS.en.ocNote + STRINGS.en.unOneNote));
});

test("a returning visitor sees last time's result and the fix section again, marked as such; a new measurement replaces it", () => {
  const app = read('app.js'), html = read('index.html');
  assert.ok(/S\.result = savedResult\(S\.last\)/.test(app), 'init rebuilds the result from the stored measurement');
  assert.ok(/source: 'saved'/.test(app));
  assert.equal(STRINGS.zh.savedResult, '上次量的結果（{date}）');
  assert.ok(html.includes('id="rdSaved"') && html.includes('id="savedCaution"'));
  assert.ok(/S\.result = \{ res, source: 'measured', remeasured \}/.test(app), 'a new measurement still replaces it');
  assert.ok(/S\.result = null/.test(app), 'start over still clears it');
  // renderAll shows result + fix whenever S.result exists, and the saved one carries theta / se / n
  assert.ok(/const has = !!S\.result;/.test(app));
  const fn = /function savedResult[\s\S]*?\n\}\n/.exec(app)[0];
  assert.ok(/median: l\.theta/.test(fn) && /n: l\.n/.test(fn) && /se: /.test(fn));
  assert.ok(/!l\.runs/.test(fn) && /'low'/.test(fn), 'old record without runs gets low confidence');
});

test('multi-round session: new element ids, i18n keys, and single finishSession path', () => {
  const html = read('index.html'), app = read('app.js');
  for (const id of ['roundBox', 'btnUseNow', 'hudRound', 'hudSoFar', 'roundTable', 'roundNote']) {
    assert.ok(html.includes(`id="${id}"`), `index.html lacks id=${id}`);
  }
  for (const id of ['roundBox', 'hudSoFar', 'roundTable', 'roundNote']) {
    assert.ok(new RegExp(`id="${id}"[^>]*hidden`).test(html), `${id} should start hidden`);
  }
  assert.ok(/id="btnUseNow"[^>]*disabled/.test(html), 'btnUseNow should start disabled');
  const keys = ['roundDone', 'roundNext', 'roundWhy', 'btnUseNow', 'roundAuto', 'roundMax', 'hudRound', 'hudSoFar', 'thRun', 'thAngle', 'thSe', 'thStrokes'];
  for (const lang of ['zh', 'en']) {
    for (const k of keys) assert.ok(typeof STRINGS[lang][k] === 'string' && STRINGS[lang][k].length > 0, `${lang}.${k}`);
  }
  assert.equal((app.match(/A\.sessionResult\(/g) || []).length, 1);
  assert.ok(/function finishSession\([\s\S]*A\.sessionResult\(S\.runs\)/.test(app));
  const endFn = /function endMeasure\(\) \{[\s\S]*?\n\}\n/.exec(app)[0];
  assert.ok(/A\.combineRuns\(S\.runs\)/.test(endFn) && !/\bsave\(\)/.test(endFn), 'intermediate rounds do not call save()');
});

test('fix section shows one card by platform, with a switch', () => {
  const html = read('index.html'), css = read('style.css'), app = read('app.js');
  assert.ok(html.includes('id="btnFixSwitch"') && html.includes('id="uninstallSec"') && html.includes('data-view='));
  assert.ok(!html.includes('data-first'));
  assert.ok(!css.includes('data-first'));
  assert.ok(!/data-first|dataset\.first/.test(app));
  assert.ok(app.includes('fixViewFor(') && app.includes('isWindowsUA('));
  assert.ok(app.includes("$('pathWin').hidden") && app.includes("$('pathPhys').hidden"));
  assert.ok(app.includes("$('advanced').hidden") && app.includes("$('uninstallSec').hidden"));
  const keys = Object.keys(JSON.parse(serializeStore({ lang: 'zh', last: null, path: null, pendingApply: false, installed: false, view: 'win' }))).sort();
  assert.deepEqual(keys, ['installed', 'lang', 'last', 'path', 'pendingApply']);
  assert.ok(!/Mac/.test(STRINGS.zh.physTitle));
  for (const lang of ['zh', 'en']) {
    for (const k of ['switchToPhys', 'switchToWin']) {
      assert.ok(typeof STRINGS[lang][k] === 'string' && STRINGS[lang][k].length > 0, `${lang}.${k}`);
    }
  }
});

test('round progress and next-step line', () => {
  const html = read('index.html'), app = read('app.js');
  for (const id of ['roundDots', 'roundProg', 'rdNextBox', 'rdNext', 'btnGoFix']) {
    assert.ok(html.includes(`id="${id}"`), `index.html lacks id=${id}`);
  }
  assert.ok(/id="rdNextBox"[^>]*hidden/.test(html), 'rdNextBox should start hidden');
  assert.ok(html.includes('data-i18n="ms4"'), 'index.html lacks data-i18n="ms4"');
  assert.ok(html.indexOf('id="roundDone"') < html.indexOf('id="roundDots"') && html.indexOf('id="roundDots"') < html.indexOf('id="roundProg"') && html.indexOf('id="roundProg"') < html.indexOf('id="roundNext"'));
  assert.ok(html.indexOf('id="roundProg"') < html.indexOf('class="round-actions"') && html.indexOf('class="round-actions"') < html.indexOf('id="roundNext"'));
  const btnUseNowTag = /<button[^>]*id="btnUseNow"[^>]*>/.exec(html)?.[0] ?? '';
  assert.ok(/\bbig-cta\b/.test(btnUseNowTag) && !/\bghost\b/.test(btnUseNowTag), 'btnUseNow should have big-cta and not ghost');
  assert.ok(html.indexOf('id="rdSentence"') < html.indexOf('id="rdNextBox"') && html.indexOf('id="rdNextBox"') < html.indexOf('id="rdConf"'));

  const keys = ['ms4', 'roundProgMore', 'roundProgCan', 'roundNextMore', 'btnUseNowSe', 'nextGood', 'nextFixWin', 'nextFixPhys', 'btnGoFix'];
  for (const lang of ['zh', 'en']) {
    for (const k of keys) assert.ok(typeof STRINGS[lang][k] === 'string' && STRINGS[lang][k].length > 0, `${lang}.${k}`);
  }
  assert.ok(STRINGS.zh.ms4.includes(String(RUNS.min)));
  assert.ok(STRINGS.en.ms4.includes(String(RUNS.min)));
  assert.equal(STRINGS.en.applyAmountAgain, 'Will adjust by another {r} deg');

  const roundFn = /function renderRoundBox\(\) \{[\s\S]*?\n\}\n/.exec(app)[0];
  assert.ok(roundFn.includes('A.RUNS.min') && roundFn.includes('A.RUNS.max') && roundFn.includes('A.RUNS.targetSe'));
  assert.ok(!/\b(?:3|8|0\.5)\b/.test(roundFn), 'renderRoundBox should not hardcode 3 / 8 / 0.5');

  const endFn = /function endMeasure\(\) \{[\s\S]*?\n\}\n/.exec(app)[0];
  assert.ok(!/\bsave\(\)/.test(endFn), 'endMeasure still has no save()');
  assert.equal((app.match(/A\.sessionResult\(/g) || []).length, 1);

  const goFix = /\$\('btnGoFix'\)\.addEventListener\('click',[\s\S]*?\}\);/.exec(app);
  assert.ok(goFix, 'btnGoFix click handler missing');
  assert.ok(!/doApply|doDownload|markPending/.test(goFix[0]), 'btnGoFix must not start a fix');
  assert.ok(/scrollIntoView/.test(goFix[0]), 'btnGoFix scrolls to #fix');

  // Behavioral check of renderRoundBox and renderResult with minimal DOM stubs
  const mkEl = () => {
    const classes = new Set();
    const children = [];
    const el = {
      hidden: false, disabled: false, textContent: '', dataset: {}, children,
      classList: {
        add: (c) => classes.add(c),
        toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
        contains: (c) => classes.has(c)
      },
      replaceChildren: (...a) => { children.length = 0; children.push(...a); },
      append: (...a) => { children.push(...a); },
      querySelector: () => actionsEl
    };
    Object.defineProperty(el, 'className', {
      get: () => [...classes].join(' '),
      set: (v) => { classes.clear(); for (const c of String(v).split(/\s+/).filter(Boolean)) classes.add(c); }
    });
    return el;
  };
  let actionsEl = mkEl();
  const els = Object.fromEntries(['roundBox', 'roundDone', 'roundDots', 'roundProg', 'roundNext', 'btnUseNow',
    'rdSaved', 'savedCaution', 'statsBox', 'rdTheta', 'rdSe', 'rdSentence', 'rdNextBox', 'btnGoFix', 'rdNext', 'rdConf', 'roundNote', 'rdWarnings']
    .map((id) => [id, mkEl()]));
  const $ = (id) => els[id];
  const doc = { createElement: () => mkEl() };
  const t = (key, vars) => {
    let s = STRINGS.en[key] ?? key;
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
    return s;
  };
  const num = (v, d = 1) => (v == null || !Number.isFinite(v) ? '--' : v.toFixed(d));
  const signed = (v, d = 1) => (v == null || !Number.isFinite(v) ? '--' : (v > 0 ? '+' : '') + v.toFixed(d));
  const S = { session: 'open', measuring: false, runs: [], result: null, last: null, pendingApply: false };

  const runRoundBox = new Function('$', 'S', 'A', 't', 'signed', 'num', 'document', roundFn + '; return renderRoundBox;')($, S, A, t, signed, num, doc);
  S.runs = [{ median: 4.0, se: 0.8, n: 25 }];
  runRoundBox();
  assert.equal(els.roundDots.children.length, RUNS.min);
  assert.deepEqual(els.roundDots.children.map((d) => d.classList.contains('on')), [true, false, false]);
  assert.equal(els.roundProg.textContent, t('roundProgMore', { left: 2 }));
  assert.equal(els.btnUseNow.textContent, t('btnUseNow'));
  assert.equal(els.roundNext.textContent, t('roundNext', { k: 2 }));
  assert.equal(actionsEl.hidden, true);
  assert.equal(els.btnUseNow.disabled, true);

  S.runs = [{ median: 4.0, se: 1.5, n: 25 }, { median: 2.0, se: 1.5, n: 25 }, { median: 3.0, se: 1.5, n: 25 }];
  runRoundBox();
  const c3 = A.combineRuns(S.runs);
  assert.deepEqual(els.roundDots.children.map((d) => d.classList.contains('on')), [true, true, true]);
  assert.equal(els.roundProg.textContent, t('roundProgCan', { target: '0.5', max: RUNS.max }));
  assert.equal(els.btnUseNow.textContent, t('btnUseNowSe', { se: num(c3.se, 1) }));
  assert.equal(els.roundNext.textContent, t('roundNextMore', { k: 4 }));
  assert.equal(actionsEl.hidden, false);
  assert.equal(els.btnUseNow.disabled, false);

  const resFn = /function renderResult\(\) \{[\s\S]*?\n\}\n/.exec(app)[0];
  let view = 'win';
  const noop = () => {};
  const runResult = new Function('$', 'S', 'A', 't', 'shortDate', 'isSaved', 'num', 'signed', 'fixView', 'document', 'renderDial', 'renderStats', 'renderHist', 'renderHints',
    resFn + '; return renderResult;')($, S, A, t, () => '', () => false, num, signed, () => view, doc, noop, noop, noop, noop);

  const mkRes = (median, confidence, remeasured) => ({
    source: 'measured', remeasured,
    res: { median, se: 0.4, n: 40, confidence, warnings: [], strokes: [], hist: null }
  });
  S.result = mkRes(null, 'insufficient', false);
  runResult();
  assert.equal(els.rdNextBox.hidden, true);

  S.result = mkRes(2.0, 'insufficient', false);
  runResult();
  assert.equal(els.rdNextBox.hidden, true);

  S.result = mkRes(0.8, 'high', true); view = 'win';
  runResult();
  assert.equal(els.rdNextBox.hidden, false);
  assert.equal(els.rdNext.textContent, STRINGS.en.goodNow);
  assert.equal(els.btnGoFix.hidden, true);

  S.result = mkRes(0.8, 'high', false); view = 'win';
  runResult();
  assert.equal(els.rdNextBox.hidden, false);
  assert.equal(els.rdNext.textContent, STRINGS.en.nextGood);
  assert.equal(els.btnGoFix.hidden, true);

  S.result = mkRes(1.5, 'high', false); view = 'win';
  runResult();
  assert.equal(els.rdNextBox.hidden, false);
  assert.equal(els.rdNext.textContent, STRINGS.en.nextFixWin);
  assert.equal(els.btnGoFix.hidden, false);

  view = 'phys';
  runResult();
  assert.equal(els.rdNextBox.hidden, false);
  assert.equal(els.rdNext.textContent, STRINGS.en.nextGood);
  assert.equal(els.btnGoFix.hidden, true);

  S.result = mkRes(3.5, 'high', true); view = 'phys';
  runResult();
  assert.equal(els.rdNextBox.hidden, false);
  assert.equal(els.rdNext.textContent, STRINGS.en.nextFixPhys);
  assert.equal(els.btnGoFix.hidden, false);
});
