/** Chama uma Edge Function de cobrança com o JWT do dono. */
export async function callBilling(
  name: string,
  accessToken: string,
  body: Record<string, string>,
): Promise<{ url?: string; success?: boolean }> {
  let res: Response
  try {
    res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('Erro de conexão. Verifique sua internet.')
  }
  const data = await res.json().catch(() => ({})) as { url?: string; success?: boolean; error?: string }
  if (!res.ok) throw new Error(data.error ?? 'Não deu certo. Tente de novo.')
  return data
}
