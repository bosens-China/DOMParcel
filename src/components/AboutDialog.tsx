import { useEffect, useRef } from 'react';
import { ExternalLink, Heart, Keyboard, Scissors, ShieldCheck, X } from 'lucide-react';
import { formatShortcut } from '@/lib/platform';
import { CAPTURE_RETENTION_DAYS } from '@/lib/storage';

const REPO_URL = 'https://github.com/bosens-China/DOMParcel';
const HOMEPAGE_URL = 'https://bosens-China.github.io/DOMParcel/';
const PRIVACY_URL = 'https://bosens-China.github.io/DOMParcel/privacy.html';

interface AboutDialogProps {
  open: boolean;
  onClose: () => void;
  compact?: boolean;
}

function getExtensionVersion(): string {
  try {
    return browser.runtime.getManifest().version;
  } catch {
    return '0.1.0';
  }
}

export function AboutDialog({ open, onClose, compact = false }: AboutDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const version = getExtensionVersion();

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  const shortcuts = [
    { label: '生成当前页长截图', key: formatShortcut('S', { alt: true, shift: true }) },
    { label: '导出高清多页 PDF', key: formatShortcut('E') },
    { label: '全部切片打包 ZIP', key: formatShortcut('S') },
    { label: '复制当前选中切片', key: formatShortcut('C') },
  ];

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          onClose();
        }
      }}
      className={
        compact
          ? 'm-auto w-[316px] max-w-[calc(100vw-24px)] rounded-xl border border-zinc-200 bg-white p-0 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/55 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100'
          : 'm-auto w-[480px] max-w-[calc(100vw-32px)] rounded-2xl border border-zinc-200 bg-white p-0 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/55 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100'
      }
    >
      <div
        className={
          compact ? 'max-h-[460px] overflow-y-auto p-4' : 'max-h-[82vh] overflow-y-auto p-5'
        }
      >
        <header className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <Scissors className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold leading-tight">关于 DOMParcel</h2>
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                  v{version}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                面向多模态 AI 的纯本地长截图与高清切片插件
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="关闭关于弹窗"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="space-y-4 text-xs leading-relaxed">
          <section className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/60">
            <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-zinc-800 dark:text-zinc-100">
              <Heart className="h-3.5 w-3.5 text-rose-500" />
              <span>项目初衷</span>
            </div>
            <p className="text-zinc-600 dark:text-zinc-300">
              平时把电商商品页或长图文网页丢给 ChatGPT、Gemini 分析时，直接提 Markdown/HTML
              会丢掉大量图片里的规格与价格；传统滚动截图又慢，超长图直接粘贴给 AI
              还容易被压糊。DOMParcel 选择在浏览器本地直接从已渲染 HTML 生成整张长图，再按 AI
              清晰度安全线自动切片并导出高清多页 PDF 或 ZIP，让图文网页也能顺手、清晰地喂给 AI。
            </p>
          </section>

          <section>
            <h3 className="mb-1.5 font-semibold text-zinc-800 dark:text-zinc-100">使用说明</h3>
            <ol className="list-decimal space-y-1 pl-4 text-zinc-600 dark:text-zinc-300">
              <li>先手动往下滑一遍网页，确保你想保留的商品图都已加载出来。</li>
              <li>点击插件按钮（或快捷键）基于当前已渲染 HTML 生成完整长图并打开工作台。</li>
              <li>
                拖拽绿色条裁去多余头尾、拖拽紫色切割线避开文字或参数表，也可点眼睛跳过无关段。
              </li>
              <li>
                点右上角「导出」输出高清多页 PDF / 切片 ZIP，或点击单张「复制」直接粘贴给 AI。
              </li>
            </ol>
          </section>

          <section>
            <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-zinc-800 dark:text-zinc-100">
              <Keyboard className="h-3.5 w-3.5 text-indigo-500" />
              <span>常用快捷键</span>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {shortcuts.map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between rounded-lg border border-zinc-200/80 bg-white px-2.5 py-1.5 dark:border-zinc-800 dark:bg-zinc-950/50"
                >
                  <span className="text-zinc-600 dark:text-zinc-300">{item.label}</span>
                  <kbd className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                    {item.key}
                  </kbd>
                </div>
              ))}
            </div>
          </section>

          <section className="flex items-start gap-2 rounded-lg bg-emerald-50/70 px-3 py-2 text-[11px] text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              100% 本地运行，不上传任何网页或截图数据；本地截图缓存自动保留 {CAPTURE_RETENTION_DAYS}{' '}
              天，到期自动清理。
            </span>
          </section>
        </div>

        <footer className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-3 text-[11px] text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
          <span>Made by yliu · MIT License</span>
          <div className="flex items-center gap-3">
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-indigo-600 dark:hover:text-indigo-300"
            >
              <span>GitHub</span>
              <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href={HOMEPAGE_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-indigo-600 dark:hover:text-indigo-300"
            >
              <span>主页</span>
              <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href={PRIVACY_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-indigo-600 dark:hover:text-indigo-300"
            >
              <span>隐私政策</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </footer>
      </div>
    </dialog>
  );
}
