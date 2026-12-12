import { test } from 'node:test'
import assert from 'node:assert/strict'
import { afterOAuth, asPlan } from '../src/lib/oauthRedirect'

const base = { hasSession: true, account: null, isMember: false, plano: null }

test('sem sessão (negou no Google ou falhou): volta pra entrar com aviso', () => {
  assert.equal(afterOAuth({ ...base, hasSession: false }), '/entrar?erro=oauth')
})

test('quem nunca assinou completa o cadastro, levando o plano escolhido', () => {
  assert.equal(afterOAuth({ ...base, plano: 'basic' }), '/registrar/completar?plano=basic')
  assert.equal(afterOAuth(base), '/registrar/completar?plano=premium')
})

test('quem é da equipe de uma barbearia não cria outra barbearia', () => {
  assert.equal(afterOAuth({ ...base, isMember: true }), '/dashboard')
})

test('conta pendente vai pagar, no plano escolhido ou no da conta', () => {
  assert.equal(afterOAuth({ ...base, account: { status: 'pending', plan: null }, plano: 'premium' }), '/pagamento?plano=premium')
  assert.equal(afterOAuth({ ...base, account: { status: 'pending', plan: 'basic' } }), '/pagamento?plano=basic')
  assert.equal(afterOAuth({ ...base, account: { status: 'pending', plan: null } }), '/pagamento?plano=pro')
})

test('conta que já existe segue pro painel, que decide pelo estado da assinatura', () => {
  for (const status of ['active', 'trial', 'cancelling', 'past_due', 'cancelled']) {
    assert.equal(afterOAuth({ ...base, account: { status, plan: 'pro' } }), '/dashboard')
  }
})

test('plano da URL só vale se for um dos três', () => {
  assert.equal(asPlan('premium'), 'premium')
  assert.equal(asPlan('<script>'), null)
  assert.equal(asPlan(null), null)
})
