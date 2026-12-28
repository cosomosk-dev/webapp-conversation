'use client'
import type { FC } from 'react'
import React from 'react'
import { NAVY, SERIF, parseGrade } from '@/app/components/cosmos/cards'
import { REVIEW_FREE_END_MIN_SCORE } from '@/app/components/cosmos/exam-card'

// 無料の5回目の採点のあとに出すカード(2026/12/28)
// 順番: 惜しい(あと何点か) → こうしたら点数が伸びる → レビューのお願い(REVIEW_FREE_END_MIN_SCORE 点以上の人だけ)

const TIP_MAX = 140
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

/** 採点の文章の「満点へのひと言」を取り出す。無ければ、いちばん点を落とした基準から作る。どちらも無ければ空 */
export const growthTipOf = (content: string): string => {
  const m = (content || '').match(/満点へのひと言[*＊】」:：\s]*\n+([\s\S]*?)(?=\n\s*(?:#{1,6}\s|\*\*[^\n]+\*\*\s*(?:\n|$)|---|【)|$)/)
  const hint = (m?.[1] || '')
    .replace(/\*\*/g, '')
    .replace(/^\s*[-*・]\s*/gm, '')
    .replace(/\s*\n+\s*/g, ' ')
    .trim()
  if (hint) {
    if (hint.length <= TIP_MAX) { return hint }
    const cut = hint.slice(0, TIP_MAX)
    const end = cut.lastIndexOf('。')
    return end >= 20 ? cut.slice(0, end + 1) : `${cut}…`
  }
  const items = parseGrade(content)?.items || []
  const worst = [...items].sort((a, b) => (b.max - b.got) - (a.max - a.got))[0]
  if (!worst || worst.max - worst.got <= 0) { return '' }
  const what = worst.label.replace(/\s*(?:と|を|旨を)?\s*記述し?て?(?:いる)?こと\s*$/, '')
  return `${what} … ここを直すと、あと${fmt(worst.max - worst.got)}点伸びます。`
}

export const freeEndHeadOf = (score: number): string => {
  if (score >= 20) { return '満点です。おつかれさまでした' }
  if (score >= 14) { return `惜しい！ あと${fmt(20 - score)}点で満点` }
  return score >= REVIEW_FREE_END_MIN_SCORE ? '惜しい！ 半分は取れています' : '直す所が見えました'
}

export const FreeEndCard: FC<{
  score: number
  content: string
  storeUrl: string
  onReview: () => void
}> = ({ score, content, storeUrl, onReview }) => {
  const askReview = score >= REVIEW_FREE_END_MIN_SCORE
  const tip = score < 20 ? growthTipOf(content) : ''
  if (!askReview && !tip) { return null }
  return (
    <div data-free-end={askReview ? 'review' : 'tip'} className="mt-6 rounded-2xl bg-white px-4 py-4 text-center" style={{ border: '1.5px solid #C9A227' }}>
      <div className="text-[18px] font-bold" style={{ fontFamily: SERIF, color: NAVY }}>{freeEndHeadOf(score)}</div>
      {tip && (
        <div className="mt-3 rounded-xl px-3 py-3 text-left" style={{ background: '#FFFBEC' }}>
          <div className="text-[13px] font-extrabold" style={{ color: '#7A5B00' }}>こうしたら、点数が伸びます</div>
          <div className="mt-1 text-[14px] leading-relaxed text-gray-800">{tip}</div>
        </div>
      )}
      {askReview && (
        <>
          <div className="mt-3 text-[13px] leading-relaxed text-gray-600">使ってみた感想を、レビューで聞かせてください。<br />★だけでも送れます。</div>
          <a
            href={storeUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onReview}
            className="mt-3 flex items-center justify-center rounded-full px-4 text-[15px] font-extrabold"
            style={{ minHeight: 48, border: '1.5px solid #C9A227', background: '#FFFBEC', color: '#7A5B00' }}
          >
            ★ レビューを書く ›
          </a>
        </>
      )}
    </div>
  )
}
