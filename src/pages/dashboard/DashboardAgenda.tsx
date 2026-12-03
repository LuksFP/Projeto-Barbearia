import { errorText } from '@/lib/errors'
import { formatPhoneBR } from '@/lib/phone'
import { useState, useEffect, useMemo, useRef } from 'react'
import { Crown, Clock, CheckCircle2, AlertCircle, XCircle, Trash2, Plus, ArrowRightLeft, ChevronDown, Loader2, X, Check, MessageCircle, UserX, Pencil, Split } from 'lucide-react'
import { useTenant } from '@/contexts/TenantContext'
import { appointmentRepository } from '@/repositories/appointmentRepository'
import { mapAppointment } from '@/contexts/TenantContext'
import { isDemoMode, getDemoPlan, getDemoAppointments } from '@/lib/demo'
import { addDemoBooking, updateDemoBooking, removeDemoBookings, onDemoBookingsChange, listDemoBookings, upsertDemoBooking } from '@/lib/demoBookings'
import AppointmentExtras from '@/components/dashboard/agenda/AppointmentExtras'
import RepeatDialog from '@/components/dashboard/agenda/RepeatDialog'
import WaitlistPanel from '@/components/dashboard/agenda/WaitlistPanel'
import AppointmentMenu from '@/components/dashboard/agenda/AppointmentMenu'
import MonthCalendar from '@/components/dashboard/agenda/MonthCalendar'
import TransferDialog, { type TransferTarget } from '@/components/dashboard/agenda/TransferDialog'
import { transferLabel } from '@/lib/transfer'
import { localISO } from '@/lib/month'
import { motion, AnimatePresence } from 'framer-motion'
import type { BarbershopAppointment } from '@/types/tenant'
import { toast } from '@/hooks/use-toast'
import { barberHours, buildDaySlots, busyRanges, hasStarted, isTimeAvailable, toMin, toHHMM } from '@/lib/scheduling'
import { blockApplies, blockRanges } from '@/lib/blocks'
import { useScheduleBlocks } from '@/hooks/useScheduleBlocks'
import { useShopFeatures } from '@/hooks/useShopFeatures'
import { manageUrl } from '@/lib/extras'
import { CalendarOff } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAppointmentsLive } from '@/hooks/useAppointmentsLive'
import { buildBookingConfirmation, waUrl } from '@/lib/whatsapp'
import { onlinePaymentRepository, payWay, type OnlinePayment } from '@/repositories/onlinePaymentRepository'
import PayWayBadge from '@/components/dashboard/PayWayBadge'
import PaymentBreakdown from '@/components/dashboard/PaymentBreakdown'
import { useShopPaysOnline } from '@/hooks/useShopPaysOnline'
import { useOwnPix } from '@/hooks/useOwnPix'
import OwnPixStatus from '@/components/dashboard/OwnPixStatus'
import { normalizeTime, remainingAfterSplit, servicesFromLabel, summarize, type EditService } from '@/lib/appointmentEdit'

const STATUS_CONFIG = {
  done:      { label: 'Concluído', color: 'text-emerald-400', bg: 'bg-emerald-400/10 border-emerald-400/20', icon: CheckCircle2 },
  confirmed: { label: 'Confirmado', color: 'text-amber-400',  bg: 'bg-amber-400/10 border-amber-400/20',  icon: Clock },
  pending:   { label: 'Pendente',   color: 'text-white/70',   bg: 'bg-white/5 border-white/10',            icon: AlertCircle },
  cancelled: { label: 'Cancelado',  color: 'text-red-400',    bg: 'bg-red-400/10 border-red-400/20',       icon: XCircle },
  no_show:   { label: 'Faltou',     color: 'text-orange-300', bg: 'bg-orange-400/10 border-orange-400/25', icon: UserX },
}

const STATUS_TRANSITIONS: Record<string, { label: string; next: string }[]> = {
  pending:   [{ label: 'Confirmar', next: 'confirmed' }, { label: 'Faltou', next: 'no_show' }, { label: 'Cancelar', next: 'cancelled' }],
  confirmed: [{ label: 'Concluir',  next: 'done' },      { label: 'Faltou', next: 'no_show' }, { label: 'Cancelar', next: 'cancelled' }],
  done:      [],
  cancelled: [],
  // Marcou falta sem querer: volta pra confirmado
  no_show:   [{ label: 'Desfazer falta', next: 'confirmed' }],
}


interface NewAptForm {
  clientName: string
  clientPhone: string
  serviceNames: string[]
  barberId: string
  date: string
  time: string
  durationMin: string
  price: string
  notes: string
}

const EMPTY_APT: NewAptForm = {
  clientName: '', clientPhone: '', serviceNames: [], barberId: '',
  date: '', time: '', durationMin: '30', price: '', notes: '',
}

const DashboardAgenda = () => {
  const { barbershop, barbers, services, clients, addClient, refreshClients, isAdmin } = useTenant()
  const { blocks, reload: reloadBlocks } = useScheduleBlocks(barbershop?.id)
  const { features } = useShopFeatures(barbershop?.id)
  const linkFor = (token: string | undefined) => barbershop && token ? manageUrl(window.location.origin, barbershop.slug, token) : undefined
  const [suggestField, setSuggestField] = useState<'name' | 'phone' | null>(null)
  const [clientPickerOpen, setClientPickerOpen] = useState(false)
  const [selectedDate, setSelectedDate] = useState(() => localISO(new Date()))
  const [filterBarber, setFilterBarber] = useState<string>('all')
  const [appointments, setAppointments] = useState<BarbershopAppointment[]>([])
  const [loading, setLoading]           = useState(false)
  const [updatingId, setUpdatingId]     = useState<string | null>(null)
  // Apagar pede dois toques: o 1º arma ("Confirmar?"), o 2º apaga. Desarma sozinho.
  const [armedDelete, setArmedDelete]   = useState<string | null>(null)
  const [deleting, setDeleting]         = useState(false)
  const canDelete = isAdmin || isDemoMode()
  // Pagamento online por horário (Mercado Pago). Pago → "Cancelar" vira "Estornar"
  const [payments, setPayments] = useState<Map<string, OnlinePayment>>(new Map())
  const [armedRefund, setArmedRefund] = useState<string | null>(null)
  const shopOnline = useShopPaysOnline(barbershop?.id)
  const ownPix = useOwnPix(barbershop?.id, appointments)
  // Cliente fixo: horário escolhido pra repetir (abre o diálogo)
  const [repeatApt, setRepeatApt] = useState<BarbershopAppointment | null>(null)
  const [transferApt, setTransferApt] = useState<BarbershopAppointment | null>(null)

  const reloadDay = async () => {
    if (!barbershop || isDemoMode()) return
    const rows = await appointmentRepository.listByBarbershop(barbershop.id, selectedDate)
    setAppointments(rows.map(mapAppointment))
  }

  const handleReviewRequested = async (apt: BarbershopAppointment) => {
    const at = new Date().toISOString()
    setAppointments(prev => prev.map(a => a.id === apt.id ? { ...a, reviewRequestedAt: at } : a))
    if (isDemoMode()) { upsertDemoBooking({ ...apt, reviewRequestedAt: at }); return }
    try { await appointmentRepository.setReviewRequested(apt.id) } catch { /* a marca é só lembrete; o WhatsApp já abriu */ }
  }

  // Fixo: mandou a mensagem de confirmação pelo WhatsApp (vale também na aba Lembretes)
  const handleReminded = async (apt: BarbershopAppointment) => {
    const at = new Date().toISOString()
    setAppointments(prev => prev.map(a => a.id === apt.id ? { ...a, remindedAt: at } : a))
    if (isDemoMode()) { upsertDemoBooking({ ...apt, remindedAt: at }); return }
    try { await appointmentRepository.setReminded(apt.id, true) } catch { /* a marca é só lembrete; o WhatsApp já abriu */ }
  }

  const handleRepeat = async (apt: BarbershopAppointment, everyDays: number, dates: string[]) => {
    if (isDemoMode()) {
      const rid = `demo-rec-${Date.now()}`
      upsertDemoBooking({ ...apt, recurrenceId: rid, recurrenceEveryDays: everyDays })
      dates.forEach((date, i) => addDemoBooking({ ...apt, id: `${rid}-${i}`, date, status: 'confirmed', recurrenceId: rid, recurrenceEveryDays: everyDays, reviewRequestedAt: undefined, remindedAt: undefined }))
      toast({ title: `${dates.length} horários marcados`, description: `${apt.clientName} virou cliente fixo.` })
      setRepeatApt(null)
      return
    }
    try {
      const { created, skipped } = await appointmentRepository.createSeries(apt.id, dates, everyDays)
      const fmt = (d: string) => new Date(`${d}T12:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
      toast({
        title: `${created.length} ${created.length === 1 ? 'horário marcado' : 'horários marcados'}`,
        description: skipped.length ? `Pulados: ${skipped.map(x => `${fmt(x.date)} (${x.reason})`).join(', ')}` : `${apt.clientName} virou cliente fixo.`,
      })
      setRepeatApt(null)
      await reloadDay()
    } catch {
      toast({ title: 'Não deu pra repetir esse horário', variant: 'destructive' })
    }
  }

  const handleTransfer = async (apt: BarbershopAppointment, to: TransferTarget) => {
    if (isDemoMode()) {
      upsertDemoBooking({ ...apt, ...to, remindedAt: undefined, recurrenceId: undefined, recurrenceEveryDays: undefined })
      // Cliente fixo: o dia antigo fica registrado, igual no banco
      if (apt.recurrenceId) addDemoBooking({ ...apt, id: `${apt.id}-transf-${Date.now()}`, status: 'cancelled', transferredTo: transferLabel(to.date, to.time, to.barberName) })
      setSelectedDate(to.date)
      return
    }
    try {
      await appointmentRepository.transfer(apt.id, to)
    } catch (err: unknown) {
      const { code, message } = (err ?? {}) as { code?: string; message?: string }
      if (/bloqueado na agenda/i.test(message ?? '')) throw new Error('Esse horário está bloqueado em Folgas e bloqueios.')
      if (code === '23P01') throw new Error('Esse horário acabou de ser ocupado. Escolha outro.')
      throw new Error(code === '23514' && message ? message : 'Não deu pra transferir. Tente de novo.')
    }
    // Vai pro dia novo; se for o mesmo, rebusca a lista
    if (to.date !== selectedDate) setSelectedDate(to.date)
    else await reloadDay().catch(() => { /* a transferência já foi salva */ })
    setMonthNonce(n => n + 1)
  }

  const handleStopSeries = async (apt: BarbershopAppointment) => {
    if (!apt.recurrenceId) return
    if (isDemoMode()) {
      const future = listDemoBookings(apt.barbershopId).filter(a => a.recurrenceId === apt.recurrenceId && a.date > apt.date && (a.status === 'pending' || a.status === 'confirmed'))
      future.forEach(a => updateDemoBooking(apt.barbershopId, a.id, { status: 'cancelled' }))
      toast({ title: future.length ? `${future.length} próximos horários cancelados` : 'Não tinha horários pra frente' })
      return
    }
    try {
      const n = await appointmentRepository.stopSeries(apt.recurrenceId, apt.date)
      toast({ title: n ? `${n} próximos horários cancelados` : 'Não tinha horários pra frente', description: n ? 'O deste dia continua marcado.' : undefined })
      await reloadDay()
    } catch {
      toast({ title: 'Não deu pra parar a repetição', description: 'Algum horário pra frente pode estar pago online: cancele esse pelo "Estornar".', variant: 'destructive' })
    }
  }

  useEffect(() => {
    if (!armedDelete) return
    const t = setTimeout(() => setArmedDelete(null), 4000)
    return () => clearTimeout(t)
  }, [armedDelete])

  // Modal "Novo agendamento"
  const [modalOpen, setModalOpen] = useState(false)
  const backdropPress = useRef(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState<NewAptForm>(EMPTY_APT)
  // Mesmo formulário pra editar um horário ou separar parte dos serviços num
  // horário novo (pai e filho marcados juntos que vão em horas diferentes)
  const [editMode, setEditMode] = useState<{ kind: 'edit' | 'split'; apt: BarbershopAppointment } | null>(null)
  useEffect(() => { if (!modalOpen) setEditMode(null) }, [modalOpen])
  // Depois de salvar: tela de "Agendado" com o botão que abre o WhatsApp do
  // cliente já com a confirmação escrita. Precisa ser um toque do barbeiro —
  // abrir sozinho depois do salvamento o celular bloqueia como pop-up.
  const [justBooked, setJustBooked] = useState<{ clientName: string; summary: string; waHref: string } | null>(null)
  useEffect(() => { if (!modalOpen) setJustBooked(null) }, [modalOpen])
  // Clientes já cadastrados que batem com o que está sendo digitado (nome ou telefone)
  const clientSuggestions = useMemo(() => {
    if (!suggestField) return []
    const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    const q = plain((suggestField === 'name' ? form.clientName : form.clientPhone).trim())
    const qDigits = q.replace(/\D/g, '')
    if (q.length < 2) return []
    return clients
      .filter(c => suggestField === 'name'
        ? plain(c.name).includes(q)
        : qDigits.length >= 2 && c.phone.replace(/\D/g, '').includes(qDigits))
      .filter(c => !(c.name === form.clientName && c.phone === form.clientPhone))
      .slice(0, 5)
  }, [suggestField, form.clientName, form.clientPhone, clients])

  const pickClient = (c: { name: string; phone: string }) => {
    setForm(f => ({ ...f, clientName: c.name, clientPhone: c.phone }))
    setSuggestField(null)
    setClientPickerOpen(false)
  }

  const [servicesOpen, setServicesOpen] = useState(false)   // accordion da lista de serviços

  const todayStr = localISO(new Date())
  const selectedMonth = selectedDate.slice(0, 7)

  const formBarber   = barbers.find(b => b.id === form.barberId)
  // Vários serviços somam preço E tempo (cada serviço tem sua duração)
  const pickServices = (names: string[]) => names.map(n => services.find(s => s.name === n)).filter((s): s is typeof services[number] => !!s)
  const formServices = pickServices(form.serviceNames)
  const servicesTotalPrice = formServices.reduce((acc, s) => acc + s.price, 0)
  const servicesTotalDuration = formServices.reduce((acc, s) => acc + (s.durationMin || 0), 0)
  // Duração do bloco = soma dos serviços (editável no campo); sem serviços, tempo de corte do barbeiro
  const slotDuration = Math.max(5, Number(form.durationMin) || formBarber?.cutDurationMin || 30)

  // Marca/desmarca um serviço e reajusta preço e duração pela soma dos serviços
  const toggleService = (name: string) => {
    setForm(f => {
      const names = f.serviceNames.includes(name)
        ? f.serviceNames.filter(n => n !== name)
        : [...f.serviceNames, name]
      const picked = pickServices(names)
      const totalPrice = picked.reduce((acc, s) => acc + s.price, 0)
      const totalDuration = picked.reduce((acc, s) => acc + (s.durationMin || 0), 0)
      const barber = barbers.find(b => b.id === f.barberId)
      return {
        ...f,
        serviceNames: names,
        price: names.length ? String(totalPrice) : '',
        // Tempo total = soma dos serviços; sem serviços, volta pro tempo de corte do barbeiro
        durationMin: totalDuration > 0 ? String(totalDuration) : String(barber?.cutDurationMin || 30),
        time: '',
      }
    })
  }

  // A lista da tela só tem o dia aberto na Agenda. Se o formulário estiver em
  // outra data, busca os agendamentos daquele dia — senão tudo pareceria livre.
  const [formDayApts, setFormDayApts] = useState<BarbershopAppointment[] | null>(null)
  const [formDayNonce, setFormDayNonce] = useState(0)
  const formDateIsOpenDay = form.date === selectedDate
  useEffect(() => {
    setFormDayApts(null)
    if (!modalOpen || !barbershop || !form.date || formDateIsOpenDay || isDemoMode()) return
    let active = true
    appointmentRepository
      .listByBarbershop(barbershop.id, form.date)
      .then(rows => { if (active) setFormDayApts(rows.map(mapAppointment)) })
      .catch(() => { if (active) setFormDayApts([]) })
    return () => { active = false }
  }, [modalOpen, barbershop?.id, form.date, formDateIsOpenDay, formDayNonce]) // eslint-disable-line react-hooks/exhaustive-deps
  const rawFormApts = formDateIsOpenDay || isDemoMode() ? appointments : formDayApts
  // Editando: o próprio horário não conta como ocupado. Separando: o original
  // só ocupa o tempo do que sobrou nele.
  const splitRemaining = editMode?.kind === 'split'
    ? remainingAfterSplit(servicesFromLabel(editMode.apt.serviceName, services), formServices)
    : null
  const formApts = rawFormApts && editMode
    ? rawFormApts.flatMap(a => {
        if (a.id !== editMode.apt.id) return [a]
        if (editMode.kind === 'edit') return []
        return splitRemaining ? [{ ...a, durationMin: summarize(splitRemaining, a.durationMin).duration }] : [a]
      })
    : rawFormApts
  const formDayLoading = formApts === null

  // Grade do dia do barbeiro (início–fim): passo fino,
  // reservando o bloco cheio (soma dos serviços / duração) e escondendo os
  // ocupados. É o que aparece ao abrir a lista de horário.
  const daySlots = useMemo(() => {
    if (!form.date || !form.barberId || !formApts) return []
    const busy = [...busyRanges(formApts, form.barberId, form.date), ...blockRanges(blocks, form.barberId, form.date)]
    const hours = barberHours(barbershop?.openTime, barbershop?.closeTime, formBarber)
    return buildDaySlots({
      step: Math.min(30, slotDuration),
      duration: slotDuration,
      busy,
      open: hours.open,
      close: hours.close,
      now: new Date(),
      date: form.date,
    })
  }, [blocks, form.date, form.barberId, slotDuration, formApts, barbershop?.openTime, barbershop?.closeTime, formBarber])
  const freeSlotCount = daySlots.filter(s => s.available).length

  // Término do horário escolhido (usado no resumo e na trava do botão)
  const bookingCheck = useMemo(() => {
    if (!form.date || !form.time || !formApts) return null
    const busy = [...(form.barberId ? busyRanges(formApts, form.barberId, form.date) : []), ...blockRanges(blocks, form.barberId, form.date)]
    const end = toMin(form.time) + slotDuration
    return { end: toHHMM(end), available: isTimeAvailable(form.time, slotDuration, busy) }
  }, [blocks, form.date, form.time, form.barberId, slotDuration, formApts])

  const openNewModal = () => {
    void reloadBlocks()
    setEditMode(null)
    setForm({ ...EMPTY_APT, date: selectedDate })
    setServicesOpen(false)
    setClientPickerOpen(false)
    setModalOpen(true)
    // Pega também quem agendou pelo site público desde que o painel abriu.
    // Depois da animação: a rebusca re-renderiza o painel todo e engasgava a abertura.
    setTimeout(() => { void refreshClients() }, 400)
  }

  // Editar: abre o formulário com o horário como está
  const openEdit = (apt: BarbershopAppointment) => {
    void reloadBlocks()
    setForm({
      clientName: apt.clientName,
      clientPhone: apt.clientPhone,
      serviceNames: servicesFromLabel(apt.serviceName, services).map(s => s.name),
      barberId: apt.barberId,
      date: apt.date,
      time: apt.time.slice(0, 5),
      durationMin: String(apt.durationMin || 30),
      price: apt.price != null ? String(apt.price) : '',
      notes: '',
    })
    setServicesOpen(true)
    setEditMode({ kind: 'edit', apt })
    setModalOpen(true)
  }

  // Separar: um dos serviços vai pra um horário novo, mesmo cliente
  const openSplit = (apt: BarbershopAppointment) => {
    const current = servicesFromLabel(apt.serviceName, services)
    const moving = current[current.length - 1]
    if (!moving) return
    void reloadBlocks()
    setForm({
      ...EMPTY_APT,
      clientName: apt.clientName,
      clientPhone: apt.clientPhone,
      serviceNames: [moving.name],
      barberId: apt.barberId,
      date: apt.date,
      durationMin: String(moving.durationMin || 30),
      price: String(moving.price),
    })
    setServicesOpen(true)
    setEditMode({ kind: 'split', apt })
    setModalOpen(true)
  }

  const bookingError = (err: unknown, barberName?: string) => {
    const msg = errorText(err)
    const blocked = /bloqueado na agenda/i.test(msg)
    const overlap = !blocked && (msg.includes('23P01') || msg.includes('appointments_no_overlap_per_barber'))
    if (blocked || overlap) {
      setForm(f => ({ ...f, time: '' }))
      void reloadBlocks()
      void reloadDay().catch(() => {})
      setFormDayNonce(n => n + 1)
    }
    return {
      title: blocked ? 'Horário bloqueado' : overlap ? 'Horário já ocupado' : 'Não deu pra salvar',
      description: blocked ? 'Esse período está fechado em Folgas e bloqueios.' : overlap ? `${barberName ?? 'Esse barbeiro'} já tem um atendimento que bate com esse horário.` : undefined,
    }
  }

  const patchFor = (picked: EditService[], fallback: number, overrides: { price?: number; duration?: number } = {}) => {
    const sum = summarize(picked, fallback)
    return {
      service_name: sum.label,
      service_ids: sum.ids,
      service_category: sum.category,
      price: overrides.price ?? sum.price,
      duration_min: overrides.duration ?? sum.duration,
    }
  }

  const handleEditSave = async (apt: BarbershopAppointment) => {
    const picked = formServices
    const brb = barbers.find(b => b.id === form.barberId)
    if (!picked.length || !brb || !form.date || !form.time || !formApts) return
    const busy = [...busyRanges(formApts, form.barberId, form.date), ...blockRanges(blocks, form.barberId, form.date)]
    if (!isTimeAvailable(form.time, slotDuration, busy)) {
      toast({ title: 'Horário ocupado', description: `${brb.name} já tem atendimento nesse horário.`, variant: 'destructive' })
      return
    }
    const patch = {
      ...patchFor(picked, slotDuration, { price: form.price ? Number(form.price) : undefined, duration: slotDuration }),
      barber_id: brb.id, barber_name: brb.name, date: form.date, time: form.time,
    }
    setSaving(true)
    try {
      if (isDemoMode()) {
        upsertDemoBooking({ ...apt, serviceName: patch.service_name, serviceCategory: patch.service_category ?? undefined, price: patch.price, durationMin: patch.duration_min, barberId: brb.id, barberName: brb.name, date: form.date, time: form.time })
      } else {
        await appointmentRepository.updateDetails(apt.id, patch)
        if (form.date !== selectedDate) setSelectedDate(form.date)
        else await reloadDay().catch(() => {})
        setMonthNonce(n => n + 1)
      }
      toast({ title: 'Agendamento alterado', description: `${apt.clientName} · ${form.time} · ${patch.service_name}` })
      setModalOpen(false)
    } catch (err: unknown) {
      toast({ ...bookingError(err, brb.name), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const handleSplitSave = async (apt: BarbershopAppointment) => {
    const moving = formServices
    const brb = barbers.find(b => b.id === form.barberId)
    const current = servicesFromLabel(apt.serviceName, services)
    const left = remainingAfterSplit(current, moving)
    if (!left) {
      toast({ title: 'Escolha só o que vai pro horário novo', description: 'Pelo menos um serviço precisa ficar no horário de agora.', variant: 'destructive' })
      return
    }
    if (!moving.length || !brb || !form.date || !form.time || !formApts) return
    const busy = [...busyRanges(formApts, form.barberId, form.date), ...blockRanges(blocks, form.barberId, form.date)]
    if (!isTimeAvailable(form.time, slotDuration, busy)) {
      toast({ title: 'Horário ocupado', description: `${brb.name} já tem atendimento nesse horário.`, variant: 'destructive' })
      return
    }
    const original = patchFor(left, apt.durationMin || 30)
    const fresh = patchFor(moving, slotDuration, { price: form.price ? Number(form.price) : undefined, duration: slotDuration })
    setSaving(true)
    try {
      if (isDemoMode()) {
        upsertDemoBooking({ ...apt, serviceName: original.service_name, serviceCategory: original.service_category ?? undefined, price: original.price, durationMin: original.duration_min })
        addDemoBooking({ ...apt, id: `demo-apt-split-${Date.now()}`, serviceName: fresh.service_name, serviceCategory: fresh.service_category ?? undefined, price: fresh.price, durationMin: fresh.duration_min, barberId: brb.id, barberName: brb.name, date: form.date, time: form.time, status: 'confirmed', recurrenceId: undefined, recurrenceEveryDays: undefined, reviewRequestedAt: undefined, remindedAt: undefined })
      } else {
        // Encolhe o original antes: assim o horário novo pode ficar logo depois dele
        const before = patchFor(current, apt.durationMin || 30, { price: apt.price ?? undefined, duration: apt.durationMin || undefined })
        await appointmentRepository.updateDetails(apt.id, original)
        try {
          await appointmentRepository.create({
            barbershop_id: apt.barbershopId,
            client_name: apt.clientName,
            client_phone: apt.clientPhone,
            ...fresh,
            barber_id: brb.id,
            barber_name: brb.name,
            date: form.date,
            time: form.time,
            notes: null,
            status: 'confirmed',
          })
        } catch (err: unknown) {
          await appointmentRepository.updateDetails(apt.id, before).catch(() => {})
          throw err
        }
        if (form.date !== selectedDate) setSelectedDate(form.date)
        else await reloadDay().catch(() => {})
        setMonthNonce(n => n + 1)
      }
      toast({ title: 'Separado em dois horários', description: `${apt.time.slice(0, 5)} · ${original.service_name}  |  ${form.time} · ${fresh.service_name}` })
      setModalOpen(false)
    } catch (err: unknown) {
      toast({ ...bookingError(err, brb.name), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    if (!barbershop || !selectedDate) return

    if (isDemoMode()) {
      // Demo: exemplos + o que foi marcado no site ou aqui; atualiza se marcarem em outra aba
      const plan = getDemoPlan()
      const loadDay = () => {
        const all = plan ? getDemoAppointments(plan) : []
        setAppointments(all.filter(a => a.date === selectedDate).sort((a, b) => a.time.localeCompare(b.time)))
      }
      loadDay()
      return onDemoBookingsChange(loadDay)
    }

    setLoading(true)
    appointmentRepository
      .listByBarbershop(barbershop.id, selectedDate)
      .then(rows => setAppointments(rows.map(mapAppointment)))
      .catch(() => toast({ title: 'Erro ao carregar agendamentos', variant: 'destructive' }))
      .finally(() => setLoading(false))
  }, [barbershop?.id, selectedDate]) // eslint-disable-line react-hooks/exhaustive-deps

  // Quantos horários cada dia do mês tem. `appointments` nas dependências: o que
  // muda no dia aberto (novo, cancelado, apagado) reflete no calendário.
  const [monthMarks, setMonthMarks] = useState<{ date: string; barberId: string; status: string }[]>([])
  const [monthNonce, setMonthNonce] = useState(0)
  useEffect(() => {
    if (!barbershop) return
    if (isDemoMode()) {
      const plan = getDemoPlan()
      const load = () => setMonthMarks(plan ? getDemoAppointments(plan) : [])
      load()
      return onDemoBookingsChange(load)
    }
    let alive = true
    appointmentRepository.listMonthMarks(barbershop.id, selectedMonth)
      .then(rows => { if (alive) setMonthMarks(rows.map(r => ({ date: r.date, barberId: r.barber_id ?? '', status: r.status }))) })
      .catch(() => { /* sem contagem: a lista do dia segue funcionando */ })
    return () => { alive = false }
  }, [barbershop?.id, selectedMonth, monthNonce, appointments]) // eslint-disable-line react-hooks/exhaustive-deps
  const monthCounts = monthMarks.reduce<Record<string, number>>((acc, m) => {
    if (m.status !== 'cancelled' && (filterBarber === 'all' || m.barberId === filterBarber)) acc[m.date] = (acc[m.date] ?? 0) + 1
    return acc
  }, {})

  // Agendamento feito em outro aparelho (site público, outro barbeiro): rebusca o dia aberto
  useAppointmentsLive(barbershop?.id, event => {
    if (!barbershop) return
    setMonthNonce(n => n + 1)
    if (event.type !== 'RESYNC' && event.type !== 'DELETE' && event.row.date !== selectedDate) return
    appointmentRepository
      .listByBarbershop(barbershop.id, selectedDate)
      .then(rows => setAppointments(rows.map(mapAppointment)))
      .catch(() => { /* próximo evento/foco tenta de novo */ })
  })

  useEffect(() => {
    if (!barbershop) return
    let alive = true
    onlinePaymentRepository.listForShop(barbershop.id)
      .then(list => { if (alive) setPayments(new Map(list.flatMap(p => (p.appointmentId ? [[p.appointmentId, p] as const] : [])))) })
      .catch(() => { /* sem pagamentos: agenda segue normal */ })
    return () => { alive = false }
  }, [barbershop, appointments])

  // Devolve o dinheiro no Mercado Pago e cancela o horário (e os produtos pagos junto)
  const handleRefund = async (apt: BarbershopAppointment, pay: OnlinePayment) => {
    if (armedRefund !== apt.id) { setArmedRefund(apt.id); return }
    setArmedRefund(null)
    setUpdatingId(apt.id)
    try {
      await onlinePaymentRepository.refund(pay.id)
      if (isDemoMode()) {
        setAppointments(prev => prev.map(a => a.id === apt.id ? { ...a, status: 'cancelled' } : a))
        upsertDemoBooking({ ...apt, status: 'cancelled' })
      } else if (barbershop) {
        const rows = await appointmentRepository.listByBarbershop(barbershop.id, selectedDate)
        setAppointments(rows.map(mapAppointment))
      }
      toast({ title: 'Estornado', description: `O cliente recebe ${pay.amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} de volta pelo Mercado Pago e o horário foi cancelado${pay.orderId ? ', junto com os produtos pagos com ele' : ''}.` })
    } catch (err: unknown) {
      toast({ title: 'Não deu pra estornar', description: err instanceof Error ? err.message : undefined, variant: 'destructive' })
    } finally {
      setUpdatingId(null)
    }
  }

  const handleStatusChange = async (apt: BarbershopAppointment, nextStatus: string) => {
    if (isDemoMode()) {
      const status = nextStatus as BarbershopAppointment['status']
      setAppointments(prev => prev.map(a => a.id === apt.id ? { ...a, status } : a))
      upsertDemoBooking({ ...apt, status })
      return
    }
    setUpdatingId(apt.id)
    try {
      const updated = await appointmentRepository.updateStatus(apt.id, nextStatus)
      setAppointments(prev =>
        prev.map(a => a.id === apt.id ? mapAppointment(updated) : a)
      )
    } catch (err: unknown) {
      const blocked = /bloqueado na agenda/i.test(errorText(err))
      toast({ title: blocked ? 'Esse horário está bloqueado' : 'Erro ao atualizar status', description: blocked ? 'Remova o bloqueio em Folgas e bloqueios pra reabrir.' : undefined, variant: 'destructive' })
    } finally {
      setUpdatingId(null)
    }
  }

  // Só agendamento cancelado pode ser apagado (o resto entra no faturamento).
  const handleDelete = async (ids: string[], key: string) => {
    if (!ids.length) return
    if (armedDelete !== key) { setArmedDelete(key); return }
    setArmedDelete(null)
    if (isDemoMode()) {
      setAppointments(prev => prev.filter(a => !ids.includes(a.id)))
      if (barbershop) removeDemoBookings(barbershop.id, ids)
      return
    }
    setDeleting(true)
    try {
      const removed = await appointmentRepository.remove(ids)
      if (removed === 0) {
        toast({ title: 'Não deu pra apagar', description: 'Só o dono ou um administrador pode apagar agendamentos.', variant: 'destructive' })
        return
      }
      setAppointments(prev => prev.filter(a => !ids.includes(a.id)))
      toast({ title: removed === 1 ? 'Agendamento apagado' : `${removed} agendamentos apagados` })
    } catch {
      toast({ title: 'Erro ao apagar', variant: 'destructive' })
    } finally {
      setDeleting(false)
    }
  }

  const handleNewAppointment = async () => {
    if (!barbershop || !form.clientName || !form.clientPhone || form.serviceNames.length === 0 || !form.barberId || !form.date || !form.time) return

    // Vários serviços viram um atendimento só: nomes juntos, preço somado
    const picked = formServices
    const svc = picked[0]
    const label = picked.map(s => s.name).join(' + ')
    const category = picked.length > 1 ? 'Combo' : svc?.category
    const totalPrice = picked.reduce((acc, s) => acc + s.price, 0)
    const brb = barbers.find(b => b.id === form.barberId)
    const duration = slotDuration

    // Guarda: não deixa marcar em cima de um horário já ocupado do barbeiro
    if (form.barberId) {
      if (!formApts) return
      const busy = [...busyRanges(formApts, form.barberId, form.date), ...blockRanges(blocks, form.barberId, form.date)]
      if (!isTimeAvailable(form.time, duration, busy)) {
        toast({ title: 'Horário ocupado', description: `${brb?.name ?? 'O barbeiro'} já tem atendimento nesse horário.`, variant: 'destructive' })
        return
      }
    }

    // Cliente entra automaticamente na aba Clientes (no banco é via trigger;
    // aqui reflete na hora na UI). Só se ainda não existir esse telefone.
    const ensureClient = () => {
      const digits = form.clientPhone.replace(/\D/g, '')
      if (digits && !clients.some(c => c.phone.replace(/\D/g, '') === digits)) {
        addClient({ name: form.clientName, phone: form.clientPhone, membershipType: null, notes: form.notes.trim() || undefined }).catch(() => {})
      }
    }

    const finishBooked = (token?: string) => {
      const price = form.price ? Number(form.price) : totalPrice
      const waHref = waUrl(form.clientPhone, buildBookingConfirmation({
        clientName: form.clientName,
        shopName: barbershop.name,
        date: form.date,
        time: form.time,
        serviceLabel: label,
        barberName: brb?.name,
        price,
        address: barbershop.address,
        manageUrl: features.selfCancelHours !== null ? linkFor(token) : undefined,
      }))
      ensureClient()
      setForm(EMPTY_APT)
      if (!waHref) {
        // Telefone sem DDD/curto: não dá pra montar o link, fecha como antes
        toast({ title: 'Agendamento criado', description: 'O telefone não parece completo (com DDD) para mandar no WhatsApp.' })
        setModalOpen(false)
        return
      }
      const dia = new Date(form.date + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '')
      setJustBooked({ clientName: form.clientName, summary: `${dia} · ${form.time} · ${label}`, waHref })
    }

    setSaving(true)
    try {
      if (isDemoMode()) {
        // Demo: adiciona ao estado local pra o range ficar bloqueado na hora
        const demoApt: BarbershopAppointment = {
          id: `demo-apt-new-${Date.now()}`,
          barbershopId: barbershop.id,
          clientName: form.clientName,
          clientPhone: form.clientPhone,
          barberId: brb?.id ?? '',
          barberName: brb?.name ?? 'A definir',
          serviceId: svc?.id ?? '',
          serviceName: label,
          serviceCategory: category,
          date: form.date,
          time: form.time,
          durationMin: duration,
          status: 'confirmed',
          price: form.price ? Number(form.price) : totalPrice,
        }
        // Guarda na demo: o aviso de mudança recarrega o dia aberto na tela
        addDemoBooking(demoApt)
        finishBooked(demoApt.id)
        return
      }
      // Resolve serviço e barbeiro selecionados para gravar os campos que
      // alimentam os relatórios financeiros (service_category, barber_id).
      const row = await appointmentRepository.create({
        barbershop_id: barbershop.id,
        client_name: form.clientName,
        client_phone: form.clientPhone,
        service_name: label,
        service_ids: picked.map(s => s.id),
        service_category: category ?? null,
        barber_id: brb?.id ?? null,
        barber_name: brb?.name ?? 'A definir',
        date: form.date,
        time: form.time,
        duration_min: duration,
        price: form.price ? Number(form.price) : totalPrice,
        notes: form.notes.trim() || null,
        status: 'confirmed',
      })
      // Se a data do novo agendamento é a selecionada, adiciona à lista
      if (row.date === selectedDate) {
        setAppointments(prev => [...prev, mapAppointment(row)].sort((a, b) => a.time.localeCompare(b.time)))
      }
      finishBooked(row.manage_token)
    } catch (err: unknown) {
      // 23P01 = exclusion_violation da trava de sobreposição por barbeiro
      const msg = errorText(err)
      const blocked = /bloqueado na agenda/i.test(msg)
      const overlap = !blocked && (msg.includes('23P01') || msg.includes('appointments_no_overlap_per_barber'))
      if (blocked) {
        // Bloqueio criado em outro aparelho: recarrega pra o horário aparecer fechado
        setForm(f => ({ ...f, time: '' }))
        void reloadBlocks()
      }
      if (overlap) {
        // Alguém marcou antes (site/outro aparelho): rebusca pra o horário aparecer em vermelho
        setForm(f => ({ ...f, time: '' }))
        if (formDateIsOpenDay) {
          appointmentRepository.listByBarbershop(barbershop.id, selectedDate)
            .then(rows => setAppointments(rows.map(mapAppointment)))
            .catch(() => {})
        } else {
          setFormDayNonce(n => n + 1)
        }
      }
      toast({
        title: blocked ? 'Horário bloqueado' : overlap ? 'Horário já ocupado' : 'Erro ao criar agendamento',
        description: blocked ? 'Esse período está fechado em Folgas e bloqueios.' : overlap ? `${brb?.name ?? 'Esse barbeiro'} já tem um atendimento que bate com esse horário.` : undefined,
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const filtered = appointments.filter(
    a => filterBarber === 'all' || a.barberId === filterBarber
  )

  // Registro de fixo transferido só sai depois que o dia passa: apagado antes, o painel recria o horário
  const keepsSlotFree = (a: BarbershopAppointment) => !!a.transferredTo && a.date >= todayStr
  const cancelledIds = filtered.filter(a => a.status === 'cancelled' && !keepsSlotFree(a)).map(a => a.id)

  const grouped = filtered.reduce<Record<string, BarbershopAppointment[]>>((acc, apt) => {
    if (!acc[apt.barberName]) acc[apt.barberName] = []
    acc[apt.barberName].push(apt)
    return acc
  }, {})

  const selectedLabel = new Date(`${selectedDate}T12:00`)
    .toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <div className="space-y-6 max-w-[1440px] mx-auto">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-white/70 text-sm font-body mb-1 first-letter:uppercase">{selectedLabel}</p>
          <h1 className="font-heading text-3xl tracking-wide text-white">AGENDA</h1>
        </div>
        <button
          onClick={openNewModal}
          aria-label="Novo agendamento"
          className="shrink-0 whitespace-nowrap max-sm:h-11 flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 text-[#0a0a0a] text-sm font-semibold font-body hover:bg-amber-400 transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span className="sm:hidden">Novo</span><span className="max-sm:hidden">Novo agendamento</span>
        </button>
      </div>

      {/* Tela larga: mês à esquerda, o dia escolhido ao lado */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] xl:items-start">
      <div className="min-w-0 xl:sticky xl:top-4">
        <MonthCalendar selected={selectedDate} today={todayStr} counts={monthCounts} onSelect={setSelectedDate} />
      </div>
      <div className="min-w-0 space-y-5">

      {/* Filtro por barbeiro */}
      <div className="flex gap-2 flex-wrap max-sm:flex-nowrap max-sm:overflow-x-auto scrollbar-none">
        <button
          onClick={() => setFilterBarber('all')}
          className={`shrink-0 max-sm:h-11 px-4 py-1.5 rounded-lg text-sm font-body transition-colors ${
            filterBarber === 'all'
              ? 'bg-amber-500/[0.12] border border-amber-500/30 text-amber-400'
              : 'border border-[#262626] text-white/65 hover:border-[#333] hover:text-white'
          }`}
        >
          Todos
        </button>
        {barbers.map(b => (
          <button
            key={b.id}
            onClick={() => setFilterBarber(b.id)}
            className={`shrink-0 max-sm:h-11 px-4 py-1.5 rounded-lg text-sm font-body transition-colors ${
              filterBarber === b.id
                ? 'bg-amber-500/[0.12] border border-amber-500/30 text-amber-400'
                : 'border border-[#262626] text-white/65 hover:border-[#333] hover:text-white'
            }`}
          >
            {b.name.split(' ')[0]}
          </button>
        ))}
      </div>

      {loading && (
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 text-amber-400/50 animate-spin" />
        </div>
      )}

      {!loading && filtered.length === 0 && (
        <p className="text-white/70 text-sm font-body text-center py-12 rounded-2xl border border-dashed border-[#2a2a2a]">
          Nenhum agendamento em {selectedLabel}.
        </p>
      )}

      {/* Limpa os cancelados do dia (e do barbeiro filtrado) de uma vez */}
      {!loading && canDelete && cancelledIds.length > 1 && (
        <div className="flex justify-end">
          <button
            onClick={() => void handleDelete(cancelledIds, 'all')}
            disabled={deleting}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-body font-semibold border transition-all disabled:opacity-40 ${
              armedDelete === 'all'
                ? 'bg-red-500 text-white border-red-500'
                : 'text-red-400/80 border-red-400/20 hover:bg-red-400/10'
            }`}
          >
            {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            {armedDelete === 'all'
              ? `Toque de novo pra apagar ${cancelledIds.length}`
              : `Apagar cancelados (${cancelledIds.length})`}
          </button>
        </div>
      )}

      {/* Como o dia vai ser pago: online x no local (só com pagamento online ligado) */}
      {!loading && (shopOnline || payments.size > 0 || ownPix.size > 0) && filtered.length > 0 && (() => {
        const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
        const live = filtered.filter(a => a.status !== 'cancelled')
        const isPaid = (id: string) => payWay(payments.get(id)) === 'online' || !!ownPix.byAppointment.get(id)?.confirmed
        const online = live.filter(a => isPaid(a.id))
        const toReceive = live.filter(a => (a.status === 'pending' || a.status === 'confirmed') && !isPaid(a.id))
        const receivedLocal = live.filter(a => a.status === 'done' && !isPaid(a.id))
        const sum = (l: BarbershopAppointment[]) => l.reduce((t, a) => t + (a.price ?? 0), 0)
        return (
          <div className="flex flex-wrap gap-x-6 gap-y-2 px-1 py-3 border-y border-white/5 text-sm font-body">
            <p><span className="text-sky-300 font-semibold tabular-nums">{brl(sum(online))}</span> <span className="text-white/70">já pago pelo link · {online.length}</span></p>
            <p><span className="text-white font-semibold tabular-nums">{brl(sum(toReceive))}</span> <span className="text-white/70">a receber no local · {toReceive.length}</span></p>
            {receivedLocal.length > 0 && (
              <p><span className="text-emerald-300 font-semibold tabular-nums">{brl(sum(receivedLocal))}</span> <span className="text-white/70">recebido no local · {receivedLocal.length}</span></p>
            )}
          </div>
        )
      })()}

      {/* Folgas e pausas que valem no dia aberto */}
      {selectedDate && (() => {
        const dayBlocks = blocks.filter(b => blockApplies(b, b.barberId, selectedDate))
        if (dayBlocks.length === 0) return null
        return (
          <Link to="/dashboard/folgas" className="flex items-start gap-2.5 rounded-lg border-l-2 border-red-400/50 bg-red-500/[0.06] px-3 py-2.5 hover:bg-red-500/10">
            <CalendarOff className="w-4 h-4 shrink-0 mt-0.5 text-red-300/80" />
            <span className="text-xs font-body text-white/75 space-y-0.5">
              {dayBlocks.map(b => (
                <span key={b.id} className="block">
                  <b className="text-white/90">{b.barberId ? barbers.find(x => x.id === b.barberId)?.name ?? 'Barbeiro' : 'Barbearia'}</b>
                  {' '}bloqueado {b.startTime ? `das ${b.startTime.slice(0, 5)} às ${b.endTime?.slice(0, 5)}` : 'o dia inteiro'}{b.reason ? ` · ${b.reason}` : ''}
                </span>
              ))}
            </span>
          </Link>
        )
      })()}

      {/* Lista de espera do dia (só aparece se tem alguém) */}
      {barbershop && selectedDate && (
        <WaitlistPanel
          barbershopId={barbershop.id}
          shopName={barbershop.name}
          date={selectedDate}
          openedTimes={appointments.filter(a => a.date === selectedDate && a.status === 'cancelled').map(a => a.time.slice(0, 5)).sort()}
          barberName={id => barbers.find(b => b.id === id)?.name ?? null}
          refreshKey={appointments.map(a => a.id + a.status).join('|')}
        />
      )}

      {/* Lista agrupada por barbeiro */}
      {!loading && Object.entries(grouped).map(([barberName, apts]) => (
        <motion.div key={barberName} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl bg-[#141414] border border-[#262626] overflow-hidden">
          <p className="px-4 py-3 border-b border-[#262626] text-sm font-semibold font-body text-white/70">
            {barberName}
          </p>
          <div className="divide-y divide-[#222]">
          {apts.map(apt => {
            const statusKey = apt.status in STATUS_CONFIG ? apt.status as keyof typeof STATUS_CONFIG : 'pending'
            const status = STATUS_CONFIG[statusKey]
            const StatusIcon = status.icon
            const pay = payments.get(apt.id)
            const paid = pay?.status === 'pago'
            const own = paid ? undefined : ownPix.byAppointment.get(apt.id)
            // Horário pago não cancela: o botão vira "Estornar" (só dono/admin)
            // Pago: "Cancelar" vira "Estornar"; falta com pagamento a barbearia fica com o valor
            const transitions = (STATUS_TRANSITIONS[apt.status] ?? []).filter(t =>
              !(paid && t.next === 'cancelled') && !(t.next === 'no_show' && !hasStarted(apt.date, apt.time)))
            const canRefund = paid && !!pay && canDelete && ['pending', 'confirmed', 'no_show'].includes(apt.status)
            const isUpdating = updatingId === apt.id
            const isOpen = apt.status === 'pending' || apt.status === 'confirmed'
            // Celular: o que não é o próximo passo vai pro "⋯"
            // Pago (online ou Pix próprio) não muda de valor: só transfere
            const canEdit = isOpen && !paid && !own
            const canSplit = canEdit && servicesFromLabel(apt.serviceName, services).length >= 2
            const menu = {
              onEdit: canEdit ? () => openEdit(apt) : undefined,
              onSplit: canSplit ? () => openSplit(apt) : undefined,
              onTransfer: isOpen ? () => setTransferApt(apt) : undefined,
              onRepeat: !apt.recurrenceId && (isOpen || apt.status === 'done') ? () => setRepeatApt(apt) : undefined,
              onNoShow: transitions.some(t => t.next === 'no_show') ? () => void handleStatusChange(apt, 'no_show') : undefined,
              onCancel: transitions.some(t => t.next === 'cancelled') ? () => void handleStatusChange(apt, 'cancelled') : undefined,
              onStopSeries: apt.recurrenceId && isOpen ? () => void handleStopSeries(apt) : undefined,
            }
            const hasMenu = Object.values(menu).some(Boolean)
            const hasButtons = transitions.length > 0 || canRefund

            return (
              <div
                key={apt.id}
                className="px-4 py-3.5"
              >
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <span className="font-heading text-2xl text-white w-14 shrink-0 text-center">
                    {apt.time}
                  </span>
                  <div className="w-px h-10 bg-[#2a2a2a] shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-white text-base font-semibold truncate">{apt.clientName}</p>
                    <p className="text-white/65 text-sm">
                      {apt.serviceName}
                      {apt.price != null && (
                        <span className="text-white/70"> · R$ {apt.price.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}</span>
                      )}
                    </p>
                  </div>
                  {/* No celular as etiquetas descem pra uma linha própria; senão comem o nome */}
                  <div className="flex items-center gap-2 max-sm:w-full max-sm:pl-[74px]">
                    {/* Como paga: online / pagando / no local. Cancelado sem pagamento não precisa */}
                    {!own && (shopOnline || pay) && (apt.status !== 'cancelled' || pay?.status === 'estornado') && (
                      <PayWayBadge payment={pay} localLabel={apt.status === 'done' ? 'Pagou no local' : 'Paga no local'} size="sm" />
                    )}
                    {apt.membershipType === 'vip' && (
                      <span className="flex items-center gap-1 text-amber-400 text-xs px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20">
                        <Crown className="w-2.5 h-2.5" />
                        VIP
                      </span>
                    )}
                    <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border ${status.bg} ${status.color}`}>
                      {isUpdating ? <Loader2 className="w-3 h-3 animate-spin" /> : <StatusIcon className="w-3 h-3" />}
                      {apt.transferredTo ? 'Transferido' : status.label}
                    </div>
                    {/* Sem botão principal (ex.: concluído), o "⋯" fica aqui pra não gastar uma linha */}
                    {hasMenu && !hasButtons && !isUpdating && <AppointmentMenu clientName={apt.clientName} {...menu} />}
                  </div>
                </div>

                {apt.transferredTo && (
                  <p className="mt-2 pl-[74px] text-xs font-body text-white/70">Foi pra {apt.transferredTo}</p>
                )}

                {paid && <div className="pl-[74px] max-sm:pl-0"><PaymentBreakdown payment={pay} /></div>}
                {own && (apt.status !== 'cancelled' || own.confirmed) && (
                  <div className="pl-[74px] max-sm:pl-0"><OwnPixStatus charge={own} onConfirm={(id, ok) => void ownPix.setConfirmed(id, ok)} /></div>
                )}

                {/* Ações de status */}
                {hasButtons && !isUpdating && (
                  <div className="flex flex-wrap items-center gap-2 mt-3 pl-[74px] max-sm:pl-0">
                    {transitions.map(({ label, next }) => (
                      <button
                        key={next}
                        onClick={() => handleStatusChange(apt, next)}
                        className={`py-1.5 rounded-lg text-xs font-body font-semibold transition-colors ${
                          next === 'cancelled'
                            ? 'max-sm:hidden px-2 text-white/65 hover:text-red-400 hover:bg-red-400/10'
                            : next === 'no_show'
                              ? 'max-sm:hidden px-2 text-white/65 hover:text-orange-300 hover:bg-orange-400/10'
                              : 'max-sm:h-11 max-sm:flex-1 max-sm:text-sm px-4 bg-amber-500/[0.12] border border-amber-500/30 text-amber-400 hover:bg-amber-500/20'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                    {canRefund && pay && (
                      <button
                        onClick={() => void handleRefund(apt, pay)}
                        onBlur={() => setArmedRefund(c => (c === apt.id ? null : c))}
                        className={`px-3 py-1 max-sm:h-11 rounded-md text-xs font-body font-semibold border transition-all ${
                          armedRefund === apt.id
                            ? 'bg-red-500 text-white border-red-500'
                            : 'bg-red-400/10 text-red-400 border-red-400/20 hover:bg-red-400/20'
                        }`}
                      >
                        {armedRefund === apt.id ? 'Toque de novo: devolve o dinheiro' : 'Estornar e cancelar'}
                      </button>
                    )}
                    {hasMenu && <AppointmentMenu clientName={apt.clientName} {...menu} />}
                  </div>
                )}

                {(apt.status === 'pending' || apt.status === 'confirmed') && !isUpdating && (
                  <div className="mt-1 pl-[74px] max-sm:hidden">
                    <div className="flex flex-wrap items-center gap-1">
                    <button type="button" onClick={() => setTransferApt(apt)}
                      className="flex items-center gap-1.5 px-2 py-1.5 -ml-2 rounded-lg text-xs font-body font-semibold text-white/70 hover:text-amber-400 hover:bg-white/[0.06] transition-colors">
                      <ArrowRightLeft className="w-3 h-3" />Transferir
                    </button>
                    {canEdit && (
                      <button type="button" onClick={() => openEdit(apt)}
                        className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-body font-semibold text-white/70 hover:text-amber-400 hover:bg-white/[0.06] transition-colors">
                        <Pencil className="w-3 h-3" />Editar
                      </button>
                    )}
                    {canSplit && (
                      <button type="button" onClick={() => openSplit(apt)}
                        className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-body font-semibold text-white/70 hover:text-amber-400 hover:bg-white/[0.06] transition-colors">
                        <Split className="w-3 h-3" />Separar
                      </button>
                    )}
                    </div>
                  </div>
                )}

                {barbershop && (
                  <AppointmentExtras
                    apt={apt}
                    shop={barbershop}
                    reviewUrl={barbershop.googleReviewUrl}
                    onReminded={handleReminded}
                    onReviewRequested={handleReviewRequested}
                    onRepeat={setRepeatApt}
                    onStopSeries={handleStopSeries}
                    ownReviewUrl={features.reviewsEnabled ? linkFor(apt.manageToken) : undefined}
                  />
                )}

                {apt.clientChange && (
                  <p className="mt-2 pl-[74px] max-sm:pl-0 text-xs font-body font-semibold text-sky-300">{apt.clientChange}</p>
                )}

                {/* Cancelado: pode apagar (dono/admin) */}
                {apt.status === 'cancelled' && canDelete && !keepsSlotFree(apt) && (
                  <div className="flex items-center gap-2 mt-3 pl-[74px]">
                    <button
                      onClick={() => void handleDelete([apt.id], apt.id)}
                      disabled={deleting}
                      className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-body font-semibold border transition-all disabled:opacity-40 ${
                        armedDelete === apt.id
                          ? 'bg-red-500 text-white border-red-500'
                          : 'text-white/65 border-[#2a2a2a] hover:text-red-400 hover:border-red-400/30'
                      }`}
                    >
                      <Trash2 className="w-3 h-3" />
                      {armedDelete === apt.id ? 'Confirmar exclusão' : 'Apagar'}
                    </button>
                  </div>
                )}
              </div>
            )
          })}
          </div>
        </motion.div>
      ))}
      </div>
      </div>

      {barbershop && (
        <TransferDialog apt={transferApt} shop={barbershop} barbers={barbers} onClose={() => setTransferApt(null)} onConfirm={handleTransfer} />
      )}

      {/* Modal — Novo agendamento */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.15 } }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center sm:p-4"
          >
            {/* Fundo só fecha se o toque COMEÇOU e TERMINOU nele: arrastar a
                lista, abrir o teclado ou errar por 1px não fecha o formulário. */}
            <div
              className="absolute inset-0 bg-black/70"
              onPointerDown={e => { backdropPress.current = e.target === e.currentTarget }}
              onClick={e => {
                if (backdropPress.current && e.target === e.currentTarget) setModalOpen(false)
                backdropPress.current = false
              }}
            />
            <motion.div
              initial={{ y: 16 }}
              animate={{ y: 0 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="relative w-full max-w-3xl bg-[#111] sm:border border-[#222] sm:rounded-2xl overflow-hidden flex flex-col h-[100dvh] sm:h-auto sm:max-h-[92vh]"
            >
              {/* Cabeçalho */}
              <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-[#1f1f1f]">
                <div>
                  <p className="text-amber-500/80 text-[11px] font-body font-semibold tracking-[0.18em] uppercase">Agenda</p>
                  <h2 className="font-heading text-2xl tracking-wide text-white leading-none mt-1">
                    {editMode?.kind === 'edit' ? 'EDITAR AGENDAMENTO' : editMode?.kind === 'split' ? 'SEPARAR EM OUTRO HORÁRIO' : 'NOVO AGENDAMENTO'}
                  </h2>
                  {editMode?.kind === 'split' && (
                    <p className="text-white/60 text-xs font-body mt-2 max-w-md">
                      Marque só o que vai pro horário novo. O resto continua às {editMode.apt.time.slice(0, 5)}
                      {splitRemaining ? ` (${summarize(splitRemaining, 30).label})` : ''}.
                    </p>
                  )}
                </div>
                <button onClick={() => setModalOpen(false)} aria-label="Fechar" className="text-white/70 hover:text-white transition-colors p-1 -mr-1">
                  <X className="w-5 h-5" />
                </button>
              </div>

              {justBooked ? (
                <div className="px-6 py-10 flex flex-col items-center text-center">
                  <div className="w-14 h-14 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                    <Check className="w-7 h-7 text-emerald-400" />
                  </div>
                  <p className="font-heading text-2xl tracking-wide text-white mt-4">AGENDADO</p>
                  <p className="text-sm font-body text-white/70 mt-1">{justBooked.clientName}</p>
                  <p className="text-xs font-body text-white/60 mt-0.5">{justBooked.summary}</p>
                  <a
                    href={justBooked.waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setModalOpen(false)}
                    className="mt-7 w-full max-w-sm py-3.5 px-6 rounded-xl bg-[#25D366] text-[#0a0a0a] text-sm font-bold font-body tracking-wide hover:bg-[#3ee07a] active:scale-[0.99] transition-all flex items-center justify-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4" />
                    Confirmar no WhatsApp
                  </a>
                  <p className="text-[11px] font-body text-white/70 mt-2 max-w-sm">
                    Abre a conversa com dia, horário, serviço e valor já escritos — é só tocar em enviar.
                  </p>
                  <button
                    onClick={() => setModalOpen(false)}
                    className="mt-5 text-sm font-body text-white/65 hover:text-white/70 transition-colors"
                  >
                    Agora não
                  </button>
                </div>
              ) : (<>
              {/* Corpo: quem/o quê à esquerda, quando à direita (painel mais escuro) */}
              <div className="flex-1 overflow-y-auto scrollbar-none grid lg:grid-cols-[1.1fr_0.9fr]">
                <div className="p-6 space-y-6">
                  <section className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-white/60 text-[11px] font-body font-semibold tracking-[0.18em] uppercase">Cliente</h3>
                      {clients.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setClientPickerOpen(o => !o)}
                          className="flex items-center gap-1 text-xs font-body text-amber-400 hover:text-amber-300 transition-colors"
                        >
                          Já é cliente? Buscar ({clients.length})
                          <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${clientPickerOpen ? 'rotate-180' : ''}`} />
                        </button>
                      )}
                    </div>
                    {clientPickerOpen && (
                        <div className="mt-2 space-y-1.5 max-h-52 overflow-y-auto scrollbar-none pr-0.5">
                          {clients.map(c => (
                            <button
                              type="button"
                              key={c.id}
                              onClick={() => pickClient(c)}
                              className="group w-full flex items-center gap-3 px-3 py-2 rounded-xl border border-[#272727] bg-[#161616] hover:border-amber-500/40 hover:bg-amber-500/5 text-left transition-colors"
                            >
                              <span className="w-7 h-7 rounded-full bg-[#222] text-white/75 group-hover:text-amber-400 flex items-center justify-center text-[11px] font-heading shrink-0 transition-colors">
                                {c.name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()}
                              </span>
                              <span className="text-sm font-body text-white/80 group-hover:text-white flex-1 min-w-0 truncate">{c.name}</span>
                              <span className="text-xs font-body text-white/60 shrink-0">{formatPhoneBR(c.phone)}</span>
                            </button>
                          ))}
                        </div>
                      )}

                    <div className="grid sm:grid-cols-2 gap-3">
                  <div className="relative">
                    <label className="block text-white/65 text-xs font-body mb-1.5">Nome do cliente *</label>
                    <input
                      type="text"
                      value={form.clientName}
                      onChange={e => { setForm(f => ({ ...f, clientName: e.target.value })); setSuggestField('name') }}
                      onFocus={() => setSuggestField('name')}
                      onBlur={() => setSuggestField(null)}
                      autoComplete="off"
                      placeholder="Nome completo"
                      className="w-full bg-[#161616] border border-[#272727] rounded-xl px-3.5 py-2.5 text-white text-sm font-body placeholder:text-white/40 focus:outline-none focus-visible:outline-none focus:border-amber-500/40 transition-colors"
                    />
                    {suggestField === 'name' && clientSuggestions.length > 0 && (
                      <ul className="absolute z-20 left-0 right-0 mt-1 rounded-lg border border-[#2a2a2a] bg-[#161616] shadow-xl overflow-hidden">
                        {clientSuggestions.map(c => (
                          <li key={c.id}>
                            <button
                              type="button"
                              onMouseDown={e => { e.preventDefault(); pickClient(c) }}
                              className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left hover:bg-white/5 transition-colors"
                            >
                              <span className="text-white text-sm font-body truncate">{c.name}</span>
                              <span className="text-white/65 text-xs font-body shrink-0">{formatPhoneBR(c.phone)}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="relative">
                    <label className="block text-white/65 text-xs font-body mb-1.5">Telefone *</label>
                    <input
                      type="tel"
                      value={form.clientPhone}
                      onChange={e => { setForm(f => ({ ...f, clientPhone: e.target.value })); setSuggestField('phone') }}
                      onFocus={() => setSuggestField('phone')}
                      onBlur={() => setSuggestField(null)}
                      autoComplete="off"
                      placeholder="(00) 00000-0000"
                      className="w-full bg-[#161616] border border-[#272727] rounded-xl px-3.5 py-2.5 text-white text-sm font-body placeholder:text-white/40 focus:outline-none focus-visible:outline-none focus:border-amber-500/40 transition-colors"
                    />
                    {suggestField === 'phone' && clientSuggestions.length > 0 && (
                      <ul className="absolute z-20 left-0 right-0 mt-1 rounded-lg border border-[#2a2a2a] bg-[#161616] shadow-xl overflow-hidden">
                        {clientSuggestions.map(c => (
                          <li key={c.id}>
                            <button
                              type="button"
                              onMouseDown={e => { e.preventDefault(); pickClient(c) }}
                              className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left hover:bg-white/5 transition-colors"
                            >
                              <span className="text-white text-sm font-body truncate">{c.name}</span>
                              <span className="text-white/65 text-xs font-body shrink-0">{formatPhoneBR(c.phone)}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                    </div>
                  </section>

                  <section className="space-y-3">
                    <h3 className="text-white/60 text-[11px] font-body font-semibold tracking-[0.18em] uppercase">Atendimento</h3>
                  <div>
                    <label className="block text-white/65 text-xs font-body mb-1.5">Serviços *</label>
                    {/* Trigger do accordion — fechado mostra só o resumo */}
                    <button
                      type="button"
                      onClick={() => setServicesOpen(o => !o)}
                      className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl border text-left transition-colors"
                      style={form.serviceNames.length > 0
                        ? { borderColor: 'rgba(245,158,11,0.45)', backgroundColor: 'rgba(245,158,11,0.08)' }
                        : { borderColor: '#272727', backgroundColor: '#161616' }}
                    >
                      <span className={`text-sm font-body flex-1 min-w-0 truncate ${form.serviceNames.length > 0 ? 'text-white font-medium' : 'text-white/65'}`}>
                        {form.serviceNames.length === 0
                          ? 'Selecionar serviços…'
                          : form.serviceNames.length === 1
                            ? formServices[0]?.name
                            : `${formServices[0]?.name} +${form.serviceNames.length - 1}`}
                      </span>
                      {form.serviceNames.length > 0 && (
                        <span className="text-amber-400 text-sm font-heading shrink-0">R$ {servicesTotalPrice}</span>
                      )}
                      <ChevronDown className={`w-4 h-4 text-white/65 shrink-0 transition-transform duration-200 ${servicesOpen ? 'rotate-180' : ''}`} />
                    </button>

                    {form.serviceNames.length > 0 && !servicesOpen && (
                      <p className="text-amber-400/70 text-[11px] font-body mt-1 px-1">
                        {form.serviceNames.length} serviço{form.serviceNames.length > 1 ? 's' : ''} selecionado{form.serviceNames.length > 1 ? 's' : ''}
                      </p>
                    )}

                    {/* Lista expansível */}
                    {servicesOpen && (
                      <div className="mt-2 space-y-2 max-h-56 overflow-y-auto scrollbar-none pr-0.5">
                        {services.map(s => {
                          const checked = form.serviceNames.includes(s.name)
                          return (
                            <button
                              type="button"
                              key={s.id}
                              onClick={() => toggleService(s.name)}
                              className="group w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl border text-left transition-all duration-150"
                              style={checked
                                ? { borderColor: 'rgba(245,158,11,0.55)', backgroundColor: 'rgba(245,158,11,0.10)', boxShadow: 'inset 0 0 0 1px rgba(245,158,11,0.12)' }
                                : { borderColor: '#272727', backgroundColor: '#161616' }}
                            >
                              <span
                                className="w-[18px] h-[18px] rounded-md flex items-center justify-center shrink-0 transition-all duration-150"
                                style={checked
                                  ? { backgroundColor: '#f59e0b', color: '#0a0a0a' }
                                  : { border: '1.5px solid #3a3a3a' }}
                              >
                                {checked && <Check className="w-3 h-3" strokeWidth={3} />}
                              </span>
                              <span className={`text-sm font-body flex-1 min-w-0 truncate transition-colors ${checked ? 'text-white font-medium' : 'text-white/70 group-hover:text-white/90'}`}>
                                {s.name}
                              </span>
                              <span className="text-[11px] font-body text-white/60 shrink-0 tabular-nums">{s.durationMin}min</span>
                              <span className="text-sm font-heading text-amber-400 shrink-0">R$ {s.price}</span>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-white/65 text-xs font-body mb-1.5">Barbeiro *</label>
                    <div className="relative">
<select
                      value={form.barberId}
                      onChange={e => {
                        const b = barbers.find(x => x.id === e.target.value)
                        setForm(f => ({
                          ...f,
                          barberId: e.target.value,
                          // Com serviços escolhidos mantém a soma; sem serviços usa o tempo de corte do barbeiro
                          durationMin: f.serviceNames.length > 0 ? f.durationMin : (b ? String(b.cutDurationMin) : f.durationMin),
                          time: '',
                        }))
                      }}
                      className={`appearance-none pr-9 w-full bg-[#161616] border border-[#272727] rounded-xl px-3.5 py-2.5 text-sm font-body focus:outline-none focus-visible:outline-none focus:border-amber-500/40 transition-colors ${form.barberId ? 'text-white' : 'text-white/65'}`}
                    >
                      <option value="">Selecione o barbeiro…</option>
                      {barbers.map(b => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                    </select>
<ChevronDown className="w-4 h-4 text-white/65 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
</div>
                    <p className="text-white/70 text-[11px] font-body mt-1.5">Garante que ninguém marque em cima do horário de outro.</p>
                  </div>
                    <div>
                      <label className="block text-white/65 text-xs font-body mb-1.5">Observação <span className="text-white/70">(vai para o cadastro do cliente)</span></label>
                      <textarea
                        value={form.notes}
                        onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                        rows={2}
                        placeholder="Ex: pai e filho, cabelo cacheado…"
                        className="w-full bg-[#161616] border border-[#272727] rounded-xl px-3.5 py-2.5 text-white text-sm font-body placeholder:text-white/40 focus:outline-none focus-visible:outline-none focus:border-amber-500/40 transition-colors resize-none"
                      />
                    </div>
                  </section>
                </div>

                <div className="p-6 space-y-5 bg-[#0d0d0d] lg:border-l border-t lg:border-t-0 border-[#1f1f1f]">
                  <section className="space-y-3">
                    <h3 className="text-white/60 text-[11px] font-body font-semibold tracking-[0.18em] uppercase">Quando</h3>
                    <input
                      type="date"
                      aria-label="Data"
                      min={todayStr}
                      value={form.date}
                      onChange={e => setForm(f => ({ ...f, date: e.target.value, time: '' }))}
                      className="w-full bg-[#161616] border border-[#272727] rounded-xl px-3.5 py-2.5 text-white text-sm font-body placeholder:text-white/40 focus:outline-none focus-visible:outline-none focus:border-amber-500/40 transition-colors"
                      style={{ colorScheme: 'dark' }}
                    />
                    {!form.barberId || !form.date ? (
                      <p className="rounded-xl border border-dashed border-[#2a2a2a] px-4 py-6 text-center text-white/60 text-xs font-body">
                        {!form.barberId ? 'Escolha o barbeiro para ver os horários livres.' : 'Escolha a data para ver os horários livres.'}
                      </p>
                    ) : formDayLoading ? (
                      <p className="rounded-xl border border-dashed border-[#2a2a2a] px-4 py-6 text-center text-white/60 text-xs font-body">
                        Vendo os horários ocupados desse dia…
                      </p>
                    ) : daySlots.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-red-400/25 px-4 py-6 text-center text-red-300/70 text-xs font-body">
                        Sem horários livres no expediente. Use “Outro horário” abaixo ou tente outra data.
                      </p>
                    ) : (
                      <div>
                        <p className="text-white/65 text-xs font-body mb-2">
                          Horários <span className="text-white/70">· bloco de {slotDuration} min · {freeSlotCount} {freeSlotCount === 1 ? 'livre' : 'livres'}</span>
                        </p>
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                          {daySlots.map(sl => {
                            if (!sl.available) {
                              return (
                                <div
                                  key={sl.time}
                                  aria-disabled="true"
                                  title={sl.block === 'bloqueado'
                                    ? `${sl.time} cai numa folga ou pausa.`
                                    : sl.block === 'nao-cabe'
                                    ? `Às ${sl.time} não dá: ${slotDuration} min iriam até ${sl.end} e invadem o próximo cliente.`
                                    : `${sl.time} já tem cliente marcado com ${formBarber?.name ?? 'esse barbeiro'}.`}
                                  className="py-1.5 rounded-lg border border-red-500/20 bg-red-500/[0.06] text-center cursor-not-allowed select-none"
                                >
                                  <span className="block text-sm font-heading tracking-wide tabular-nums text-red-300/50 line-through leading-tight">{sl.time}</span>
                                  <span className="block text-[10px] font-body text-red-300/70 leading-tight">{sl.block === 'bloqueado' ? 'Bloqueado' : sl.block === 'nao-cabe' ? 'Não cabe' : 'Ocupado'}</span>
                                </div>
                              )
                            }
                            const on = form.time === sl.time
                            return (
                              <button
                                type="button"
                                key={sl.time}
                                onClick={() => setForm(f => ({ ...f, time: sl.time }))}
                                aria-pressed={on}
                                className={`py-2 rounded-lg border text-sm font-heading tracking-wide tabular-nums transition-colors focus-visible:outline-none ${on
                                  ? 'bg-amber-500 border-amber-500 text-[#0a0a0a]'
                                  : 'bg-[#161616] border-[#272727] text-white/70 hover:border-amber-500/40 hover:text-white'}`}
                              >
                                {sl.time}
                              </button>
                            )
                          })}
                        </div>
                        <p className="text-white/70 text-[11px] font-body mt-2">
                          {freeSlotCount === 0
                            ? `${formBarber?.name ?? 'Esse barbeiro'} está lotado nesse dia com ${slotDuration} min. Tente outra data ou outro barbeiro.`
                            : `Vermelho = não dá pra marcar. “Não cabe”: o horário está livre, mas ${slotDuration} min invadem o próximo cliente.`}
                        </p>
                      </div>
                    )}
                    {form.barberId && form.date && !formDayLoading && (
                      <div>
                        <label htmlFor="apt-custom-time" className="block text-white/65 text-xs font-body mb-1.5">
                          Outro horário <span className="text-white/70">· qualquer hora, até fora do expediente</span>
                        </label>
                        <input
                          id="apt-custom-time"
                          type="time"
                          step={300}
                          value={form.time}
                          onChange={e => setForm(f => ({ ...f, time: normalizeTime(e.target.value) ?? '' }))}
                          className="w-full bg-[#161616] border border-[#272727] rounded-xl px-3.5 py-2.5 text-white text-sm font-body focus:outline-none focus-visible:outline-none focus:border-amber-500/40 transition-colors"
                          style={{ colorScheme: 'dark' }}
                        />
                        {bookingCheck && !bookingCheck.available && (
                          <p className="text-red-300/80 text-[11px] font-body mt-1.5">Bate com outro atendimento ou bloqueio desse barbeiro.</p>
                        )}
                      </div>
                    )}
                  </section>

                  <section className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-white/65 text-xs font-body mb-1.5">
                        Duração (min)
                        {servicesTotalDuration > 0 && <span className="text-white/70"> · soma dos serviços</span>}
                      </label>
                      <input
                        type="number"
                        min="5"
                        step="5"
                        value={form.durationMin}
                        onChange={e => setForm(f => ({ ...f, durationMin: e.target.value, time: '' }))}
                        placeholder="30"
                        className="w-full bg-[#161616] border border-[#272727] rounded-xl px-3.5 py-2.5 text-white text-sm font-body placeholder:text-white/40 focus:outline-none focus-visible:outline-none focus:border-amber-500/40 transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-white/65 text-xs font-body mb-1.5">Valor (R$)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={form.price}
                        onChange={e => setForm(f => ({ ...f, price: e.target.value }))}
                        placeholder="0,00"
                        className="w-full bg-[#161616] border border-[#272727] rounded-xl px-3.5 py-2.5 text-white text-sm font-body placeholder:text-white/40 focus:outline-none focus-visible:outline-none focus:border-amber-500/40 transition-colors"
                      />
                    </div>
                  </section>
                </div>
              </div>

              {/* Rodapé fixo: resumo + confirmar */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5 px-6 py-4 border-t border-[#1f1f1f] bg-[#111]">
                <p className="flex-1 min-w-0 text-xs font-body text-white/65 leading-relaxed">
                  {[
                    form.clientName.trim() || null,
                    form.date ? new Date(form.date + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '') : null,
                    form.time ? `${form.time}${bookingCheck ? '–' + bookingCheck.end : ''}` : null,
                    barbers.find(b => b.id === form.barberId)?.name ?? null,
                  ].filter(Boolean).join(' · ') || 'Preencha os dados ao lado para marcar.'}
                  {(form.price || servicesTotalPrice > 0) && (
                    <span className="text-amber-400 font-heading text-sm ml-2">R$ {form.price || servicesTotalPrice}</span>
                  )}
                </p>
                <button
                  onClick={() => editMode?.kind === 'edit' ? void handleEditSave(editMode.apt) : editMode?.kind === 'split' ? void handleSplitSave(editMode.apt) : void handleNewAppointment()}
                  disabled={saving || !form.clientName || !form.clientPhone || form.serviceNames.length === 0 || !form.barberId || !form.date || !form.time || (bookingCheck ? !bookingCheck.available : false)}
                  className="sm:min-w-[220px] py-3 px-6 rounded-xl bg-amber-500 text-[#0a0a0a] text-sm font-bold font-body tracking-wide hover:bg-amber-400 active:scale-[0.99] transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {saving ? <><Loader2 className="w-4 h-4 animate-spin" />Salvando…</> : editMode?.kind === 'edit' ? 'Salvar alterações' : editMode?.kind === 'split' ? 'Separar' : 'Confirmar agendamento'}
                </button>
              </div>
              </>)}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <RepeatDialog apt={repeatApt} onClose={() => setRepeatApt(null)} onConfirm={handleRepeat} />
    </div>
  )
}

export default DashboardAgenda
