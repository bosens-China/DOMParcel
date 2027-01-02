import { useState } from 'react';
import { ClipboardPaste, Loader2, Pin, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ShortcutKeyButton } from '@/components/ui/shortcut-key-button';
import { openShortcutsSettings, useExtensionShortcuts } from '@/hooks/useExtensionShortcuts';
import type { ActiveMergedBatchSummary } from '@/hooks/useWorkbenchHistoryHelpers';

export interface SlicePasteSectionProps {
  currentBatchId?: string;
  currentBatchCount: number;
  activeMergedBatch: ActiveMergedBatchSummary | null;
  onSetPinnedMergedBatch?: (batchId: string | null) => Promise<void>;
}

export function SlicePasteSection({
  currentBatchId,
  currentBatchCount,
  activeMergedBatch,
  onSetPinnedMergedBatch,
}: SlicePasteSectionProps) {
  const shortcuts = useExtensionShortcuts();
  const [pinBusy, setPinBusy] = useState(false);

  const hasUnassignedPasteShortcut =
    shortcuts.loaded && (!shortcuts.pasteSlices.assigned || !shortcuts.pastePdf.assigned);
  const inValidBatch = Boolean(currentBatchId) && currentBatchCount >= 2;
  const isCurrentBatchActiveMerged = inValidBatch && activeMergedBatch?.batchId === currentBatchId;

  async function handleOpenShortcutsSettings() {
    const result = await openShortcutsSettings();
    if (!result.ok) {
      toast.error(result.error);
    }
  }

  async function handlePinToggle(batchId: string | null) {
    if (!onSetPinnedMergedBatch || pinBusy) return;
    setPinBusy(true);
    try {
      await onSetPinnedMergedBatch(batchId);
    } finally {
      setPinBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-2.5 p-4 text-xs leading-relaxed text-muted-foreground">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
        <ClipboardPaste className="h-3.5 w-3.5 text-primary" />
        <span>去其他页面一键粘贴</span>
      </h2>

      <p>
        所有修改会自动保存。切到 AI 对话框或任意网页输入框，
        <strong className="font-medium text-foreground">右键 → DOMParcel</strong>{' '}
        即可一键粘贴全部切片或高清多页 PDF，也可直接按快捷键：
      </p>

      {inValidBatch && currentBatchId ? (
        isCurrentBatchActiveMerged && activeMergedBatch ? (
          <div className="flex flex-col gap-2 rounded-lg border border-primary/20 bg-accent/45 px-2.5 py-2">
            <p className="text-xs leading-relaxed text-accent-foreground">
              右键 → DOMParcel →{' '}
              {activeMergedBatch.isPinned ? '粘贴已选批次合并 PDF' : '粘贴最近批次合并 PDF'}（
              {currentBatchCount} 个网页），自动带上已修改内容
            </p>
            {activeMergedBatch.isPinned && onSetPinnedMergedBatch && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 w-full border-primary/25 bg-card text-foreground hover:bg-muted"
                disabled={pinBusy}
                onClick={() => void handlePinToggle(null)}
              >
                {pinBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5" />
                )}
                <span>恢复默认最近批次</span>
              </Button>
            )}
          </div>
        ) : (
          onSetPinnedMergedBatch && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 w-full"
              disabled={pinBusy}
              onClick={() => void handlePinToggle(currentBatchId)}
            >
              {pinBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Pin className="h-3.5 w-3.5" />
              )}
              <span>设为右键合并 PDF</span>
            </Button>
          )
        )
      ) : (
        activeMergedBatch &&
        activeMergedBatch.count >= 2 && (
          <p className="rounded-lg border border-primary/20 bg-accent/45 px-2.5 py-2 text-xs leading-relaxed text-accent-foreground">
            右键 → DOMParcel →{' '}
            {activeMergedBatch.isPinned ? '粘贴已选批次合并 PDF' : '粘贴最近批次合并 PDF'}（
            {activeMergedBatch.count} 个网页），自动带上已修改内容
          </p>
        )
      )}

      <div className="flex flex-col gap-2">
        {[
          { label: '粘贴最近全部切片', state: shortcuts.pasteSlices },
          { label: '粘贴最近高清 PDF', state: shortcuts.pastePdf },
        ].map((item) => (
          <div key={item.label} className="flex items-center justify-between gap-2">
            <span className="text-foreground/90">{item.label}</span>
            {shortcuts.loaded ? (
              <ShortcutKeyButton
                assigned={item.state.assigned}
                shortcutKey={item.state.key ?? undefined}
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
              <span className="text-xs text-muted-foreground">读取中…</span>
            )}
          </div>
        ))}
      </div>

      {hasUnassignedPasteShortcut && (
        <p className="text-xs text-muted-foreground">
          若快捷键因冲突或更新未自动生效，点「去绑定」即可在浏览器中重新设置。
        </p>
      )}
    </section>
  );
}
