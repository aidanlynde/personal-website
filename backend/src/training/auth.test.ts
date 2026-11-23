import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hashPassword, verifyPassword, DUMMY_HASH } from './password'
import { clientIp, isLoginBlocked, MAX_FAILURES_GLOBAL, MAX_FAILURES_PER_IP } from './rateLimit'

test('password hashing: scrypt, salted, verifies only the right password', async () => {
  const a = await hashPassword('correct horse battery')
  const b = await hashPassword('correct horse battery')
  assert.match(a, /^scrypt\$32768\$8\$1\$/)
  assert.notEqual(a, b) // unique salt
  assert.equal(await verifyPassword('correct horse battery', a), true)
  assert.equal(await verifyPassword('correct horse batterY', a), false)
  assert.equal(await verifyPassword('anything', 'not-a-hash'), false)
  assert.equal(await verifyPassword('anything', DUMMY_HASH), false)
})

test('password policy rejects short passwords', async () => {
  await assert.rejects(() => hashPassword('short'))
})

test('login rate limiting thresholds', () => {
  assert.equal(isLoginBlocked({ ipFailures: MAX_FAILURES_PER_IP - 1, globalFailures: 0 }), false)
  assert.equal(isLoginBlocked({ ipFailures: MAX_FAILURES_PER_IP, globalFailures: 0 }), true)
  assert.equal(isLoginBlocked({ ipFailures: 0, globalFailures: MAX_FAILURES_GLOBAL }), true)
})

test('client IP comes from the first forwarded hop', () => {
  assert.equal(clientIp(new Headers({ 'x-forwarded-for': '1.2.3.4, 10.0.0.1' })), '1.2.3.4')
  assert.equal(clientIp(new Headers({ 'x-real-ip': '5.6.7.8' })), '5.6.7.8')
  assert.equal(clientIp(new Headers()), 'unknown')
})
