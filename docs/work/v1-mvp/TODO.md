# DOMParcel v1 MVP — 实施进度

- 状态：进行中（代码优化、库替换、行数治理、静态官网页与自动化验证已完成，待 Chrome 实机验收）
- 下一步：在 Chrome `chrome://extensions` 刷新/加载 `dist/chrome-mv3`，用真实电商长页面实测 HTML 直出长图、顶部导出下拉菜单（多页 PDF / 单页 PDF / ZIP）、跨平台快捷键与反馈提示
- 阻塞 / 待确认：无
- 关键入口：`wxt.config.ts`、`src/entrypoints/html-capture.ts`、`src/entrypoints/background.ts`、`src/entrypoints/workbench/App.tsx`、`src/components/workbench/ExportMenu.tsx`、`src/lib/storage.ts`、`site/privacy.html`

## 任务清单

- [x] 初始化 WXT + React + TypeScript + Tailwind CSS 工程骨架与 Git 规范
- [x] 实现基于 `@zumer/snapdom` + 扩展后台跨域代理的 HTML 直渲染整图引擎
- [x] 接入 `idb` 实现 7 天自动清理的本地存储，接入 `fflate` 实现全部切片 ZIP 打包
- [x] 接入 `@radix-ui/react-dropdown-menu` 与 `sonner`，完成导出下拉菜单与配置区分离、统一按钮尺寸、消息反馈与跨平台快捷键适配
- [x] 拆分超 400 行文件并通过 `file-line-audit` 全仓审计
- [x] 新增 Chrome Web Store 上架所需的 GitHub Pages 主页与双语隐私政策（`site/`）
- [x] 编写核心逻辑 Vitest 测试并运行类型检查、Lint 与 WXT 生产构建验证
- [ ] 在真实 Chrome 浏览器中加载 `dist/chrome-mv3` 完成长网页实测验收
