import React from 'react';

interface Props {
  holidayName: string;
}

export const HolidayArt: React.FC<Props> = ({ holidayName }) => {
  const n = holidayName.toLowerCase();

  // Republic Day / Independence Day — Indian Tricolor
  if (n.includes('republic') || n.includes('independence')) {
    return (
      <svg viewBox="0 0 120 120" className="w-full h-full">
        <rect width="120" height="120" rx="20" fill="#f0f9ff" />
        <rect x="24" y="22" width="4" height="78" rx="2" fill="#475569" />
        <circle cx="26" cy="20" r="4" fill="#d97706" />
        <rect x="28" y="26" width="68" height="16" fill="#ff9933" rx="1" />
        <rect x="28" y="42" width="68" height="16" fill="#ffffff" />
        <rect x="28" y="58" width="68" height="16" fill="#138808" rx="1" />
        <circle cx="62" cy="50" r="6.5" fill="none" stroke="#1e3a8a" strokeWidth="1.5" />
        <circle cx="62" cy="50" r="1.5" fill="#1e3a8a" />
        {[0, 30, 60, 90, 120, 150].map((deg) => (
          <line key={deg} x1="62" y1="43.5" x2="62" y2="56.5" stroke="#1e3a8a" strokeWidth="0.7" transform={`rotate(${deg} 62 50)`} />
        ))}
        <circle cx="96" cy="84" r="3" fill="#ff9933" />
        <circle cx="84" cy="94" r="2.5" fill="#138808" />
        <circle cx="48" cy="88" r="2" fill="#1e3a8a" />
      </svg>
    );
  }

  // Holi — Colorful Gulal Splashes
  if (n.includes('holi')) {
    return (
      <svg viewBox="0 0 120 120" className="w-full h-full">
        <rect width="120" height="120" rx="20" fill="#fff1f2" />
        <circle cx="44" cy="50" r="22" fill="#ec4899" opacity="0.85" />
        <circle cx="76" cy="48" r="20" fill="#f59e0b" opacity="0.85" />
        <circle cx="60" cy="76" r="21" fill="#06b6d4" opacity="0.85" />
        <circle cx="38" cy="78" r="12" fill="#8b5cf6" opacity="0.85" />
        <circle cx="84" cy="78" r="10" fill="#10b981" opacity="0.85" />
        <circle cx="60" cy="56" r="14" fill="#fde047" opacity="0.9" />
        <circle cx="24" cy="30" r="4" fill="#ec4899" />
        <circle cx="98" cy="28" r="5" fill="#8b5cf6" />
        <circle cx="96" cy="96" r="4" fill="#06b6d4" />
        <circle cx="22" cy="92" r="3.5" fill="#f59e0b" />
      </svg>
    );
  }

  // Diwali — Glowing Diyas & Sparkles
  if (n.includes('diwali') || n.includes('deepavali')) {
    return (
      <svg viewBox="0 0 120 120" className="w-full h-full">
        <rect width="120" height="120" rx="20" fill="#1e1b4b" />
        <circle cx="28" cy="28" r="2" fill="#fde047" />
        <circle cx="92" cy="26" r="2.5" fill="#fb923c" />
        <circle cx="60" cy="20" r="2" fill="#fef08a" />
        <circle cx="96" cy="56" r="1.8" fill="#fde047" />
        <circle cx="22" cy="54" r="1.8" fill="#fef08a" />
        {/* Flame glow */}
        <circle cx="60" cy="54" r="22" fill="#f59e0b" opacity="0.25" />
        <path d="M60 32 C68 46, 70 56, 60 64 C50 56, 52 46, 60 32 Z" fill="#fb923c" />
        <path d="M60 40 C65 49, 66 55, 60 61 C54 55, 55 49, 60 40 Z" fill="#fde047" />
        {/* Diya bowl */}
        <path d="M26 68 Q60 98 94 68 Z" fill="#d97706" />
        <ellipse cx="60" cy="68" rx="34" ry="8" fill="#f59e0b" />
        <ellipse cx="60" cy="68" rx="26" ry="5" fill="#78350f" />
        <path d="M36 74 Q60 88 84 74" fill="none" stroke="#fde047" strokeWidth="1.5" strokeDasharray="3 3" />
      </svg>
    );
  }

  // Christmas — Decorated Tree & Star
  if (n.includes('christmas')) {
    return (
      <svg viewBox="0 0 120 120" className="w-full h-full">
        <rect width="120" height="120" rx="20" fill="#fef2f2" />
        <polygon points="60,22 36,56 84,56" fill="#15803d" />
        <polygon points="60,40 28,78 92,78" fill="#166534" />
        <polygon points="60,58 22,96 98,96" fill="#14532d" />
        <rect x="53" y="96" width="14" height="12" rx="2" fill="#78350f" />
        <polygon points="60,12 63,20 71,20 64.5,25 67,33 60,28 53,33 55.5,25 49,20 57,20" fill="#facc15" />
        <circle cx="50" cy="50" r="3.5" fill="#ef4444" />
        <circle cx="70" cy="52" r="3.5" fill="#facc15" />
        <circle cx="44" cy="72" r="4" fill="#38bdf8" />
        <circle cx="74" cy="70" r="4" fill="#ef4444" />
        <circle cx="60" cy="86" r="4" fill="#facc15" />
        <circle cx="38" cy="90" r="3.5" fill="#f472b6" />
        <circle cx="80" cy="89" r="3.5" fill="#38bdf8" />
      </svg>
    );
  }

  // Mahashivratri — Crescent Moon & Trident Silhouette
  if (n.includes('shiv')) {
    return (
      <svg viewBox="0 0 120 120" className="w-full h-full">
        <rect width="120" height="120" rx="20" fill="#eef2ff" />
        <circle cx="60" cy="60" r="34" fill="#c7d2fe" opacity="0.5" />
        <path d="M68 26 A22 22 0 1 0 88 58 A18 18 0 1 1 68 26 Z" fill="#4f46e5" />
        <line x1="60" y1="30" x2="60" y2="96" stroke="#312e81" strokeWidth="4" strokeLinecap="round" />
        <path d="M42 42 Q42 62 60 62 Q78 62 78 42" fill="none" stroke="#312e81" strokeWidth="4" strokeLinecap="round" />
        <circle cx="60" cy="30" r="4" fill="#f59e0b" />
        <circle cx="30" cy="34" r="2.5" fill="#818cf8" />
        <circle cx="94" cy="32" r="2" fill="#818cf8" />
      </svg>
    );
  }

  // Raksha Bandhan — Rakhi
  if (n.includes('raksha')) {
    return (
      <svg viewBox="0 0 120 120" className="w-full h-full">
        <rect width="120" height="120" rx="20" fill="#fff7ed" />
        <path d="M10 60 Q35 50 60 60 T110 60" fill="none" stroke="#dc2626" strokeWidth="6" strokeLinecap="round" />
        <circle cx="60" cy="60" r="22" fill="#f97316" />
        <circle cx="60" cy="60" r="16" fill="#fde047" />
        <circle cx="60" cy="60" r="9" fill="#dc2626" />
        <circle cx="60" cy="60" r="4" fill="#fef9c3" />
        <circle cx="32" cy="56" r="4" fill="#facc15" />
        <circle cx="88" cy="56" r="4" fill="#facc15" />
      </svg>
    );
  }

  // Ganesh Chaturthi — Lotus & Tilak
  if (n.includes('ganesh')) {
    return (
      <svg viewBox="0 0 120 120" className="w-full h-full">
        <rect width="120" height="120" rx="20" fill="#fff7ed" />
        <ellipse cx="60" cy="78" rx="34" ry="12" fill="#f472b6" opacity="0.35" />
        <path d="M60 32 C76 46, 76 68, 60 80 C44 68, 44 46, 60 32 Z" fill="#ec4899" />
        <path d="M36 48 C50 52, 56 66, 54 80 C38 74, 30 62, 36 48 Z" fill="#f472b6" />
        <path d="M84 48 C70 52, 64 66, 66 80 C82 74, 90 62, 84 48 Z" fill="#f472b6" />
        <circle cx="60" cy="56" r="6" fill="#fde047" />
        <circle cx="60" cy="24" r="3" fill="#f59e0b" />
        <circle cx="42" cy="28" r="2.5" fill="#fb923c" />
        <circle cx="78" cy="28" r="2.5" fill="#fb923c" />
      </svg>
    );
  }

  // Gandhi Jayanti — Minimalist Glasses & Spinning Wheel
  if (n.includes('gandhi')) {
    return (
      <svg viewBox="0 0 120 120" className="w-full h-full">
        <rect width="120" height="120" rx="20" fill="#f8fafc" />
        <circle cx="42" cy="58" r="16" fill="none" stroke="#334155" strokeWidth="4" />
        <circle cx="78" cy="58" r="16" fill="none" stroke="#334155" strokeWidth="4" />
        <path d="M58 58 Q60 52 62 58" fill="none" stroke="#334155" strokeWidth="4" strokeLinecap="round" />
        <line x1="20" y1="52" x2="26" y2="56" stroke="#334155" strokeWidth="3.5" strokeLinecap="round" />
        <line x1="94" y1="56" x2="100" y2="52" stroke="#334155" strokeWidth="3.5" strokeLinecap="round" />
        <rect x="34" y="88" width="52" height="5" rx="2.5" fill="#ff9933" />
        <rect x="34" y="95" width="52" height="5" rx="2.5" fill="#138808" />
      </svg>
    );
  }

  // Ram Navami / Mahanavmi / Dussehra — Golden Bow & Sun
  if (n.includes('ram') || n.includes('dussehra') || n.includes('navmi')) {
    return (
      <svg viewBox="0 0 120 120" className="w-full h-full">
        <rect width="120" height="120" rx="20" fill="#fffbeb" />
        <circle cx="60" cy="60" r="26" fill="#fde68a" />
        <path d="M40 24 Q92 60 40 96" fill="none" stroke="#b45309" strokeWidth="5" strokeLinecap="round" />
        <line x1="40" y1="24" x2="40" y2="96" stroke="#78350f" strokeWidth="1.5" />
        <line x1="22" y1="60" x2="94" y2="60" stroke="#92400e" strokeWidth="3.5" strokeLinecap="round" />
        <polygon points="98,60 88,54 88,66" fill="#dc2626" />
        <circle cx="60" cy="60" r="4" fill="#f59e0b" />
      </svg>
    );
  }

  // New Year / Default Celebration — AI-generated vibrant illustration
  return (
    <img
      src="/new-year.jpg"
      alt={holidayName || 'Celebration'}
      className="w-full h-full object-cover rounded-xl"
    />
  );
};
