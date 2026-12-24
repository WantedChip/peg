import React from 'react';

export type NavTab = 'explore' | 'budget' | 'hop' | 'split' | 'mrp';

export interface NavTabItem {
  id: NavTab;
  label: string;
  description: string;
  icon: (active: boolean) => React.ReactNode;
}

export const NAV_TABS: NavTabItem[] = [
  {
    id: 'explore',
    label: 'Explore',
    description: 'Explore live zones, venues and happy hours',
    icon: (active) => (
      React.createElement(
        'svg',
        {
          width: '22',
          height: '22',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: active ? 2.2 : 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
        React.createElement('circle', { cx: '12', cy: '12', r: '10' }),
        React.createElement('polygon', {
          points: '16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76',
          fill: active ? 'currentColor' : 'none',
          fillOpacity: active ? 0.25 : 0,
        })
      )
    ),
  },
  {
    id: 'budget',
    label: 'Budget',
    description: 'Optimize drinks and calculate taxes within budget',
    icon: (active) => (
      React.createElement(
        'svg',
        {
          width: '22',
          height: '22',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: active ? 2.2 : 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
        React.createElement('path', { d: 'M6 4h12' }),
        React.createElement('path', { d: 'M6 9h12' }),
        React.createElement('path', { d: 'M6 14l7 7' }),
        React.createElement('path', { d: 'M6 14h4a4 4 0 0 0 0-8' })
      )
    ),
  },
  {
    id: 'hop',
    label: 'Hop',
    description: 'Plan multi-stop pub crawls and routes',
    icon: (active) => (
      React.createElement(
        'svg',
        {
          width: '22',
          height: '22',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: active ? 2.2 : 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
        React.createElement('circle', {
          cx: '6',
          cy: '19',
          r: '3',
          fill: active ? 'currentColor' : 'none',
          fillOpacity: 0.2,
        }),
        React.createElement('path', { d: 'M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15' }),
        React.createElement('circle', {
          cx: '18',
          cy: '5',
          r: '3',
          fill: active ? 'currentColor' : 'none',
          fillOpacity: 0.2,
        })
      )
    ),
  },
  {
    id: 'split',
    label: 'Split',
    description: 'Fair-share bill splitting and itemized tallies',
    icon: (active) => (
      React.createElement(
        'svg',
        {
          width: '22',
          height: '22',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: active ? 2.2 : 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
        React.createElement('path', { d: 'M16 3h5v5' }),
        React.createElement('path', { d: 'M4 20L21 3' }),
        React.createElement('path', { d: 'M21 16v5h-5' }),
        React.createElement('path', { d: 'M15 15l6 6' }),
        React.createElement('path', { d: 'M4 4l5 5' })
      )
    ),
  },
  {
    id: 'mrp',
    label: 'MRP',
    description: 'Browse Mumbai state MRP liquor prices by brand and category',
    icon: (active) => (
      React.createElement(
        'svg',
        {
          width: '22',
          height: '22',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: active ? 2.2 : 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
        React.createElement('path', {
          d: 'M10 2h4v4l3 4v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V10l3-4V2z',
          fill: active ? 'currentColor' : 'none',
          fillOpacity: active ? 0.2 : 0,
        }),
        React.createElement('line', { x1: '7', y1: '14', x2: '17', y2: '14' }),
        React.createElement('line', { x1: '7', y1: '18', x2: '17', y2: '18' })
      )
    ),
  },
];
