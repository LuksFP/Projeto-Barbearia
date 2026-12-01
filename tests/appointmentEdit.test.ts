import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeTime, remainingAfterSplit, servicesFromLabel, summarize } from '../src/lib/appointmentEdit'

const corte = { id: 'c', name: 'Corte', price: 40, durationMin: 30, category: 'Cabelo' }
const barba = { id: 'b', name: 'Barba', price: 30, durationMin: 20, category: 'Barba' }
const services = [corte, barba]

test('nome gravado volta a ser a lista de serviços, com repetição', () => {
  assert.deepEqual(servicesFromLabel('Corte + Corte', services), [corte, corte])
  assert.deepEqual(servicesFromLabel('Corte + Barba', services), [corte, barba])
  assert.deepEqual(servicesFromLabel('Serviço apagado', services), [])
})

test('resumo soma preço e tempo e marca combo', () => {
  assert.deepEqual(summarize([corte, barba], 30), { label: 'Corte + Barba', ids: ['c', 'b'], category: 'Combo', price: 70, duration: 50 })
  assert.deepEqual(summarize([corte], 45), { label: 'Corte', ids: ['c'], category: 'Cabelo', price: 40, duration: 30 })
})

test('separar pai e filho: tira um corte e sobra um', () => {
  assert.deepEqual(remainingAfterSplit([corte, corte], [corte]), [corte])
  assert.deepEqual(remainingAfterSplit([corte, barba], [barba]), [corte])
})

test('separar tudo ou o que não está no agendamento é recusado', () => {
  assert.equal(remainingAfterSplit([corte], [corte]), null)
  assert.equal(remainingAfterSplit([corte, corte], [barba]), null)
})

test('horário à mão aceita qualquer minuto, até de noite', () => {
  assert.equal(normalizeTime('22:00'), '22:00')
  assert.equal(normalizeTime('9:05'), '09:05')
  assert.equal(normalizeTime('21:47:00'), '21:47')
  assert.equal(normalizeTime('24:00'), null)
  assert.equal(normalizeTime('abc'), null)
})
