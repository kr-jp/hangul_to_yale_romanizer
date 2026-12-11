import * as React from 'react';
import { cn } from '@/lib/utils';

function Input({ className, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      className={cn(
        // outline-hidden: 평소엔 윤곽 없음, 강제 색상 모드(고대비)에서는 ring이 사라지므로 윤곽이 대신 보인다
        // 모바일은 16px — iOS Safari는 16px 미만 입력란에 포커스하면 화면을 확대한다
        'flex h-8 w-full rounded-md border border-input bg-transparent px-3 text-base md:text-md transition-colors placeholder:font-sans placeholder:text-muted-foreground focus-visible:outline-hidden focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
