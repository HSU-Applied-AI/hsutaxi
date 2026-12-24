import { check } from './errors.ts'

export type Body = Record<string, unknown>

export function text(v: unknown, min: number, max: number): string {
  check(typeof v === 'string', 'BAD_INPUT')
  const s = v.normalize('NFC').replace(/[\s\p{Cc}\p{Cf}]+/gu, ' ').trim()
  check(s.length >= min && s.length <= max, 'BAD_INPUT')
  return s
}
export function won(v: unknown, min: number, max: number, code = 'BAD_INPUT'): number {
  check(typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max, code)
  return v
}
export function time(v: unknown): string {
  const t = typeof v === 'string' ? Date.parse(v) : NaN
  // 시각은 글자 순서로 비교한다. 다섯 자리 연도는 '+010000'으로 적혀 2026보다 앞선 것으로 보이므로 받지 않는다.
  check(t >= 0 && t < 253402300800000, 'BAD_TIME')
  return new Date(t).toISOString()
}
export function oneOf<const T extends string>(v: unknown, options: readonly T[]): T {
  check(options.includes(v as T), 'BAD_INPUT')
  return v as T
}
