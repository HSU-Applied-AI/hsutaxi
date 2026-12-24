import { SAMPLE } from './photo.ts'
import type { Session } from '../src/auth.ts'
import { PLACES } from '../src/config.ts'
import * as requests from '../src/requests.ts'
import * as rides from '../src/rides.ts'
import { saveSettings } from '../src/settings.ts'
import type { Storage } from '../src/storage.ts'
import { join, needUser } from '../src/users.ts'

const s = (id: string, school = true): Session => ({ id, email: `${id}@${school ? 'hansung.ac.kr' : 'example.com'}`, school })
export const people: Record<string, Session> = { student: s('student'), alumni: s('alumni', false), admin: s('admin', false), new: s('new') }

const hours = (h: number) => new Date(Date.now() + h * 3600e3).toISOString()

/** 화면을 볼 때 쓰는 가상 데이터. 실제 사람이나 거래가 아니다. */
export async function seed(st: Storage, photos: Map<string, Buffer>) {
  await saveSettings({ openAt: hours(-3), closeAt: hours(12), proofCloseAt: hours(60), paused: false, perPerson: 30000, totalCap: 5000000 })
  const add = async (who: Session, role: string, name: string) => { await join(who, { role, name, studentNo: role === 'alumni' ? '18' : '2171000', dept: role === 'alumni' ? undefined : '컴퓨터공학부', consent: 'dev', agreed: ['terms', 'privacy', 'attend', 'share', 'age'] }); return needUser(who) }
  await add(people.student!, 'student', '김낙산'); await add(people.alumni!, 'alumni', '이성곽')
  const helper = await add(s('helper'), 'alumni', '박선배')
  const areas: [string, number][] = [['노원구 상계동', 17000], ['강서구 화곡동', 29000], ['의정부시 호원동', 26000], ['은평구 불광동', 16000], ['중랑구 면목동', 13000], ['고양시 화정동', 30000], ['관악구 신림동', 22000]]
  for (const [i, [area, estimate]] of areas.entries()) {
    const u = await add(s(`s${i}`), 'student', `학생${i}`)
    const { id } = await requests.create(u, { way: i % 3 ? 'home' : 'come', place: PLACES[i % 4], area, estimate, attending: true })
    if (i < 5) continue
    await requests.claim(helper, id)
    for (const what of ['photo', 'attend'] as const) photos.set(requests.uploadKey(await requests.load(id), what), SAMPLE)
    await requests.submitReceipt(u, id, { kind: 'other', actual: estimate - 1200, bank: '가상은행', account: '000000000000', holder: '학생' }, st)
    await requests.markSent(helper, id); await requests.confirm(u, id, { thanks: '덕분에 잘 도착했습니다.' }, st)
  }
  const chat = 'https://open.kakao.com/o/example'
  const r = await rides.create(await needUser(s('s0')), { way: 'home', area: '노원·도봉 방면', meet: '한성대 정문 버스정류장', departAt: hours(1.5), who: 'any', chat, fare: 24000 })
  await rides.join(await needUser(s('s1')), r.id); await rides.join(await needUser(s('s2')), r.id)
  await rides.create(await needUser(s('s3')), { way: 'home', area: '은평·고양 방면', meet: '한성대입구역 2번 출구', departAt: hours(2), who: 'women', chat, fare: 31000 })
}
