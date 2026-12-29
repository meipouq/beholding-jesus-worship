/** Decorative sunset behind the team heading. */
export function Hills() {
  return (
    <svg className="team-hills" viewBox="0 0 600 180" aria-hidden="true">
      <defs>
        <radialGradient id="team-glow">
          <stop stopColor="#e9a447" stopOpacity=".58" />
          <stop offset="1" stopColor="#bc722d" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="team-sun" x2="0" y2="1">
          <stop stopColor="#ffe3a0" />
          <stop offset="1" stopColor="#dd8734" />
        </linearGradient>
      </defs>
      <ellipse cx="420" cy="112" rx="250" ry="205" fill="url(#team-glow)" />
      <g stroke="#f7bd61" fill="none" strokeWidth=".7">
        {[68, 75, 100].map((r) => (
          <circle key={r} cx="420" cy="112" r={r} opacity=".38" />
        ))}
        {Array.from({ length: 61 }, (_, i) => (
          <path
            key={i}
            d={i % 3 ? 'M420 31V19' : 'M420 31V-64'}
            transform={`rotate(${i * 3 - 90} 420 112)`}
            opacity=".32"
          />
        ))}
      </g>
      <circle cx="420" cy="112" r="59" fill="url(#team-sun)" />
      <g stroke="#f3b960" strokeWidth=".65" strokeLinejoin="round">
        <path fill="#9b6334" d="M50 180L248 89l31 10 27-4 69 30 98-20 39-25 26 7 62-27v120Z" />
        <path fill="#664025" d="M36 180l149-66 72 15 49-20 45 8 63 21 95-30 24 2 67-23v93Z" />
        <path fill="#432c1c" d="M117 180l101-42 44-2 53-10 90 26 52-11 33-13 44 2 66-25v75Z" />
        <path fill="#271e16" d="M210 180Q288 157 339 144T420 122Q449 123 492 147T600 162V180Z" />
        <path fill="#181410" d="M0 180L146 129 200 135 245 149 310 154 390 173 474 160 527 144 600 131V181" />
      </g>
      <path fill="#271e16" d="M417 70h6v54h-6zM402 84h36v5h-36z" />
    </svg>
  );
}
