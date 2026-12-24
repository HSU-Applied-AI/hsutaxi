/** 첫 화면 그림: 불 켜진 낙산 성곽 아래로 거북(한성대 상징 동물)이 택시를 타고 집에 간다. 학교 로고와 상상부기는 쓰지 않고 직접 그린다. */
const SEG = 36, COUNT = 15, BODY = 58
/** 오른쪽 낙산 꼭대기에서 왼쪽 삼선교 쪽으로 내려오는 성곽의 높이 */
const wall = Array.from({ length: COUNT }, (_, i) => ({ x: i * SEG - 20, y: Math.round(150 - 112 * (i / (COUNT - 1)) ** 1.5) }))
const city: [number, number, number][] = [[8, 92, 34], [50, 72, 26], [84, 100, 40], [132, 80, 30], [170, 62, 36], [214, 84, 30]]

function Turtle() {
  return (
    <g>
      <path d="M103 47c0-17 10-27 24-27s25 10 25 27z" fill="#2384c6" />
      <path d="M113 47l5-13h17l6 13M118 34l-6-6M135 34l7-5" fill="none" stroke="#001b54" strokeWidth="2" opacity="0.5" />
      <circle cx="113" cy="33" r="13.5" fill="#b5dbae" />
      <circle cx="107" cy="31" r="1.9" fill="#001b54" /><circle cx="116" cy="31" r="1.9" fill="#001b54" />
      <path d="M108.500 36.500q3 3 6 0" fill="none" stroke="#001b54" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="103.500" cy="35.500" r="2.500" fill="#f9bfc7" /><circle cx="120" cy="35.500" r="2.500" fill="#f9bfc7" />
    </g>
  )
}

export function Scene() {
  return (
    <svg className="scene" viewBox="0 0 480 280" aria-hidden="true">
      <defs>
        <linearGradient id="glow" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#fff0bd" stopOpacity="0.9" /><stop offset="0.45" stopColor="#fff0bd" stopOpacity="0.28" /><stop offset="1" stopColor="#fff0bd" stopOpacity="0" /></linearGradient>
        <linearGradient id="beam" x1="1" x2="0"><stop offset="0" stopColor="#fff0bd" stopOpacity="0.65" /><stop offset="1" stopColor="#fff0bd" stopOpacity="0" /></linearGradient>
        <radialGradient id="halo"><stop offset="0" stopColor="#fff0bd" stopOpacity="0.6" /><stop offset="1" stopColor="#fff0bd" stopOpacity="0" /></radialGradient>
        <clipPath id="back"><path d="M102 16h20c17 0 26 9 31 31h-51z" /></clipPath>
      </defs>
      <g fill="#0a3577">
        {city.map(([x, y, w]) => <rect key={x} x={x} y={y} width={w} height="140" />)}
        <path d="M286 120V44h3V18h2v26h3v76zM281 48h18l-3 10h-12z" />
      </g>
      <g fill="#8dd8f8" opacity="0.55">
        {city.flatMap(([x, y, w]) => [0, 1, 2, 3].flatMap((r) => Array.from({ length: Math.floor((w - 8) / 9) }, (_, c) => (x + r * 3 + c * 5) % 4 < 2 && <rect key={`${x}-${r}-${c}`} x={x + 6 + c * 9} y={y + 9 + r * 12} width="3.500" height="5" />)))}
      </g>
      <path d={`M-20 280${wall.map(({ x, y }) => `L${x} ${y + 12}H${x + SEG}`).join('')}V280z`} fill="#1a5da8" />
      <g stroke="#001b54" strokeOpacity="0.32" strokeWidth="1.1" fill="none">
        {wall.map(({ x, y }, i) => <path key={x} d={`M${x} ${y + 24}h${SEG}M${x} ${y + 36}h${SEG}M${x} ${y + 49}h${SEG}M${x + 8 + (i % 3) * 4} ${y + 12}v12M${x + 28 - (i % 2) * 5} ${y + 12}v12M${x + 18 + (i % 2) * 4} ${y + 24}v12M${x + 7 + (i % 3) * 3} ${y + 36}v13M${x + 29 - (i % 3) * 3} ${y + 36}v13`} />)}
      </g>
      {/* 여장: 성벽 위의 낮은 담. 칸마다 얇은 지붕돌과 작은 총구멍 셋 */}
      {wall.map(({ x, y }) => (
        <g key={x}>
          <rect x={x + 1} y={y - 5} width={SEG - 2} height="17" fill="#2f74b8" />
          <rect x={x} y={y - 8} width={SEG} height="4" fill="#8dd8f8" />
          <path d={`M${x + 7} ${y + 1}h3v5h-3zM${x + 16.5} ${y + 1}h3v5h-3zM${x + 26} ${y + 1}h3v5h-3z`} fill="#001b54" />
          <rect x={x} y={y + 6} width={SEG} height={BODY} fill="url(#glow)" />
        </g>
      ))}
      <path d={`M-20 280V${wall[0]!.y + BODY}${wall.map(({ x, y }) => `L${x + SEG / 2} ${y + BODY}`).join('')}V280z`} fill="#00256b" />
      <path d="M0 244h480v36H0z" fill="#001240" />
      <path d="M0 264h480" stroke="#8dd8f8" strokeOpacity="0.5" strokeWidth="3" strokeDasharray="26 20" />

      <g transform="translate(214 148)">
        <path d="M6 66L-190 98V48z" fill="url(#beam)" />
        <circle cx="98" cy="0" r="44" fill="url(#halo)" />
        <path d="M0 88V66c0-9 5-14 14-16l22-4C46 18 58 6 84 6h38c26 0 38 12 44 40l12 4c9 3 12 8 12 17v21z" fill="#fff" />
        <path d="M47 47c6-22 17-31 37-31h10v31z" fill="#8dd8f8" />
        <g><circle cx="78" cy="33" r="9" fill="#001b54" /><path d="M66 28h20v-3c0-5-4-7-9-7s-9 3-9 7z" fill="#0a4595" /><path d="M66 47c0-5 5-7 12-7s13 2 13 7z" fill="#001b54" /></g>
        <path d="M102 16h20c17 0 26 9 31 31h-51z" fill="#8dd8f8" />
        <g clipPath="url(#back)"><Turtle /></g>
        <path d="M0 64h190v8H0z" fill="#0a4595" />
        <rect x="82" y="-9" width="32" height="15" fill="#fff0bd" /><path d="M89 -2h18" stroke="#0a4595" strokeWidth="3" />
        <rect y="54" width="10" height="8" fill="#fff0bd" /><rect x="183" y="56" width="7" height="8" fill="#f9bfc7" />
        <g fill="#001240" stroke="#bcbdc0" strokeWidth="6"><circle cx="44" cy="90" r="14" /><circle cx="146" cy="90" r="14" /></g>
      </g>
    </svg>
  )
}
