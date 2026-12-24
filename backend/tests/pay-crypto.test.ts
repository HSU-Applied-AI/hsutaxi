import assert from 'node:assert/strict'
import test from 'node:test'

process.env.SESSION_SECRET = 'unit-test-session-secret-0123456789abcdef'
process.env.PAY_ENC_KEY = 'unit-test-pay-enc-key-fedcba9876543210'
const { config } = await import('../src/config.ts')
const { decryptField, dropPay, encryptField, putPay } = await import('../src/pay.ts')

test('계좌번호와 예금주를 AES-256-GCM으로 암호화·복호화한다', () => {
  const enc = encryptField('req1', 'account', '123456789012')
  assert.ok(enc.startsWith('enc:v1:'))
  assert.ok(!enc.includes('123456789012'))
  assert.equal(decryptField('req1', 'account', enc), '123456789012')

  const encHolder = encryptField('req1', 'holder', '홍길동')
  assert.ok(encHolder.startsWith('enc:v1:'))
  assert.ok(!encHolder.includes('홍길동'))
  assert.equal(decryptField('req1', 'holder', encHolder), '홍길동')

  const enc2 = encryptField('req1', 'account', '123456789012')
  assert.notEqual(enc, enc2)
})

test('기존 평문 레코드는 PAY_ENC_KEY 없이도 그대로 읽힌다', () => {
  const prev = config.payEncKey
  try {
    config.payEncKey = ''
    assert.equal(decryptField('req1', 'account', '110-123-456789'), '110-123-456789')
    assert.equal(decryptField('req1', 'holder', '홍길동'), '홍길동')
    assert.throws(() => encryptField('req1', 'account', '123456789012'), /PAY_ENC_KEY/)
  } finally {
    config.payEncKey = prev
  }
})

test('SESSION_SECRET과 분리된 PAY_ENC_KEY로만 복호화된다', () => {
  const enc = encryptField('req1', 'account', '123456789012')
  const prev = config.payEncKey
  try {
    config.payEncKey = config.sessionSecret
    assert.throws(() => decryptField('req1', 'account', enc))
  } finally {
    config.payEncKey = prev
  }
})

test('다른 요청 ID나 필드명으로 복호화하면 AAD 검증에 실패한다', () => {
  const enc = encryptField('req1', 'account', '123456789012')
  assert.throws(() => decryptField('req2', 'account', enc))
  assert.throws(() => decryptField('req1', 'holder', enc))
})

test('putPay는 account·holder를 암호화하고 bank·ttl 및 dropPay 삭제 정책을 유지한다', () => {
  const [step, err] = putPay('req42', { bank: '카카오뱅크', account: '3333012345678', holder: '김한성' })
  assert.equal(err, 'CHANGED')
  const item = (step as { Put: { Item: Record<string, unknown> } }).Put.Item
  assert.equal(item.pk, 'PAY#req42')
  assert.equal(item.bank, '카카오뱅크')
  assert.equal(item.ttl, config.purgeAt)
  assert.ok(String(item.account).startsWith('enc:v1:'))
  assert.ok(String(item.holder).startsWith('enc:v1:'))
  assert.equal(decryptField('req42', 'account', String(item.account)), '3333012345678')
  assert.equal(decryptField('req42', 'holder', String(item.holder)), '김한성')

  const [delStep, delErr] = dropPay('req42')
  assert.equal(delErr, 'CHANGED')
  assert.deepEqual((delStep as { Delete?: { Key?: Record<string, unknown> } }).Delete?.Key, { pk: 'PAY#req42' })
})
