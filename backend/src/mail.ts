import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2'
import { config } from './config.ts'
import { get, quietly } from './db.ts'
import type { User } from './users.ts'

const ses = new SESv2Client({ maxAttempts: 1 })
/** 메일은 잠금화면이나 다른 사람 눈에 띌 수 있다. 상대, 금액, 계좌, 동네, 무슨 일인지는 적지 않는다. */
const TEXT = `${config.serviceName}에 새 소식이 있어요. 아래에서 확인해 주세요.\n\n${config.siteUrl}\n\n알림 메일은 서비스 안에서 끌 수 있어요.`

export const mailer = {
  /** MAIL_FROM과 SITE_URL이 없으면 보내지 않는다. */
  async send(to: string) {
    if (!config.mailFrom || !config.siteUrl) return
    await ses.send(new SendEmailCommand({
      FromEmailAddress: config.mailFrom, Destination: { ToAddresses: [to] },
      Content: { Simple: { Subject: { Data: `${config.serviceName}에서 확인해 주세요`, Charset: 'UTF-8' }, Body: { Text: { Data: TEXT, Charset: 'UTF-8' } } } },
    }), { abortSignal: AbortSignal.timeout(1000) })
  },
}
/** 저장이 끝난 뒤에만 부른다. 메일이 늦거나 실패해도 원래 일은 성공이다. */
export const notify = (...ids: (string | undefined)[]) => Promise.all(ids.map((id) => id && quietly('mail', async () => {
  const u = await get<User>(`USER#${id}`)
  if (u && !u.banned && u.mail) await mailer.send(u.email)
})))
