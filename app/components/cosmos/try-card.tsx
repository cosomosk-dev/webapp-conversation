'use client'
import type { FC } from 'react'
import React, { useEffect, useRef } from 'react'
import { CREAM, GOLD, GOLD_LIGHT, GradeCard, NAVY, SERIF } from './cards'
import type { Grade, GradeItem } from './cards'
import { trackEvent } from '@/utils/track'

// 「3回押すだけ」の採点体験(2026/12/28)。
// 最初の1問が「40字で書く」だと重いので、選ぶだけで答案ができて、本物と同じ採点カードが出る形にした。
// 端末の中だけで動く(Difyには送らない・無料の回数も減らない)。

interface Choice { label: string, text: string, items: GradeItem[] }
interface Step { ask: string, choices: Choice[] }

const L_WHO = '「Cを被告として」と記述していること'
const L_RIGHT = '「詐害行為取消権に基づき」と記述していること'
const L_CANCEL = '「贈与の取消し」を請求する旨を記述していること'
const L_REG = '「所有権移転登記の抹消」を請求する旨を記述していること'

const STEPS: Step[] = [
  {
    ask: '誰を被告にする？',
    choices: [
      { label: 'お金を借りたB', text: 'Bを被告として、', items: [{ mark: 'ng', label: L_WHO, max: 4, got: 0, reason: '訴える相手は、財産を受け取ったC(受益者)です。債務者Bは被告になりません。' }] },
      { label: '土地をもらったC', text: 'Cを被告として、', items: [{ mark: 'ok', label: L_WHO, max: 4, got: 4 }] },
    ],
  },
  {
    ask: 'どの権利を使う？',
    choices: [
      { label: '詐害行為取消権', text: '詐害行為取消権に基づき', items: [{ mark: 'ok', label: L_RIGHT, max: 8, got: 8 }] },
      { label: '債権者代位権', text: '債権者代位権に基づき', items: [{ mark: 'ng', label: L_RIGHT, max: 8, got: 0, reason: '債権者代位権は、Bが持つ権利をAが代わりに使う制度です。Bのした贈与を取り消すのは、詐害行為取消権です。' }] },
    ],
  },
  {
    ask: '何を請求する？',
    choices: [
      {
        label: '贈与の取消しだけ',
        text: '贈与の取消しを請求する。',
        items: [
          { mark: 'ok', label: L_CANCEL, max: 4, got: 4 },
          { mark: 'ng', label: L_REG, max: 4, got: 0, reason: '登記はCの名義のままです。登記の抹消も一緒に請求します。' },
        ],
      },
      {
        label: '贈与の取消しと、登記の抹消',
        text: '贈与の取消しと所有権移転登記の抹消を請求する。',
        items: [
          { mark: 'ok', label: L_CANCEL, max: 4, got: 4 },
          { mark: 'ok', label: L_REG, max: 4, got: 4 },
        ],
      },
      {
        label: '土地をAの名義にすること',
        text: '甲土地をAに移転するよう請求する。',
        items: [
          { mark: 'ng', label: L_CANCEL, max: 4, got: 0, reason: '贈与の取消しが書かれていません。' },
          { mark: 'ng', label: L_REG, max: 4, got: 0, reason: '不動産はBの名義に戻るだけで、Aに直接移すことは請求できません。' },
        ],
      },
    ],
  },
]

const REST = [
  '### 解答例(20点)',
  '**Cを被告として、詐害行為取消権に基づき贈与の取消しと所有権移転登記の抹消を請求する。**(42字)',
  '',
  '### 解説',
  '**1. 被告は誰か** — 民法424条の7第1項1号。受益者に対する詐害行為取消請求の訴えは、受益者を被告とします。債務者Bは被告になりません。その代わり、訴えを起こした債権者は、遅滞なく債務者に訴訟告知をしなければなりません(同条2項)。',
  '',
  '**2. 何を請求できるか** — 民法424条1項で行為の取消しを、424条の6第1項で、その行為によって受益者に移った財産の返還を、あわせて請求できます。不動産の贈与なら「贈与の取消し」と「所有権移転登記の抹消」の2つです。',
  '',
  '**3. 必ず裁判で** — 詐害行為取消権は、裁判所に請求する形でしか使えません(424条1項)。裁判の外でも使える債権者代位権(423条)との大きな違いです。',
  '',
  '**4. 登記は誰に戻るか** — 不動産はBの名義に戻るだけで、Aが自分に直接移せとは言えません。自分への直接の引渡しを求められるのは、金銭と動産だけです(424条の9第1項)。',
  '',
  '**5. いつまでに** — 債務者が債権者を害すると知って行為をしたことを、債権者が知った時から2年。行為の時から10年(426条)。',
  '',
  '### よくある誤答',
  '- 債務者Bを被告にする(被告は受益者C)',
  '- 「債権者代位権に基づき」と書く(制度が別です)',
  '- 「贈与の取消し」だけで、登記の抹消(財産の返還)を落とす',
  '- 「甲土地をAに移転せよ」と書く(不動産はBの名義に戻るだけ)',
].join('\n')

const HINT = '### 満点へのひと言\n「Cを被告として」「詐害行為取消権に基づき」「贈与の取消し」「登記の抹消」。この4つを入れれば満点です。'

const NAVY_BG = 'linear-gradient(160deg,#0f1d38 0%,#1b3160 100%)'

export const TryCard: FC<{
  onClose: () => void
  onStart: () => void
  startLabel: string
  disabled?: boolean
}> = ({ onClose, onStart, startLabel, disabled }) => {
  const [picked, setPicked] = React.useState<Choice[]>([])
  const scrollRef = useRef<HTMLDivElement>(null)
  const done = picked.length >= STEPS.length
  const answer = picked.map(c => c.text).join('')

  useEffect(() => { trackEvent('try_view') }, [])
  useEffect(() => {
    if (done) { scrollRef.current?.scrollTo({ top: 0 }) }
  }, [done])

  const pick = (c: Choice) => {
    const next = [...picked, c]
    setPicked(next)
    if (next.length === 1) { trackEvent('try_tap') }
    if (next.length === STEPS.length) { trackEvent('try_done', { score: next.flatMap(x => x.items).reduce((a, b) => a + b.got, 0) }) }
  }
  const items = picked.flatMap(c => c.items)
  const total = items.reduce((a, b) => a + b.got, 0)
  const grade: Grade = { items, total, rest: total < 20 ? `${HINT}\n\n${REST}` : REST }
  const step = STEPS[Math.min(picked.length, STEPS.length - 1)]

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 px-3 py-4" onClick={onClose}>
      <div className="w-full max-w-sm h-full max-h-[720px] flex flex-col rounded-2xl overflow-hidden shadow-xl" style={{ background: CREAM }} onClick={e => e.stopPropagation()}>
        <div className="shrink-0 px-4 pt-3.5 pb-3 text-center" style={{ background: NAVY_BG }}>
          <div className="text-[18px] font-bold leading-snug" style={{ fontFamily: SERIF, color: '#f4e7c8' }}>{done ? '20点満点で、こう採点されます' : '3回押すだけで、答案ができる'}</div>
          <div className="mt-2 flex gap-1.5">
            {STEPS.map((_, i) => <span key={i} className="flex-1 h-1.5 rounded-full" style={{ background: i < picked.length ? GOLD_LIGHT : 'rgba(241,215,154,.25)' }} />)}
          </div>
        </div>
        <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-3.5 pt-3 pb-4">
          {!done && (
            <div className="rounded-xl bg-white px-3 py-2.5 text-[13px] leading-relaxed text-gray-700" style={{ border: '1px solid #e7e0d0' }}>
              Aは、Bに1000万円を貸している。Bは、Aを害すると知りながら、唯一の財産である甲土地を、事情を知るCに贈与し、登記も移した。Aは、甲土地をBの財産に戻したい。
            </div>
          )}
          <div className={`rounded-xl px-3 py-2.5 text-[14px] leading-relaxed ${done ? '' : 'mt-2.5'}`} style={{ background: NAVY, color: '#fff', minHeight: 72 }}>
            <div className="text-[11px] font-bold mb-0.5" style={{ color: GOLD_LIGHT }}>あなたの答案{answer && `(${answer.length}字)`}</div>
            {answer || <span style={{ opacity: 0.6 }}>下を押すと、ここに答案ができていきます</span>}
          </div>
          {done
            ? (
              <div className="mt-2.5">
                <GradeCard grade={grade} />
                <p className="mt-2 text-[11px] text-gray-500">※これは体験用の採点です。本物の問題では、あなたが書いた文章をAIが採点します。</p>
              </div>
            )
            : (
              <div className="mt-3.5">
                <div className="text-[17px] font-bold text-center" style={{ fontFamily: SERIF, color: NAVY }}>{step.ask}</div>
                <div className="mt-2.5 flex flex-col gap-2.5">
                  {step.choices.map(c => (
                    <button key={c.label} type="button" onClick={() => pick(c)} className="w-full rounded-xl bg-white px-4 text-[15.5px] font-bold text-left active:opacity-70" style={{ minHeight: 54, border: `1.5px solid ${GOLD}`, color: NAVY }}>{c.label}</button>
                  ))}
                </div>
              </div>
            )}
        </div>
        <div className="shrink-0 bg-white px-4 pt-2 pb-2" style={{ borderTop: '1px solid #e7e0d0' }}>
          {done && <button type="button" onClick={onStart} disabled={disabled} className="mt-1 w-full py-3 rounded-xl text-[15px] font-bold" style={{ background: NAVY_BG, color: GOLD_LIGHT }}>{startLabel}</button>}
          <button type="button" onClick={onClose} className="w-full py-2 text-[12.5px] text-gray-500">{done ? 'ホームへ' : 'あとで'}</button>
        </div>
      </div>
    </div>
  )
}
