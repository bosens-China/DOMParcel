# 参与贡献 / Contributing

欢迎提交 Issue 与 Pull Request 一起改进 DOMParcel！

## 提交规范与自动发版

本仓库使用 Google [release-please](https://github.com/googleapis/release-please) 管理版本与发版。请使用 [Conventional Commits](https://www.conventionalcommits.org/) 风格的提交信息或 PR 标题：

- `feat: ...` — 新增功能（触发次版本号递增，例如 `0.1.0` → `0.2.0`）
- `fix: ...` — 修复问题（触发修订号递增，例如 `0.1.0` → `0.1.1`）
- `docs:` / `refactor:` / `chore:` / `test:` — 文档、重构、工程与测试变更

PR 合入 `main` 后，GitHub Actions 会自动创建或更新 Release PR；合并 Release PR 后会自动打 Tag、生成 `CHANGELOG.md` 并在 GitHub Release 上传构建好的 Chrome 插件压缩包。

## 提交前检查

提交 PR 前请确认以下命令全部通过：

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```
