import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Archive,
  ChevronDown,
  Download,
  FileDown,
  FileText,
  Image as ImageIcon,
  Loader2,
} from 'lucide-react';
import type { ExportTaskKind } from '@/hooks/useWorkbenchExport';
import { formatShortcut } from '@/lib/platform';
import type { ImageExportFormat } from '@/lib/types';

interface ExportMenuProps {
  enabledSliceCount: number;
  imageFormat: ImageExportFormat;
  exportTask: ExportTaskKind;
  onExportMultiPagePdf: () => void;
  onExportSinglePagePdf: () => void;
  onExportSlicesZip: () => void;
  onDownloadFullOriginal: () => void;
}

export function ExportMenu({
  enabledSliceCount,
  imageFormat,
  exportTask,
  onExportMultiPagePdf,
  onExportSinglePagePdf,
  onExportSlicesZip,
  onDownloadFullOriginal,
}: ExportMenuProps) {
  const isBusy = exportTask !== 'idle';
  const pdfShortcut = formatShortcut('E');
  const zipShortcut = formatShortcut('S');
  const formatLabel = imageFormat === 'png' ? 'PNG' : 'JPG';

  const busyLabel =
    exportTask === 'pdf-multi'
      ? '生成多页 PDF...'
      : exportTask === 'pdf-single'
        ? '生成单页 PDF...'
        : exportTask === 'zip'
          ? '打包 ZIP...'
          : '导出';

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          disabled={isBusy}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-sm font-semibold whitespace-nowrap text-white shadow-xs transition hover:bg-indigo-500 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-65"
        >
          {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          <span>{busyLabel}</span>
          {!isBusy && <ChevronDown className="h-4 w-4 opacity-80" />}
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 w-72 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
        >
          <DropdownMenu.Label className="px-2.5 py-1.5 text-[11px] font-semibold tracking-wide text-zinc-400">
            PDF 导出（始终 1 个文件）
          </DropdownMenu.Label>

          <DropdownMenu.Item
            disabled={enabledSliceCount === 0}
            onSelect={onExportMultiPagePdf}
            className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 outline-none transition data-[disabled]:cursor-not-allowed data-[disabled]:opacity-45 data-[highlighted]:bg-indigo-50 dark:data-[highlighted]:bg-indigo-950/50"
          >
            <FileDown className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  高清多页 PDF（推荐）
                </span>
                <kbd className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
                  {pdfShortcut}
                </kbd>
              </div>
              <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                复用当前 {enabledSliceCount} 个切片，每页 1 张高清图
              </p>
            </div>
          </DropdownMenu.Item>

          <DropdownMenu.Item
            onSelect={onExportSinglePagePdf}
            className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 outline-none transition data-[highlighted]:bg-zinc-100 dark:data-[highlighted]:bg-zinc-800"
          >
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-400" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                自定义单页长 PDF
              </div>
              <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                将裁剪后的整张长图无缝排进 1 页
              </p>
            </div>
          </DropdownMenu.Item>

          <DropdownMenu.Separator className="my-1.5 h-px bg-zinc-200 dark:bg-zinc-800" />

          <DropdownMenu.Label className="px-2.5 py-1 text-[11px] font-semibold tracking-wide text-zinc-400">
            图片导出
          </DropdownMenu.Label>

          <DropdownMenu.Item
            disabled={enabledSliceCount === 0}
            onSelect={onExportSlicesZip}
            className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 outline-none transition data-[disabled]:cursor-not-allowed data-[disabled]:opacity-45 data-[highlighted]:bg-zinc-100 dark:data-[highlighted]:bg-zinc-800"
          >
            <Archive className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  全部切片打包（ZIP）
                </span>
                <kbd className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
                  {zipShortcut}
                </kbd>
              </div>
              <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                将 {enabledSliceCount} 张 {formatLabel} 切片打包为 1 个压缩包
              </p>
            </div>
          </DropdownMenu.Item>

          <DropdownMenu.Item
            onSelect={onDownloadFullOriginal}
            className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 outline-none transition data-[highlighted]:bg-zinc-100 dark:data-[highlighted]:bg-zinc-800"
          >
            <ImageIcon className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-400" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                下载完整原长图（PNG）
              </div>
              <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                直接保存原始整页长图，不做切片与压缩
              </p>
            </div>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
