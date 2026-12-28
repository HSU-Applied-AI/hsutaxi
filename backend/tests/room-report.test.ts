import assert from 'node:assert/strict'
import test, { beforeEach, mock } from 'node:test'
import { as, joinAs, op, resetTable, window } from './setup.ts'
const { get } = await import('../src/db.ts')

beforeEach(async () => { mock.restoreAll(); await resetTable(); await op('PUT /api/admin/settings', window) })
const students = (n: number) => Promise.all(Array.from({ length: n }, (_, i) => joinAs(`s${i}`, 'student')))
type Me = ReturnType<typeof as>
/** s0이 방장, 나머지는 차례로 들어와 한마디씩 한다. s1이 참여자 1 */
async function room(n: number) {
  const S = await students(n), { id } = await S[0]!('POST /api/rides', { way: 'home', area: '노원구', meet: '한성대 정문', departAt: new Date(Date.now() + 3600e3).toISOString(), who: 'any', fare: 24000 })
  const go = (me: Me, act: string, b = {}) => me(`POST /api/rides/${id}/${act}`, b)
  await go(S[0]!, 'say', { text: '방장 말' }); for (const [i, s] of S.slice(1).entries()) { await go(s, 'join'); await go(s, 'say', { text: `손님 ${i + 1}` }) }
  const talk = async (me: Me) => (await me(`GET /api/rides/${id}/talk`)).lines as any[] | undefined, saw = async (me: Me) => (await talk(me))!.map((l) => `${l.who}: ${l.text}`)
  const blame = async (me: Me, who: string, at?: string) => me('POST /api/reports', { target: 'ride', id, reason: '욕을 했어요', who, at: at ?? (await talk(me))!.find((l) => l.who === who)?.at })
  const reports = async () => (await op('GET /api/admin')).reports as any[], act = async (action: string) => op(`POST /api/admin/reports/${(await reports())[0].id}`, { action })
  return { S, id, go, talk, saw, blame, reports, act }
}
const banned = async (id: string) => !!(await get<any>(`USER#${id}`))?.banned

test('방장이 참여자를 신고하고, 막으면 그 참여자만 막힌다. 방과 방장은 그대로다', async () => {
  const { S, id, saw, blame, reports, act } = await room(3)
  assert.equal(await blame(S[0]!, '참여자 2'), null); const [r] = await reports(); assert.deepEqual([r.against, r.whom], ['guest', '참여자 2']); assert.ok(!JSON.stringify(r).includes('s2'))
  assert.equal(await act('ban'), null); assert.deepEqual([await banned('s0'), await banned('s1'), await banned('s2')], [false, false, true])
  assert.deepEqual(await saw(S[0]!), ['방장: 방장 말', '참여자 1: 손님 1']); assert.equal((await get<any>(`RIDE#${id}`)).people, 2); assert.equal(await S[2]!('GET /api/rides'), 'BANNED')
})

test('내보내면 그 사람 말만 지워지고 다시 못 들어온다. 다른 방은 쓸 수 있다', async () => {
  const { S, id, go, saw, blame, act } = await room(3)
  assert.equal(await blame(S[2]!, '참여자 1'), null); assert.equal(await act('hide'), null); assert.deepEqual(await saw(S[0]!), ['방장: 방장 말', '참여자 1: 손님 2'])
  assert.equal(await go(S[1]!, 'join'), 'RIDE_GONE'); assert.equal((await S[1]!('GET /api/rides')).length, 0); assert.equal(await banned('s1'), false)
  assert.ok((await S[1]!('POST /api/rides', { way: 'home', area: '도봉구', meet: '창신역', departAt: new Date(Date.now() + 3600e3).toISOString(), who: 'any', fare: 9000 })).id); assert.equal((await get<any>(`RIDE#${id}`)).people, 2)
})

test('말하고 나간 사람도, 방을 넘기고 나간 옛 방장도 그 사람이 막힌다', async () => {
  const a = await room(3); await a.go(a.S[1]!, 'leave'); assert.equal(await a.blame(a.S[0]!, '참여자 1'), null); assert.equal(await a.act('ban'), null)
  assert.deepEqual([await banned('s0'), await banned('s1'), await banned('s2')], [false, true, false]); assert.deepEqual(await a.saw(a.S[0]!), ['방장: 방장 말', '참여자 1: 손님 2'])
  await resetTable(); await op('PUT /api/admin/settings', window)
  const b = await room(3), old = (await b.talk(b.S[2]!))![0].at; await b.go(b.S[0]!, 'leave') // 남은 사람이 방장이 된다
  const name = (await b.talk(b.S[1]!))!.find((l) => l.at === old).who; assert.match(name, /^참여자/); assert.equal(await b.blame(b.S[1]!, '방장', old), 'CHANGED') // 고르는 사이 방장이 바뀌면 새 방장이 잡히지 않는다
  const who = (await b.talk(b.S[1]!))!.find((l) => l.at === old)!; assert.equal(await b.S[1]!('POST /api/reports', { target: 'ride', id: b.id, reason: '욕을 했어요', who: who.who, at: who.at }), null)
  assert.equal(await b.act('ban'), null); assert.deepEqual([await banned('s0'), await banned('s1'), await banned('s2')], [true, false, false]); assert.equal((await get<any>(`RIDE#${b.id}`)).people, 2)
})

test('이미 탈퇴한 사람을 막으면 다시 가입하지 못한다', async () => {
  const { S, go, blame, act } = await room(2); await go(S[1]!, 'leave'); assert.equal(await S[1]!('POST /api/leave'), null)
  assert.equal(await blame(S[0]!, '참여자 1'), null); assert.equal(await act('ban'), null); await assert.rejects(joinAs('s1', 'student'), /BANNED/)
})

test('방장을 신고하면 전처럼 방이 닫히고, 나를 신고하거나 방 밖에서 참여자를 고르거나 없는 사람은 안 된다', async () => {
  const { S, id, blame, talk, reports, act } = await room(3), out = await joinAs('out', 'student'), at = (await talk(S[0]!))![1].at
  assert.equal(await blame(S[1]!, '참여자 1'), 'BAD_INPUT'); assert.equal(await S[0]!('POST /api/reports', { target: 'ride', id, reason: '저요' }), 'BAD_INPUT'); assert.equal(await blame(S[0]!, '참여자 2', at), 'CHANGED'); assert.equal(await blame(S[0]!, '참여자 9', at), 'CHANGED')
  assert.equal(await out('POST /api/reports', { target: 'ride', id, reason: '욕을 했어요', who: '참여자 1', at }), 'NOT_FOUND'); assert.deepEqual(await reports(), [])
  assert.equal(await out('POST /api/reports', { target: 'ride', id, reason: '이상한 방' }), null); const [r] = await reports(); assert.deepEqual([r.against, r.whom], ['host', '방장'])
  assert.equal(await act('hide'), null); assert.equal(await get(`RIDE#${id}`), undefined); assert.equal(await banned('s0'), false)
})

test('신고된 뒤 방장이 바뀌어도 운영 화면에 뜬 지금 이름(whom)이 실제로 일어날 일과 같다', async () => {
  // 참여자로 신고됐는데 그사이 방장이 됐으면 방이 닫힌다
  const a = await room(2); assert.equal(await a.blame(a.S[0]!, '참여자 1'), null); await a.go(a.S[0]!, 'leave')
  const [x] = await a.reports(); assert.deepEqual([x.against, x.whom], ['guest', '방장'])
  assert.equal(await a.act('hide'), null); assert.equal(await get(`RIDE#${a.id}`), undefined)
  await resetTable(); await op('PUT /api/admin/settings', window)
  // 방장으로 신고됐는데 방을 넘기고 나갔으면 방은 남고 그 사람 말만 지워진다
  const b = await room(2); assert.equal(await b.blame(b.S[1]!, '방장'), null); await b.go(b.S[0]!, 'leave')
  const [y] = await b.reports(); assert.deepEqual([y.against, y.whom], ['host', '참여자 1'])
  assert.equal(await b.act('hide'), null); assert.equal((await get<any>(`RIDE#${b.id}`)).people, 1); assert.deepEqual(await b.saw(b.S[1]!), ['방장: 손님 1'])
})
