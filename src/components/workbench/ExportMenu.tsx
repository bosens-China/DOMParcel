import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ChevronDown,
  Download,
  FileDown,
  FileText,
  Image as ImageIcon,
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
import type { ExportTaskKind } from '@/hooks/useWorkbenchExport';
import { cn } from '@/lib/cn';
import { getImageFormatMeta } from '@/lib/image-format';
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

const HOVER_OPEN_DELAY_MS = 100;
const HOVER_CLOSE_DELAY_MS = 180;
const HOVER_CLICK_GUARD_MS = 350;

export function ExportMenu({
  enabledSliceCount,
  imageFormat,
  exportTask,
  onExportMultiPagePdf,
  onExportSinglePagePdf,
  onExportSlicesZip,
  onDownloadFullOriginal,
}: ExportMenuProps) {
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
    exportTask === 'zip' ||
    exportTask === 'full-png';
  const isMenuOpen = open && !isAnyTaskBusy;
  const pdfShortcut = formatShortcut('E');
  const zipShortcut = formatShortcut('S');
  const formatLabel = getImageFormatMeta(imageFormat).shortLabel;

  const busyLabel =
    exportTask === 'pdf-multi'
      ? '生成 PDF...'
      : exportTask === 'pdf-single'
        ? '生成单页...'
        : exportTask === 'zip'
          ? '打包 ZIP...'
          : exportTask === 'full-png'
            ? '合成原图...'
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
          className="w-72"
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
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">高清多页 PDF（推荐）</span>
                <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                  {pdfShortcut}
                </kbd>
              </div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                复用当前 {enabledSliceCount} 个切片，每页 1 张高清图
              </p>
            </div>
          </DropdownMenuItem>

          <DropdownMenuItem
            onSelect={() => {
              setOpen(false);
              onExportSinglePagePdf();
            }}
          >
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">自定义单页长 PDF</div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                将裁剪后的整张长图无缝排进 1 页
              </p>
            </div>
          </DropdownMenuItem>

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
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">全部切片打包（ZIP）</span>
                <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                  {zipShortcut}
                </kbd>
              </div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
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
              <div className="font-semibold">完整原长图（PNG）</div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">按原始像素尺寸导出整页长图</p>
            </div>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
