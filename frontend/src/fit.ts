/** 올릴 사진을 줄이는 비율. 긴 변을 1600으로 줄이되, 세로로 긴 캡처는 글자를 읽을 수 있게 짧은 변을 1080까지 남긴다. 긴 변 8000은 서버(jpeg.ts)의 한도다. */
export const fit = (w: number, h: number) => {
  const long = Math.max(w, h), short = Math.min(w, h)
  return Math.min(1, Math.max(1600 / long, Math.min(1080 / short, 8000 / long)))
}

/** 큰 캔버스를 못 만드는 기기에서만 더 작은 크기로 다시 그린다. */
export function canvasSizes(w: number, h: number) {
  const long = Math.max(w, h), first = long * fit(w, h)
  return [first, ...[4096, 2048].filter((n) => n < Math.round(first))].map((n) => ({
    width: Math.max(1, Math.round(w * n / long)), height: Math.max(1, Math.round(h * n / long)),
  }))
}
