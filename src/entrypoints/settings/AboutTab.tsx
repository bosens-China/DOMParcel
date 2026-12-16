import { ExternalLink, Heart, Keyboard, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useExtensionShortcuts } from '@/hooks/useCaptureShortcut';
import { formatShortcut } from '@/lib/platform';
import { CAPTURE_RETENTION_DAYS } from '@/lib/storage';

const REPO_URL = 'https://github.com/bosens-China/DOMParcel';
const HOMEPAGE_URL = 'https://bosens-China.github.io/DOMParcel/';
const PRIVACY_URL = 'https://bosens-China.github.io/DOMParcel/privacy.html';

function getExtensionVersion(): string {
  try {
    return browser.runtime.getManifest().version;
  } catch {
    return '0.1.0';
  }
}

export function AboutTab() {
  const version = getExtensionVersion();
  const extShortcuts = useExtensionShortcuts();

  const shortcuts = [
    { label: '基于 HTML 生成当前页长图', key: extShortcuts.capture },
    { label: '一键粘贴最近长图切片', key: extShortcuts.pasteSlices },
    { label: '一键粘贴最近长图 PDF', key: extShortcuts.pastePdf },
    { label: '导出高清多页 PDF', key: formatShortcut('E') },
    { label: '全部切片打包 ZIP', key: formatShortcut('S') },
    { label: '复制当前选中切片', key: formatShortcut('C') },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Heart className="h-4 w-4 text-rose-500" />
              <span>项目初衷</span>
            </CardTitle>
            <Badge>v{version}</Badge>
          </div>
          <CardDescription>为什么做 DOMParcel</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5 text-sm leading-relaxed text-muted-foreground">
          <p>
            逛电商或阅读图文并茂的网页时，很多核心信息（参数表、价格对比、细节实拍）都藏在图片里。直接把网页转成
            Markdown 或 HTML 丢给 ChatGPT、Google
            Gemini，图片里的信息往往全丢了；传统边滚边拍的截图工具又太慢，而且一张两三万像素的超长图直接粘进
            AI 还会被压糊。
          </p>
          <p>
            DOMParcel 选择在浏览器本地直接基于已渲染的 HTML 一次性生成完整长截图，再按主流 AI
            的清晰度安全线自动等比切分，支持自由微调切割线，并一键导出高清多页 PDF、切片 ZIP
            或单张秒复制——让任何图文网页都能干净、清晰地喂给多模态 AI。
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>4 步快速上手</CardTitle>
          <CardDescription>无需等待插件滚屏，完全由你掌控渲染范围</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
            <li>先手动把网页滑到你想看的位置，确保懒加载商品图全部显示出来。</li>
            <li>点击浏览器工具栏 DOMParcel 图标（或快捷键），直接从已渲染 HTML 生成整张长图。</li>
            <li>
              在工作台「整图切割」页拖绿色条裁首尾、拖紫色线微调切片，也可切到「切片预览」页逐张核对实际效果。
            </li>
            <li>
              悬停或点击右上角「导出」，一键拿到高清多页 PDF、自定义单页 PDF 或切片 ZIP；也可切到 AI
              对话页右键或按粘贴快捷键，一键粘贴全部切片或高清多页 PDF。
            </li>
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-primary" />
            <span>当前平台快捷键</span>
          </CardTitle>
          <CardDescription>已按你当前浏览器设置与操作系统自动适配按键</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {shortcuts.map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs"
              >
                <span className="text-muted-foreground">{item.label}</span>
                <kbd className="rounded bg-card px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground shadow-2xs ring-1 ring-border">
                  {item.key}
                </kbd>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              100% 本地浏览器运行，零数据上传；本地截图缓存保留 {CAPTURE_RETENTION_DAYS}{' '}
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
        </CardContent>
      </Card>
    </div>
  );
}
