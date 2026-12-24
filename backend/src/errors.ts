const STATUS: Record<string, number> = {
  LOGIN_REQUIRED: 401, PROFILE_REQUIRED: 403, BANNED: 403, WRONG_ROLE: 403, SCHOOL_ACCOUNT_REQUIRED: 403,
  NOT_FOUND: 404, BAD_INPUT: 400, CONSENT_REQUIRED: 400, NO_ATTEND: 400, BAD_CHAT: 400, BAD_TIME: 400, NO_CONTACT: 400, OVER_LIMIT: 400, BUSY: 503,
}

/** 화면에 그대로 전달되는 실패. 나머지 오류는 모두 500 하나로 감춘다. */
export class Fail extends Error {
  code: string
  /** 읽은 뒤 쓰기 전에 누가 먼저 바꿔서 난 실패. 아무것도 저장되지 않았으니 처음부터 다시 해도 된다. */
  raced: boolean
  constructor(code: string, raced = false) { super(code); this.code = code; this.raced = raced }
  get status() { return STATUS[this.code] ?? 409 }
}
export function check(ok: unknown, code: string): asserts ok { if (!ok) throw new Fail(code) }
