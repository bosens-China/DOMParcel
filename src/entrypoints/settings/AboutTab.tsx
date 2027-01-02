import { ExternalLink, Heart, Keyboard, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ShortcutKeyButton } from '@/components/ui/shortcut-key-button';
import { openShortcutsSettings, useExtensionShortcuts } from '@/hooks/useExtensionShortcuts';
import { CAPTURE_RETENTION_DAYS } from '@/lib/storage';

const REPO_URL = 'https://github.com/bosens-China/DOMParcel';
const HOMEPAGE_URL = 'https://bosens-China.github.io/DOMParcel/';
const PRIVACY_URL = 'https://bosens-China.github.io/DOMParcel/privacy.html';

function getExtensionVersion(): string | null {
  try {
    return browser.runtime.getManifest().version ?? null;
  } catch {
    return null;
  }
}

export function AboutTab() {
  const version = getExtensionVersion();
  const extShortcuts = useExtensionShortcuts();

  const shortcuts = [
    { label: '生成当前页长图', state: extShortcuts.capture },
    { label: '一键粘贴最近长图切片', state: extShortcuts.pasteSlices },
    { label: '一键粘贴最近长图 PDF', state: extShortcuts.pastePdf },
  ];
  const hasUnassignedShortcut =
    extShortcuts.loaded && shortcuts.some((item) => !item.state.assigned);

  async function handleOpenShortcutsSettings() {
    const result = await openShortcutsSettings();
    if (!result.ok) {
      toast.error(result.error);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Heart className="h-4 w-4 text-rose-500" />
              <span>项目初衷</span>
            </h2>
            <p className="text-xs text-muted-foreground">为什么做 DOMParcel</p>
          </div>
          {version && (
            <span className="text-xs font-medium text-muted-foreground tabular-nums">
              v{version}
            </span>
          )}
        </div>

        <div className="flex flex-col gap-2.5 text-sm leading-relaxed text-muted-foreground">
          <p>
            逛电商或阅读图文并茂的网页时，很多核心信息（参数表、价格对比、细节实拍）都藏在图片里。直接把网页转成
            Markdown 或 HTML 交给 ChatGPT、Google
            Gemini，图片里的信息往往全丢了；传统边滚边拍的截图工具又太慢，而且一张两三万像素的超长图直接粘进
            AI 还会被压糊。
          </p>
          <p>
            DOMParcel
            在浏览器本地直接基于网页内容生成完整长图，支持单页一键生成与多标签页批量生成，再按主流
            AI 的清晰度上限自动等比切分。你可以在同一个工作台自由微调或批量修剪，并导出高清多页
            PDF、切片 ZIP，或一键粘贴多张高清切片、多页 PDF 与批次合并
            PDF，让图文网页干净清晰地交给多模态 AI。
          </p>
        </div>
      </section>

      <section className="flex flex-col gap-2.5 border-t border-border pt-6">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-sm font-semibold text-foreground">4 步快速上手</h2>
          <p className="text-xs text-muted-foreground">无需等待扩展滚屏，完全由你决定截取范围</p>
        </div>

        <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm leading-relaxed text-muted-foreground">
          <li>先手动把网页滑到你想看的位置，确保懒加载商品图全部显示出来。</li>
          <li>
            点击浏览器工具栏 DOMParcel
            图标（或按快捷键）生成当前网页长图；若同时打开了多个网页，也可点击「批量生成」勾选多个标签页一次出图。
          </li>
          <li>
            在工作台左侧列表切换长图，在「整图切割」页拖动绿色裁剪条调整首尾、拖动紫色切割线微调切片，也可对同批长图一键应用参数或同步裁掉底部留白，并在「切片预览」页逐张核对实际效果。
          </li>
          <li>
            点击右上角「导出」，一键导出高清多页 PDF、本批合并 PDF、单页长图 PDF 或切片
            ZIP；也可切到 AI 对话页按快捷键粘贴最近长图的切片或 PDF，或右键输入框选择历史长图与合并
            PDF（默认最近批次，也可在工作台指定任意历史批次）一键粘贴。
          </li>
        </ol>
      </section>

      <section className="flex flex-col gap-3 border-t border-border pt-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Keyboard className="h-4 w-4 text-primary" />
              <span>快捷键</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              {!extShortcuts.loaded
                ? '正在读取当前浏览器快捷键绑定…'
                : hasUnassignedShortcut
                  ? '有快捷键因冲突或更新后未自动生效，点击「修改快捷键」或下方「去绑定」即可前往浏览器设置'
                  : '已读取当前浏览器快捷键绑定，点击「修改快捷键」可随时调整'}
            </p>
          </div>
          <Button variant="outline" size="xs" onClick={() => void handleOpenShortcutsSettings()}>
            <span>修改快捷键</span>
            <ExternalLink className="h-3 w-3" />
          </Button>
        </div>

        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {shortcuts.map((item) => (
            <div
              key={item.label}
              className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
            >
              <span className="text-foreground">{item.label}</span>
              {extShortcuts.loaded ? (
                <ShortcutKeyButton
                  assigned={item.state.assigned}
                  shortcutKey={item.state.key ?? undefined}
                  unassignedLabel="去绑定"
                  tooltip={
                    item.state.assigned
                      ? '点击前往浏览器修改快捷键'
                      : '浏览器未自动分配，点击前往绑定快捷键'
                  }
                  aria-label={
                    item.state.assigned
                      ? `修改「${item.label}」快捷键（当前 ${item.state.key}）`
                      : `前往浏览器绑定「${item.label}」快捷键`
                  }
                  onClick={() => void handleOpenShortcutsSettings()}
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="h-7 w-16 shrink-0 rounded-lg border border-border/60 bg-muted/40"
                />
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground tabular-nums">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
          <span>
            仅在浏览器本地运行，不上传任何数据；本地长图缓存保留 {CAPTURE_RETENTION_DAYS}{' '}
            天后自动清理。Made by yliu · MIT License
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button variant="outline" size="xs" asChild>
            <a href={REPO_URL} target="_blank" rel="noreferrer">
              <span>GitHub</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </Button>
          <Button variant="outline" size="xs" asChild>
            <a href={HOMEPAGE_URL} target="_blank" rel="noreferrer">
              <span>主页</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </Button>
          <Button variant="outline" size="xs" asChild>
            <a href={PRIVACY_URL} target="_blank" rel="noreferrer">
              <span>隐私政策</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </Button>
        </div>
      </section>
    </div>
  );
}
