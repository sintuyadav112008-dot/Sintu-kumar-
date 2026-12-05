import React from 'react';
import { formatCurrency } from '../utils/dateFormat.ts';

export const CHART_COLORS = [
  '#0F294A',
  '#15803D',
  '#2563EB',
  '#D97706',
  '#0D9488',
  '#7C3AED',
  '#DB2777',
  '#EA580C',
  '#4F46E5',
  '#059669',
];

export interface PieSlice {
  label: string;
  amount: number;
  color: string;
}

export const PieChart: React.FC<{ slices: PieSlice[]; emptyText: string }> = ({ slices, emptyText }) => {
  const total = slices.reduce((s, item) => s + item.amount, 0);
  if (slices.length === 0 || total <= 0) {
    return (
      <div className="h-44 flex items-center justify-center text-sm text-slate-500">
        {emptyText}
      </div>
    );
  }

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  let accumulated = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative w-40 h-40 shrink-0">
        <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
          {slices.map((slice, idx) => {
            const pct = slice.amount / total;
            const dash = Math.max(pct * circumference - 1.5, 1);
            const offset = -(accumulated * circumference);
            accumulated += pct;
            return (
              <circle
                key={`${slice.label}-${idx}`}
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth="26"
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={offset}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <span className="text-xs text-slate-500">Total</span>
          <span className="text-sm font-bold text-slate-900 tabular-nums">{formatCurrency(total)}</span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2.5">
        {slices.slice(0, 6).map((slice, idx) => {
          const pct = Math.round((slice.amount / total) * 100);
          return (
            <div key={`${slice.label}-${idx}`} className="flex items-center justify-between text-sm gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: slice.color }} />
                <span className="text-slate-700 truncate">{slice.label}</span>
              </div>
              <span className="text-slate-900 font-medium tabular-nums whitespace-nowrap">
                {pct}% · {formatCurrency(slice.amount)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export interface BarItem {
  label: string;
  primary: number;
  secondary?: number;
}

export const BarChart: React.FC<{
  items: BarItem[];
  primaryLabel: string;
  secondaryLabel?: string;
  emptyText: string;
}> = ({ items, primaryLabel, secondaryLabel, emptyText }) => {
  const maxVal = Math.max(...items.map((i) => Math.max(i.primary, i.secondary ?? 0)), 0);
  if (items.length === 0 || maxVal <= 0) {
    return (
      <div className="h-44 flex items-center justify-center text-sm text-slate-500">
        {emptyText}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4 text-xs text-slate-600">
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#15803D]" />
          <span>{primaryLabel}</span>
        </div>
        {secondaryLabel && (
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0F294A]" />
            <span>{secondaryLabel}</span>
          </div>
        )}
      </div>

      <div className="h-44 flex items-end gap-3 border-b border-slate-200 pt-4 px-2">
        {items.map((item) => {
          const h1 = Math.max((item.primary / maxVal) * 140, item.primary > 0 ? 4 : 0);
          const h2 = item.secondary !== undefined ? Math.max((item.secondary / maxVal) * 140, item.secondary > 0 ? 4 : 0) : 0;
          return (
            <div key={item.label} className="flex-1 flex flex-col items-center gap-1.5">
              <div className="flex items-end gap-1.5 h-36">
                <div
                  className="w-4 sm:w-6 rounded-t bg-[#15803D] transition-all"
                  style={{ height: `${h1}px` }}
                  title={`${primaryLabel}: ${formatCurrency(item.primary)}`}
                />
                {item.secondary !== undefined && (
                  <div
                    className="w-4 sm:w-6 rounded-t bg-[#0F294A] transition-all"
                    style={{ height: `${h2}px` }}
                    title={`${secondaryLabel}: ${formatCurrency(item.secondary)}`}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-around text-xs text-slate-600">
        {items.map((item) => (
          <span key={item.label} className="truncate max-w-16 text-center">{item.label}</span>
        ))}
      </div>
    </div>
  );
};

export interface LinePoint {
  label: string;
  value: number;
}

export const LineChart: React.FC<{ points: LinePoint[]; emptyText: string }> = ({ points, emptyText }) => {
  const maxVal = Math.max(...points.map((p) => p.value), 0);
  if (points.length === 0 || maxVal <= 0) {
    return (
      <div className="h-44 flex items-center justify-center text-sm text-slate-500">
        {emptyText}
      </div>
    );
  }

  const width = 560;
  const height = 150;
  const padX = 20;
  const padY = 16;

  const coords = points.map((p, idx) => {
    const x = points.length === 1 ? width / 2 : padX + (idx / (points.length - 1)) * (width - padX * 2);
    const y = height - padY - (p.value / maxVal) * (height - padY * 2);
    return { x, y, ...p };
  });

  const polyline = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const area = `${coords[0].x},${height - padY} ${polyline} ${coords[coords.length - 1].x},${height - padY}`;

  return (
    <div className="space-y-2">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-40">
        <defs>
          <linearGradient id="sgkLineFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0F294A" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#0F294A" stopOpacity="0.01" />
          </linearGradient>
        </defs>
        {[0, 0.33, 0.66, 1].map((t) => {
          const y = padY + t * (height - padY * 2);
          return <line key={t} x1={padX} y1={y} x2={width - padX} y2={y} stroke="#E2E8F0" strokeWidth="1" />;
        })}
        {coords.length >= 2 && (
          <>
            <polygon points={area} fill="url(#sgkLineFill)" />
            <polyline fill="none" stroke="#0F294A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={polyline} />
          </>
        )}
        {coords.map((c, idx) => (
          <circle key={idx} cx={c.x} cy={c.y} r="4.5" fill="#FFFFFF" stroke="#0F294A" strokeWidth="2.5">
            <title>{`${c.label}: ${formatCurrency(c.value)}`}</title>
          </circle>
        ))}
      </svg>
      <div className="flex justify-between text-xs text-slate-500 px-1">
        {(points.length > 6 ? [points[0], points[Math.floor(points.length / 2)], points[points.length - 1]] : points).map((p, idx) => (
          <span key={idx}>{p.label}</span>
        ))}
      </div>
    </div>
  );
};
