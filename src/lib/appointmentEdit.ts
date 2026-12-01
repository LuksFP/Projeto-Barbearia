// Editar e separar um agendamento já marcado (ex.: "Corte + Corte" do pai e do
// filho vira dois horários). O agendamento guarda os serviços juntos no nome
// ("Corte + Barba"); aqui eles voltam a ser a lista de serviços cadastrados.
// Testes em tests/appointmentEdit.test.ts.

export interface EditService {
  id: string
  name: string
  price: number
  durationMin: number
  category?: string
}

/** Serviços cadastrados que formam o nome gravado. Nome repetido ("Corte + Corte") vira dois. */
export function servicesFromLabel(label: string, services: EditService[]): EditService[] {
  return label
    .split(' + ')
    .map(part => services.find(s => s.name === part.trim()))
    .filter((s): s is EditService => !!s)
}

export interface Summary {
  label: string
  ids: string[]
  category: string | null
  price: number
  duration: number
}

/** O que vai pro banco: nomes juntos, preço e tempo somados. */
export function summarize(picked: EditService[], fallbackDuration: number): Summary {
  const duration = picked.reduce((acc, s) => acc + (s.durationMin || 0), 0)
  return {
    label: picked.map(s => s.name).join(' + '),
    ids: picked.map(s => s.id),
    category: picked.length > 1 ? 'Combo' : picked[0]?.category ?? null,
    price: picked.reduce((acc, s) => acc + s.price, 0),
    duration: duration > 0 ? duration : fallbackDuration,
  }
}

/**
 * Separar: tira do agendamento original os serviços que vão pro horário novo.
 * Tira uma ocorrência por serviço (pai e filho: "Corte + Corte" − "Corte" = "Corte").
 * Devolve null se não sobrar nada no original.
 */
export function remainingAfterSplit(current: EditService[], moving: EditService[]): EditService[] | null {
  const left = [...current]
  for (const m of moving) {
    const i = left.findIndex(s => s.id === m.id)
    if (i === -1) return null
    left.splice(i, 1)
  }
  return left.length ? left : null
}

/** Horário digitado à mão ("9:05", "21:30") → "HH:MM", ou null se não for hora válida. */
export function normalizeTime(value: string): string | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(value.trim())
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}
