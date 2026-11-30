import React, { useEffect, useId, useState } from 'react';
import type { ColorPalette } from '../hooks/useTheme';

interface DroppLogoProps {
  compact?: boolean;
  palette?: ColorPalette;
}

function readDomPalette(): ColorPalette {
  if (typeof document === 'undefined') return 'classic';
  return document.documentElement.getAttribute('data-palette') === 'pdf' ? 'pdf' : 'classic';
}

export const DroppLogo: React.FC<DroppLogoProps> = ({ compact = false, palette }) => {
  const gradId = useId();
  const [domPalette, setDomPalette] = useState<ColorPalette>(readDomPalette);

  useEffect(() => {
    if (palette) return;
    setDomPalette(readDomPalette());
    const onPaletteEvent = () => setDomPalette(readDomPalette());
    window.addEventListener('dropp:palette-change', onPaletteEvent);
    const observer = new MutationObserver(onPaletteEvent);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-palette'],
    });
    return () => {
      window.removeEventListener('dropp:palette-change', onPaletteEvent);
      observer.disconnect();
    };
  }, [palette]);

  const activePalette = palette ?? domPalette;

  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 select-none">
      {activePalette === 'pdf' ? (
        <svg
          width="28"
          height="26"
          viewBox="0 0 120 108"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <defs>
            <linearGradient id={gradId} x1="10" y1="8" x2="108" y2="96" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#02DFBE" />
              <stop offset="62%" stopColor="#51AD31" />
              <stop offset="100%" stopColor="#6B9E37" />
            </linearGradient>
          </defs>
          {/* 3 speed lines on left */}
          <rect x="4" y="25" width="26" height="8.5" rx="4.25" fill={`url(#${gradId})`} />
          <rect x="11" y="40" width="21" height="8.5" rx="4.25" fill={`url(#${gradId})`} />
          <rect x="18" y="55" width="16" height="8.5" rx="4.25" fill={`url(#${gradId})`} />
          {/* Cart handle + D-shaped basket */}
          <path
            d="M27 8H45C48.2 8 50.9 10.1 51.8 13.1L54.2 21H75.5C95.8 21 111 33.8 111 50.2C111 66.8 95.8 79 75.5 79H52.5C49.2 79 46.4 76.8 45.5 73.6L34.4 22H27C23.4 22 20.5 19.1 20.5 15.5V14.5C20.5 10.9 23.4 8 27 8ZM57.4 33L62.9 65.5H74.5C86.9 65.5 95.8 59.2 95.8 49.8C95.8 40.3 86.9 33 74.5 33H57.4Z"
            fill={`url(#${gradId})`}
            fillRule="evenodd"
            clipRule="evenodd"
          />
          {/* 2 wheels */}
          <circle cx="56" cy="94" r="9.5" fill={`url(#${gradId})`} />
          <circle cx="88" cy="94" r="9.5" fill={`url(#${gradId})`} />
        </svg>
      ) : (
        <svg
          width="26"
          height="26"
          viewBox="0 0 512 512"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <defs>
            <linearGradient id={gradId} x1="120" y1="120" x2="404" y2="416" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF7847" />
              <stop offset="58%" stopColor="var(--dropp-accent)" />
              <stop offset="100%" stopColor="#E03E00" />
            </linearGradient>
          </defs>
          <rect width="512" height="512" rx="112" fill="#09090B" />
          <path
            d="M162 152C162 134.327 176.327 120 194 120H278C347.588 120 404 176.412 404 246C404 315.588 347.588 372 278 372H194C176.327 372 162 357.673 162 340V152Z"
            stroke={`url(#${gradId})`}
            strokeWidth="38"
          />
          <path
            d="M232 204H276C299.196 204 318 222.804 318 246C318 269.196 299.196 288 276 288H232V204Z"
            fill="#FFFFFF"
          />
          <circle cx="144" cy="392" r="24" fill={`url(#${gradId})`} />
        </svg>
      )}
      {!compact && (
        <span className="text-lg font-extrabold tracking-tight text-[var(--dropp-text)]">
          DROP
          <span className="text-[var(--dropp-brand-p)]">P</span>
        </span>
      )}
    </span>
  );
};
