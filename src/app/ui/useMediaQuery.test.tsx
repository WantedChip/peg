import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { useMediaQuery } from './useMediaQuery';

const TestComponent: React.FC<{ query: string; defaultValue?: boolean }> = ({
  query,
  defaultValue,
}) => {
  const matches = useMediaQuery(query, defaultValue);
  return <div data-testid="result" data-matches={matches} />;
};

describe('useMediaQuery hook', () => {
  const originalWindow = (globalThis as unknown as { window?: unknown }).window;

  afterEach(() => {
    (globalThis as unknown as { window?: unknown }).window = originalWindow;
  });

  it('safely returns defaultValue when window is undefined (SSR)', () => {
    // Ensure window is undefined
    delete (globalThis as unknown as { window?: unknown }).window;

    const htmlTrue = renderToStaticMarkup(
      <TestComponent query="(min-width: 640px)" defaultValue={true} />
    );
    expect(htmlTrue).toContain('data-matches="true"');

    const htmlFalse = renderToStaticMarkup(
      <TestComponent query="(min-width: 640px)" defaultValue={false} />
    );
    expect(htmlFalse).toContain('data-matches="false"');
  });

  it('evaluates matchMedia matches value when available in browser', () => {
    const mockMatchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('640px'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    (globalThis as unknown as { window: unknown }).window = {
      matchMedia: mockMatchMedia,
    };

    const htmlDesktop = renderToStaticMarkup(<TestComponent query="(min-width: 640px)" />);
    expect(htmlDesktop).toContain('data-matches="true"');

    const htmlLarge = renderToStaticMarkup(<TestComponent query="(min-width: 1024px)" />);
    expect(htmlLarge).toContain('data-matches="false"');
  });
});
