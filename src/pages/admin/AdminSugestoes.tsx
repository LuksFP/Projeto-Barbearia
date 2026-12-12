import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { toast } from '@/hooks/use-toast'
import {
  SUGGESTION_STATUSES,
  type SuggestionArea,
  type SuggestionStatus,
} from '@/repositories/suggestionRepository'

/**
 * Sugestões que as barbearias mandam em /dashboard/sugestoes, todas juntas no /admin.
 * Lê pela RPC platform_admin_suggestions e muda status/resposta pela
 * platform_admin_answer_suggestion (as duas só respondem pra platform_admins).
 * O que muda aqui aparece pra barbearia na hora, na tela de Sugestões dela.
 */

interface Sugestao {
  id: string
  barbearia: string
  slug: string | null
  autor: string
  email: string | null
  area: SuggestionArea
  texto: string
  status: SuggestionStatus
  resposta: string | null
  criado_em: string
}

type Filtro = 'novas' | 'andamento' | 'fechadas' | 'todas'

const AREA: Record<SuggestionArea, string> = {
  agenda: 'Agenda', clientes: 'Clientes', financeiro: 'Financeiro',
  site: 'Link do cliente', equipe: 'Equipe', outro: 'Outra coisa',
}

// Mesmos nomes que a barbearia vê na tela dela.
const STATUS: Record<SuggestionStatus, { label: string; cls: string }> = {
  recebida: { label: 'Recebida', cls: 'text-white/75 border-white/15' },
  analisando: { label: 'Estamos vendo', cls: 'text-sky-300 border-sky-400/30' },
  vai_entrar: { label: 'Vai entrar', cls: 'text-amber-300 border-amber-400/40' },
  no_ar: { label: 'Já está no app', cls: 'text-emerald-300 border-emerald-400/40' },
  nao_agora: { label: 'Agora não', cls: 'text-white/60 border-white/10' },
}

const noFiltro = (s: SuggestionStatus, f: Filtro) =>
  f === 'todas' ? true
  : f === 'novas' ? s === 'recebida'
  : f === 'andamento' ? s === 'analisando' || s === 'vai_entrar'
  : s === 'no_ar' || s === 'nao_agora'

const quando = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '')

export default function AdminSugestoes() {
  const [lista, setLista] = useState<Sugestao[] | null>(null)
  const [erro, setErro] = useState(false)
  const [filtro, setFiltro] = useState<Filtro>('novas')

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc('platform_admin_suggestions')
    if (error) { setErro(true); return }
    setErro(false)
    setLista(data as unknown as Sugestao[])
  }, [])

  useEffect(() => { void carregar() }, [carregar])

  const novas = useMemo(() => (lista ?? []).filter(s => s.status === 'recebida').length, [lista])
  const visiveis = (lista ?? []).filter(s => noFiltro(s.status, filtro))

  const salvo = (id: string, status: SuggestionStatus, resposta: string | null) =>
    setLista(l => l && l.map(s => (s.id === id ? { ...s, status, resposta } : s)))

  return (
    <section className="mt-14" id="sugestoes">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-3 mb-1">
        <h2 className="font-heading text-2xl tracking-wide text-white">
          SUGESTÕES {novas > 0 && <span className="text-amber-400 tabular-nums">{novas} nova{novas > 1 ? 's' : ''}</span>}
        </h2>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filtrar sugestões">
          {([['novas', 'Novas'], ['andamento', 'Em andamento'], ['fechadas', 'Respondidas'], ['todas', 'Todas']] as const).map(([f, label]) => (
            <button
              key={f}
              role="tab"
              aria-selected={filtro === f}
              onClick={() => setFiltro(f)}
              className={`px-3 py-1 rounded-full text-xs font-body border transition-colors ${
                filtro === f ? 'bg-amber-400 text-black border-amber-400' : 'border-white/10 text-white/70 hover:text-white hover:border-white/25'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="text-white/55 text-sm font-body mb-4">O que as barbearias pedem em Sugestões. A resposta aparece pra elas assinada como BarberPro.</p>

      {erro ? (
        <p className="py-8 text-red-300 text-sm font-body border-t border-white/10">
          Não deu pra carregar as sugestões. <button onClick={() => void carregar()} className="underline hover:text-red-200">Tentar de novo</button>
        </p>
      ) : !lista ? (
        <Loader2 className="w-5 h-5 animate-spin text-white/50 my-10" />
      ) : visiveis.length === 0 ? (
        <p className="py-10 text-white/55 text-sm font-body border-t border-white/10">
          {filtro === 'novas' ? 'Nenhuma sugestão nova. Tudo respondido.' : 'Nada nesse filtro.'}
        </p>
      ) : (
        <ul className="border-t border-white/10">
          {visiveis.map(s => <Item key={s.id} s={s} onSalvo={salvo} />)}
        </ul>
      )}
    </section>
  )
}

function Item({ s, onSalvo }: { s: Sugestao; onSalvo: (id: string, st: SuggestionStatus, r: string | null) => void }) {
  const [aberto, setAberto] = useState(false)
  const [status, setStatus] = useState<SuggestionStatus>(s.status)
  const [resposta, setResposta] = useState(s.resposta ?? '')
  const [salvando, setSalvando] = useState(false)
  const st = STATUS[s.status]

  const salvar = async () => {
    setSalvando(true)
    const texto = resposta.trim() || null
    const { error } = await supabase.rpc('platform_admin_answer_suggestion', { p_id: s.id, p_status: status, p_reply: texto })
    setSalvando(false)
    if (error) {
      toast({ title: 'Não salvou', description: 'Tente de novo em instantes.', variant: 'destructive' })
      return
    }
    onSalvo(s.id, status, texto)
    setAberto(false)
    toast({ title: 'Sugestão atualizada', description: `${s.barbearia} já vê o novo status.` })
  }

  return (
    <li className="py-5 border-b border-white/[0.06] grid md:grid-cols-[minmax(0,1fr)_auto] gap-x-8 gap-y-3">
      <div className="min-w-0">
        <p className="text-xs font-body text-white/55">
          {s.slug ? (
            <Link to={`/b/${s.slug}`} target="_blank" className="text-white hover:text-amber-300">{s.barbearia}</Link>
          ) : <span className="text-white">{s.barbearia}</span>}
          <span> · {s.autor}</span>
          {s.email && <span className="text-white/40"> ({s.email})</span>}
          <span> · {AREA[s.area] ?? s.area} · {quando(s.criado_em)}</span>
        </p>
        <p className="mt-1.5 text-white/90 text-[15px] font-body leading-relaxed whitespace-pre-line break-words">{s.texto}</p>
        {s.resposta && !aberto && (
          <p className="mt-2 text-sm font-body text-white/70 border-l-2 border-amber-400/60 pl-3">
            <span className="text-amber-300 font-semibold">BarberPro:</span> {s.resposta}
          </p>
        )}

        {aberto && (
          <div className="mt-4 max-w-2xl">
            <div className="flex flex-wrap gap-1.5 mb-3" role="radiogroup" aria-label="Status">
              {SUGGESTION_STATUSES.map(k => (
                <button
                  key={k}
                  role="radio"
                  aria-checked={status === k}
                  onClick={() => setStatus(k)}
                  className={`px-2.5 py-1 rounded-md border text-xs font-body transition-colors ${
                    status === k ? 'bg-white text-black border-white' : `${STATUS[k].cls} hover:bg-white/[0.05]`
                  }`}
                >
                  {STATUS[k].label}
                </button>
              ))}
            </div>
            <textarea
              value={resposta}
              onChange={e => setResposta(e.target.value)}
              maxLength={1000}
              rows={3}
              placeholder="Resposta pra barbearia (opcional)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-white text-sm font-body placeholder:text-white/35 focus:outline-none focus:border-amber-400/60 resize-y"
            />
            <div className="mt-2 flex items-center gap-2">
              <button
                onClick={() => void salvar()}
                disabled={salvando}
                className="px-4 py-2 rounded-lg bg-amber-400 text-black text-sm font-body font-semibold hover:bg-amber-300 disabled:opacity-60 flex items-center gap-2"
              >
                {salvando && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Salvar
              </button>
              <button
                onClick={() => { setAberto(false); setStatus(s.status); setResposta(s.resposta ?? '') }}
                className="px-3 py-2 rounded-lg text-white/65 hover:text-white text-sm font-body"
              >
                Cancelar
              </button>
              <span className="ml-auto text-white/40 text-[11px] font-body tabular-nums">{resposta.length}/1000</span>
            </div>
          </div>
        )}
      </div>

      <div className="flex md:flex-col items-center md:items-end gap-2 md:pt-5">
        <span className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-body ${st.cls}`}>{st.label}</span>
        {!aberto && (
          <button onClick={() => setAberto(true)} className="text-xs font-body text-amber-300 hover:text-amber-200">
            {s.resposta || s.status !== 'recebida' ? 'Mudar' : 'Responder'}
          </button>
        )}
      </div>
    </li>
  )
}
