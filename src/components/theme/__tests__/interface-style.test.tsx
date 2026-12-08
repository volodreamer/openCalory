import 'fake-indexeddb/auto';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { db } from '@/lib/db/opencalory-db';
import { useLoggerStore } from '@/stores/logger-store';
import { setUiStyle, UI_STYLE_STORAGE_KEY } from '@/lib/ui-style';
import { ThemeProvider } from '@/components/theme/theme-provider';
import { InterfaceStylePicker } from '@/components/theme/interface-style-picker';
import HomePage from '@/app/page';
import LogPage from '@/app/log/page';

const { mockUsePathname } = vi.hoisted(() => ({ mockUsePathname: vi.fn<() => string | null>(() => '/') }));
vi.mock('next/navigation', () => ({ usePathname: () => mockUsePathname() }));

describe('Interface style switch (MacroFactor / Classic)', () => {
  beforeEach(async () => {
    if (!db.isOpen()) await db.open();
    await Promise.all([db.foodLogs.clear(), db.userGoals.clear()]);
    useLoggerStore.setState({ activeDate: '2026-11-14', activeSheet: null });
    act(() => setUiStyle('macrofactor'));
  });

  afterEach(() => {
    act(() => setUiStyle('macrofactor'));
    window.localStorage.removeItem(UI_STYLE_STORAGE_KEY);
  });

  it('defaults to the MacroFactor interface', () => {
    mockUsePathname.mockReturnValue('/');
    render(<HomePage />);
    expect(screen.getByText('Weekly Nutrition')).toBeInTheDocument();
    expect(screen.getByTestId('bottom-nav')).toHaveTextContent(/strategy/i);
    expect(document.documentElement.dataset.ui).toBe('mf');
  });

  it('Classic restores the original dashboard, food log and tab bar, and persists the choice', () => {
    act(() => setUiStyle('classic'));
    expect(window.localStorage.getItem(UI_STYLE_STORAGE_KEY)).toBe('classic');
    expect(document.documentElement.dataset.ui).toBe('classic');

    mockUsePathname.mockReturnValue('/');
    const { unmount } = render(<HomePage />);
    expect(screen.getByText('7-Day Pace')).toBeInTheDocument();
    expect(screen.queryByText('Weekly Nutrition')).not.toBeInTheDocument();
    const nav = screen.getByTestId('bottom-nav');
    expect(nav).toHaveTextContent(/trends/i);
    expect(nav).toHaveTextContent(/recipes/i);
    unmount();

    mockUsePathname.mockReturnValue('/log');
    render(<LogPage />);
    expect(screen.getByRole('heading', { name: 'Food Log' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Calendar' })).not.toBeInTheDocument();
  });

  it('picker switches interface and MacroFactor turns the theme dark', () => {
    act(() => setUiStyle('classic'));
    render(
      <ThemeProvider defaultTheme="light">
        <InterfaceStylePicker />
      </ThemeProvider>
    );
    const mf = screen.getByRole('radio', { name: /macrofactor/i });
    expect(mf).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(mf);
    expect(mf).toHaveAttribute('aria-checked', 'true');
    expect(window.localStorage.getItem(UI_STYLE_STORAGE_KEY)).toBe('macrofactor');
    expect(document.documentElement.classList.contains('light')).toBe(false);
  });
});
