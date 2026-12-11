# DOMParcel 项目开发规范

## 1. 权限与公开站点同步

- 修改 `wxt.config.ts` 中的 `permissions`、`host_permissions`、`commands` 或新增面向用户的核心入口时，必须在同一轮同步更新：
  - `site/privacy.html`（中英文权限说明、本地存储说明与更新日期）
  - `site/index.html` 与 `README.md`（若涉及核心功能变化）
- `README.md` 仅面向普通最终用户（说明用途、核心功能、附带 `store-assets/` 预览图、Releases 下载安装方式、MIT 协议与作者 `yliu`），不写本地开发或构建命令。

## 2. WXT 与 Chrome MV3 硬约束

- 新增或重命名 `src/entrypoints/` 下的入口脚本后，先执行 `pnpm exec wxt prepare` 刷新 `.wxt/types/`，再执行 `pnpm typecheck`。
- 注入到宿主网页的脚本（如 `paste-target.ts`）严禁把原始字符串赋值给 `innerHTML`（Google AI Studio / Gemini 启用了 Trusted Types CSP 会直接抛错），必须使用 `replaceChildren()`、`textContent` 等 DOM API；Shadow DOM 浮层需加 `:host { all: initial; }` 隔离样式，并设置 `data-capture="exclude"` 防止被 `@zumer/snapdom` 截进长图。
- Chrome MV3 中 `browser.contextMenus.create` 为回调式接口，封装回调并检查 `browser.runtime.lastError` 后再 `await`；后台与页面间的长连接分包传输必须具备出错熔断（`aborted` 标志）与超时解锁机制。
- 后台 `OffscreenCanvas` 切片渲染后，在 `finally` 中释放 `ImageBitmap` 并将画布宽高归零，避免超长图触发 Service Worker 内存峰值。

## 3. 状态持久化与历史回填

- 工作台按 `captureId` 持久化编辑状态（如切片方案）时，页面加载必须先回填已保存方案，且仅在用户发生真实编辑后再写回存储，禁止组件初次挂载时无条件覆盖历史编辑。

## 4. 商店素材、图标与中文文案规范

- `store-assets/` 下的 Chrome 商店截图（`1280×800`）与小宣传图（`440×280`）必须输出为无透明通道的 **24-bit RGB PNG**，且每次发版由 `.github/workflows/release-please.yml` 自动打包上传到 GitHub Release。
- `public/icon/{16,32,48,128}.png` 保持矢量抗锯齿输出，`128.png` 保留透明安全边距。
- 面向用户的中文文案（界面、Toast、商店图、`README.md`、`site/`）遵循 `chinese-article-writing` 排版规范，核心术语统一使用「长图」「切片」「粘贴」，避免出现「注入」「挂入」「上传口」等开发行话；批量更新公开文案或商店图后，派发只读 subagent 结合 `chinese-article-writing` 校对一轮。

## 5. 交付前质量卡点

- 交付前运行 `pnpm format:check`、`pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm build`（涉及打包变更时加跑 `pnpm zip`），并用 `file-line-audit` 检查 `src`、`site` 下无 ≥ 400 行的源码文件，超标时按职责拆分。
- 涉及后台 Service Worker、状态持久化、跨进程通信或宿主网页 DOM 注入的改动，交付前主动派发只读 subagent 对变更文件做一轮独立代码审查。
