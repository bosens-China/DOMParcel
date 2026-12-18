import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export const DropdownMenu = DropdownMenuPrimitive.Root;
export const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger;

export function DropdownMenuContent({
  className,
  sideOffset = 8,
  arrowPadding = 14,
  showArrow = true,
  children,
  ...props
}: ComponentProps<typeof DropdownMenuPrimitive.Content> & {
  showArrow?: boolean;
}) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        sideOffset={sideOffset}
        arrowPadding={arrowPadding}
        className={cn(
          'dropdown-panel z-50 min-w-56 origin-(--radix-dropdown-menu-content-transform-origin) rounded-xl border border-zinc-300/90 bg-popover p-1.5 text-popover-foreground shadow-[0_16px_40px_-8px_rgba(15,23,42,0.22),0_4px_14px_-2px_rgba(15,23,42,0.10)] ring-1 ring-black/5 dark:border-zinc-600/80 dark:shadow-[0_20px_48px_-8px_rgba(0,0,0,0.75),0_6px_18px_-2px_rgba(0,0,0,0.45)] dark:ring-white/10',
          className,
        )}
        {...props}
      >
        {children}
        {showArrow && (
          <DropdownMenuPrimitive.Arrow asChild width={14} height={7}>
            <svg
              width={14}
              height={7}
              viewBox="0 0 14 7"
              preserveAspectRatio="xMidYMid meet"
              className="overflow-visible"
              aria-hidden="true"
            >
              <path d="M0 -1 L14 -1 L14 0.5 L7 7 L0 0.5 Z" className="fill-popover" />
              <path
                d="M0.5 0.5 L7 6.5 L13.5 0.5"
                fill="none"
                strokeWidth="1"
                className="stroke-zinc-300/90 dark:stroke-zinc-600/80"
              />
            </svg>
          </DropdownMenuPrimitive.Arrow>
        )}
      </DropdownMenuPrimitive.Content>
    </DropdownMenuPrimitive.Portal>
  );
}

export function DropdownMenuLabel({
  className,
  ...props
}: ComponentProps<typeof DropdownMenuPrimitive.Label>) {
  return (
    <DropdownMenuPrimitive.Label
      className={cn('px-2.5 py-1.5 text-[11px] font-semibold text-muted-foreground', className)}
      {...props}
    />
  );
}

export function DropdownMenuItem({
  className,
  ...props
}: ComponentProps<typeof DropdownMenuPrimitive.Item>) {
  return (
    <DropdownMenuPrimitive.Item
      className={cn(
        'flex cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-xs outline-none transition-colors data-[disabled]:pointer-events-none data-[disabled]:opacity-45 data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground',
        className,
      )}
      {...props}
    />
  );
}

export function DropdownMenuSeparator({
  className,
  ...props
}: ComponentProps<typeof DropdownMenuPrimitive.Separator>) {
  return (
    <DropdownMenuPrimitive.Separator
      className={cn('my-1.5 h-px bg-border', className)}
      {...props}
    />
  );
}
