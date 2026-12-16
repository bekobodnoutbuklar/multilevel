import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils/cn';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-navy text-white',
        secondary: 'border-transparent bg-mist text-navy',
        outline: 'border-border bg-transparent text-navy',
        gold: 'border-gold-200 bg-gold-50 text-gold-700',
        success: 'border-transparent bg-success/10 text-success',
        danger: 'border-transparent bg-danger/10 text-danger',
        blue: 'border-transparent bg-academic/10 text-academic',
        muted: 'border-transparent bg-mist text-muted-foreground',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
