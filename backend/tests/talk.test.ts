import assert from 'node:assert/strict'
import test, { beforeEach, mock } from 'node:test'
import { as, joinAs, op, poke, resetTable, window } from './setup.ts'
const { get, list } = await import('../src/db.ts')
const { mailer } = await import('../src/mail.ts')
const { TALK } = await import('../src/config.ts')

beforeEach(async () => { mock.restoreAll(); await resetTable(); await op('PUT /api/admin/settings', window) })
const ago = (min: number) => new Date(Date.now() - min * 60e3).toISOString()
const ride = (o = {}) => ({ way: 'home', area: '노원구', meet: '한성대 정문', departAt: ago(-60), who: 'any', fare: 24000, ...o })
const students = (n: number) => Promise.all(Array.from({ length: n }, (_, i) => joinAs(`s${i}`, 'student')))
const room = (id: string) => ({ join: `POST /api/rides/${id}/join`, leave: `POST /api/rides/${id}/leave`, close: `POST /api/rides/${id}/close`, talk: `GET /api/rides/${id}/talk`, say: `POST /api/rides/${id}/say` })
const short = (t: any) => t.lines.map((x: any) => `${x.mine ? '나/' : ''}${x.who}: ${x.text}`)

test('오픈채팅 주소 없이도 방을 만들고, 방에 있는 사람만 대화를 읽고 쓴다', async () => {
  const [h, m, out] = await students(3), { id } = await h!('POST /api/rides', ride()), r = room(id)
  assert.equal(await out!(r.talk), 'RIDE_GONE'); assert.equal(await out!(r.say, { text: '저도요' }), 'RIDE_GONE'); assert.equal(await as(null)(r.talk), 'LOGIN_REQUIRED')
  assert.deepEqual(await h!(r.talk), { people: 1, lines: [] }); await h!(r.say, { text: '  정문   편의점 앞에서 봐요 ' }); assert.equal(await m!(r.join), null)
  assert.deepEqual(short(await m!(r.say, { text: '네!' })), ['방장: 정문 편의점 앞에서 봐요', '나/참여자 1: 네!']); assert.deepEqual(short(await h!(r.talk)), ['나/방장: 정문 편의점 앞에서 봐요', '참여자 1: 네!'])
  assert.deepEqual(Object.keys((await h!(r.talk)).lines[0]).sort(), ['at', 'mine', 'text', 'who'])
  const [seen] = await m!('GET /api/rides'), [other] = await out!('GET /api/rides'); assert.deepEqual([seen.talks, seen.chat, other.talks], [2, undefined, undefined])
  assert.equal((await list<any>('RIDE'))[0].talk, undefined) // 목록 색인에는 대화가 없다
  await m!(r.leave); assert.equal(await m!(r.talk), 'RIDE_GONE'); assert.equal(await m!(r.say, { text: 'x' }), 'RIDE_GONE')
  await h!(r.close); assert.equal(await h!(r.talk), 'RIDE_GONE'); assert.equal(await get(`RIDE#${id}`), undefined)
})

test('빈 말과 긴 말은 받지 않고, 방이 가득 차거나 떠난 지 30분이 지나면 못 쓴다', async () => {
  const [h] = await students(1), { id } = await h!('POST /api/rides', ride()), r = room(id)
  for (const text of ['', '   ', 1, undefined, '가'.repeat(TALK.letters + 1)]) assert.equal(await h!(r.say, { text }), 'BAD_INPUT')
  assert.equal((await h!(r.say, { text: '가'.repeat(TALK.letters) })).lines.length, 1)
  await poke(`RIDE#${id}`, 'talk', Array.from({ length: TALK.lines }, () => ({ by: 's0', at: ago(1), text: '가'.repeat(TALK.letters) }))); assert.equal(await h!(r.say, { text: '하나 더' }), 'TALK_FULL'); assert.equal((await h!(r.talk)).lines.length, TALK.lines)
  await poke(`RIDE#${id}`, 'departAt', ago(31)); assert.equal(await h!(r.talk), 'RIDE_GONE')
})

test('여럿이 한꺼번에 말해도 빠지는 말이 없다', async () => {
  const S = await students(4), { id } = await S[0]!('POST /api/rides', ride()), r = room(id); for (const s of S.slice(1)) await s(r.join)
  await Promise.all(S.flatMap((s, i) => [1, 2, 3].map((n) => s(r.say, { text: `${i}-${n}` }))))
  assert.deepEqual((await S[0]!(r.talk)).lines.map((x: any) => x.text).sort(), [0, 1, 2, 3].flatMap((i) => [1, 2, 3].map((n) => `${i}-${n}`)))
})

test('누가 들어오면 방장에게, 대화가 다시 시작되면 나머지 사람에게만 메일로 알린다', async () => {
  let sent: string[] = []; const [h, m] = await students(2), { id } = await h!('POST /api/rides', ride()), r = room(id)
  mock.method(mailer, 'send', async (to: string) => { sent.push(to.split('@')[0]!) }); const got = () => { const x = sent.sort(); sent = []; return x }
  await m!(r.join); await m!(r.join); assert.deepEqual(got(), ['s0'])
  for (let i = 0; i < 3; i++) { await m!(r.leave); await m!(r.join) } assert.deepEqual(got(), []) // 들락날락해도 메일은 쌓이지 않는다
  await m!(r.say, { text: '안녕하세요' }); assert.deepEqual(got(), ['s0']); await h!(r.say, { text: '네' }); await m!(r.say, { text: '정문이요' }); assert.deepEqual(got(), [])
  await poke(`RIDE#${id}`, 'talk', [{ by: 's1', at: ago(11), text: '정문이요' }]); await h!(r.say, { text: '나왔어요' }); assert.deepEqual(got(), ['s1'])
})

test('방을 나온 뒤 탈퇴해도 남긴 말에 식별값이 없고, 다시 들어오면 같은 번호로 이어진다', async () => {
  const [h, m, z] = await students(3), { id } = await h!('POST /api/rides', ride()), r = room(id); await m!(r.join); await z!(r.join)
  await m!(r.say, { text: '하나' }); await z!(r.say, { text: '둘' }); await m!(r.leave); await m!(r.join); assert.deepEqual(short(await m!(r.say, { text: '셋' })), ['나/참여자 1: 하나', '참여자 2: 둘', '나/참여자 1: 셋'])
  await m!(r.leave); assert.equal(await m!('POST /api/leave'), null); assert.ok(!JSON.stringify((await get<any>(`RIDE#${id}`)).talk).includes('"s1"')); assert.equal((await h!(r.talk)).lines.length, 3)
})

test('탈퇴하면 지금 방에 남긴 말이 지워지고, 남은 사람의 말은 그대로다', async () => {
  const [h, m, z] = await students(3), { id } = await h!('POST /api/rides', ride()), r = room(id); await m!(r.join); await z!(r.join)
  await h!(r.say, { text: '방장 말' }); await m!(r.say, { text: '남는 말' }); await z!(r.say, { text: '지울 말' })
  assert.equal(await z!('POST /api/leave'), null); assert.deepEqual(short(await m!(r.talk)), ['방장: 방장 말', '나/참여자 1: 남는 말'])
  assert.equal(await h!('POST /api/leave'), null); assert.deepEqual(short(await m!(r.talk)), ['나/방장: 남는 말']); assert.ok(!JSON.stringify(await get(`RIDE#${id}`)).includes('"s0"'))
})
