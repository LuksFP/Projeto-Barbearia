// QR e copia e cola do Pix na chave da própria barbearia. Sem gateway não há
// aviso de pagamento: a tela deixa claro que a barbearia confere no banco.
import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import type { OwnPixCode } from '@/repositories/ownPixRepository'

const OwnPixPayment = ({ code, primary, demo }: { code: OwnPixCode; primary: string; demo: boolean }) => {
  const [image, setImage] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (demo) return
    let alive = true
    void import('qrcode')
      .then(q => q.toDataURL(code.payload, { width: 416, margin: 1 }))
      .then(url => { if (alive) setImage(url) })
      .catch(() => { /* sem imagem: o copia e cola resolve */ })
    return () => { alive = false }
  }, [code.payload, demo])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code.payload)
      setCopied(true)
    } catch {
      setCopied(false) // o código fica visível pra copiar na mão
    }
  }

  return (
    <div className="text-center space-y-3">
      {image && <img src={image} alt="QR Code do Pix" className="w-52 h-52 mx-auto rounded-md bg-white p-2" />}
      <p className="text-white/70 text-xs font-body">
        {demo ? 'Demonstração: este código não recebe dinheiro.' : 'Leia o QR Code no app do banco ou copie o código.'}
        {' '}No app, confira o nome: <strong className="text-white">{code.holderName}</strong>.
      </p>
      <p className="select-all break-all rounded-md border border-white/10 px-3 py-2 text-left text-white/55 text-[11px] font-mono max-h-20 overflow-y-auto">{code.payload}</p>
      <button type="button" onClick={() => void copy()}
        className="w-full py-3.5 rounded-md font-body font-bold text-sm flex items-center justify-center gap-2"
        style={{ backgroundColor: primary, color: '#0a0a0a' }}>
        {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
        {copied ? 'Código copiado' : 'Copiar código Pix'}
      </button>
      <p className="text-white/55 text-xs font-body">
        O Pix vai direto pra barbearia. Ela confere no banco e confirma; esta tela não atualiza sozinha.
      </p>
    </div>
  )
}

export default OwnPixPayment
