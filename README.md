# DOMParcel

纯本地 Chrome 网页长图插件：一键生成完整网页长图，支持自由裁切与分段切片，轻松导出高清多页 PDF、长图 PDF、图片压缩包，或右键一键粘贴多张切片与高清多页 PDF。

## 它能做什么

无论是**保存商品详情页、归档长文章与技术文档、整理设计参考，还是把长网页发给多模态 AI 分析**，普通截图工具往往需要反复滚屏拼接，整张超长图在微信、文档或 AI 对话里又容易被压缩发糊。

DOMParcel 直接从**当前已渲染的 HTML** 一次性生成完整高清长图，你可以自由裁切首尾、调整切割线，一键导出**高清多页 PDF** 或**切片图片包**；需要给 ChatGPT、Google AI Studio、Gemini、Claude 等 AI 看图时，也能按防糊清晰度自动切分，并在输入框右键一键粘贴全部切片或高清多页 PDF。

## 核心功能

- **一键生成完整网页长图**：手动滑完页面确保图片加载后，点击插件图标、按快捷键（`Alt+Shift+S`）或使用网页右键菜单即可直出整页长图；不滚屏、无调试提示条，自动内联跨域图片与字体。
- **高清 PDF 与多格式导出**：同一套切割线可直接导出为**高清多页 PDF**（每段切片排为 1 页，方便阅读、归档与分享）、**自定义单页长 PDF**、**全部切片 ZIP 压缩包**与**完整原图 PNG**；完整长图（跟随首尾裁切）与单张切片均支持一键复制到剪贴板。
- **自由裁切与防糊自动切片**：工作台支持自由拖拽切割线、裁切首尾、跳过冗余段落，并自动记住每张长图的切片方案；内置 `1568px`、`2048px`、`3072px`、不切分及自定义像素上限，避免超长图被各类平台或 AI 压缩发糊。
- **右键与快捷键一键粘贴切片与高清 PDF**：突破浏览器剪贴板一次只能放 1 张图的限制。在 ChatGPT、Google AI Studio 等 AI 对话页，按快捷键（`Alt+Shift+V` 粘贴最近长图的全部切片、`Alt+Shift+P` 粘贴最近长图的高清多页 PDF）即可快速粘贴；右键输入框还可选择最近 1 次或最近 5 条历史长图，重启浏览器后历史记录依然可用。
- **纯本地运行与自动清理**：所有截图、切片与 PDF 生成均在浏览器本地完成，零服务端上传；支持浅色、深色与跟随系统主题，本地缓存超过 7 天自动清理。

## 效果预览

![一键生成长图与弹窗](./store-assets/01-hero-popup.png)

![自动切片与切割线工作台](./store-assets/02-workbench-slicing.png)

![右键一键粘贴多张高清切片](./store-assets/03-context-menu-paste.png)

![多页 PDF 导出与纯本地设置](./store-assets/04-settings-privacy.png)

## 下载与安装

1. 前往本仓库的 [Releases 页面](https://github.com/bosens-China/DOMParcel/releases)，下载最新版本的 `domparcel-*-chrome.zip` 并解压。
2. 在 Chrome 地址栏输入 `chrome://extensions` 并回车，打开右上角的「开发者模式」。
3. 点击左上角「加载已解压的扩展程序」，选择刚才解压出来的文件夹即可开始使用。

## 相关链接

- 主页：[DOMParcel Homepage](https://bosens-China.github.io/DOMParcel/)
- 隐私政策：[Privacy Policy](https://bosens-China.github.io/DOMParcel/privacy.html)

## 许可证与作者

- 许可证：[MIT License](./LICENSE)
- 作者：yliu
