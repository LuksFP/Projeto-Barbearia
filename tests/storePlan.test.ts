import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bumpLimit, bumpSelection } from '../src/lib/storePlan'

const p = (id: string, createdAt: string, inBump = true, visibleOnSite = true) => ({ id, createdAt, inBump, visibleOnSite })

test('limite do order bump por plano', () => {
  assert.deepEqual([bumpLimit('basic'), bumpLimit('pro'), bumpLimit('premium')], [1, 3, null])
})

test('com mais marcados que o limite, entram os mais antigos', () => {
  const list = [p('c', '2026-03'), p('a', '2026-01'), p('b', '2026-02'), p('d', '2026-04')]
  assert.deepEqual([...bumpSelection(list, 1)], ['a'])
  assert.deepEqual([...bumpSelection(list, 3)], ['a', 'b', 'c'])
  assert.equal(bumpSelection(list, null).size, 4)
})

test('desmarcado e fora do site não ocupam vaga', () => {
  const list = [p('a', '2026-01', false), p('b', '2026-02', true, false), p('c', '2026-03')]
  assert.deepEqual([...bumpSelection(list, 1)], ['c'])
})

test('teste grátis vale como Premium; fora dele vale o plano da conta', async () => {
  const { featurePlan } = await import('../src/lib/planFeatures.ts')
  assert.equal(featurePlan({ plan: null, planStatus: 'trial' }), 'premium')
  assert.equal(featurePlan({ plan: 'basic', planStatus: 'trial' }), 'premium')
  assert.equal(featurePlan({ plan: 'basic', planStatus: 'active' }), 'basic')
  assert.equal(featurePlan({ plan: null, planStatus: 'cancelled' }), null)
  assert.equal(featurePlan(null), null)
})
