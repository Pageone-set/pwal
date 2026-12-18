import { Text as RNText, type TextProps } from 'react-native';

import type { TypeVariant } from '@/theme/tokens';

/**
 * Typed text: variant → size/line-height + weight from the type scale. Color via className
 * (`text-ink-2`, ...). Font scaling stays on (docs/04-rules.md).
 */
const VARIANT: Record<TypeVariant, string> = {
  display: 'font-bold text-display',
  title: 'font-bold text-title',
  metric: 'font-bold text-metric',
  heading: 'font-semibold text-heading',
  body: 'font-medium text-body',
  amount: 'font-semibold text-body',
  caption: 'font-medium text-caption',
  overline: 'font-bold text-overline uppercase',
};

export interface AppTextProps extends TextProps {
  variant?: TypeVariant;
  className?: string;
}

export function Text({ variant = 'body', className = '', ...rest }: AppTextProps) {
  return (
    <RNText
      className={`text-ink ${VARIANT[variant]} ${className}`}
      maxFontSizeMultiplier={1.6}
      {...rest}
    />
  );
}
