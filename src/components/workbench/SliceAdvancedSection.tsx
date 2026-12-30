import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { NumericInput } from '@/components/ui/numeric-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/cn';
import { getImageFormatMeta, IMAGE_FORMAT_OPTIONS } from '@/lib/image-format';
import type { ImageExportFormat } from '@/lib/types';

interface SliceAdvancedSectionProps {
  imageFormat: ImageExportFormat;
  pdfPageWidthPt: number;
  pdfMarginPt: number;
  onChangeImageFormat: (format: ImageExportFormat) => void;
  onChangePdfPageWidth: (widthPt: number) => void;
  onChangePdfMargin: (marginPt: number) => void;
}

export function SliceAdvancedSection({
  imageFormat,
  pdfPageWidthPt,
  pdfMarginPt,
  onChangeImageFormat,
  onChangePdfPageWidth,
  onChangePdfMargin,
}: SliceAdvancedSectionProps) {
  const [open, setOpen] = useState(false);
  const formatSelectId = useId();
  const formatMeta = getImageFormatMeta(imageFormat);

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="border-b border-border p-4">
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="h-auto w-full items-start justify-between rounded-lg px-0 py-0 text-left hover:bg-transparent"
        >
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm font-semibold text-foreground">高级导出参数</span>
            {!open && (
              <span className="truncate text-xs font-normal tabular-nums text-muted-foreground">
                {formatMeta.shortLabel} · PDF {pdfPageWidthPt} pt / {pdfMarginPt} pt
              </span>
            )}
          </span>
          <ChevronDown
            className={cn(
              'mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150',
              open && 'rotate-180',
            )}
          />
        </Button>
      </CollapsibleTrigger>

      <CollapsibleContent className="pt-3">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor={formatSelectId} className="text-xs font-medium text-foreground">
                切片格式
              </label>
              <span className="text-xs text-muted-foreground">用于单张下载、ZIP 与粘贴</span>
            </div>

            <Select
              value={imageFormat}
              onValueChange={(value) => onChangeImageFormat(value as ImageExportFormat)}
            >
              <SelectTrigger id={formatSelectId} aria-label="切片格式">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {IMAGE_FORMAT_OPTIONS.map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                    {option.optionLabel}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <p className="text-xs leading-relaxed text-muted-foreground">{formatMeta.hint}</p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">PDF 宽度（pt）</span>
              <NumericInput
                ariaLabel="PDF 页面宽度"
                min={200}
                max={4000}
                step={10}
                value={pdfPageWidthPt}
                onCommit={onChangePdfPageWidth}
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">PDF 边距（pt）</span>
              <NumericInput
                ariaLabel="PDF 页面边距"
                min={0}
                max={120}
                step={4}
                value={pdfMarginPt}
                onCommit={onChangePdfMargin}
              />
            </label>
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground">
            切割线同时作用于切片预览、ZIP 压缩包与高清多页 PDF，调好一次即可直接导出。
          </p>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
