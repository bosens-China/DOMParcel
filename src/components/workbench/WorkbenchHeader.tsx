import {
  Check,
  Copy,
  ExternalLink,
  LayoutGrid,
  Loader2,
  Moon,
  PanelLeft,
  PanelLeftClose,
  Scissors,
  Settings,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ActionTooltip } from '@/components/ui/tooltip';
import { ExportMenu } from '@/components/workbench/ExportMenu';
import type { ExportTaskKind } from '@/hooks/useWorkbenchExport';
import { isSafeHttpUrl } from '@/lib/html-capture-utils';
import { formatBytes } from '@/lib/platform';
import type { CaptureRecord, ImageExportFormat, SettingsTabId } from '@/lib/types';

interface WorkbenchHeaderProps {
  capture: CaptureRecord | null;
  desktopSidebarOpen: boolean;
  isBatchRunning: boolean;
  resolvedTheme: 'light' | 'dark';
  enabledSliceCount?: number;
  totalSliceCount?: number;
  currentBatchCount?: number;
  imageFormat?: ImageExportFormat;
  exportTask?: ExportTaskKind;
  busySliceIndex?: number | null;
  isFullImageCopied?: boolean;
  onToggleDesktopSidebar: () => void;
  onOpenMobileSidebar: () => void;
  onOpenMobileConfig?: () => void;
  onToggleTheme: () => void;
  onOpenSettings: (tab: SettingsTabId) => void;
  onCopyFullImage?: () => void;
  onExportMultiPagePdf?: () => void;
  onExportSinglePagePdf?: () => void;
  onExportBatchMergedPdf?: () => void;
  onExportSlicesZip?: () => void;
  onDownloadFullOriginal?: () => void;
}

export function WorkbenchHeader({
  capture,
  desktopSidebarOpen,
  isBatchRunning,
  resolvedTheme,
  enabledSliceCount = 0,
  totalSliceCount = 0,
  currentBatchCount = 0,
  imageFormat = 'webp',
  exportTask = 'idle',
  busySliceIndex = null,
  isFullImageCopied = false,
  onToggleDesktopSidebar,
  onOpenMobileSidebar,
  onOpenMobileConfig,
  onToggleTheme,
  onOpenSettings,
  onCopyFullImage,
  onExportMultiPagePdf,
  onExportSinglePagePdf,
  onExportBatchMergedPdf,
  onExportSlicesZip,
  onDownloadFullOriginal,
}: WorkbenchHeaderProps) {
  const isCopyingFullImage = exportTask === 'copy-full';
  const safeOriginalUrl = capture && isSafeHttpUrl(capture.url) ? capture.url : null;
  const sliceCountLabel =
    enabledSliceCount < totalSliceCount
      ? `${enabledSliceCount}/${totalSliceCount}`
      : String(totalSliceCount);

  return (
    <div className="shrink-0 border-b border-border bg-card">
      <header className="flex h-13 items-center justify-between gap-2 px-3 sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <ActionTooltip label={desktopSidebarOpen ? '收起长图列表' : '展开长图列表'}>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={desktopSidebarOpen ? '收起长图列表' : '展开长图列表'}
              className="hidden lg:inline-flex"
              onClick={onToggleDesktopSidebar}
            >
              {desktopSidebarOpen ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeft className="h-4 w-4" />
              )}
            </Button>
          </ActionTooltip>

          <ActionTooltip label="打开长图列表">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="打开长图列表"
              className="relative lg:hidden"
              onClick={onOpenMobileSidebar}
            >
              <PanelLeft className="h-4 w-4" />
              {isBatchRunning && (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-primary"
                />
              )}
            </Button>
          </ActionTooltip>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1">
              <h1 className="truncate text-sm font-semibold text-foreground">
                {capture ? capture.title : 'DOMParcel 工作台'}
              </h1>
              {safeOriginalUrl && (
                <ActionTooltip label="打开原网页">
                  <Button variant="ghost" size="icon-sm" asChild className="hidden sm:inline-flex">
                    <a
                      href={safeOriginalUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="打开原网页"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </Button>
                </ActionTooltip>
              )}
            </div>
            {capture ? (
              <p className="hidden truncate text-xs tabular-nums text-muted-foreground sm:block">
                {capture.pixelWidth} × {capture.pixelHeight} px · {formatBytes(capture.totalBytes)}
              </p>
            ) : (
              <p className="hidden truncate text-xs text-muted-foreground sm:block">
                本地长图裁剪、切片与粘贴
              </p>
            )}
          </div>
        </div>

        {capture && (
          <div className="hidden shrink-0 sm:block">
            <TabsList>
              <TabsTrigger value="canvas">
                <Scissors className="h-3.5 w-3.5" />
                <span>整图切割</span>
              </TabsTrigger>
              <TabsTrigger value="slices">
                <LayoutGrid className="h-3.5 w-3.5" />
                <span className="tabular-nums">切片预览（{sliceCountLabel}）</span>
              </TabsTrigger>
            </TabsList>
          </div>
        )}

        <div className="flex shrink-0 items-center gap-1.5">
          <ActionTooltip label={resolvedTheme === 'dark' ? '切换浅色模式' : '切换深色模式'}>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="切换主题"
              className={capture ? 'hidden sm:inline-flex' : 'inline-flex'}
              onClick={onToggleTheme}
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </Button>
          </ActionTooltip>

          <ActionTooltip label="偏好设置">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="偏好设置"
              className={capture ? 'hidden sm:inline-flex' : 'inline-flex'}
              onClick={() => onOpenSettings('general')}
            >
              <Settings className="h-4 w-4" />
            </Button>
          </ActionTooltip>

          {capture && onCopyFullImage && (
            <ActionTooltip label="复制当前裁剪后的完整长图到剪贴板">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 px-2 md:px-2.5"
                disabled={
                  enabledSliceCount === 0 || exportTask !== 'idle' || busySliceIndex !== null
                }
                aria-label="复制长图"
                onClick={onCopyFullImage}
              >
                {isCopyingFullImage ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : isFullImageCopied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span className="hidden md:inline">
                  {isCopyingFullImage ? '复制中…' : isFullImageCopied ? '已复制' : '复制长图'}
                </span>
              </Button>
            </ActionTooltip>
          )}

          {capture &&
            onExportMultiPagePdf &&
            onExportSinglePagePdf &&
            onExportSlicesZip &&
            onDownloadFullOriginal && (
              <ExportMenu
                enabledSliceCount={enabledSliceCount}
                imageFormat={imageFormat}
                exportTask={exportTask}
                currentBatchCount={currentBatchCount}
                onExportMultiPagePdf={onExportMultiPagePdf}
                onExportSinglePagePdf={onExportSinglePagePdf}
                onExportBatchMergedPdf={onExportBatchMergedPdf}
                onExportSlicesZip={onExportSlicesZip}
                onDownloadFullOriginal={onDownloadFullOriginal}
              />
            )}

          {capture && onOpenMobileConfig && (
            <ActionTooltip label="切片与导出参数">
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="切片与导出参数"
                className="lg:hidden"
                onClick={onOpenMobileConfig}
              >
                <SlidersHorizontal className="h-4 w-4" />
              </Button>
            </ActionTooltip>
          )}
        </div>
      </header>

      {capture && (
        <div className="flex items-center justify-between gap-2 border-t border-border/70 px-3 py-1.5 sm:hidden">
          <TabsList className="h-8">
            <TabsTrigger value="canvas" className="px-2.5 text-xs">
              <Scissors className="h-3.5 w-3.5" />
              <span>整图切割</span>
            </TabsTrigger>
            <TabsTrigger value="slices" className="px-2.5 text-xs">
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="tabular-nums">切片预览（{sliceCountLabel}）</span>
            </TabsTrigger>
          </TabsList>

          <div className="flex shrink-0 items-center gap-1">
            {safeOriginalUrl && (
              <Button variant="ghost" size="icon" asChild>
                <a href={safeOriginalUrl} target="_blank" rel="noreferrer" aria-label="打开原网页">
                  <ExternalLink className="h-4 w-4" />
                </a>
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="切换主题"
              onClick={onToggleTheme}
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="偏好设置"
              onClick={() => onOpenSettings('general')}
            >
              <Settings className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
