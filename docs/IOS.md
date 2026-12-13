# 装到 iPhone 上

先说结论：**这个项目本身是纯网页（HTML/CSS/JS），没有原生代码**。所以：

- ✅ **能做到**：做成 PWA，在 iPhone 上「添加到主屏幕」，有图标、全屏、断网可用——体验接近 App。
- ❌ **做不到（在我这边）**：直接给你一个 `.ipa` 安装包。`.ipa` 必须有 Mac + Xcode + 苹果签名证书才能产出并装进手机，我这里既没有 Mac 也没有你的开发者证书。

下面三条路，按推荐顺序。

---

## 路线 1：PWA（免费，推荐）

项目里已经配好 PWA 所需文件：

| 文件 | 作用 |
| --- | --- |
| `manifest.webmanifest` | 应用名、图标、全屏（standalone）、主题色 |
| `sw.js` | Service Worker：首屏资源全部缓存，之后断网可用 |
| `assets/icons/*.png` | 192/512/180 图标（主屏幕图标） |
| `index.html` | 已加 `apple-mobile-web-app-*` 与 `apple-touch-icon` |

### 关键前提：必须用 HTTPS 打开

iOS 只在 **HTTPS** 下允许 Service Worker（离线）和麦克风（口语跟读）。`file://` 和普通 `http://192.168.x.x` 都不行。

三种拿 HTTPS 的办法：

1. **Tailscale Serve（最省事，你机器上已经装了 Tailscale）**
   ```powershell
   node tools/serve.cjs 8080
   tailscale serve --bg 8080
   ```
   然后手机（同一 tailnet）访问 `https://<机器名>.<你的tailnet>.ts.net/`。
   这是真证书 + 真 HTTPS，SW 和麦克风都能用。

2. **静态托管**：把这个目录推到 GitHub Pages / Cloudflare Pages / Netlify，拿到 `https://xxx.pages.dev`。注意 `assets/characters/` 是官方素材，**不要公开托管**（见 README 版权说明）。

3. **自己搭 HTTPS**：有域名 + 证书的话，用任意静态服务器。

### 安装步骤（iPhone Safari）

1. Safari 打开上面的 HTTPS 地址
2. 点底部 **分享** → **添加到主屏幕**
3. 主屏幕出现「日语学习」图标，点开是全屏无地址栏
4. 第一次打开会缓存资源；之后开飞行模式也能用（AI 识别/TTS 除外）

### 装好之后的差异

| 能力 | 状态 |
| --- | --- |
| 背单词 / 语法 / 阅读 / 听力 / 速刷 | ✅ 完全离线 |
| 学习记录（localStorage） | ✅ 但建议定期「导出」备份（iOS 清理策略可能清数据） |
| 日语朗读（TTS） | ✅ 用系统 Kyoko 音色 |
| 录音 + 识别 + 发音评分 | ✅ 需 HTTPS + 允许麦克风 |
| AI 判分 / 写故事 / 对话 | ✅ 需联网 + 你自己填接口 |

---

## 路线 2：Capacitor 打包成真 App（需要 Mac）

想把网页塞进一个原生壳、生成 Xcode 工程：

```bash
npm init -y
npm i @capacitor/core @capacitor/cli @capacitor/ios
npx cap init "日语学习" com.example.jptutor --web-dir=.
npx cap add ios
npx cap open ios
```

然后在 Xcode 里签名、连手机、Run。要求：

- **一台 Mac**（Xcode 只能跑在 macOS）
- **Apple ID**：免费账号可以装到自己的 iPhone，但**证书 7 天过期**，到期要重新 Run 一次
- 或者 **$99/年 开发者账号**：证书 1 年，可 TestFlight 分发

这条路能在 App Store 上架，也能调用更多原生能力（后台播放、离线音频包等）。代价是要 Mac + 每年费用。

---

## 路线 3：侧载（AltStore / SideStore）

用别人的签名工具把 `.ipa` 装进手机，本质上还是需要：

- 一个 `.ipa`（得先按路线 2 用 Mac 打出来）
- 一个 Apple ID 用于重签
- 每 7 天连电脑/同一 Wi-Fi 重签一次

**不适合长期用**，只适合临时试。

---

## 我建议怎么走

1. 先用 **Tailscale Serve + 添加到主屏幕**（10 分钟，零成本），在真机上试一周
2. 如果发现「离线音频包 / 后台播放 / 通知提醒」这类原生能力确实需要，再考虑路线 2
3. 无论哪条，`assets/characters/` 的官方图和词库/语法数据都**不要随包公开分发**（版权与许可问题见 README）

---

## 手机上的已知适配点

- 已加 `viewport-fit=cover`，刘海屏不会挡内容
- 窄屏（≤480px）已加断点：卡片字号、弹窗宽度、标签栏横向滚动
- 口语页录音按钮在 iOS 上首次点击会弹麦克风授权，允许后即可
- iOS 的 `speechSynthesis` 音色较少（通常只有 Kyoko），角色音色差异会比 Windows 小
