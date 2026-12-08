import React from 'react';

interface BrandMarkProps {
  className?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ className = 'w-6 h-6' }) => {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="7"
        fill="var(--accent-solid)"
      />
      <path
        d="M8 10.5C8 9.67157 8.67157 9 9.5 9H15V23H9.5C8.67157 23 8 22.3284 8 21.5V10.5Z"
        fill="var(--accent-fg)"
        fillOpacity="0.18"
      />
      <path
        d="M17 9H22.5C23.3284 9 24 9.67157 24 10.5V21.5C24 22.3284 23.3284 23 22.5 23H17V9Z"
        fill="var(--accent-fg)"
        fillOpacity="0.28"
      />
      <line x1="16" y1="9" x2="16" y2="23" stroke="var(--accent-fg)" strokeOpacity="0.55" strokeWidth="1.2" />
      <path
        d="M10.5 13H13.5M10.5 16H13.5M10.5 19H12.8"
        stroke="var(--accent-fg)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M18.6 19.5L20.5 12.5L22.4 19.5M19.2 17.3H21.8"
        stroke="var(--accent-fg)"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};
