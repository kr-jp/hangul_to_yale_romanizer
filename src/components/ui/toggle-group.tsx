import * as React from 'react';
import * as ToggleGroupPrimitive from '@radix-ui/react-toggle-group';
import { cn } from '@/lib/utils';

function ToggleGroup({ className, ...props }: React.ComponentProps<typeof ToggleGroupPrimitive.Root>) {
  return (
    <ToggleGroupPrimitive.Root
      className={cn('inline-flex items-center', className)}
      {...props}
    />
  );
}

function ToggleGroupItem({ className, ...props }: React.ComponentProps<typeof ToggleGroupPrimitive.Item>) {
  return (
    <ToggleGroupPrimitive.Item
      className={cn(
        // 이어 붙은 세그먼트: 이웃과 1px 선을 겹치고(-ml-px), 선택 칸은 잉크 선을 위로 올린다(z-10). 양 테마 같은 문법
        'inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap border border-input bg-transparent px-3 text-sm font-medium text-muted-foreground transition-colors -ml-px first:ml-0 first:rounded-l-md last:rounded-r-md hover:bg-accent hover:text-foreground data-[state=on]:z-10 data-[state=on]:border-primary data-[state=on]:bg-secondary data-[state=on]:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:z-20 disabled:pointer-events-none disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}

export { ToggleGroup, ToggleGroupItem };
