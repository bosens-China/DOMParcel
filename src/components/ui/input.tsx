import type { InputHTMLAttributes, SelectHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'h-8 w-full rounded-lg border border-input bg-card px-2.5 text-xs font-medium text-foreground transition-colors placeholder:text-muted-foreground focus:border-primary focus:outline-none disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}

export function NativeSelect({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'h-8 w-full rounded-lg border border-input bg-card px-2 text-xs font-medium text-foreground transition-colors focus:border-primary focus:outline-none disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}
