// Pix na chave do próprio barbeiro (sem gateway). O pedido fica "a conferir"
// até alguém da equipe ver o dinheiro no banco e confirmar.
import { supabase } from '@/lib/supabase'
import { supabasePublic } from '@/lib/supabase-public'
import { isRealBarbershopId } from '@/lib/placeOrder'
import { buildPixPayload, type PixKeyType } from '@/lib/pixKey'
import type { PayTarget } from './onlinePaymentRepository'

export interface ShopPixKey { keyType: PixKeyType; pixKey: string; holderName: string; city: string }
export interface OwnPixCharge {
  id: string
  orderId: string | null
  appointmentId: string | null
  amount: number
  confirmed: boolean
}
export interface OwnPixCode { payload: string; holderName: string; amount: number }

// Demo: tudo no navegador, compartilhado entre o site e o painel demo
const DEMO_KEY = 'barberos:pix-proprio-demo:v1'
type DemoCharge = OwnPixCharge & { barbershopId: string }
interface DemoState { keys: Record<string, ShopPixKey>; charges: DemoCharge[] }
const demoLoad = (): DemoState => {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(DEMO_KEY) ?? 'null')
    if (raw && typeof raw === 'object' && 'keys' in raw && 'charges' in raw) return raw as DemoState
  } catch { /* storage bloqueado: começa vazio */ }
  return { keys: {}, charges: [] }
}
const demoSave = (s: DemoState) => { try { localStorage.setItem(DEMO_KEY, JSON.stringify(s)) } catch { /* ignora */ } }

export const ownPixRepository = {
  /** Site: oferece Pix na chave do barbeiro? (nunca junto com o Mercado Pago) */
  async shopAccepts(barbershopId: string): Promise<boolean> {
    if (!isRealBarbershopId(barbershopId)) return !!demoLoad().keys[barbershopId]
    const { data, error } = await supabasePublic.rpc('public_shop_pays_own_pix', { p_barbershop_id: barbershopId })
    return !error && data === true // na dúvida, paga no local
  },

  async createCharge(t: PayTarget): Promise<OwnPixCode> {
    if (!isRealBarbershopId(t.barbershopId)) {
      const s = demoLoad()
      const k = s.keys[t.barbershopId]
      if (!k) throw new Error('Essa barbearia não recebe Pix pelo site')
      s.charges = [...s.charges.filter(c => !(c.orderId && c.orderId === t.orderId) && !(c.appointmentId && c.appointmentId === t.appointmentId)), {
        id: `demo-ownpix-${crypto.randomUUID()}`, barbershopId: t.barbershopId, orderId: t.orderId ?? null,
        appointmentId: t.appointmentId ?? null, amount: t.amount, confirmed: false,
      }]
      demoSave(s)
      // Código sem valor de propósito: demonstração não pode receber dinheiro de ninguém
      return { payload: 'DEMONSTRACAO-SEM-VALOR', holderName: k.holderName, amount: t.amount }
    }
    const { data, error } = await supabasePublic.rpc('public_own_pix_charge', {
      p_phone: t.phone, p_appointment_id: t.appointmentId ?? null, p_order_id: t.orderId ?? null,
    })
    if (error) throw new Error(error.message)
    const row = data?.[0]
    if (!row) throw new Error('Não deu pra gerar o Pix agora.')
    const amount = Number(row.amount)
    return {
      payload: buildPixPayload({ key: row.pix_key, name: row.holder_name, city: row.city, amount }),
      holderName: row.holder_name,
      amount,
    }
  },

  async getKey(barbershopId: string): Promise<ShopPixKey | null> {
    if (!isRealBarbershopId(barbershopId)) return demoLoad().keys[barbershopId] ?? null
    const { data, error } = await supabase.from('shop_pix_keys')
      .select('key_type, pix_key, holder_name, city').eq('barbershop_id', barbershopId).maybeSingle()
    if (error) throw error
    return data ? { keyType: data.key_type as PixKeyType, pixKey: data.pix_key, holderName: data.holder_name, city: data.city } : null
  },

  async saveKey(barbershopId: string, k: ShopPixKey): Promise<void> {
    if (!isRealBarbershopId(barbershopId)) {
      const s = demoLoad(); s.keys[barbershopId] = k; demoSave(s); return
    }
    const { error } = await supabase.from('shop_pix_keys').upsert({
      barbershop_id: barbershopId, key_type: k.keyType, pix_key: k.pixKey,
      holder_name: k.holderName, city: k.city, updated_at: new Date().toISOString(),
    })
    if (error) throw error
  },

  async removeKey(barbershopId: string): Promise<void> {
    if (!isRealBarbershopId(barbershopId)) {
      const s = demoLoad(); delete s.keys[barbershopId]; demoSave(s); return
    }
    const { error } = await supabase.from('shop_pix_keys').delete().eq('barbershop_id', barbershopId)
    if (error) throw error
  },

  async listForShop(barbershopId: string): Promise<OwnPixCharge[]> {
    if (!isRealBarbershopId(barbershopId)) return demoLoad().charges.filter(c => c.barbershopId === barbershopId)
    const { data, error } = await supabase.from('own_pix_charges')
      .select('id, order_id, appointment_id, amount, confirmed_at')
      .eq('barbershop_id', barbershopId).order('created_at', { ascending: false }).limit(500)
    if (error) throw error
    return (data ?? []).map(r => ({
      id: r.id, orderId: r.order_id, appointmentId: r.appointment_id,
      amount: Number(r.amount), confirmed: r.confirmed_at !== null,
    }))
  },

  async setConfirmed(chargeId: string, confirmed: boolean): Promise<void> {
    if (chargeId.startsWith('demo-ownpix-')) {
      const s = demoLoad()
      s.charges = s.charges.map(c => (c.id === chargeId ? { ...c, confirmed } : c))
      demoSave(s)
      return
    }
    const { error } = await supabase.rpc('set_own_pix_confirmed', { p_charge_id: chargeId, p_confirmed: confirmed })
    if (error) throw error
  },
}
