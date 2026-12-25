import React from 'react';

export type StickerCategory = 'adventure' | 'cute' | 'washi' | 'stamps';

export interface StickerDef {
  id: string;
  name: string;
  category: StickerCategory;
  defaultWidth: number; // percentage of page width
  render: (className?: string, label?: string) => React.ReactNode;
}

export const STICKERS: StickerDef[] = [
  // --- ADVENTURE & MAP ---
  {
    id: 'yapak-prints',
    name: 'Yapak Prints',
    category: 'adventure',
    defaultWidth: 16,
    render: (className) => (
      <svg viewBox="0 0 100 100" className={className} fill="none">
        <g transform="rotate(-12 35 55)">
          <ellipse cx="32" cy="48" rx="11" ry="18" fill="#C86D51" />
          <ellipse cx="34" cy="74" rx="8" ry="8" fill="#C86D51" />
          <circle cx="24" cy="25" r="3.5" fill="#C86D51" />
          <circle cx="31" cy="22" r="3.5" fill="#C86D51" />
          <circle cx="38" cy="24" r="3" fill="#C86D51" />
        </g>
        <g transform="rotate(8 68 45)">
          <ellipse cx="66" cy="40" rx="11" ry="18" fill="#2F5233" />
          <ellipse cx="64" cy="66" rx="8" ry="8" fill="#2F5233" />
          <circle cx="59" cy="17" r="3.5" fill="#2F5233" />
          <circle cx="67" cy="15" r="3.5" fill="#2F5233" />
          <circle cx="74" cy="18" r="3" fill="#2F5233" />
        </g>
      </svg>
    ),
  },
  {
    id: 'brass-compass',
    name: 'Compass',
    category: 'adventure',
    defaultWidth: 18,
    render: (className) => (
      <svg viewBox="0 0 100 100" className={className} fill="none">
        <circle cx="50" cy="54" r="36" fill="#F4DFB6" stroke="#8C5E34" strokeWidth="5" />
        <circle cx="50" cy="54" r="28" fill="#FFF8EA" stroke="#C59B5F" strokeWidth="2" strokeDasharray="3 3" />
        <circle cx="50" cy="13" r="6" stroke="#8C5E34" strokeWidth="4" fill="none" />
        <polygon points="50,31 57,54 50,50 43,54" fill="#C86D51" />
        <polygon points="50,77 57,54 50,58 43,54" fill="#2F5233" />
        <circle cx="50" cy="54" r="4" fill="#8C5E34" />
      </svg>
    ),
  },
  {
    id: 'jeepney',
    name: 'Pinoy Jeep',
    category: 'adventure',
    defaultWidth: 24,
    render: (className) => (
      <svg viewBox="0 0 120 80" className={className} fill="none">
        <rect x="14" y="24" width="88" height="36" rx="8" fill="#E47A5B" stroke="#382B22" strokeWidth="3" />
        <rect x="20" y="14" width="76" height="14" rx="4" fill="#F6C86E" stroke="#382B22" strokeWidth="3" />
        <rect x="24" y="30" width="22" height="16" rx="3" fill="#DDEEF2" stroke="#382B22" strokeWidth="2.5" />
        <rect x="52" y="30" width="22" height="16" rx="3" fill="#DDEEF2" stroke="#382B22" strokeWidth="2.5" />
        <rect x="80" y="30" width="16" height="16" rx="3" fill="#DDEEF2" stroke="#382B22" strokeWidth="2.5" />
        <path d="M18 50 H98" stroke="#F6C86E" strokeWidth="4" />
        <circle cx="34" cy="63" r="9" fill="#382B22" />
        <circle cx="34" cy="63" r="4" fill="#EFE3CF" />
        <circle cx="84" cy="63" r="9" fill="#382B22" />
        <circle cx="84" cy="63" r="4" fill="#EFE3CF" />
        <circle cx="103" cy="46" r="4" fill="#FFE89C" stroke="#382B22" strokeWidth="2" />
      </svg>
    ),
  },
  {
    id: 'pine-mountains',
    name: 'Mountains',
    category: 'adventure',
    defaultWidth: 22,
    render: (className) => (
      <svg viewBox="0 0 120 90" className={className} fill="none">
        <polygon points="10,78 46,20 82,78" fill="#7D9D7E" stroke="#2F5233" strokeWidth="3" strokeLinejoin="round" />
        <polygon points="48,78 78,30 110,78" fill="#547C57" stroke="#2F5233" strokeWidth="3" strokeLinejoin="round" />
        <polygon points="46,20 35,38 43,35 48,40 53,34 57,38" fill="#FFFDF8" />
        <circle cx="92" cy="22" r="10" fill="#F4B860" />
      </svg>
    ),
  },
  {
    id: 'campfire',
    name: 'Campfire',
    category: 'adventure',
    defaultWidth: 18,
    render: (className) => (
      <svg viewBox="0 0 100 100" className={className} fill="none">
        <path d="M50 18 C64 34, 72 48, 66 64 C62 72, 38 72, 34 64 C28 48, 38 34, 50 18 Z" fill="#EF8354" stroke="#382B22" strokeWidth="2.5" />
        <path d="M50 35 C58 46, 61 54, 57 64 C54 69, 46 69, 43 64 C39 54, 43 45, 50 35 Z" fill="#F9C76B" />
        <rect x="20" y="70" width="60" height="10" rx="5" transform="rotate(-12 50 75)" fill="#8B5A3C" stroke="#382B22" strokeWidth="2.5" />
        <rect x="20" y="70" width="60" height="10" rx="5" transform="rotate(12 50 75)" fill="#A47148" stroke="#382B22" strokeWidth="2.5" />
      </svg>
    ),
  },
  {
    id: 'coconut-island',
    name: 'Beach Vibe',
    category: 'adventure',
    defaultWidth: 20,
    render: (className) => (
      <svg viewBox="0 0 100 100" className={className} fill="none">
        <circle cx="72" cy="26" r="12" fill="#F6C86E" />
        <path d="M18 76 Q50 62 84 76 Z" fill="#EBD09B" stroke="#8C6D46" strokeWidth="2.5" />
        <path d="M46 70 Q44 46 56 30" stroke="#7E5739" strokeWidth="6" strokeLinecap="round" />
        <path d="M56 30 Q36 22 28 36" stroke="#4D7C52" strokeWidth="5" strokeLinecap="round" />
        <path d="M56 30 Q46 14 34 18" stroke="#5D9262" strokeWidth="5" strokeLinecap="round" />
        <path d="M56 30 Q74 22 82 36" stroke="#4D7C52" strokeWidth="5" strokeLinecap="round" />
        <path d="M56 30 Q68 14 78 20" stroke="#5D9262" strokeWidth="5" strokeLinecap="round" />
      </svg>
    ),
  },

  // --- CUTE & KILIG ---
  {
    id: 'heart-doodle',
    name: 'Cute Heart',
    category: 'cute',
    defaultWidth: 14,
    render: (className) => (
      <svg viewBox="0 0 100 100" className={className} fill="none">
        <path
          d="M50 84 C20 64, 12 42, 24 27 C34 15, 48 24, 50 32 C52 24, 66 15, 76 27 C88 42, 80 64, 50 84 Z"
          fill="#F28C8C"
          stroke="#382B22"
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
        <path d="M31 33 C28 38, 28 45, 32 50" stroke="#FFF8F5" strokeWidth="4" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'two-mugs',
    name: 'Coffee Date',
    category: 'cute',
    defaultWidth: 20,
    render: (className) => (
      <svg viewBox="0 0 110 90" className={className} fill="none">
        <path d="M25 22 Q29 14 25 8" stroke="#9C8470" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M75 22 Q79 14 75 8" stroke="#9C8470" strokeWidth="2.5" strokeLinecap="round" />
        <rect x="14" y="32" width="34" height="36" rx="8" fill="#F4C2A1" stroke="#382B22" strokeWidth="3" />
        <path d="M48 40 H54 A6 6 0 0 1 54 56 H48" stroke="#382B22" strokeWidth="3" fill="none" />
        <rect x="60" y="32" width="34" height="36" rx="8" fill="#A9CBB7" stroke="#382B22" strokeWidth="3" />
        <path d="M94 40 H100 A6 6 0 0 1 100 56 H94" stroke="#382B22" strokeWidth="3" fill="none" />
        <path d="M31 46 C27 42, 22 46, 31 54 C40 46, 35 42, 31 46 Z" fill="#C86D51" />
        <path d="M77 46 C73 42, 68 46, 77 54 C86 46, 81 42, 77 46 Z" fill="#2F5233" />
      </svg>
    ),
  },
  {
    id: 'polaroid-cam',
    name: 'Mini Camera',
    category: 'cute',
    defaultWidth: 18,
    render: (className) => (
      <svg viewBox="0 0 100 90" className={className} fill="none">
        <rect x="12" y="20" width="76" height="56" rx="14" fill="#FFF4E6" stroke="#382B22" strokeWidth="3.5" />
        <rect x="12" y="42" width="76" height="12" fill="#F3B3A6" />
        <circle cx="50" cy="48" r="18" fill="#382B22" stroke="#FFFDF9" strokeWidth="3" />
        <circle cx="50" cy="48" r="10" fill="#5D8094" />
        <circle cx="46" cy="44" r="3" fill="#FFFDF9" />
        <rect x="66" y="27" width="12" height="8" rx="2" fill="#F6C86E" stroke="#382B22" strokeWidth="2" />
        <circle cx="24" cy="30" r="3.5" fill="#C86D51" />
      </svg>
    ),
  },
  {
    id: 'sparkle-stars',
    name: 'Sparkles',
    category: 'cute',
    defaultWidth: 16,
    render: (className) => (
      <svg viewBox="0 0 100 100" className={className} fill="none">
        <path d="M46 14 L52 38 L76 44 L52 50 L46 74 L40 50 L16 44 L40 38 Z" fill="#F7CE68" stroke="#382B22" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M76 58 L79 68 L89 71 L79 74 L76 84 L73 74 L63 71 L73 68 Z" fill="#F29E9D" stroke="#382B22" strokeWidth="2" strokeLinejoin="round" />
        <circle cx="24" cy="72" r="5" fill="#A9CBB7" />
      </svg>
    ),
  },
  {
    id: 'flower-daisy',
    name: 'Daisy',
    category: 'cute',
    defaultWidth: 15,
    render: (className) => (
      <svg viewBox="0 0 100 100" className={className} fill="none">
        {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
          <ellipse
            key={deg}
            cx="50"
            cy="24"
            rx="10"
            ry="18"
            fill="#FFFDF6"
            stroke="#382B22"
            strokeWidth="2.5"
            transform={`rotate(${deg} 50 50)`}
          />
        ))}
        <circle cx="50" cy="50" r="14" fill="#F6C86E" stroke="#382B22" strokeWidth="3" />
      </svg>
    ),
  },
  {
    id: 'love-letter',
    name: 'Love Note',
    category: 'cute',
    defaultWidth: 18,
    render: (className) => (
      <svg viewBox="0 0 110 80" className={className} fill="none">
        <rect x="10" y="14" width="90" height="54" rx="6" fill="#FFF9F0" stroke="#382B22" strokeWidth="3" />
        <path d="M12 16 L55 48 L98 16" stroke="#382B22" strokeWidth="3" strokeLinejoin="round" fill="none" />
        <path d="M55 38 C50 32, 42 36, 55 47 C68 36, 60 32, 55 38 Z" fill="#E67A7A" stroke="#382B22" strokeWidth="2" />
      </svg>
    ),
  },

  // --- WASHI TAPES ---
  {
    id: 'washi-pink',
    name: 'Blush Tape',
    category: 'washi',
    defaultWidth: 24,
    render: (className) => (
      <svg viewBox="0 0 160 40" className={className} fill="none">
        <polygon points="6,4 154,4 158,12 152,20 158,28 153,36 5,36 10,28 4,20 10,12" fill="#F4B6B6" fillOpacity="0.86" />
        <circle cx="30" cy="20" r="3" fill="#FFFDF9" fillOpacity="0.7" />
        <circle cx="60" cy="20" r="3" fill="#FFFDF9" fillOpacity="0.7" />
        <circle cx="90" cy="20" r="3" fill="#FFFDF9" fillOpacity="0.7" />
        <circle cx="120" cy="20" r="3" fill="#FFFDF9" fillOpacity="0.7" />
      </svg>
    ),
  },
  {
    id: 'washi-sage',
    name: 'Sage Gingham',
    category: 'washi',
    defaultWidth: 24,
    render: (className) => (
      <svg viewBox="0 0 160 40" className={className} fill="none">
        <polygon points="4,4 156,4 152,14 157,24 152,36 6,36 10,24 3,14" fill="#A9CBB7" fillOpacity="0.88" />
        <path d="M28 4 V36 M56 4 V36 M84 4 V36 M112 4 V36 M138 4 V36" stroke="#FFFDF9" strokeOpacity="0.45" strokeWidth="6" />
        <path d="M6 15 H154 M6 27 H154" stroke="#FFFDF9" strokeOpacity="0.35" strokeWidth="5" />
      </svg>
    ),
  },
  {
    id: 'washi-gold',
    name: 'Star Tape',
    category: 'washi',
    defaultWidth: 24,
    render: (className) => (
      <svg viewBox="0 0 160 40" className={className} fill="none">
        <polygon points="5,5 155,5 158,15 153,25 157,35 4,35 9,25 3,15" fill="#F4D38B" fillOpacity="0.88" />
        <path d="M30 12 L32 18 L38 20 L32 22 L30 28 L28 22 L22 20 L28 18 Z" fill="#FFFDF9" />
        <path d="M80 12 L82 18 L88 20 L82 22 L80 28 L78 22 L72 20 L78 18 Z" fill="#FFFDF9" />
        <path d="M130 12 L132 18 L138 20 L132 22 L130 28 L128 22 L122 20 L128 18 Z" fill="#FFFDF9" />
      </svg>
    ),
  },
  {
    id: 'washi-kraft',
    name: 'Kraft Tape',
    category: 'washi',
    defaultWidth: 24,
    render: (className) => (
      <svg viewBox="0 0 160 40" className={className} fill="none">
        <polygon points="4,4 156,4 153,16 158,26 153,36 5,36 8,24 3,14" fill="#D4B48C" fillOpacity="0.9" />
        <path d="M14 20 H146" stroke="#8C6944" strokeOpacity="0.3" strokeWidth="1.5" strokeDasharray="6 4" />
      </svg>
    ),
  },

  // --- STAMPS & BADGES ---
  {
    id: 'stamp-dito-tayo',
    name: 'Dito Tayo!',
    category: 'stamps',
    defaultWidth: 22,
    render: (className) => (
      <svg viewBox="0 0 130 90" className={className} fill="none">
        <rect x="6" y="10" width="118" height="70" rx="12" stroke="#C86D51" strokeWidth="4" strokeDasharray="6 3" fill="#FFF8EE" fillOpacity="0.8" />
        <rect x="13" y="17" width="104" height="56" rx="8" stroke="#C86D51" strokeWidth="2" />
        <text x="65" y="45" textAnchor="middle" fill="#C86D51" fontSize="16" fontWeight="800" fontFamily="Fraunces, serif">
          DITO TAYO!
        </text>
        <text x="65" y="62" textAnchor="middle" fill="#8A4B37" fontSize="9.5" fontWeight="700" letterSpacing="2">
          YAPAK NATIN
        </text>
      </svg>
    ),
  },
  {
    id: 'stamp-ph-explorer',
    name: 'PH Explorer',
    category: 'stamps',
    defaultWidth: 20,
    render: (className) => (
      <svg viewBox="0 0 100 100" className={className} fill="none">
        <circle cx="50" cy="50" r="42" stroke="#2F5233" strokeWidth="3.5" fill="#F2F7F2" fillOpacity="0.85" />
        <circle cx="50" cy="50" r="34" stroke="#2F5233" strokeWidth="1.5" strokeDasharray="3 3" />
        <text x="50" y="42" textAnchor="middle" fill="#2F5233" fontSize="11" fontWeight="800" letterSpacing="1.2">
          PHILIPPINES
        </text>
        <path d="M50 47 L52 53 L58 53 L53 57 L55 63 L50 59 L45 63 L47 57 L42 53 L48 53 Z" fill="#C86D51" />
        <text x="50" y="74" textAnchor="middle" fill="#2F5233" fontSize="8.5" fontWeight="700">
          EXPLORED
        </text>
      </svg>
    ),
  },
  {
    id: 'stamp-core-memory',
    name: 'Core Memory',
    category: 'stamps',
    defaultWidth: 22,
    render: (className) => (
      <svg viewBox="0 0 140 60" className={className} fill="none">
        <rect x="4" y="6" width="132" height="48" rx="24" fill="#F7CE68" stroke="#382B22" strokeWidth="3" />
        <text x="70" y="35" textAnchor="middle" fill="#382B22" fontSize="14" fontWeight="800">
          ★ CORE MEMORY
        </text>
      </svg>
    ),
  },
  {
    id: 'stamp-ticket',
    name: 'Date Ticket',
    category: 'stamps',
    defaultWidth: 24,
    render: (className) => (
      <svg viewBox="0 0 140 70" className={className} fill="none">
        <path
          d="M12 10 H128 V26 A8 8 0 0 0 128 44 V60 H12 V44 A8 8 0 0 0 12 26 Z"
          fill="#F9E5D8"
          stroke="#C86D51"
          strokeWidth="3"
        />
        <line x1="94" y1="14" x2="94" y2="56" stroke="#C86D51" strokeWidth="2" strokeDasharray="4 4" />
        <text x="54" y="34" textAnchor="middle" fill="#382B22" fontSize="13" fontWeight="800">
          ADMIT TWO
        </text>
        <text x="54" y="48" textAnchor="middle" fill="#C86D51" fontSize="9.5" fontWeight="700">
          IKAW & AKO
        </text>
        <text x="111" y="39" textAnchor="middle" fill="#C86D51" fontSize="14">
          ♥
        </text>
      </svg>
    ),
  },
  {
    id: 'stamp-date',
    name: 'Date Stamp',
    category: 'stamps',
    defaultWidth: 22,
    render: (className, label) => (
      <svg viewBox="0 0 130 68" className={className} fill="none">
        <rect
          x="5"
          y="7"
          width="120"
          height="54"
          rx="8"
          fill="#FFFDF8"
          fillOpacity="0.88"
          stroke="#2F5233"
          strokeWidth="3"
        />
        <rect x="11" y="13" width="108" height="42" rx="5" stroke="#2F5233" strokeWidth="1.2" strokeDasharray="4 3" />
        <text x="65" y="29" textAnchor="middle" fill="#6E5A4B" fontSize="8" fontWeight="700" letterSpacing="1.6">
          MEMORIES LOGGED
        </text>
        <text x="65" y="46" textAnchor="middle" fill="#C86D51" fontSize="13.5" fontWeight="800" fontFamily="Fraunces, serif">
          {label || "NOV 19 '26"}
        </text>
      </svg>
    ),
  },
  {
    id: 'stamp-boarding',
    name: 'Travel Pass',
    category: 'stamps',
    defaultWidth: 25,
    render: (className) => (
      <svg viewBox="0 0 150 74" className={className} fill="none">
        <rect x="6" y="8" width="138" height="58" rx="8" fill="#FAF0DF" stroke="#5A3E2B" strokeWidth="2.5" />
        <rect x="6" y="8" width="138" height="16" rx="6" fill="#2F5233" />
        <text x="75" y="19" textAnchor="middle" fill="#F7DFBE" fontSize="8.5" fontWeight="800" letterSpacing="1.5">
          BOARDING PASS • PH
        </text>
        <text x="20" y="42" fill="#382B22" fontSize="12" fontWeight="800">
          YOU ♥ ME
        </text>
        <text x="20" y="55" fill="#6E5A4B" fontSize="8.5" fontWeight="600">
          SEAT: TOGETHER
        </text>
        <line x1="104" y1="28" x2="104" y2="62" stroke="#8C735B" strokeWidth="1.5" strokeDasharray="3 3" />
        <path d="M118 44 L132 39 L126 51 L123 46 Z" fill="#C86D51" />
      </svg>
    ),
  },

  // --- CRAFT & DECOR EXTRAS ---
  {
    id: 'paperclip-gold',
    name: 'Paperclip',
    category: 'cute',
    defaultWidth: 11,
    render: (className) => (
      <svg viewBox="0 0 60 110" className={className} fill="none">
        <path
          d="M22 34 V78 A12 12 0 0 0 46 78 V24 A16 16 0 0 0 14 24 V82 A20 20 0 0 0 54 82 V38"
          stroke="#C89B4B"
          strokeWidth="5.5"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    id: 'pressed-fern',
    name: 'Pressed Leaf',
    category: 'adventure',
    defaultWidth: 16,
    render: (className) => (
      <svg viewBox="0 0 100 110" className={className} fill="none">
        <path d="M50 96 Q48 56 54 14" stroke="#4D7C52" strokeWidth="3.5" strokeLinecap="round" />
        <ellipse cx="38" cy="72" rx="14" ry="7" transform="rotate(-24 38 72)" fill="#86AC83" stroke="#2F5233" strokeWidth="2" />
        <ellipse cx="63" cy="64" rx="14" ry="7" transform="rotate(24 63 64)" fill="#97BC8E" stroke="#2F5233" strokeWidth="2" />
        <ellipse cx="39" cy="48" rx="12" ry="6" transform="rotate(-22 39 48)" fill="#97BC8E" stroke="#2F5233" strokeWidth="2" />
        <ellipse cx="62" cy="40" rx="12" ry="6" transform="rotate(22 62 40)" fill="#86AC83" stroke="#2F5233" strokeWidth="2" />
        <ellipse cx="52" cy="20" rx="8" ry="12" fill="#ABC99A" stroke="#2F5233" strokeWidth="2" />
      </svg>
    ),
  },
  {
    id: 'coquette-bow',
    name: 'Ribbon Bow',
    category: 'cute',
    defaultWidth: 18,
    render: (className) => (
      <svg viewBox="0 0 120 80" className={className} fill="none">
        <path d="M58 38 C38 14, 14 20, 18 40 C22 56, 44 50, 58 40 Z" fill="#F29E9D" stroke="#382B22" strokeWidth="3" />
        <path d="M62 38 C82 14, 106 20, 102 40 C98 56, 76 50, 62 40 Z" fill="#F29E9D" stroke="#382B22" strokeWidth="3" />
        <path d="M54 44 L36 70 L49 66 L56 46" fill="#E88483" stroke="#382B22" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M66 44 L84 70 L71 66 L64 46" fill="#E88483" stroke="#382B22" strokeWidth="2.5" strokeLinejoin="round" />
        <circle cx="60" cy="40" r="8" fill="#F7C2C1" stroke="#382B22" strokeWidth="3" />
      </svg>
    ),
  },
  {
    id: 'hand-arrow',
    name: 'Doodle Arrow',
    category: 'adventure',
    defaultWidth: 18,
    render: (className) => (
      <svg viewBox="0 0 120 70" className={className} fill="none">
        <path d="M12 46 Q46 14 98 32" stroke="#C86D51" strokeWidth="4.5" strokeLinecap="round" strokeDasharray="7 5" />
        <path d="M84 19 L104 34 L82 44" stroke="#C86D51" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    id: 'washi-hearts',
    name: 'Heart Tape',
    category: 'washi',
    defaultWidth: 24,
    render: (className) => (
      <svg viewBox="0 0 160 40" className={className} fill="none">
        <polygon points="5,4 155,4 158,14 152,24 157,36 4,36 9,24 3,14" fill="#FCE0DF" fillOpacity="0.9" />
        <path d="M32 18 C29 14, 24 17, 32 24 C40 17, 35 14, 32 18 Z" fill="#D96B84" />
        <path d="M80 18 C77 14, 72 17, 80 24 C88 17, 83 14, 80 18 Z" fill="#D96B84" />
        <path d="M128 18 C125 14, 120 17, 128 24 C136 17, 131 14, 128 18 Z" fill="#D96B84" />
      </svg>
    ),
  },
];

export const STICKER_MAP: Record<string, StickerDef> = Object.fromEntries(
  STICKERS.map((s) => [s.id, s]),
);
