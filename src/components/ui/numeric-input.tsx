import { useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/cn';

interface NumericInputProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  className?: string;
  ariaLabel?: string;
  onCommit: (nextValue: number) => void;
}

/**
 * 带本地草稿态的数值输入框：允许用户自由清空与完整输入，
 * 仅在失焦或按回车时做范围裁剪并提交，避免打字中途反复触发重算与写入。
 */
export function NumericInput({
  value,
  min,
  max,
  step = 1,
  className,
  ariaLabel,
  onCommit,
}: NumericInputProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));

  const cancelOnBlur = useRef(false);
  const displayValue = editing ? draft : String(value);

  function commitDraft() {
    setEditing(false);
    // Escape 触发的 blur 是同步的，不能等 React 更新草稿后再判断是否取消。
    if (cancelOnBlur.current) {
      cancelOnBlur.current = false;
      setDraft(String(value));
      return;
    }
    const trimmed = draft.trim();
    if (trimmed === '') {
      setDraft(String(value));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, Math.round(parsed)));
    setDraft(String(clamped));
    if (clamped !== value) {
      onCommit(clamped);
    }
  }

  return (
    <Input
      type="number"
      min={min}
      max={max}
      step={step}
      aria-label={ariaLabel}
      value={displayValue}
      className={cn('tabular-nums', className)}
      onFocus={() => {
        setDraft(String(value));
        setEditing(true);
      }}
      onChange={(event) => {
        setEditing(true);
        setDraft(event.target.value);
      }}
      onBlur={commitDraft}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          cancelOnBlur.current = true;
          event.currentTarget.blur();
        }
      }}
    />
  );
}
