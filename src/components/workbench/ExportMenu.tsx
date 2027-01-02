import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ChevronDown,
  Download,
  FileDown,
  FileText,
  Image as ImageIcon,
  Layers,
  Loader2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useExtensionShortcuts } from '@/hooks/useExtensionShortcuts';
import type { ExportTaskKind } from '@/hooks/useWorkbenchExport';
import { cn } from '@/lib/cn';
import { getImageFormatMeta } from '@/lib/image-format';
import type { ImageExportFormat } from '@/lib/types';

interface ExportMenuProps {
  enabledSliceCount: number;
  imageFormat: ImageExportFormat;
  exportTask: ExportTaskKind;
  currentBatchCount?: number;
  onExportMultiPagePdf: () => void;
  onExportSinglePagePdf: () => void;
  onExportBatchMergedPdf?: () => void;
  onExportSlicesZip: () => void;
  onDownloadFullOriginal: () => void;
}

const HOVER_OPEN_DELAY_MS = 100;
const HOVER_CLOSE_DELAY_MS = 180;
const HOVER_CLICK_GUARD_MS = 350;

export function ExportMenu({
  enabledSliceCount,
  imageFormat,
  exportTask,
  currentBatchCount = 0,
  onExportMultiPagePdf,
  onExportSinglePagePdf,
  onExportBatchMergedPdf,
  onExportSlicesZip,
  onDownloadFullOriginal,
}: ExportMenuProps) {
  const shortcuts = useExtensionShortcuts();
  const [open, setOpen] = useState(false);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const openedByHoverAtRef = useRef<number>(0);

  const isAnyTaskBusy = exportTask !== 'idle';
  const [prevBusy, setPrevBusy] = useState(isAnyTaskBusy);
  if (isAnyTaskBusy !== prevBusy) {
    setPrevBusy(isAnyTaskBusy);
    if (isAnyTaskBusy) {
      setOpen(false);
    }
  }
  const isExportBusy =
    exportTask === 'pdf-multi' ||
    exportTask === 'pdf-single' ||
    exportTask === 'pdf-batch' ||
    exportTask === 'zip' ||
    exportTask === 'full-png';
  const isMenuOpen = open && !isAnyTaskBusy;
  const formatLabel = getImageFormatMeta(imageFormat).shortLabel;
  const pdfPasteShortcut =
    shortcuts.loaded && shortcuts.pastePdf.assigned ? shortcuts.pastePdf.key : null;

  const busyLabel =
    exportTask === 'pdf-multi'
      ? '生成 PDF…'
      : exportTask === 'pdf-single'
        ? '生成单页 PDF…'
        : exportTask === 'pdf-batch'
          ? '合并 PDF…'
          : exportTask === 'zip'
            ? '打包 ZIP…'
            : exportTask === 'full-png'
              ? '合成原图…'
              : '导出';

  function clearTimers() {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }

  function handleMouseEnter() {
    if (isAnyTaskBusy) return;
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (open) return;
    openTimerRef.current = window.setTimeout(() => {
      openTimerRef.current = null;
      openedByHoverAtRef.current = Date.now();
      setOpen(true);
    }, HOVER_OPEN_DELAY_MS);
  }

  function handleMouseLeave() {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setOpen(false);
    }, HOVER_CLOSE_DELAY_MS);
  }

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen && isAnyTaskBusy) return;
    // 刚因悬停展开时紧接着点击按钮，不让点击把菜单反手关掉
    if (!nextOpen && Date.now() - openedByHoverAtRef.current < HOVER_CLICK_GUARD_MS) {
      return;
    }
    setOpen(nextOpen);
  }

  useEffect(() => {
    if (!isAnyTaskBusy) return;
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, [isAnyTaskBusy]);

  useEffect(() => () => clearTimers(), []);

  return (
    <div onMouseEnter={handleMouseEnter} onMouseLeave={handleMouseLeave}>
      <DropdownMenu open={isMenuOpen} onOpenChange={handleOpenChange} modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            size="sm"
            disabled={isAnyTaskBusy}
            className={cn(
              isMenuOpen && 'bg-primary/90 ring-2 ring-primary/35 ring-offset-1 ring-offset-card',
            )}
          >
            {isExportBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>{busyLabel}</span>
            {!isExportBusy && (
              <ChevronDown
                className={cn(
                  'h-3.5 w-3.5 opacity-85 transition-transform duration-150',
                  isMenuOpen && 'rotate-180 opacity-100',
                )}
              />
            )}
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align="end"
          className="w-80"
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
        >
          <DropdownMenuLabel>PDF 导出（1 个文件）</DropdownMenuLabel>

          <DropdownMenuItem
            disabled={enabledSliceCount === 0}
            onSelect={() => {
              setOpen(false);
              onExportMultiPagePdf();
            }}
          >
            <FileDown className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">高清多页 PDF（推荐）</div>
              <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                复用当前 {enabledSliceCount} 张切片，每页 1 张高清图
                {pdfPasteShortcut ? `；支持 ${pdfPasteShortcut} 直接粘贴到网页` : ''}
              </p>
            </div>
          </DropdownMenuItem>

          <DropdownMenuItem
            disabled={enabledSliceCount === 0}
            onSelect={() => {
              setOpen(false);
              onExportSinglePagePdf();
            }}
          >
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">单页长图 PDF</div>
              <p className="mt-0.5 text-xs text-muted-foreground">将拼接后的长图排为 1 页</p>
            </div>
          </DropdownMenuItem>

          {currentBatchCount >= 2 && onExportBatchMergedPdf && (
            <DropdownMenuItem
              onSelect={() => {
                setOpen(false);
                onExportBatchMergedPdf();
              }}
            >
              <Layers className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold tabular-nums">
                  本批合并 PDF（{currentBatchCount} 个网页）
                </div>
                <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                  按本批顺序合并最新修改后的 {currentBatchCount} 个网页为 1 个 PDF
                </p>
              </div>
            </DropdownMenuItem>
          )}

          <DropdownMenuSeparator />
          <DropdownMenuLabel>图片导出</DropdownMenuLabel>

          <DropdownMenuItem
            disabled={enabledSliceCount === 0}
            onSelect={() => {
              setOpen(false);
              onExportSlicesZip();
            }}
          >
            <Archive className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">全部切片打包（ZIP）</div>
              <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                {enabledSliceCount} 张 {formatLabel} 打包为 1 个压缩包
              </p>
            </div>
          </DropdownMenuItem>

          <DropdownMenuItem
            onSelect={() => {
              setOpen(false);
              onDownloadFullOriginal();
            }}
          >
            <ImageIcon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">完整原图（PNG）</div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                按原始像素尺寸导出未裁剪的完整长图
              </p>
            </div>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
