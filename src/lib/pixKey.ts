// Pix na chave do próprio barbeiro: confere a chave e monta o "copia e cola"
// (BR Code estático do Banco Central) já com o valor. Não passa por gateway,
// então ninguém avisa o sistema quando o dinheiro cai.

export type PixKeyType = 'cpf' | 'cnpj' | 'phone' | 'email' | 'random'

export const PIX_KEY_TYPES: { id: PixKeyType; label: string; example: string }[] = [
  { id: 'random', label: 'Chave aleatória', example: '123e4567-e89b-12d3-a456-426614174000' },
  { id: 'phone', label: 'Celular', example: '(13) 99999-8888' },
  { id: 'email', label: 'E-mail', example: 'voce@exemplo.com' },
  { id: 'cpf', label: 'CPF', example: '000.000.000-00' },
  { id: 'cnpj', label: 'CNPJ', example: '00.000.000/0000-00' },
]

const checkDigit = (digits: string, weights: number[]) => {
  const r = weights.reduce((a, w, i) => a + Number(digits[i]) * w, 0) % 11
  return r < 2 ? 0 : 11 - r
}

function validDocument(d: string, size: 11 | 14): boolean {
  if (d.length !== size || /^(\d)\1+$/.test(d)) return false
  const weights = (n: number) => Array.from({ length: n }, (_, i) =>
    size === 11 ? n + 1 - i : ((n - 1 - i) % 8) + 2)
  return checkDigit(d, weights(size - 2)) === Number(d[size - 2])
    && checkDigit(d, weights(size - 1)) === Number(d[size - 1])
}

/** Chave no formato que o banco espera; null = inválida. */
export function normalizePixKey(type: PixKeyType, raw: string): string | null {
  const s = raw.trim()
  const digits = s.replace(/\D/g, '')
  if (type === 'cpf') return validDocument(digits, 11) ? digits : null
  if (type === 'cnpj') return validDocument(digits, 14) ? digits : null
  if (type === 'phone') {
    const local = digits.length > 11 && digits.startsWith('55') ? digits.slice(2) : digits
    return /^[1-9]{2}9\d{8}$/.test(local) ? `+55${local}` : null
  }
  const low = s.toLowerCase()
  if (type === 'email') return low.length <= 77 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(low) ? low : null
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(low) ? low : null
}

export function crc16(text: string): string {
  let crc = 0xffff
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i) << 8
    for (let b = 0; b < 8; b++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

const field = (id: string, value: string) => `${id}${String(value.length).padStart(2, '0')}${value}`

/** Sem acento e sem símbolo, no tamanho máximo do campo. */
const plain = (s: string, max: number) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 .-]/g, '').trim().slice(0, max).trim()

export function buildPixPayload(p: { key: string; name: string; city: string; amount?: number }): string {
  const body = [
    field('00', '01'),
    field('26', field('00', 'br.gov.bcb.pix') + field('01', p.key)),
    field('52', '0000'),
    field('53', '986'),
    p.amount ? field('54', p.amount.toFixed(2)) : '',
    field('58', 'BR'),
    field('59', plain(p.name, 25) || 'Barbearia'),
    field('60', plain(p.city, 15) || 'BRASIL'),
    field('62', field('05', '***')),
    '6304',
  ].join('')
  return body + crc16(body)
}
