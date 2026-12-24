import type { Req } from './api'

/** 어느 길인지에 따라 달라지는 말. home은 학교에서 집으로, come은 학교로. */
export const WAY = {
  home: {
    name: '집으로 가는 길', place: '택시 타는 곳', area: '가는 동네', from: '학교부터 집까지', end: '집', ride: '타요', rode: '탔다고', did: '탄', bye: '조심히 들어가세요',
    promise: '총회에 참석하고, 끝난 뒤 실제로 택시를 타고 집에 갈 거예요.',
  },
  come: {
    name: '학교로 오는 길', place: '택시 내리는 곳', area: '타는 동네', from: '타는 곳부터 학교까지', end: '학교', ride: '내려요', rode: '내렸다고', did: '내린', bye: '조심히 오세요',
    promise: '총회에 참석하러 실제로 택시를 타고 학교에 올 거예요.',
  },
} as const
export type Way = keyof typeof WAY
export const spot = (r: Pick<Req, 'way' | 'place'>) => `${r.place}에서 ${WAY[r.way].ride}`
