'use client';

import { useEffect } from 'react';
import { useSyncUiStyleAttribute, useUiStyle } from '@/lib/ui-style';
import { useTheme } from '@/components/theme/theme-provider';

/**
 * Keeps <html data-ui> in sync with the interface choice. The MacroFactor-style interface is
 * dark-only for now, so it switches the theme to dark when it is active.
 */
export function UiStyleSync() {
  useSyncUiStyleAttribute();
  const [style] = useUiStyle();
  const { resolvedTheme, setTheme } = useTheme();
  useEffect(() => {
    if (style === 'macrofactor' && resolvedTheme === 'light') setTheme('dark');
  }, [style, resolvedTheme, setTheme]);
  return null;
}
