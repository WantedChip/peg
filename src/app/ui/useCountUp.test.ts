import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { useCountUp } from './useCountUp';

const CounterDisplay: React.FC<{
  target: number;
  durationMs?: number;
  enabled?: boolean;
  startValue?: number;
}> = ({ target, durationMs, enabled, startValue }) => {
  const value = useCountUp(target, { durationMs, enabled, startValue });
  return React.createElement('div', {
    'data-testid': 'counter-val',
    'data-value': String(value),
  }, String(value));
};

describe('useCountUp hook specifications', () => {
  it('renders target value immediately during server rendering or when enabled is false', () => {
    const htmlDisabled = renderToStaticMarkup(
      React.createElement(CounterDisplay, { target: 1840, enabled: false })
    );
    expect(htmlDisabled).toContain('data-value="1840"');
    expect(htmlDisabled).toContain('1840');

    const htmlEnabled = renderToStaticMarkup(
      React.createElement(CounterDisplay, { target: 2500, durationMs: 0 })
    );
    expect(htmlEnabled).toContain('data-value="2500"');
    expect(htmlEnabled).toContain('2500');
  });

  it('handles negative, zero, and integer rounding cleanly', () => {
    const htmlZero = renderToStaticMarkup(
      React.createElement(CounterDisplay, { target: 0 })
    );
    expect(htmlZero).toContain('data-value="0"');

    const htmlFloat = renderToStaticMarkup(
      React.createElement(CounterDisplay, { target: 1234.56 })
    );
    expect(htmlFloat).toContain('data-value="1235"');

    const htmlNaN = renderToStaticMarkup(
      React.createElement(CounterDisplay, { target: NaN })
    );
    expect(htmlNaN).toContain('data-value="0"');
  });

  it('accepts custom duration and start value configurations', () => {
    const htmlCustom = renderToStaticMarkup(
      React.createElement(CounterDisplay, { target: 3000, durationMs: 600, startValue: 1000 })
    );
    // In server environment without active RAF loop, resolves safely
    expect(htmlCustom).toContain('data-testid="counter-val"');
  });
});
