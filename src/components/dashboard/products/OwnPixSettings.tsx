// Configurações › Vendas no site › Pix na sua chave.
// Pra quem não usa o Mercado Pago: o dinheiro vai direto pro banco, sem taxa,
// mas a confirmação é manual. Só dono/admin (trocar a chave muda o destino).
import { useEffect, useState, type FormEvent } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from '@/hooks/use-toast'
import { ownPixRepository, type ShopPixKey } from '@/repositories/ownPixRepository'
import { normalizePixKey, PIX_KEY_TYPES, type PixKeyType } from '@/lib/pixKey'

const EMPTY: ShopPixKey = { keyType: 'random', pixKey: '', holderName: '', city: '' }

const OwnPixSettings = ({ barbershopId, canEdit }: { barbershopId: string; canEdit: boolean }) => {
  const [form, setForm] = useState<ShopPixKey>(EMPTY)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmRemove, setConfirmRemove] = useState(false)

  useEffect(() => {
    if (!canEdit) return
    let alive = true
    ownPixRepository.getKey(barbershopId)
      .then(k => { if (alive && k) { setForm(k); setSaved(true) } })
      .catch(() => { /* formulário vazio */ })
    return () => { alive = false }
  }, [barbershopId, canEdit])

  if (!canEdit) return null

  const set = <K extends keyof ShopPixKey>(field: K, value: ShopPixKey[K]) => {
    setForm(f => ({ ...f, [field]: value }))
    setError('')
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    const key = normalizePixKey(form.keyType, form.pixKey)
    if (!key) { setError('Essa chave não confere com o tipo escolhido.'); return }
    const next = { ...form, pixKey: key, holderName: form.holderName.trim(), city: form.city.trim() }
    if (next.holderName.length < 2 || next.city.length < 2) { setError('Preencha o nome e a cidade.'); return }
    setBusy(true)
    try {
      await ownPixRepository.saveKey(barbershopId, next)
      setForm(next)
      setSaved(true)
      toast({ title: 'Chave Pix salva' })
    } catch {
      toast({ title: 'Não deu pra salvar a chave. Tente de novo.', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!confirmRemove) { setConfirmRemove(true); return }
    setBusy(true)
    try {
      await ownPixRepository.removeKey(barbershopId)
      setForm(EMPTY)
      setSaved(false)
      toast({ title: 'Chave Pix removida' })
    } catch {
      toast({ title: 'Não deu pra remover. Tente de novo.', variant: 'destructive' })
    } finally {
      setBusy(false)
      setConfirmRemove(false)
    }
  }

  const input = 'w-full bg-[#161616] border border-[#262626] rounded-md px-3 py-2.5 text-white text-base sm:text-sm font-body focus:outline-none focus:border-[#444]'
  const label = 'block text-white/60 text-xs font-body mb-1.5'

  return (
    <form onSubmit={e => void save(e)} className="space-y-3 border-t border-white/5 pt-5">
      <div>
        <p className="text-white text-sm font-semibold font-body">Pix na sua chave</p>
        <p className="text-white/60 text-xs font-body mt-0.5 leading-relaxed">
          Pra receber Pix sem Mercado Pago e sem taxa: o cliente vê o QR Code com o valor e o dinheiro vai direto pro seu
          banco. O sistema não sabe quando cai, então confira no banco e toque em “O Pix caiu” no pedido. Não confie só no
          comprovante. Se o Mercado Pago estiver conectado e ligado, o site usa o Mercado Pago.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="pix-type" className={label}>Tipo de chave</label>
          <select id="pix-type" value={form.keyType} onChange={e => set('keyType', e.target.value as PixKeyType)} className={input}>
            {PIX_KEY_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="pix-key" className={label}>Chave</label>
          <input id="pix-key" value={form.pixKey} onChange={e => set('pixKey', e.target.value.slice(0, 80))} autoComplete="off"
            placeholder={PIX_KEY_TYPES.find(t => t.id === form.keyType)?.example} className={input} />
        </div>
        <div>
          <label htmlFor="pix-holder" className={label}>Nome do dono da conta</label>
          <input id="pix-holder" value={form.holderName} onChange={e => set('holderName', e.target.value.slice(0, 60))} className={input} />
        </div>
        <div>
          <label htmlFor="pix-city" className={label}>Cidade</label>
          <input id="pix-city" value={form.city} onChange={e => set('city', e.target.value.slice(0, 40))} className={input} />
        </div>
      </div>
      <p className="text-white/65 text-xs font-body">A chave aparece pro cliente que vai pagar. Se não quiser mostrar CPF ou celular, use a chave aleatória.</p>
      {error && <p role="alert" className="text-red-300 text-sm font-body">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy || !form.pixKey.trim()}
          className="flex items-center gap-2 px-4 py-2.5 rounded-md text-sm font-semibold font-body bg-amber-500 text-black hover:bg-amber-400 disabled:opacity-50">
          {busy && <Loader2 className="w-4 h-4 animate-spin" />}Salvar chave Pix
        </button>
        {saved && (
          <button type="button" onClick={() => void remove()} onBlur={() => setConfirmRemove(false)} disabled={busy}
            className={`px-3 py-2 rounded-md text-xs font-body border ${confirmRemove ? 'border-red-500/50 bg-red-500/10 text-red-300' : 'border-[#2a2a2a] text-white/70 hover:text-red-300'}`}>
            {confirmRemove ? 'Toque de novo pra remover' : 'Remover chave'}
          </button>
        )}
      </div>
    </form>
  )
}

export default OwnPixSettings
