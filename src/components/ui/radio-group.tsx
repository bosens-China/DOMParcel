import * as RadioGroupPrimitive from '@radix-ui/react-radio-group';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export function RadioGroup({
  className,
  ...props
}: ComponentProps<typeof RadioGroupPrimitive.Root>) {
  return <RadioGroupPrimitive.Root className={cn('grid gap-2', className)} {...props} />;
}

export interface RadioGroupItemProps extends ComponentProps<typeof RadioGroupPrimitive.Item> {
  /** card: 卡片式选项（传入 children 时自动启用）；indicator: 标准圆形单选点 */
  variant?: 'card' | 'indicator';
}

export function RadioGroupItem({ className, variant, children, ...props }: RadioGroupItemProps) {
  const mode = variant ?? (children ? 'card' : 'indicator');

  if (mode === 'card') {
    return (
      <RadioGroupPrimitive.Item
        className={cn(
          'group relative flex cursor-pointer flex-col items-start rounded-xl border border-border bg-card p-3 text-left transition-[border-color,background-color,box-shadow] hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 data-[state=checked]:border-primary data-[state=checked]:bg-accent/60 data-[state=checked]:shadow-2xs data-[state=checked]:ring-1 data-[state=checked]:ring-primary/25',
          className,
        )}
        {...props}
      >
        {children}
      </RadioGroupPrimitive.Item>
    );
  }

  return (
    <RadioGroupPrimitive.Item
      className={cn(
        'aspect-square h-4 w-4 shrink-0 cursor-pointer rounded-full border border-input bg-card text-primary transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 data-[state=checked]:border-primary',
        className,
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator className="flex items-center justify-center">
        <span className="h-2 w-2 rounded-full bg-primary" />
      </RadioGroupPrimitive.Indicator>
    </RadioGroupPrimitive.Item>
  );
}
