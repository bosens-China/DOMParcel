import { Info, Moon, Scissors, Settings, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ActionTooltip } from '@/components/ui/tooltip';
import type { SettingsTabId } from '@/lib/types';

interface PopupHeaderProps {
  resolvedTheme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenSettings: (tab: SettingsTabId) => void;
}

export function PopupHeader({ resolvedTheme, onToggleTheme, onOpenSettings }: PopupHeaderProps) {
  return (
    <header className="flex items-center justify-between gap-2 border-b border-border bg-card px-3.5 py-2.5">
      <div className="flex items-center gap-2">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Scissors className="h-3.5 w-3.5" />
        </div>
        <span className="text-sm font-bold tracking-tight">DOMParcel</span>
      </div>

      <div className="flex items-center gap-1">
        <ActionTooltip label={resolvedTheme === 'dark' ? '切换浅色模式' : '切换深色模式'}>
          <Button variant="ghost" size="icon-sm" aria-label="切换主题" onClick={onToggleTheme}>
            {resolvedTheme === 'dark' ? (
              <Sun className="h-3.5 w-3.5" />
            ) : (
              <Moon className="h-3.5 w-3.5" />
            )}
          </Button>
        </ActionTooltip>

        <ActionTooltip label="偏好设置">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="打开偏好设置"
            onClick={() => onOpenSettings('general')}
          >
            <Settings className="h-3.5 w-3.5" />
          </Button>
        </ActionTooltip>

        <ActionTooltip label="关于 DOMParcel">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="打开关于页面"
            onClick={() => onOpenSettings('about')}
          >
            <Info className="h-3.5 w-3.5" />
          </Button>
        </ActionTooltip>
      </div>
    </header>
  );
}
