// Substitui: src/services/appointmentService.ts (in-memory array)
import { supabase } from '@/lib/supabase'
import type { Tables, TablesInsert, TablesUpdate } from '@/types/database'
import type { MonthRevenue } from '@/types/tenant'
import { localISO } from '@/lib/month'

export type AppointmentRow = Tables<'appointments'>
export type AppointmentInsert = TablesInsert<'appointments'>

interface RevenueRow {
  date: string
  price: number | null
  service_category: string | null
  barber_id: string | null
  barber_name: string | null
}

/**
 * Horários que viram receita: concluídos + "faltou" que o cliente já tinha
 * pagado online (a barbearia ficou com o valor). Falta sem pagamento não entra.
 */
async function revenueRows(barbershopId: string, fromDate: string, toDate?: string): Promise<RevenueRow[]> {
  const cols = 'id, date, price, service_category, barber_id, barber_name'
  const [done, noShow] = await Promise.all([
    supabase.from('appointments').select(cols)
      .eq('barbershop_id', barbershopId).eq('status', 'done')
      .gte('date', fromDate).lte('date', toDate ?? '9999-12-31').not('price', 'is', null),
    supabase.from('appointments').select(cols)
      .eq('barbershop_id', barbershopId).eq('status', 'no_show')
      .gte('date', fromDate).lte('date', toDate ?? '9999-12-31').not('price', 'is', null),
  ])
  if (done.error) throw done.error
  if (noShow.error) throw noShow.error

  let paidNoShow: RevenueRow[] = []
  const ids = (noShow.data ?? []).map(r => r.id)
  if (ids.length) {
    const { data: paid, error } = await supabase
      .from('online_payments').select('appointment_id')
      .eq('status', 'pago').in('appointment_id', ids)
    if (error) throw error
    const paidIds = new Set((paid ?? []).map(p => p.appointment_id))
    paidNoShow = (noShow.data ?? []).filter(r => paidIds.has(r.id))
  }
  return [...(done.data ?? []), ...paidNoShow]
}

export interface SeriesResult { created: AppointmentRow[]; skipped: { date: string; reason: string }[] }

/** O que se copia de um horário pra outro dentro da série (tudo menos data e status). */
export type SeriesTemplate = Pick<AppointmentInsert,
  'barbershop_id' | 'client_name' | 'client_phone' | 'client_email' | 'service_id' | 'service_ids' |
  'service_name' | 'service_category' | 'barber_id' | 'barber_name' | 'time' | 'duration_min' | 'price' | 'notes'>

const templateOf = (r: AppointmentRow): SeriesTemplate => ({
  barbershop_id: r.barbershop_id, client_name: r.client_name, client_phone: r.client_phone,
  client_email: r.client_email, service_id: r.service_id, service_ids: r.service_ids,
  service_name: r.service_name, service_category: r.service_category, barber_id: r.barber_id,
  barber_name: r.barber_name, time: r.time, duration_min: r.duration_min, price: r.price, notes: r.notes,
})

/** Insere uma data por vez: a que bater com outro horário ou cair fora do expediente é pulada. */
async function insertSeries(t: SeriesTemplate, dates: string[], recurrenceId: string, everyDays: number, anchorDate: string): Promise<SeriesResult> {
  const created: AppointmentRow[] = []
  const skipped: { date: string; reason: string }[] = []
  for (const date of dates) {
    const { data, error } = await supabase.from('appointments').insert({
      ...t, date, status: 'confirmed', recurrence_id: recurrenceId, recurrence_every_days: everyDays,
    }).select().single()
    if (error) {
      const msg = `${error.code ?? ''} ${error.message ?? ''}`
      skipped.push({ date, reason: /bloqueado na agenda/i.test(msg) ? 'agenda bloqueada' : /23P01|no_overlap/.test(msg) ? 'horário ocupado' : /expediente|fechamento/i.test(msg) ? 'fora do expediente' : 'não deu pra marcar' })
    } else if (data) created.push(data)
  }
  // Reserva: o site trata esse horário como ocupado em toda data do ritmo, até "Parar"
  if (created.length > 0) {
    const { error } = await supabase.from('fixed_slots').upsert({
      id: recurrenceId, barbershop_id: t.barbershop_id, barber_id: t.barber_id ?? null,
      anchor_date: anchorDate, every_days: everyDays, time: String(t.time).slice(0, 5),
      duration_min: t.duration_min ?? 30, client_name: t.client_name, active: true, stopped_at: null,
    })
    if (error) throw error
  }
  return { created, skipped }
}

export const appointmentRepository = {
  /** Só o que o calendário do mês precisa pra contar. Pagina: o Supabase corta em 1000 linhas. */
  async listMonthMarks(barbershopId: string, month: string) {
    const [y, m] = month.split('-').map(Number)
    const last = `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`
    const rows: Pick<AppointmentRow, 'date' | 'barber_id' | 'status'>[] = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from('appointments')
        .select('date, barber_id, status')
        .eq('barbershop_id', barbershopId)
        .gte('date', `${month}-01`).lte('date', last)
        .order('id')
        .range(from, from + 999)
      if (error) throw error
      rows.push(...(data ?? []))
      if ((data?.length ?? 0) < 1000) return rows
    }
  },

  async listByBarbershop(barbershopId: string, date?: string): Promise<AppointmentRow[]> {
    let query = supabase
      .from('appointments')
      .select('*')
      .eq('barbershop_id', barbershopId)
      .order('date')
      .order('time')

    if (date) query = query.eq('date', date)

    const { data, error } = await query
    if (error) throw error
    return data ?? []
  },

  async listByUser(userId: string): Promise<AppointmentRow[]> {
    const { data, error } = await supabase
      .from('appointments')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false })
    if (error) throw error
    return data ?? []
  },

  async listByContact(barbershopId: string, email?: string, phone?: string): Promise<AppointmentRow[]> {
    let query = supabase
      .from('appointments')
      .select('*')
      .eq('barbershop_id', barbershopId)

    if (email && phone) {
      query = query.or(`client_email.ilike.${email},client_phone.eq.${phone}`)
    } else if (email) {
      query = query.ilike('client_email', email)
    } else if (phone) {
      query = query.eq('client_phone', phone)
    }

    const { data, error } = await query.order('date', { ascending: false })
    if (error) throw error
    return data ?? []
  },

  async create(input: AppointmentInsert): Promise<AppointmentRow> {
    const { data, error } = await supabase
      .from('appointments')
      .insert(input)
      .select()
      .single()
    if (error) throw error
    return data
  },

  async updateStatus(id: string, status: AppointmentRow['status']): Promise<AppointmentRow> {
    const { data, error } = await supabase
      .from('appointments')
      .update({ status } as TablesUpdate<'appointments'>)
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data
  },

  /** Editar pelo painel: serviços, preço, tempo, barbeiro, dia e hora. */
  async updateDetails(id: string, patch: Pick<TablesUpdate<'appointments'>,
    'service_name' | 'service_ids' | 'service_category' | 'price' | 'duration_min' | 'barber_id' | 'barber_name' | 'date' | 'time'>,
  ): Promise<AppointmentRow> {
    const { data, error } = await supabase
      .from('appointments')
      .update(patch)
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data
  },

  /** Muda dia, hora e/ou barbeiro. Cliente fixo: só aquele dia (ver a função no banco). */
  async transfer(id: string, to: { date: string; time: string; barberId: string }): Promise<AppointmentRow> {
    const { data, error } = await supabase.rpc('transfer_appointment', {
      p_id: id, p_date: to.date, p_time: to.time, p_barber_id: to.barberId || null,
    })
    if (error) throw error
    return data
  },

  /** Apaga de vez. Devolve quantos saíram: RLS só deixa dono/admin, e pra
   *  quem não pode o Supabase não dá erro — só apaga 0. */
  async remove(ids: string[]): Promise<number> {
    if (!ids.length) return 0
    const { data, error } = await supabase
      .from('appointments')
      .delete()
      .in('id', ids)
      .select('id')
    if (error) throw error
    return data?.length ?? 0
  },

  /** Marca que a equipe pediu avaliação no Google pra esse atendimento. */
  async setReviewRequested(id: string): Promise<AppointmentRow> {
    const { data, error } = await supabase
      .from('appointments')
      .update({ review_requested_at: new Date().toISOString() } as TablesUpdate<'appointments'>)
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data
  },

  /**
   * Cliente fixo: cria as próximas datas copiando o horário base. Cada data
   * entra sozinha — se uma bater com outro horário (ou cair fora do
   * expediente), pula e segue. O horário base entra na série também.
   */
  async createSeries(baseId: string, dates: string[], everyDays: number): Promise<SeriesResult> {
    const { data: base, error: readErr } = await supabase.from('appointments').select('*').eq('id', baseId).single()
    if (readErr) throw readErr
    const recurrenceId = crypto.randomUUID()
    const result = await insertSeries(templateOf(base), dates, recurrenceId, everyDays, base.date)
    // O horário base só vira "fixo" se alguma repetição entrou de fato
    if (result.created.length > 0) {
      const { error: baseErr } = await supabase
        .from('appointments')
        .update({ recurrence_id: recurrenceId, recurrence_every_days: everyDays } as TablesUpdate<'appointments'>)
        .eq('id', base.id)
      if (baseErr) throw baseErr
    }
    return result
  },

  /** Cliente fixo cadastrado direto (tela Clientes fixos), sem horário de origem. */
  async createFixed(template: SeriesTemplate, dates: string[], everyDays: number): Promise<SeriesResult> {
    return insertSeries(template, dates, crypto.randomUUID(), everyDays, dates[0])
  },

  /** Mais datas numa série que já existe, copiando o último horário dela. */
  async extendSeries(recurrenceId: string, dates: string[]): Promise<SeriesResult> {
    const { data: last, error } = await supabase.from('appointments').select('*')
      .eq('recurrence_id', recurrenceId).order('date', { ascending: false }).limit(1).single()
    if (error) throw error
    return insertSeries(templateOf(last), dates, recurrenceId, last.recurrence_every_days ?? 7, last.date)
  },

  /** Cria os horários dos fixos que faltam nas próximas semanas. Devolve quantos criou. */
  async ensureFixed(barbershopId: string): Promise<number> {
    const { data, error } = await supabase.rpc('ensure_fixed_appointments', { p_barbershop_id: barbershopId })
    if (error) throw error
    return data ?? 0
  },

  /** Ids das reservas de cliente fixo ainda ativas (tela Clientes fixos). */
  async activeFixedSlotIds(barbershopId: string): Promise<Set<string>> {
    const { data, error } = await supabase.from('fixed_slots').select('id').eq('barbershop_id', barbershopId).eq('active', true)
    if (error) throw error
    return new Set((data ?? []).map(r => r.id))
  },

  /** Tudo que está em aberto de uma data em diante (tela Folgas e bloqueios). */
  async listOpenFrom(barbershopId: string, fromDate: string): Promise<AppointmentRow[]> {
    const { data, error } = await supabase.from('appointments').select('*')
      .eq('barbershop_id', barbershopId).in('status', ['pending', 'confirmed'])
      .gte('date', fromDate).order('date').order('time').limit(1000)
    if (error) throw error
    return data ?? []
  },

  /** Horários de clientes fixos a partir de `fromDate` (tela Clientes fixos). */
  async listRecurring(barbershopId: string, fromDate: string): Promise<AppointmentRow[]> {
    const { data, error } = await supabase.from('appointments').select('*')
      .eq('barbershop_id', barbershopId).not('recurrence_id', 'is', null)
      .gte('date', fromDate).order('date').order('time')
    if (error) throw error
    return data ?? []
  },

  /** Para a série: cancela os horários futuros (depois de `afterDate`) ainda abertos. */
  async stopSeries(recurrenceId: string, afterDate: string): Promise<number> {
    // Primeiro solta a reserva: mesmo se algum horário pago travar o cancelamento,
    // o site já volta a oferecer as semanas sem horário criado
    const { error: slotErr } = await supabase.from('fixed_slots')
      .update({ active: false, stopped_at: new Date().toISOString() }).eq('id', recurrenceId)
    if (slotErr) throw slotErr
    const { data, error } = await supabase
      .from('appointments')
      .update({ status: 'cancelled' } as TablesUpdate<'appointments'>)
      .eq('recurrence_id', recurrenceId)
      .gt('date', afterDate)
      .in('status', ['pending', 'confirmed'])
      .select('id')
    if (error) throw error
    return data?.length ?? 0
  },

  async setReminded(id: string, reminded: boolean): Promise<AppointmentRow> {
    const { data, error } = await supabase
      .from('appointments')
      .update({ reminded_at: reminded ? new Date().toISOString() : null } as TablesUpdate<'appointments'>)
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data
  },

  async addRating(id: string, rating: number, review?: string): Promise<AppointmentRow> {
    const { data, error } = await supabase
      .from('appointments')
      .update({ rating, review: review ?? null } as TablesUpdate<'appointments'>)
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data
  },

  async delete(id: string): Promise<void> {
    const { error } = await supabase.from('appointments').delete().eq('id', id)
    if (error) throw error
  },

  async getFinancials(barbershopId: string, months = 6): Promise<{
    byMonth: MonthRevenue[]
    byBarber: { barberId: string; barberName: string; total: number; count: number }[]
    /** Receita por mês e por barbeiro ('YYYY-MM' → barberId → R$), pra comissão mês a mês */
    byMonthBarber: Record<string, Record<string, number>>
    totalRevenue: number
    totalCount: number
    avgTicket: number
  }> {
    const from = new Date()
    from.setMonth(from.getMonth() - months)
    from.setDate(1)

    const rows = await revenueRows(barbershopId, localISO(from))

    const PT_MONTHS = [
      'Janeiro','Fevereiro','Março','Abril','Maio','Junho',
      'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro',
    ]

    const byMonthMap = new Map<string, { total: number; count: number; byCategory: Record<string, number> }>()
    const byBarberMap = new Map<string, { barberName: string; total: number; count: number }>()
    const byMonthBarber: Record<string, Record<string, number>> = {}

    for (const row of rows) {
      const price = Number(row.price) || 0
      const month = row.date.slice(0, 7)

      // por mês
      if (!byMonthMap.has(month)) byMonthMap.set(month, { total: 0, count: 0, byCategory: {} })
      const m = byMonthMap.get(month)!
      m.total += price
      m.count += 1
      const cat = row.service_category ?? 'Outros'
      m.byCategory[cat] = (m.byCategory[cat] ?? 0) + price

      // por barbeiro
      const bid = row.barber_id ?? 'unknown'
      if (!byBarberMap.has(bid)) byBarberMap.set(bid, { barberName: row.barber_name ?? 'A definir', total: 0, count: 0 })
      const b = byBarberMap.get(bid)!
      b.total += price
      b.count += 1
      byMonthBarber[month] ??= {}
      byMonthBarber[month][bid] = (byMonthBarber[month][bid] ?? 0) + price
    }

    const byMonth = Array.from(byMonthMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, d]) => {
        const mm = parseInt(month.slice(5, 7), 10)
        return {
          month,
          label: PT_MONTHS[mm - 1],
          total: Math.round(d.total * 100) / 100,
          byCategory: Object.fromEntries(
            Object.entries(d.byCategory).map(([k, v]) => [k, Math.round(v * 100) / 100])
          ),
        }
      })

    const byBarber = Array.from(byBarberMap.entries())
      .map(([barberId, d]) => ({ barberId, barberName: d.barberName, total: Math.round(d.total * 100) / 100, count: d.count }))
      .sort((a, b) => b.total - a.total)

    const totalRevenue = byMonth.reduce((s, m) => s + m.total, 0)
    const totalCount = rows.length
    const avgTicket = totalCount > 0 ? Math.round((totalRevenue / totalCount) * 100) / 100 : 0

    return { byMonth, byBarber, byMonthBarber, totalRevenue, totalCount, avgTicket }
  },

  /** Receita e atendimentos por barbeiro entre duas datas (inclusive) — fechamento da semana. */
  async revenueByBarber(barbershopId: string, from: string, to: string): Promise<Record<string, { revenue: number; count: number }>> {
    const rows = await revenueRows(barbershopId, from, to)
    const out: Record<string, { revenue: number; count: number }> = {}
    for (const r of rows) {
      const id = r.barber_id ?? 'unknown'
      out[id] ??= { revenue: 0, count: 0 }
      out[id].revenue += Number(r.price) || 0
      out[id].count += 1
    }
    return out
  },

  async getMonthlyRevenue(barbershopId: string): Promise<MonthRevenue[]> {
    // Busca agendamentos concluídos dos últimos 3 meses com price preenchido
    const from = new Date()
    from.setMonth(from.getMonth() - 3)
    from.setDate(1)

    const data = await revenueRows(barbershopId, localISO(from))

    const PT_MONTHS = [
      'Janeiro','Fevereiro','Março','Abril','Maio','Junho',
      'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro',
    ]

    // Agrega por mês em TypeScript (evita RPC)
    const byMonth = new Map<string, { total: number; byCategory: Record<string, number> }>()

    for (const row of data) {
      const month = row.date.slice(0, 7) // 'YYYY-MM'
      if (!byMonth.has(month)) byMonth.set(month, { total: 0, byCategory: {} })
      const entry = byMonth.get(month)!
      const price = Number(row.price) || 0
      entry.total += price
      const cat = row.service_category ?? 'Outros'
      entry.byCategory[cat] = (entry.byCategory[cat] ?? 0) + price
    }

    return Array.from(byMonth.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, d]) => {
        const mm = parseInt(month.slice(5, 7), 10)
        return {
          month,
          label: PT_MONTHS[mm - 1],
          total: Math.round(d.total * 100) / 100,
          byCategory: Object.fromEntries(
            Object.entries(d.byCategory).map(([k, v]) => [k, Math.round(v * 100) / 100])
          ),
        }
      })
  },
}
