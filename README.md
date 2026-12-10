# DOMParcel

面向多模态 AI（ChatGPT、Google Gemini、Claude 等）的纯本地 Chrome 长截图插件。

电商商品页与长图文网页转 Markdown/HTML 常会丢失图片信息，直接粘贴超长图又会被 AI 压糊。DOMParcel 直接从**当前已渲染的 HTML**一次性生成完整长图，按 AI 清晰度上限自动切片与微调，一键输出高清多页 PDF、切片 ZIP 或单张剪贴板图片。

## 核心能力

- **HTML 直出完整长图**：自行下滑确保图片加载完后一键渲染整页，不滚屏、无调试提示条，后台自动内联跨域图片。
- **AI 防糊自动切片与微调**：默认按保守 `1568px` 等比切分（可切换预设或自定义），支持拖拽切割线、裁首尾与跳过无关段。
- **统一导出**：同一套切割线直接复用于 **高清多页 PDF（推荐喂 AI）**、**自定义单页长 PDF**、**全部切片 ZIP** 与 **完整原长图 PNG**；单张切片支持一键复制粘贴。
- **纯本地与 7 天自动清理**：零服务端上传，本地截图缓存超过 7 天自动删除。

## 加载试用

```bash
pnpm install && pnpm build
```

打开 Chrome 访问 `chrome://extensions`，开启「开发者模式」，点击「加载未打包的扩展程序」并选择 `dist/chrome-mv3`。

## 相关链接与许可证

- 主页：[DOMParcel Homepage](https://bosens-China.github.io/DOMParcel/)
- 隐私政策：[Privacy Policy](https://bosens-China.github.io/DOMParcel/privacy.html)
- 许可证：[MIT](./LICENSE) © 2026 yliu
