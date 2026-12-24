const STATUS: Record<string, number> = {
  LOGIN_REQUIRED: 401, PROFILE_REQUIRED: 403, BANNED: 403, WRONG_ROLE: 403, SCHOOL_ACCOUNT_REQUIRED: 403,
  NOT_FOUND: 404, BAD_INPUT: 400, CONSENT_REQUIRED: 400, BAD_CHAT: 400, BAD_TIME: 400, OVER_LIMIT: 400, BUSY: 503,
}

/** 화면에 그대로 전달되는 실패. 나머지 오류는 모두 500 하나로 감춘다. */
export class Fail extends Error {
  code: string
  constructor(code: string) { super(code); this.code = code }
  get status() { return STATUS[this.code] ?? 409 }
}
export function check(ok: unknown, code: string): asserts ok { if (!ok) throw new Fail(code) }
