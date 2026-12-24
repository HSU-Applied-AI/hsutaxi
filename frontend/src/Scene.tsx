/** 옆에서 본 택시. 첫 화면 그림과 진행 표시에 같이 쓴다. */
export function Taxi() {
  return (
    <>
      <path d="M0 62V50c0-9 6-14 15-16l17-3C41 13 52 4 74 4h30c22 0 33 10 40 28l11 3c10 3 15 8 15 18v9a8 8 0 01-8 8H8a8 8 0 01-8-8z" fill="#fff" />
      <path d="M43 32c6-13 15-18 30-18h9v18zM92 14h11c15 0 23 6 28 18H92z" fill="#12407f" />
      <path d="M0 48h170v7H0z" fill="#2384c6" />
      <rect x="70" y="-9" width="30" height="13" rx="4" fill="#ffe9a3" />
      <rect y="41" width="10" height="7" rx="3" fill="#ffe9a3" />
      <g fill="#001b54" stroke="#fff" strokeWidth="5"><circle cx="38" cy="69" r="13" /><circle cx="132" cy="69" r="13" /></g>
    </>
  )
}

const wall = Array.from({ length: 13 }, (_, i) => ({ x: i * 32 - 10, y: Math.round(112 - 62 * (i / 12) ** 1.4) }))

/** 첫 화면 그림: 해 진 뒤 낙산 성곽 아래에서 택시를 만난 상상부기. 부기는 학교가 배포한 원본 그대로 쓴다. */
export function Scene() {
  return (
    <svg className="scene" viewBox="0 0 360 236" aria-hidden="true">
      <defs>
        <linearGradient id="light" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#ffe9a3" stopOpacity="0.95" /><stop offset="1" stopColor="#ffe9a3" stopOpacity="0" /></linearGradient>
        <linearGradient id="hill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0f4f9f" /><stop offset="1" stopColor="#06296b" /></linearGradient>
      </defs>
      <path d="M-10 236V120c50-26 96-8 140-26S250 20 380 34v202z" fill="#fff" opacity="0.13" />
      <g fill="#0d56a8">{wall.map(({ x, y }) => <path key={x} d={`M${x} ${y + 12}V${y + 4}a4 4 0 014-4h20a4 4 0 014 4v8h5v52H${x - 1}V${y + 12}z`} />)}</g>
      {wall.map(({ x, y }) => <rect key={x} x={x} y={y + 22} width="32.500" height="42" fill="url(#light)" />)}
      <path d={`M-10 236V${wall[0]!.y + 62}C70 ${wall[2]!.y + 62} 170 ${wall[5]!.y + 72} 250 ${wall[8]!.y + 66}S350 ${wall[11]!.y + 64} 372 ${wall[12]!.y + 56}V236z`} fill="url(#hill)" />
      <path d="M-10 212q190-10 380 0v30H-10z" fill="#001b54" />
      <g transform="translate(18 138)"><Taxi /></g>
      <ellipse cx="272" cy="221" rx="54" ry="6" fill="#001240" opacity="0.6" />
      <image href="/bugi-side.svg" x="207" y="36" width="129" height="188" />
    </svg>
  )
}
