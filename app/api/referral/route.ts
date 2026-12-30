import { createHash, randomInt } from 'node:crypto'
import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { kvPipe, kvReady, kvRun } from '@/utils/kv'

// 友達紹介(2人とも30日間、採点し放題)。
//   me     … 自分の紹介コードと、無料期間の期限をもらう(コードは初めての時だけ作る)
//   enter  … 友達のコードを入れる。もう1問採点したことがある人は、その場で成立
//   graded … コードを入れた人が1問採点した。ここで成立
// 特典は「1問採点したこと」に付ける。インストールやレビューには付けない(Google Play の決まり)。
// 置くのは、端末ごとのでたらめな番号・コード・期限・人数だけ。名前や答案は置かない。
export const dynamic = 'force-dynamic'

const DAYS = 30
const INVITE_MAX = 3 // 1人が紹介で無料をもらえる回数
const KEEP_SEC = 400 * 86400 // 400日さわらなければ自動で消える
const MISS_MAX = 20 // コードのまちがいは、同じ場所から10分に20回まで
const MISS_SEC = 600
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ' // 見まちがえる 0 O 1 I L は使わない
const DAY = 86400000

const devKey = (id: string) => `cosmosk:ref:dev:${id}`
const codeKey = (code: string) => `cosmosk:ref:code:${code}`
const newCode = () => Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join('')
const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

interface Dev { code?: string, until?: string, invited?: string, from?: string, granted?: string }
const readDev = async (id: string): Promise<Dev> => {
  const flat = await kvRun('HGETALL', devKey(id))
  if (!Array.isArray(flat)) { return flat || {} }
  const out: Record<string, string> = {}
  for (let i = 0; i < flat.length; i += 2) { out[flat[i]] = String(flat[i + 1]) }
  return out
}
const view = (d: Dev) => ({
  ok: true,
  code: d.code || '',
  until: Number(d.until) || 0,
  invited: Math.min(INVITE_MAX, Number(d.invited) || 0),
  max: INVITE_MAX,
  entered: !!d.from,
  granted: !!d.granted,
})
const extend = async (id: string, d: Dev) => {
  const until = Math.max(Date.now(), Number(d.until) || 0) + DAYS * DAY
  await kvPipe([['HSET', devKey(id), 'until', until], ['EXPIRE', devKey(id), KEEP_SEC]])
}

/** 成立。先に「成立」の印を1回だけ付けるので、同時に2回来ても1回分しか付かない */
const grant = async (id: string, me: Dev) => {
  if (!me.from || await kvRun('HSETNX', devKey(id), 'granted', Date.now()) !== 1) { return }
  await extend(id, me)
  const owner = await kvRun('GET', codeKey(me.from))
  if (!owner || owner === id) { return }
  if (await kvRun('HINCRBY', devKey(owner), 'invited', 1) > INVITE_MAX) { return }
  await extend(owner, await readDev(owner))
}

export async function POST(request: NextRequest) {
  if (!kvReady()) { return json({ ok: false, reason: 'off' }, 503) }
  const b = await request.json().catch(() => null)
  const id = String(b?.id || '')
  if (!/^[a-f0-9]{32}$/.test(id)) { return json({ ok: false, reason: 'bad_request' }, 400) }
  try {
    const me = await readDev(id)

    if (b.op === 'me') {
      if (!me.code && b.create) {
        for (let i = 0; i < 5 && !me.code; i++) {
          const code = newCode()
          if (await kvRun('SET', codeKey(code), id, 'NX', 'EX', KEEP_SEC) !== 'OK') { continue }
          // 同時に2回来た時は、先に決まったコードを使う
          if (await kvRun('HSETNX', devKey(id), 'code', code) === 1) { me.code = code }
          else {
            await kvRun('DEL', codeKey(code))
            me.code = await kvRun('HGET', devKey(id), 'code')
          }
        }
      }
      if (me.code) { await kvPipe([['EXPIRE', devKey(id), KEEP_SEC], ['EXPIRE', codeKey(me.code), KEEP_SEC]]) }
      return json(view(me))
    }

    if (b.op === 'enter') {
      const code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
      if (me.from) { return json({ ok: false, reason: 'already' }) }
      if (code.length !== 6) { return json({ ok: false, reason: 'not_found' }) }
      if (code === me.code) { return json({ ok: false, reason: 'own' }) }
      const ip = request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for')?.split(',')[0] || ''
      const miss = `cosmosk:ref:miss:${createHash('sha256').update(ip).digest('hex').slice(0, 24)}`
      const [missed, owner] = await kvPipe([['GET', miss], ['GET', codeKey(code)]])
      if (Number(missed) >= MISS_MAX) { return json({ ok: false, reason: 'busy' }, 429) }
      if (!owner) {
        await kvPipe([['SET', miss, 0, 'NX', 'EX', MISS_SEC], ['INCR', miss]])
        return json({ ok: false, reason: 'not_found' })
      }
      const inviter = await readDev(owner)
      if (Number(inviter.invited) >= INVITE_MAX) { return json({ ok: false, reason: 'full' }) }
      // 自分が紹介した相手のコードは使えない(2人でぐるぐる回すのを防ぐ)
      if (inviter.from && inviter.from === me.code) { return json({ ok: false, reason: 'pair' }) }
      if (await kvRun('HSETNX', devKey(id), 'from', code) !== 1) { return json({ ok: false, reason: 'already' }) }
      await kvRun('EXPIRE', devKey(id), KEEP_SEC)
      me.from = code
      if (b.graded) { await grant(id, me) }
      return json(view(await readDev(id)))
    }

    if (b.op === 'graded') {
      if (me.from && !me.granted) { await grant(id, me) }
      return json(view(await readDev(id)))
    }
    return json({ ok: false, reason: 'bad_request' }, 400)
  }
  catch (e) {
    console.error('referral', e)
    return json({ ok: false, reason: 'error' }, 500)
  }
}
