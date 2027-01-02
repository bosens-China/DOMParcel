![DOMParcel](./docs/assets/hero-banner.png)

# DOMParcel

[![GitHub Release](https://img.shields.io/github/v/release/bosens-China/DOMParcel?style=flat-square&color=4f46e5)](https://github.com/bosens-China/DOMParcel/releases)
[![Chrome MV3](https://img.shields.io/badge/Chrome-Manifest%20V3-10b981?style=flat-square)](https://github.com/bosens-China/DOMParcel/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-71717a?style=flat-square)](./LICENSE)

纯本地 Chrome 网页长图扩展：支持单页一键生成与多标签页批量生成完整长图，在统一工作台自由裁剪与高清切片，支持复制完整长图、导出高清多页 PDF 与切片压缩包，也可在目标网页右键或按快捷键一键粘贴切片、高清多页 PDF 及批次合并 PDF。

## 它能做什么

保存商品详情页、归档长文章与技术文档、整理设计参考，或一次把多个对比网页交给多模态 AI 分析时，传统截图工具往往要反复滚屏拼接，超长图发到聊天或 AI 对话框里也容易被压糊。

DOMParcel 直接从网页一次性生成完整长图，也支持勾选当前窗口多个标签页批量生成，并在同一个工作台集中查看、裁剪与调整切割线。处理完成后，你可以直接复制完整长图、导出高清多页 PDF 或切片压缩包，或在 ChatGPT、Google AI Studio、Gemini、Claude 等对话框右键或按快捷键一键粘贴。

## 核心功能

- **单页一键与多标签页批量生成**：滑完网页确认图片加载后，点击扩展图标、按快捷键 `Alt+Shift+S`（macOS 为 `⌥⇧S`）或右键网页即可生成当前页长图；窗口打开多个网页时，还可在弹窗中点击「批量生成」勾选多个标签页一次出图。无需滚屏、没有调试提示条，自动处理跨域图片与字体。
- **单工作台管理与批量修剪**：所有长图集中在同一工作台左侧列表管理，支持裁剪首尾、拖拽或增删切割线、跳过多余段落，并自动记住每张长图的切片方案。对同批长图可一键应用参数或同步裁掉底部留白，单张仍可随时微调。内置 `1568 px`、`2048 px`、`3072 px`、不切分及自定义像素上限，防止超长图在各平台或 AI 中被压糊。
- **一键复制与多格式导出**：顶栏可一键复制拼接后的长图（自动跟随首尾裁剪并排除已跳过切片）到系统剪贴板，也支持复制单张切片。同一套切割线可直接复用，导出为**高清多页 PDF**（每张切片排为 1 页，适合阅读与 AI 识别）、**本批合并 PDF**（按批次顺序将多个网页合并为 1 份高清多页 PDF）、**单页长图 PDF**、**全部切片 ZIP 压缩包**或**完整原图 PNG**。
- **右键动态历史与合并 PDF 一键粘贴**：突破浏览器剪贴板一次只能放 1 张图的限制。在 AI 对话页或网页输入框按 `Alt+Shift+V`（`⌥⇧V`）可粘贴最近长图的全部高清切片，按 `Alt+Shift+P`（`⌥⇧P`）可粘贴高清多页 PDF。右键输入框可随时切换历史长图（默认展示最近 5 条，批量生成后自动展开至最多 25 条），还可一键粘贴**最近批次或工作台已选历史批次的合并 PDF**，一次将多个网页合并为 1 份高清多页 PDF，重启浏览器后依然可用。
- **纯本地运行与自动清理**：所有长图、切片与 PDF 均在本地浏览器生成，不经过任何服务器。支持浅色、深色与跟随系统主题，本地缓存超过 7 天自动清理。

## 效果预览

![一键生成长图与弹窗](./store-assets/01-hero-popup.png)

![自动切片与切割线工作台](./store-assets/02-workbench-slicing.png)

![右键一键粘贴多张高清切片](./store-assets/03-context-menu-paste.png)

![多页 PDF 导出与纯本地设置](./store-assets/04-settings-privacy.png)

## 下载与安装

1. 前往 [Releases 页面](https://github.com/bosens-China/DOMParcel/releases)，下载最新版本的 `domparcel-*-chrome.zip` 并解压。
2. 在 Chrome 地址栏输入 `chrome://extensions` 并回车，打开右上角的「开发者模式」。
3. 点击左上角「加载已解压的扩展程序」，选择解压后的文件夹即可开始使用。

## 相关链接

- [项目主页](https://bosens-China.github.io/DOMParcel/)
- [隐私政策](https://bosens-China.github.io/DOMParcel/privacy.html)

## 许可证与作者

- 许可证：[MIT License](./LICENSE)
- 作者：yliu
