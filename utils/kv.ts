// サーバー側だけで使う、Upstash Redis への最小の部品(ライブラリなし・fetchだけ)。
// Vercel の Storage からデータベースをつなぐと、下の環境変数が自動で入る。
const cfg = () => ({
  url: String(process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, ''),
  token: String(process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || ''),
})
export const kvReady = () => {
  const c = cfg()
  return !!(c.url && c.token)
}
export type KvValue = string | number
/** いくつかの命令を1往復で送る。返りは命令ごとの結果 */
export const kvPipe = async (cmds: KvValue[][]): Promise<any[]> => {
  const c = cfg()
  const r = await fetch(`${c.url}/pipeline`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${c.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds),
    cache: 'no-store',
  })
  const j = await r.json().catch(() => null)
  if (!r.ok || !Array.isArray(j)) { throw new Error(`KV http ${r.status}`) }
  return j.map((x) => {
    if (x?.error) { throw new Error(`KV ${x.error}`) }
    return x?.result ?? null
  })
}
export const kvRun = async (...cmd: KvValue[]) => (await kvPipe([cmd]))[0]
