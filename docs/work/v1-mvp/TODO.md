# DOMParcel v1 MVP — 实施进度

- 状态：进行中（核心功能、右键菜单分组分割线、切片与高清多页 PDF 右键/快捷键一键粘贴、工作台轻引导、商店素材与发版 CI、全量审查与自动化验证已完成，待 Chrome 实机验收）
- 下一步：在 Chrome `chrome://extensions` 重新加载 `dist/chrome-mv3`，在 ChatGPT 与 Google AI Studio 实测右键菜单分割线、全局粘贴快捷键（`Alt+Shift+V` / `Alt+Shift+P`）、粘贴最新与历史长图切片 / 高清多页 PDF，以及工作台轻引导与切片回填
- 阻塞 / 待确认：无
- 关键入口：`wxt.config.ts`、`src/entrypoints/html-capture.ts`、`src/entrypoints/paste-target.ts`、`src/entrypoints/background.ts`、`src/lib/context-menus.ts`、`src/lib/background-paste.ts`、`src/lib/paste-payload.ts`、`src/lib/paste-injector.ts`、`src/lib/storage.ts`、`store-assets/`、`site/privacy.html`

## 任务清单

- [x] 初始化 WXT + React + TypeScript + Tailwind CSS 工程骨架与 Git 规范
- [x] 实现基于 `@zumer/snapdom` + 扩展后台跨域代理的 HTML 直渲染整图引擎
- [x] 接入 `idb` 实现 7 天自动清理的本地存储，接入 `fflate` 实现全部切片 ZIP 打包
- [x] 接入 `@radix-ui/react-dropdown-menu` 与 `sonner`，完成导出下拉菜单与配置区分离、统一按钮尺寸、消息反馈与跨平台快捷键适配
- [x] 拆分超 400 行文件并通过 `file-line-audit` 全仓审计
- [x] 新增 Chrome Web Store 上架所需的 GitHub Pages 主页与双语隐私政策（`site/`）
- [x] 新增 `contextMenus` 权限与动态右键菜单（生成长图、一键粘贴最近切片、最近 5 条历史子菜单、无图置灰与自动刷新）
- [x] 实现后台 `OffscreenCanvas` 切片、按 `captureId` 持久化/回填工作台切片方案，以及兼容 Trusted Types CSP 的多文件输入框注入器
- [x] 生成 Chrome 商店合规宣传图（`store-assets/`）、精修矢量抗锯齿图标、配置 CI/Release 自动上传 ZIP 产物并完成中文文案校对与用户向 README 重写
- [x] 编写核心逻辑 Vitest 测试并运行格式检查、400 行审计、类型检查、Lint 与 WXT 生产打包验证
- [x] 升级右键菜单分组分割线，并支持一键粘贴最近与历史长图的高清多页 PDF
- [x] 补充工作台轻引导卡片，并新增全局粘贴快捷键（`Alt+Shift+V` 粘贴切片、`Alt+Shift+P` 粘贴高清多页 PDF）
- [x] 强化工作台「导出 ▾」下拉菜单浮层视觉层次与展开动效，并新增顶栏「复制长图」按钮（跟随首尾裁剪、直出系统剪贴板）
- [x] 收敛快捷键体系：移除工作台页内快捷键（`⌘E`/`⌘S`/`⌘C`），仅保留生成长图与粘贴切片/PDF 3 个全局快捷键，并在未自动分配时支持优化文案提示与一键跳转 `chrome://extensions/shortcuts` 重新绑定
- [ ] 在真实 Chrome 浏览器中加载 `dist/chrome-mv3` 完成长网页与 ChatGPT / Google AI Studio 右键粘贴（切片与 PDF）实测验收
