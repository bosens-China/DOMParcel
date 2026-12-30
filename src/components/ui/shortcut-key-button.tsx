import { ExternalLink } from 'lucide-react';
import { Button, type ButtonProps } from '@/components/ui/button';
import { ActionTooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/cn';

export interface ShortcutKeyButtonProps extends Omit<ButtonProps, 'variant' | 'children'> {
  /** 浏览器是否已为该命令分配快捷键 */
  assigned: boolean;
  /** 已分配时显示的快捷键文本，例如 "Alt+Shift+P" */
  shortcutKey?: string;
  /** 未分配时显示的引导文案，默认「去绑定」 */
  unassignedLabel?: string;
  /** 未分配时是否展示外链图标，默认 true */
  showUnassignedIcon?: boolean;
  /** 悬浮提示文案；传入时自动包裹 ActionTooltip */
  tooltip?: string;
  /** 悬浮提示方向，默认 bottom */
  tooltipSide?: 'top' | 'bottom' | 'left' | 'right';
}

export function ShortcutKeyButton({
  assigned,
  shortcutKey,
  unassignedLabel = '去绑定',
  showUnassignedIcon = true,
  tooltip,
  tooltipSide = 'bottom',
  size = 'xs',
  type = 'button',
  className,
  ...props
}: ShortcutKeyButtonProps) {
  const button = (
    <Button
      type={type}
      variant="outline"
      size={size}
      className={cn(
        'shrink-0 gap-1',
        assigned
          ? 'bg-card font-mono font-semibold tracking-tight text-foreground shadow-2xs hover:border-primary/60 hover:bg-card'
          : 'border-dashed border-primary/50 bg-card font-medium text-primary hover:bg-accent/70 hover:text-accent-foreground',
        className,
      )}
      {...props}
    >
      {assigned ? (
        <kbd className="font-mono">{shortcutKey}</kbd>
      ) : (
        <>
          <span>{unassignedLabel}</span>
          {showUnassignedIcon && <ExternalLink className="h-3 w-3" />}
        </>
      )}
    </Button>
  );

  if (!tooltip) {
    return button;
  }

  return (
    <ActionTooltip label={tooltip} side={tooltipSide}>
      {button}
    </ActionTooltip>
  );
}
