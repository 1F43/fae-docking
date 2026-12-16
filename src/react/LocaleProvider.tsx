/** Shares the docking language and text overrides with React workspace controls. */

import React, { createContext, useContext, useMemo } from 'react';
import { createDockText, resolveDockLocale, type DockText } from './localization';

const LocaleContext = createContext<{ locale: string; text: DockText }>({ locale: 'en', text: createDockText() });

export interface LocaleProviderProps {
  /** Omitted nested providers inherit their parent's locale. */
  locale?: string;
  /** Overrides for this provider only; nested providers do not inherit them. */
  messages?: Partial<DockText>;
  children?: React.ReactNode;
}

export function LocaleProvider({ locale, messages, children }: LocaleProviderProps) {
  const parent = useContext(LocaleContext);
  const resolved = resolveDockLocale(locale ?? parent.locale).locale;
  const value = useMemo(() => ({ locale: resolved, text: createDockText(resolved, messages) }), [resolved, messages]);
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

/** Includes portal children; independent React roots need their own provider. */
export function useDockLocale() { return useContext(LocaleContext); }

export function useDockText(): DockText {
  return useContext(LocaleContext).text;
}
