import { useEffect, useState } from 'react';
import { INK_PALETTE } from '../lib/ink';
import type { InkColor } from '../types/diary';

interface InteractiveQuillProps {
  visible: boolean;
  /** Position in logical book spread coordinates (0..1040, 0..700) */
  x: number;
  y: number;
  active: boolean;
  strokeTick: number;
  inkColor: InkColor;
  isDipping: boolean;
}

export function InteractiveQuill({
  visible,
  x,
  y,
  active,
  strokeTick,
  inkColor,
  isDipping,
}: InteractiveQuillProps) {
  const [pulseTick, setPulseTick] = useState(0);

  useEffect(() => {
    if (strokeTick === 0) return;
    const startId = window.setTimeout(() => setPulseTick(strokeTick), 0);
    const endId = window.setTimeout(() => setPulseTick(0), 185);
    return () => {
      window.clearTimeout(startId);
      window.clearTimeout(endId);
    };
  }, [strokeTick]);

  const isWritingPulse = pulseTick !== 0;

  if (!visible) return null;

  const ink = INK_PALETTE[inkColor];
  // When idle or unfocused, rest gracefully near the bottom-right margin of the book
  const targetX = active ? x : 960;
  const targetY = active ? y : 590;
  const wobbleX = isWritingPulse ? (strokeTick % 2 === 0 ? 1.5 : -1.2) : 0;
  const wobbleY = isWritingPulse ? (strokeTick % 3 === 0 ? -1.8 : 1.1) : 0;
  const tiltDeg = active ? (isWritingPulse ? -3 : 0) : 14;

  return (
    <div
      className={`interactive-quill-overlay ${active ? 'is-writing' : 'is-resting'} ${
        isDipping ? 'is-dipping' : ''
      }`}
      style={{
        transform: `translate3d(${(targetX + wobbleX).toFixed(1)}px, ${(
          targetY + wobbleY
        ).toFixed(1)}px, 0) rotate(${tiltDeg}deg)`,
      }}
      aria-hidden="true"
    >
      {/* Subtle liquid ink glint right at the nib tip when writing */}
      {active && (
        <span
          className={`nib-ink-spark ${isWritingPulse ? 'is-sparking' : ''}`}
          style={{ backgroundColor: ink.wetColor, boxShadow: `0 0 8px ${ink.halo}` }}
        />
      )}

      {/* Vintage Gold-Nibbed Fountain Pen / Feather Quill SVG anchored with nib tip at (0, 0) */}
      <svg
        className="quill-svg"
        width="148"
        height="148"
        viewBox="0 0 148 148"
        fill="none"
      >
        <defs>
          <linearGradient id="nibGold" x1="0" y1="148" x2="28" y2="112" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f3d48a" />
            <stop offset="50%" stopColor="#c89b44" />
            <stop offset="100%" stopColor="#8f6823" />
          </linearGradient>
          <linearGradient id="barrelEbony" x1="20" y1="128" x2="128" y2="18" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#261914" />
            <stop offset="45%" stopColor="#46281c" />
            <stop offset="75%" stopColor="#211410" />
            <stop offset="100%" stopColor="#120b09" />
          </linearGradient>
          <linearGradient id="featherPlume" x1="40" y1="110" x2="142" y2="6" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#e8decb" />
            <stop offset="60%" stopColor="#f8f2e4" />
            <stop offset="100%" stopColor="#cfc0a5" />
          </linearGradient>
          <filter id="quillShadow" x="-20%" y="-20%" width="150%" height="150%">
            <feDropShadow dx="4" dy="8" stdDeviation="3.5" floodColor="rgba(18,10,4,0.34)" />
          </filter>
        </defs>

        <g filter="url(#quillShadow)">
          {/* Soft feather vane behind barrel */}
          <path
            d="M 46 92 C 58 60, 86 24, 140 6 C 128 36, 108 66, 62 96 Z"
            fill="url(#featherPlume)"
            opacity="0.92"
          />
          <path
            d="M 52 88 C 72 62, 102 32, 137 8"
            stroke="#c5b496"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          {/* Subtle feather barbs */}
          <path
            d="M 76 62 L 68 48 M 90 48 L 83 34 M 106 34 L 100 22 M 84 68 L 96 63 M 98 54 L 112 49"
            stroke="rgba(148,132,106,0.45)"
            strokeWidth="0.9"
            strokeLinecap="round"
          />

          {/* Ebony & Brass Fountain Barrel */}
          <path
            d="M 22 126 L 94 46 C 98 42, 104 44, 102 50 L 30 130 Z"
            fill="url(#barrelEbony)"
          />
          {/* Brass grip ring */}
          <path
            d="M 20 124 L 32 132 L 36 127 L 24 119 Z"
            fill="url(#nibGold)"
          />
          {/* Split Gold Fountain Nib (tip precisely at 2, 146) */}
          <path
            d="M 2 146 L 16 121 L 28 131 L 2 146 Z"
            fill="url(#nibGold)"
            stroke="#714f18"
            strokeWidth="0.7"
          />
          {/* Nib ink slit & breather hole */}
          <line x1="2" y1="146" x2="17" y2="130" stroke={ink.color} strokeWidth="1.1" />
          <circle cx="17" cy="130" r="1.5" fill={ink.color} />
          {/* Wet ink droplet at tip */}
          <circle cx="2.5" cy="145.5" r="1.5" fill={ink.wetColor} />
        </g>
      </svg>
    </div>
  );
}
