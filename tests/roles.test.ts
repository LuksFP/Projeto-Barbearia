import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveRole } from '../src/lib/roles'

test('dono da conta é dono mesmo com o card da equipe como barbeiro', () => {
  assert.equal(resolveRole({ accountId: 'c1', shopAccountId: 'c1', memberRole: 'barber' }), 'owner')
})
test('funcionário usa a função do card', () => {
  assert.equal(resolveRole({ accountId: 'c2', shopAccountId: 'c1', memberRole: 'barber' }), 'barber')
  assert.equal(resolveRole({ accountId: 'c2', shopAccountId: 'c1', memberRole: 'admin' }), 'admin')
})
test('sem ids não vira dono por coincidência de vazio', () => {
  assert.equal(resolveRole({ accountId: undefined, shopAccountId: null, memberRole: 'receptionist' }), 'receptionist')
})
test('sem card na equipe continua como antes: dono', () => {
  assert.equal(resolveRole({ accountId: 'c1', shopAccountId: 'c1', memberRole: null }), 'owner')
})
