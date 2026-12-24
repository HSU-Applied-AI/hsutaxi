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
  check(Number.isFinite(t), 'BAD_TIME')
  return new Date(t).toISOString()
}
export function oneOf<const T extends string>(v: unknown, options: readonly T[]): T {
  check(options.includes(v as T), 'BAD_INPUT')
  return v as T
}
