const taxiBodyPath = 'M2 57 C2 44 8 37 18 34.5 C25 32.8 32 31.2 38.9 30.2 L57 13 C63 7.5 70 5.8 80 5.8 H117 C129 5.8 134 8 140 14 C145 19 149 25 153.5 30.2 C163 32 170 38 170 50 V60 C170 66 165 70.7 158.5 70.7 H13 C6 70.7 2 65 2 57 Z'

/** 첫 화면 그림(hero-scene.jpg)과 같은 택시. 재학생 진행 표시에 쓴다. 작게 보이므로 HSU와 줄은 그림보다 굵다. */
export function Taxi({ mirrored = false }: { mirrored?: boolean }) {
  return (
    <>
      <clipPath id="taxiBody"><path d={taxiBodyPath} /></clipPath>

      {/* 지붕 택시 등 */}
      <path d="M84.8 6.5 L87.3 -0.6 Q88.3 -3.2 91 -3.2 H103.6 Q106.3 -3.2 107.3 -0.6 L109.8 6.5 Z" fill="#ffe9a3" />

      {/* 차체, 전조등, 옆줄 */}
      <path d={taxiBodyPath} fill="#ffffff" />
      <g clipPath="url(#taxiBody)">
        <path d="M0 42.8 H11 Q14.5 42.8 14.2 46 C13.5 52 9 55.2 0 55.2 Z" fill="#ffe08a" />
        <rect x="107" y="41" width="65" height="9" fill="#2384c6" />
      </g>

      {/* 통유리창 */}
      <path d="M51 32.9 C49 32.9 48.3 31 49.6 29.5 L59 19.5 C64.5 14 69 12 77 12 H117 C126 12 130 15 133.5 20 L139 28.5 C140.5 31 139.5 32.9 137 32.9 Z" fill="#001b54" />

      {/* HSU 글자. 차를 뒤집어도 바로 읽힌다. */}
      <path transform={mirrored ? 'translate(158 0) scale(-1 1)' : undefined} d="M58 39 V55 M69 39 V55 M58 47 H69 M85 41.5 C83.5 39.5 81.5 39 79.5 39 C76.5 39 74.5 40.7 74.5 43 C74.5 48.5 85.5 45.5 85.5 51 C85.5 53.3 83.3 55 80 55 C77.5 55 75.5 54.2 74 52.3 M91 39 V49.5 C91 53 93 55 96 55 C99 55 101 53 101 49.5 V39" fill="none" stroke="#2384c6" strokeWidth="4" />

      {/* 바퀴 */}
      {[36.2, 138].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy="67.1" r="15.4" fill="#001b54" />
          <circle cx={cx} cy="67.1" r="7.9" fill="#45619a" />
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
      <img className="scene" src="/hero-scene-sangsangbugi.jpg" alt="" width={978} height={756} />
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
