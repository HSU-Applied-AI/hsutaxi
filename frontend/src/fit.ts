/** 올릴 사진을 줄이는 비율. 긴 변을 1600으로 줄이되, 세로로 긴 캡처는 글자를 읽을 수 있게 짧은 변을 1080까지 남긴다. 긴 변 8000은 서버(jpeg.ts)의 한도다. */
export const fit = (w: number, h: number) => {
  const long = Math.max(w, h), short = Math.min(w, h)
  return Math.min(1, Math.max(1600 / long, Math.min(1080 / short, 8000 / long)))
}
