/** 어느 길인지에 따라 달라지는 말. home은 학교에서 집으로, come은 학교로. */
export const WAY = {
  home: {
    name: '집으로 가는 길', start: '학교에서 출발하기', when: '총회 끝나고 집에 갈 때', place: '타는 곳', area: '가는 동네', end: '집', did: '탄',
    promise: '총회에 참석한 뒤 택시로 집에 갈게요',
  },
  come: {
    name: '학교로 오는 길', start: '학교로 가기', when: '총회에 올 때', place: '내리는 곳', area: '타는 동네', end: '학교', did: '내린',
    promise: '총회에 참석하러 택시로 학교에 갈게요',
  },
} as const
export type Way = keyof typeof WAY
