import assert from 'node:assert/strict'
import test from 'node:test'
import { canvasSizes, fit } from '../../frontend/src/fit.ts'

const size = (w: number, h: number) => [Math.round(w * fit(w, h)), Math.round(h * fit(w, h))]

test('보통 사진은 긴 변 1600으로 줄이고, 작은 사진은 키우지 않는다', () => {
  assert.deepEqual(size(4032, 3024), [1600, 1200]); assert.deepEqual(size(3024, 4032), [1200, 1600]); assert.deepEqual(size(800, 600), [800, 600])
})

test('세로로 긴 캡처는 글자를 읽을 폭을 남기고, 서버가 받는 8000을 넘지 않는다', () => {
  assert.deepEqual(size(1080, 2340), [1080, 2340]); assert.deepEqual(size(1080, 9000), [960, 8000]); assert.deepEqual(size(1440, 6000), [1080, 4500])
  for (const h of [7999, 8001, 12345, 30000]) assert.ok(Math.max(...size(1080, h)) <= 8000)
})

test('긴 캡처만 단계적으로 줄이고 아주 좁은 쪽도 한 픽셀 이상 남긴다', () => {
  assert.deepEqual(canvasSizes(1080, 8000), [{ width: 1080, height: 8000 }, { width: 553, height: 4096 }, { width: 276, height: 2048 }])
  assert.deepEqual(canvasSizes(4096, 1), [{ width: 4096, height: 1 }, { width: 2048, height: 1 }])
  assert.deepEqual(canvasSizes(800, 600), [{ width: 800, height: 600 }])
})
