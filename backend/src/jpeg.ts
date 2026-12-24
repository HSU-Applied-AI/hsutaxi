const MAX_BYTES = 5 * 1024 * 1024, MAX_SIDE = 8000
/** 색을 바르게 보이는 데 필요한 것(JFIF·색 프로필·Adobe)만 남긴다. 촬영 위치와 기기가 든 칸(EXIF 등)과 설명글은 뺀다. */
const extra = (m: number) => m === 0xfe || (m >= 0xe1 && m <= 0xef && m !== 0xe2 && m !== 0xee)
const isSize = (m: number) => m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)

/**
 * 이름표가 아니라 내용을 처음부터 끝까지 따라가 JPEG인지 본다. 아니면 null.
 * 사진에 필요한 부분만 새로 이어 붙이므로, 사진 뒤에 몰래 붙인 다른 파일도 사라진다. 택시 영수증이 맞는지는 알 수 없다.
 */
export function cleanJpeg(b: Buffer): Buffer | null {
  if (b.length > MAX_BYTES || b.length < 4 || b.readUInt16BE(0) !== 0xffd8) return null
  const out = [b.subarray(0, 2)]
  let i = 2, sized = false, drawn = false
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) return null
    const m = b[i + 1]!
    if (m === 0xff) { i++; continue }
    if (m === 0xd9) return sized && drawn ? Buffer.concat([...out, b.subarray(i, i + 2)]) : null
    if (m < 0xc0 || (m >= 0xd0 && m <= 0xd8) || i + 4 > b.length) return null
    const size = b.readUInt16BE(i + 2)
    let end = i + 2 + size
    if (size < 2 || end > b.length) return null
    if (isSize(m)) {
      if (size < 8) return null
      const h = b.readUInt16BE(i + 5), w = b.readUInt16BE(i + 7)
      if (!h || !w || h > MAX_SIDE || w > MAX_SIDE) return null
      sized = true
    }
    if (m === 0xda) { // 그림 자료. FF 뒤가 00이나 D0~D7이면 아직 자료 안이다
      if (!sized) return null
      const start = end
      for (;;) {
        end = b.indexOf(0xff, end)
        if (end < 0 || end + 1 >= b.length) return null
        const n = b[end + 1]!
        if (n !== 0 && !(n >= 0xd0 && n <= 0xd7)) break
        end += 2
      }
      if (end > start) drawn = true
    }
    if (!extra(m)) out.push(b.subarray(i, end))
    i = end
  }
  return null
}
