# Changelog

## [0.1.9](https://github.com/bosens-China/DOMParcel/compare/v0.1.8...v0.1.9) (2027-01-02)


### Bug Fixes

* **capture:** 修正响应式图片地址拆分并在请求失败时复用已加载图像 ([826874a](https://github.com/bosens-China/DOMParcel/commit/826874a6f11c3989df50711fe72c98b7167b7333))
* **paste:** 提示用户在目标网页确认粘贴结果 ([42ec139](https://github.com/bosens-China/DOMParcel/commit/42ec13901e6eb282ecc5b846a92238cd3e9592fb))
* **ui:** 按 Esc 取消数值编辑时阻止失焦保存 ([500cd00](https://github.com/bosens-China/DOMParcel/commit/500cd00ccd54f11fbe28f89e93778b8bb9abd1f5))
* **workbench:** 避免跨源 Worker 导致切片复制和导出时标签页崩溃 ([3229160](https://github.com/bosens-China/DOMParcel/commit/322916067d080608bda9d9c657a3c65ff8662704))

## [0.1.8](https://github.com/bosens-China/DOMParcel/compare/v0.1.7...v0.1.8) (2027-01-02)


### Features

* **core:** 支持多标签页并发批量生成、动态历史右键菜单与批次合并 PDF ([702e9cd](https://github.com/bosens-China/DOMParcel/commit/702e9cdb54def06cc902609f3fd79852825de789))
* **popup:** 支持多标签页勾选批量生成与历史记录滚动加载 ([38dbc2e](https://github.com/bosens-China/DOMParcel/commit/38dbc2e23331d8de62ffac78385e860c1bcd6ea9))
* **workbench:** 新增单工作台左侧列表管理、批量同步裁剪与历史批次合并 PDF ([17b09d6](https://github.com/bosens-China/DOMParcel/commit/17b09d679f6623e14afdbb84486b97e9b63b8682))

## [0.1.7](https://github.com/bosens-China/DOMParcel/compare/v0.1.6...v0.1.7) (2026-12-30)


### Features

* **export:** 支持保留切片拼接复制长图与单页 PDF 并改为单图独立配置 ([241aa7c](https://github.com/bosens-China/DOMParcel/commit/241aa7caee973d92c94407e0fa9cb3ea0a610187))
* **ui:** 统一替换为 Radix 组件库并优化缩放高亮、配置分组与对比度 ([2ac42c4](https://github.com/bosens-China/DOMParcel/commit/2ac42c454cc235ada12b28fea37139c32c84df93))

## [0.1.6](https://github.com/bosens-China/DOMParcel/compare/v0.1.5...v0.1.6) (2026-12-21)


### Features

* **shortcuts:** keep global shortcuts only and add direct settings rebinding ([dad9109](https://github.com/bosens-China/DOMParcel/commit/dad910983366d6a88ac436ad9e30438c810a9abd))

## [0.1.5](https://github.com/bosens-China/DOMParcel/compare/v0.1.4...v0.1.5) (2026-12-18)


### Features

* **ui:** enhance export dropdown visual separation and animation ([8fc44ea](https://github.com/bosens-China/DOMParcel/commit/8fc44ea928f8ca7c16d359135a92ca9f378f86f8))
* **workbench:** add full-length cropped image copy to clipboard ([6f1b5f2](https://github.com/bosens-China/DOMParcel/commit/6f1b5f26d83cbdff8fec817706dd3d62a8a2fbbf))


### Bug Fixes

* **dev:** bind WXT dev server to IPv4 127.0.0.1 ([9f01af3](https://github.com/bosens-China/DOMParcel/commit/9f01af3fc7b3e2c32a3678f30a04a768931b7d98))

## [0.1.4](https://github.com/bosens-China/DOMParcel/compare/v0.1.3...v0.1.4) (2026-12-16)


### Features

* add context menu separators, multi-page PDF paste, and paste shortcuts ([4ea4a91](https://github.com/bosens-China/DOMParcel/commit/4ea4a91d3c58fb6f43bf5cd0690923f9539043a7))
* **ui:** add workbench paste guidance and live paste shortcut display ([2efc1aa](https://github.com/bosens-China/DOMParcel/commit/2efc1aa3baaa3ef9122352cb4ad3e2ac7e68bd17))

## [0.1.3](https://github.com/bosens-China/DOMParcel/compare/v0.1.2...v0.1.3) (2026-12-14)


### Bug Fixes

* harden tiled capture, storage upgrade, worker fallback, and WebP paste ([1e56f82](https://github.com/bosens-China/DOMParcel/commit/1e56f8237f5b913f5878fdfa46f08809840a43ce))

## [0.1.2](https://github.com/bosens-China/DOMParcel/compare/v0.1.1...v0.1.2) (2026-12-11)


### Features

* tile long-page captures and add WebP export ([095d332](https://github.com/bosens-China/DOMParcel/commit/095d332a26c67df5ac8c4c27260c7f0cbe474fa9))

## [0.1.1](https://github.com/bosens-China/DOMParcel/compare/v0.1.0...v0.1.1) (2026-12-11)


### Features

* add right-click context menus and multi-slice paste to chat inputs ([d00c869](https://github.com/bosens-China/DOMParcel/commit/d00c869075b5ca85207fd1bfb31af02d4d2cd194))
* adopt shadcn/ui, React Compiler, theme settings page, hover export menu, and multi-tab slice preview ([0c676ad](https://github.com/bosens-China/DOMParcel/commit/0c676ad9648ebe879e8330c0416425f0075f6f59))
* initialize DOMParcel Chrome extension v0.1.0 ([9ef3c37](https://github.com/bosens-China/DOMParcel/commit/9ef3c37ebdcef416c95f9fc538a35829158c8827))


### Bug Fixes

* enable React Compiler ESLint v7 and resolve audit findings ([00e5c5a](https://github.com/bosens-China/DOMParcel/commit/00e5c5a3856d81b2508420026bc34a452651e806))
