import React from 'react';

/** Flat illustration for the goal flows: a summit flag for a new goal, a winding trail for editing one. */
export function GoalArt({ variant }: { variant: 'new' | 'edit' }) {
  if (variant === 'new') {
    return (
      <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" className="w-full h-full" aria-hidden="true">
        <rect width="400" height="300" fill="#0b1a33" />
        <circle cx="318" cy="70" r="34" fill="#ffcf67" />
        <circle cx="318" cy="70" r="50" fill="#ffcf67" opacity="0.12" />
        {[[40, 40], [90, 90], [150, 30], [230, 60], [370, 140], [20, 120]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="2" fill="#e8eefc" opacity="0.7" />
        ))}
        <path d="M0 300 L0 210 L70 160 L120 190 L200 95 L265 170 L310 140 L400 200 L400 300 Z" fill="#2b4c8c" />
        <path d="M200 95 L232 132 L214 128 L200 140 L186 126 L170 131 Z" fill="#e8eefc" />
        <path d="M0 300 L0 240 L90 205 L160 235 L240 200 L330 240 L400 225 L400 300 Z" fill="#649eff" />
        <path d="M0 300 L0 270 L120 255 L220 275 L320 258 L400 268 L400 300 Z" fill="#1f3d78" />
        <line x1="200" y1="95" x2="200" y2="48" stroke="#e8eefc" strokeWidth="3" strokeLinecap="round" />
        <path d="M201 49 L236 60 L201 72 Z" fill="#ff8059" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" className="w-full h-full" aria-hidden="true">
      <rect width="400" height="300" fill="#12302a" />
      <circle cx="84" cy="74" r="30" fill="#ffcf67" />
      <path d="M0 300 L0 190 L90 150 L170 180 L260 130 L340 165 L400 150 L400 300 Z" fill="#1f5a45" />
      <path d="M0 300 L0 230 L110 210 L210 240 L300 205 L400 225 L400 300 Z" fill="#57bc82" />
      <path d="M150 300 C170 270 250 262 232 236 C214 210 290 200 300 178" fill="none" stroke="#e8f5ee" strokeWidth="10" strokeLinecap="round" strokeDasharray="1 18" />
      <line x1="300" y1="178" x2="300" y2="120" stroke="#e8f5ee" strokeWidth="4" strokeLinecap="round" />
      <path d="M300 126 L346 126 L356 138 L346 150 L300 150 Z" fill="#ff8059" />
      <path d="M300 156 L262 156 L252 168 L262 180 L300 180 Z" fill="#649eff" />
    </svg>
  );
}

/** Small icons for Lose / Maintain / Gain choices: a scale with minus, plain, or plus. */
export function GoalTypeIcon({ type }: { type: 'lose' | 'maintain' | 'gain' }) {
  return (
    <svg viewBox="0 0 32 32" className="w-8 h-8" aria-hidden="true">
      <rect x="3" y="4" width="22" height="22" rx="4" fill="currentColor" />
      <circle cx="14" cy="11" r="3.2" fill="#1f1f1f" />
      <path d="M14 11 L16 9.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      {type === 'lose' && <rect x="19" y="23" width="11" height="3" rx="1.5" fill="currentColor" stroke="#1f1f1f" strokeWidth="1" />}
      {type === 'gain' && (
        <>
          <path d="M24.5 18 v11 M19 23.5 h11" stroke="#1f1f1f" strokeWidth="6" strokeLinecap="round" />
          <path d="M24.5 18 v11 M19 23.5 h11" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}
