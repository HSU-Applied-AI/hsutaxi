const taxiBodyPath = 'M2 62 V50 C2 43 7 37 16 35 L39 31 C49 14 62 4 82 4 H104 C124 4 137 14 146 31 L160 34 C166 36 169 42 169 49 V62 C169 67 165 70 160 70 H10 C5 70 2 67 2 62 Z'

/** 옆에서 본 현대적인 세단 택시. 재학생 진행 표시에 쓴다. */
export function Taxi({ mirrored = false }: { mirrored?: boolean }) {
  const logo = <image href="/hsu-mark.png" x="65" y="39.5" width="42" height="22" preserveAspectRatio="xMidYMid meet" />
  return (
    <>
      <defs>
        <linearGradient id="taxiBody" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.72" stopColor="#f3f7fc" />
          <stop offset="1" stopColor="#dce7f5" />
        </linearGradient>
        <linearGradient id="taxiGlass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0f4997" />
          <stop offset="1" stopColor="#001b54" />
        </linearGradient>
        <clipPath id="taxiBodyClip">
          <path d={taxiBodyPath} />
        </clipPath>
      </defs>

      {/* 지붕 택시 등 */}
      <path d="M73 4 L77 -7 Q78 -9 80 -9 H98 Q100 -9 101 -7 L105 4 Z" fill="#ffe9a3" />
      <rect x="79" y="-7.5" width="20" height="2" rx="1" fill="#ffffff" opacity="0.7" />
      <rect x="71" y="2" width="36" height="3.2" rx="1.6" fill="#0a4595" />

      {/* 차체 실루엣 */}
      <path d={taxiBodyPath} fill="url(#taxiBody)" />

      {/* 차체 내부 디테일 (클리핑) */}
      <g clipPath="url(#taxiBodyClip)">
        <rect x="0" y="61" width="172" height="10" fill="#c7d7eb" opacity="0.65" />
        <path d="M0 49.5 H61 V54 H0 Z M111 49.5 H172 V54 H111 Z" fill="#2384c6" />
        <path d="M18 39 Q86 35 156 38" fill="none" stroke="#dce7f5" strokeWidth="1.4" />
        <rect x="0" y="59" width="12" height="5" rx="2" fill="#0a3678" opacity="0.22" />
      </g>

      {/* 측면 도어 HSU 공식 마크 (반전 시에도 정방향 유지) */}
      {mirrored ? <g transform="translate(172 0) scale(-1 1)">{logo}</g> : logo}

      {/* 유리창과 반사광 */}
      <path d="M46 31 C54 17 65 11 81 11 H86 V31 Z" fill="url(#taxiGlass)" />
      <path d="M92 11 H103 C118 11 129 17 136 31 H92 Z" fill="url(#taxiGlass)" />
      <path d="M55 28 L66 13 H73 L63 28 Z" fill="#8dd8f8" opacity="0.22" />
      <path d="M98 28 L106 13 H111 L104 28 Z" fill="#8dd8f8" opacity="0.18" />

      {/* 사이드미러 및 도어 핸들 */}
      <rect x="44" y="25.5" width="9" height="5.5" rx="2.6" fill="#0a4595" />
      <rect x="74" y="34.5" width="7" height="2" rx="1" fill="#8ea4c2" />
      <rect x="115" y="34.5" width="7" height="2" rx="1" fill="#8ea4c2" />

      {/* 헤드라이트 / 테일라이트 */}
      <path d="M2 41.5 H13 Q16 41.5 16 44 Q16 46.5 12 46.5 H2 Z" fill="#ffe9a3" />
      <rect x="2" y="42.6" width="8" height="2.4" rx="1.2" fill="#ffffff" opacity="0.88" />
      <path d="M159 40 H169 V46 H161 Q158 46 158 43 Q158 40 159 40 Z" fill="#e5534b" />

      {/* 휠 하우스 및 알로이 휠 */}
      {[36, 134].map((cx) => (
        <g key={cx}>
          <path d={`M${cx - 17.5} 70 A17.5 17.5 0 0 1 ${cx + 17.5} 70 Z`} fill="#00143d" />
          <circle cx={cx} cy="68" r="14.5" fill="#001b54" />
          <circle cx={cx} cy="68" r="11.5" fill="none" stroke="#1e3c78" strokeWidth="1.2" />
          <circle cx={cx} cy="68" r="8.5" fill="#eaf1fa" />
          <circle cx={cx} cy="68" r="5.2" fill="none" stroke="#b9c9de" strokeWidth="1.4" strokeDasharray="2.8 2.8" />
          <circle cx={cx} cy="68" r="3.2" fill="#0a4595" />
        </g>
      ))}
    </>
  )
}

const starDots: [number, number, number, string, number, boolean][] = [
  [26, 132, 1.4, '#8dd8f8', 0.62, false],
  [62, 150, 1.2, '#ffffff', 0.54, true],
  [256, 98, 1.3, '#ffe9a3', 0.7, true],
  [336, 58, 1.5, '#ffffff', 0.58, false],
  [304, 34, 1.2, '#8dd8f8', 0.55, false],
]

const sparkleStars: [number, number, number, string][] = [
  [96, 118, 3.8, '#ffe9a3'],
  [312, 92, 4.2, '#ffe9a3'],
]

const sparklePath = (cx: number, cy: number, r: number) =>
  `M${cx} ${cy - r} Q${cx} ${cy} ${cx + r} ${cy} Q${cx} ${cy} ${cx} ${cy + r} Q${cx} ${cy} ${cx - r} ${cy} Q${cx} ${cy} ${cx} ${cy - r} Z`

/** 첫 화면 배경: 크롭된 A-2 소프트 미니멀 낙산 성곽 디오라마 + 빈 밤하늘 별빛. */
export function Scene() {
  return (
    <div className="hero-bg" aria-hidden="true">
      <img className="scene" src="/hero-scene.jpg" alt="" width={978} height={756} />
      <svg className="scene-stars" viewBox="0 0 360 278">
        {starDots.map(([cx, cy, r, fill, opacity, twinkle]) => (
          <circle
            key={`${cx}-${cy}`}
            className={twinkle ? 'twinkle' : undefined}
            cx={cx}
            cy={cy}
            r={r}
            fill={fill}
            opacity={opacity}
          />
        ))}
        {sparkleStars.map(([cx, cy, r, fill], i) => (
          <path
            key={`${cx}-${cy}`}
            className="twinkle"
            style={{ animationDelay: `${i * 1.1}s` }}
            d={sparklePath(cx, cy, r)}
            fill={fill}
            opacity={0.86}
          />
        ))}
      </svg>
    </div>
  )
}
