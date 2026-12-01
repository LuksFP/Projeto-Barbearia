import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildPixPayload, crc16, normalizePixKey } from '../src/lib/pixKey'

test('CRC16 do padrão (CCITT-FALSE)', () => {
  assert.equal(crc16('123456789'), '29B1')
})

test('sem valor, bate com o exemplo do manual do Banco Central', () => {
  assert.equal(
    buildPixPayload({ key: '123e4567-e12b-12d1-a456-426655440000', name: 'Fulano de Tal', city: 'BRASILIA' }),
    '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D',
  )
})

test('leva o valor com duas casas e fecha com o CRC do conteúdo', () => {
  const p = buildPixPayload({ key: 'a@b.com', name: 'Zé', city: 'Guarujá', amount: 40 })
  assert.ok(p.includes('540540.00'))
  assert.equal(p.slice(-4), crc16(p.slice(0, -4)))
})

test('nome e cidade saem sem acento e no tamanho do padrão', () => {
  const p = buildPixPayload({ key: 'a@b.com', name: 'José da Conceição Barbearia Ltda ME', city: 'São José dos Campos' })
  assert.ok(p.includes('5925Jose da Conceicao Barbear'))
  assert.ok(p.includes('6015Sao Jose dos Ca'))
})

test('chave: cada tipo vira o formato que o banco espera', () => {
  assert.equal(normalizePixKey('cpf', '529.982.247-25'), '52998224725')
  assert.equal(normalizePixKey('cnpj', '11.222.333/0001-81'), '11222333000181')
  assert.equal(normalizePixKey('phone', '(13) 99999-8888'), '+5513999998888')
  assert.equal(normalizePixKey('phone', '+55 13 99999-8888'), '+5513999998888')
  assert.equal(normalizePixKey('email', ' Joao@Email.com '), 'joao@email.com')
  assert.equal(normalizePixKey('random', '123E4567-E12B-12D3-A456-426655440000'), '123e4567-e12b-12d3-a456-426655440000')
})

test('chave errada é recusada (dinheiro iria pra lugar nenhum)', () => {
  assert.equal(normalizePixKey('cpf', '529.982.247-26'), null)   // dígito verificador
  assert.equal(normalizePixKey('cpf', '111.111.111-11'), null)
  assert.equal(normalizePixKey('cnpj', '11.222.333/0001-82'), null)
  assert.equal(normalizePixKey('phone', '99999-8888'), null)      // sem DDD
  assert.equal(normalizePixKey('email', 'joao@'), null)
  assert.equal(normalizePixKey('random', 'abc'), null)
})
