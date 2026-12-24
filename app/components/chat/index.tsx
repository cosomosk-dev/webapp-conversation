'use client'
import type { FC } from 'react'
import React, { useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import cn from 'classnames'
import { useTranslation } from 'react-i18next'
import Textarea from 'rc-textarea'
import Answer from './answer'
import Question from './question'
import { CREAM, GOLD, GOLD_LIGHT, GradeCard, NAVY, SERIF, isQuestion } from '@/app/components/cosmos/cards'
import type { Grade } from '@/app/components/cosmos/cards'
import type { FeedbackFunc } from './type'
import type { ChatItem, VisionFile, VisionSettings } from '@/types/app'
import { TransferMethod } from '@/types/app'
import Toast from '@/app/components/base/toast'
import { useImageFiles } from '@/app/components/base/image-uploader/hooks'
import type { FileEntity, FileUpload } from '@/app/components/base/file-uploader-in-attachment/types'
import { getProcessedFiles } from '@/app/components/base/file-uploader-in-attachment/utils'
import { ExamResultCard, LineIcon, RUBRIC_HEAD, XIcon, buildExamMessage, examProblemOf, fetchExamRubric, lastScoreOf } from '@/app/components/cosmos/exam-card'
import { doShare } from '@/app/components/cosmos/share-buttons'
import type { ExamScores } from '@/app/components/cosmos/exam-card'
import { SpreadCard } from '@/app/components/cosmos/spread-card'
import { BUY_TRIED_KEY, buyWithTracking, trackEvent } from '@/utils/track'
import type { BuyState } from '@/utils/track'
import { buyFixedNotice } from '@/utils/buy-fixed'

// ---- 本試験モード(問44〜46の答案をAIで予想採点) ----
// 入口は visibleFrom(試験終了の16:00)以降に出す。URLに ?exam=1 を付けると試験前でも出る(動作確認用)。
// 送る文面は「本試験 問44 採点：<答案>」(全角コロン)。Dify側の分岐はこの先頭文字列で判定する。
// 本試験の採点は無料枠(cosmosk_free_used)を消費しない・有料プランでなくても使える。
export const EXAM_MODE = {
  visibleFrom: '2026-11-08T16:00:00+09:00',
  forceParam: 'exam',
  problems: ['問44', '問45', '問46'],
  storeUrl: 'https://play.google.com/store/apps/details?id=com.cosmosk.app',
  utm: 'utm_source%3Dshare%26utm_medium%3Dx%26utm_campaign%3Dhonshiken2026',
} as const
export const EXAM_SCORES_KEY = 'cosmosk_exam_scores'
export const EXAM_MC_KEY = 'cosmosk_exam_mc'

export interface IChatProps {
  chatList: ChatItem[]
  /**
   * Whether to display the editing area and rating status
   */
  feedbackDisabled?: boolean
  /**
   * Whether to display the input area
   */
  isHideSendInput?: boolean
  onFeedback?: FeedbackFunc
  checkCanSend?: () => boolean
  onSend?: (message: string, files: VisionFile[]) => void
  useCurrentUserAvatar?: boolean
  isResponding?: boolean
  controlClearQuery?: number
  visionConfig?: VisionSettings
  fileConfig?: FileUpload
}

// 「試験まで使い放題パス」の販売終了(パスの期限と同じ 2027/11/30 いっぱい・日本時間)
const EXAM_PASS_SALE_END = Date.parse('2027-12-01T00:00:00+09:00')

// ---- 無料で見られる問題(新規ユーザーは固定の5問まで) ----
// 2026/12/20: 課金していない人は、無料で解ける問題を固定の5問にする(前から使っている人も含む)。
// Dify側は「無料出題スタート」を受けると5問(7・13・57・74・85)だけから出す。
// 前から使っている人には、最初に1回だけお知らせを出す(★で保存した問題はこれまでどおり見られる)。
export const ACCESS_KEY = 'cosmosk_access'
export const FREE_Q_LIMIT = 5
export const FREE_Q_KEY = 'cosmosk_free_q_used'
export const FREE_START_QUERY = '無料出題スタート'
// 購入の不具合が直った版の公開日時。空の間は、だれにもお知らせを出さない(例: '2026-12-26T18:00:00+09:00')
const BUYFIX_AT = { android: '', ios: '' }
const APP_STORE_URL = 'https://play.google.com/store/apps/details?id=com.cosmosk.app'
const LEGACY_KEYS = ['cosmosk_free_used', 'cosmosk_grade_success', 'cosmosk_favs', 'cosmosk_premium', 'cosmosk_stats', 'cosmosk_whatsnew_seen', 'cosmosk_sample_seen', 'cosmosk_review_prompt_shown', EXAM_SCORES_KEY, EXAM_MC_KEY]
export const FREE5_NOTICE_KEY = 'cosmosk_free5_notice_seen'
// 前から使っている人か(端末に何かしら記録が残っているか)。お知らせを出すかの判定に使う
// ページを開いた最初の判定を覚えておく(このあと他の初期化が既読の印を書き込むため、後から測り直すと新しい人も「前から」に見える)
let returningAtLoad: boolean | null = null
export const isReturningUser = (): boolean => {
  if (returningAtLoad !== null) { return returningAtLoad }
  try { returningAtLoad = LEGACY_KEYS.some(k => localStorage.getItem(k) !== null) }
  catch { returningAtLoad = false }
  return returningAtLoad
}
export const resolveAccessMode = (): 'full' | 'free5' => {
  try { localStorage.setItem(ACCESS_KEY, 'free5') }
  catch { }
  return 'free5'
}
// Difyに送る文面(画面の表示は「出題スタート」のまま)
export const toServerQuery = (message: string): string => {
  try {
    if (message.trim() === '出題スタート' && localStorage.getItem('cosmosk_premium') !== '1' && localStorage.getItem(ACCESS_KEY) === 'free5') { return FREE_START_QUERY }
  }
  catch { }
  return message
}
// 会話の履歴をDifyから読み直したとき、「無料出題スタート」を画面用の「出題スタート」に戻す
export const toDisplayQuery = (q: string): string => ((q || '').trim() === FREE_START_QUERY ? '出題スタート' : q)

const Chat: FC<IChatProps> = ({
  chatList,
  feedbackDisabled = false,
  isHideSendInput = false,
  onFeedback,
  checkCanSend,
  onSend = () => { },
  useCurrentUserAvatar,
  isResponding,
  controlClearQuery,
}) => {
  const { t } = useTranslation()
  const { notify } = Toast
  const isUseInputMethod = useRef(false)

  const [query, setQuery] = React.useState('')
  const queryRef = useRef('')

  const handleContentChange = (e: any) => {
    const value = e.target.value
    setQuery(value)
    queryRef.current = value
  }

  const logError = (message: string) => {
    notify({ type: 'error', message, duration: 3000 })
  }

  const valid = () => {
    const query = queryRef.current
    if (!query || query.trim() === '') {
      logError(t('app.errorMessage.valueOfVarRequired'))
      return false
    }
    return true
  }

  useEffect(() => {
    if (controlClearQuery) {
      setQuery('')
      queryRef.current = ''
    }
  }, [controlClearQuery])
  const { files, onClear } = useImageFiles()

  const [attachmentFiles, setAttachmentFiles] = React.useState<FileEntity[]>([])

  // ---- キーボード表示時のオフセット(visualViewport fallback) ----
  const [keyboardOffset, setKeyboardOffset] = React.useState(0)
  const [viewBox, setViewBox] = React.useState<{ top: number, height: number } | null>(null) // いま見えている範囲(キーボードを除く)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) { return }
    const handleResize = () => {
      const offset = window.innerHeight - vv.height - vv.offsetTop
      setKeyboardOffset(Math.max(0, Math.round(offset)))
      setViewBox({ top: Math.max(0, Math.round(vv.offsetTop)), height: Math.round(vv.height) })
    }
    vv.addEventListener('resize', handleResize)
    vv.addEventListener('scroll', handleResize)
    handleResize()
    return () => {
      vv.removeEventListener('resize', handleResize)
      vv.removeEventListener('scroll', handleResize)
    }
  }, [])

  // ---- 無料枠(累計5回)のカウンター ----
  // 2026/12/7: 10→5回(11/30の決定。Google Play側は12/2から月700円)
  const FREE_LIMIT = 5
  const QUOTA_KEY = 'cosmosk_free_used'
  const REVIEW_ENABLED = true // 不調時はfalseにすればレビューリンクを即停止できる
  const REVIEW_KEY = 'cosmosk_review_prompt_shown'
  const REVIEW_COUNT_KEY = 'cosmosk_grade_success'
  const readUsed = (): number => {
    try { return Number(localStorage.getItem(QUOTA_KEY)) || 0 }
    catch { return 0 }
  }
  const [usedToday, setUsedToday] = React.useState(0)
  const [premium, setPremium] = React.useState(false)
  const [showReviewLink, setShowReviewLink] = React.useState(false)
  const [showPaywall, setShowPaywall] = React.useState(false)
  const [isNativeApp, setIsNativeApp] = React.useState(false)
  const [canBuyPass, setCanBuyPass] = React.useState(false)
  const [limitedQ, setLimitedQ] = React.useState(false) // 新規ユーザー(無料で見られる問題は5問まで)
  const [freeQUsed, setFreeQUsed] = React.useState(0)
  const [paywallReason, setPaywallReason] = React.useState<'grade' | 'question'>('grade')
  const [showFree5Notice, setShowFree5Notice] = React.useState(false)
  const closeFree5Notice = () => {
    try { localStorage.setItem(FREE5_NOTICE_KEY, '1') }
    catch { }
    setShowFree5Notice(false)
  }

  const checkPremium = () => {
    try {
      const isPremium = localStorage.getItem('cosmosk_premium') === '1'
      setPremium(isPremium)
      if (isPremium) { setShowPaywall(false) }
    }
    catch { }
  }

  const checkNativeRef = React.useRef(() => {
    const detected = !!(window as any).CosmosBilling
    setIsNativeApp(detected)
    // 「試験まで使い放題パス」は、対応した版のアプリにだけ関数がある。古い版と販売終了後はボタンを出さない
    setCanBuyPass(typeof (window as any).CosmosBilling?.subscribeExamPass === 'function' && Date.now() < EXAM_PASS_SALE_END)
    return detected
  })

  useEffect(() => {
    // 他の初期化(お知らせ・見本の既読など)より先に判定する
    try {
      if (isReturningUser() && localStorage.getItem(FREE5_NOTICE_KEY) === null && localStorage.getItem('cosmosk_premium') !== '1') { setShowFree5Notice(true) }
    }
    catch { }
    setLimitedQ(resolveAccessMode() === 'free5')
    try { setFreeQUsed(Number(localStorage.getItem(FREE_Q_KEY)) || 0) }
    catch { }
    setUsedToday(readUsed())
    checkPremium()
    const checkNative = checkNativeRef.current
    checkNative()
    window.addEventListener('nativeAppReady', checkNative)
    window.addEventListener('cosmosk_premium_changed', checkPremium)
    const retryTimer = setInterval(() => {
      if (checkNative()) { clearInterval(retryTimer) }
    }, 500)
    const cleanupTimer = setTimeout(() => clearInterval(retryTimer), 5000)
    return () => {
      window.removeEventListener('nativeAppReady', checkNative)
      window.removeEventListener('cosmosk_premium_changed', checkPremium)
      clearInterval(retryTimer)
      clearTimeout(cleanupTimer)
    }
  }, [])
  // 購入ボタンを押したのに買えていない端末だけに「直りました」のお知らせを1回出す。
  // BUYFIX_AT が空の間は、だれにも出ない(アプリ側の準備を待つため、開いて5秒後に見る)
  useEffect(() => {
    const timer = setTimeout(() => {
      buyFixedNotice({
        at: BUYFIX_AT,
        tried: BUY_TRIED_KEY,
        inApp: !!(window as any).CosmosBilling,
        paid: () => localStorage.getItem('cosmosk_premium') === '1',
        androidUrl: APP_STORE_URL,
        iosUrl: '',
        open: (url) => { window.location.href = url },
        track: name => trackEvent(name),
        bg: '#1b3160',
        fg: '#f4e7c8',
        title: '購入できるようになりました',
        body: '前に購入がうまくいかなかった方へ。\nご迷惑をおかけしました。\n\nアプリを最新版に更新してから、\nもう一度お試しください。',
        button: 'ストアを開いて更新する',
      })
    }, 5200)
    return () => clearTimeout(timer)
  }, [])
  const remaining = Math.max(0, FREE_LIMIT - usedToday)
  const chargePendingRef = React.useRef(false) // 無料枠を1つ消費した送信(失敗時の返金用)
  const gradePendingRef = React.useRef(false) // 答案を送った(課金済みでも立つ。採点後の記録・レビューリンク用)
  const refundUsed = () => {
    const u = readUsed()
    const next = Math.max(0, u - 1)
    try { localStorage.setItem(QUOTA_KEY, String(next)) }
    catch { }
    setUsedToday(next)
  }
  useEffect(() => {
    if (isResponding || !gradePendingRef.current)
    { return }
    gradePendingRef.current = false
    const wasCharged = chargePendingRef.current
    chargePendingRef.current = false
    const last = chatList[chatList.length - 1]
    if (last && last.isAnswer && (!last.content || !last.content.trim())) {
      if (wasCharged) { refundUsed() }
    }
    else {
      // ホーム画面の「採点した数・平均点」用に記録(端末内のみ)
      try {
        const sm = String(last?.content || '').match(/採点結果[^\n]*?(\d{1,2}(?:\.\d+)?)\s*[/／]\s*20/)
        if (sm) {
          const sc = Number(sm[1])
          if (sc >= 0 && sc <= 20) {
            const v = JSON.parse(localStorage.getItem('cosmosk_stats') || '{}')
            localStorage.setItem('cosmosk_stats', JSON.stringify({ n: (Number(v.n) || 0) + 1, sum: (Number(v.sum) || 0) + sc }))
          }
        }
      }
      catch { }
      if (REVIEW_ENABLED) {
        try {
          const n = (Number(localStorage.getItem(REVIEW_COUNT_KEY)) || 0) + 1
          localStorage.setItem(REVIEW_COUNT_KEY, String(n))
          // 15点以上(20点満点)を取った採点の直後に表示(12→15に変更、2026/10/14)。見た目・位置は従来のまま
          // 小数の点数(14.5/20など)も正しく読む
          const scoreRe = /(\d{1,2}(?:\.\d+)?)\s*[/／]\s*20/g
          const text = String(last?.content || '')
          let score = -1
          // 最後に出てくる「◯/20」を点数として読む(動きは前と同じ。コミット前の検査に通る書き方に直しただけ)
          for (const m of text.matchAll(scoreRe)) { score = Number(m[1]) }
          if (n >= 1 && score >= 15 && score <= 20) {
            setShowReviewLink(true)
          }
        }
        catch { }
      }
    }
  }, [isResponding])

  // ---- 本試験モードの状態 ----
  const [examVisible, setExamVisible] = React.useState(false)
  const [examOpen, setExamOpen] = React.useState(false)
  const [examProblem, setExamProblem] = React.useState<string>(EXAM_MODE.problems[0])
  const [examAnswer, setExamAnswer] = React.useState('')
  const [examScores, setExamScores] = React.useState<ExamScores>({})
  const [examMc, setExamMc] = React.useState('')
  const examPendingRef = React.useRef<string | null>(null) // 採点待ちの問番号(返事が来たら点数を読む)
  const examInputRef = useRef<any>(null)
  useEffect(() => {
    try {
      const forced = new URLSearchParams(window.location.search).get(EXAM_MODE.forceParam) === '1'
      setExamVisible(forced || Date.now() >= new Date(EXAM_MODE.visibleFrom).getTime())
    }
    catch { }
    try { setExamScores(JSON.parse(localStorage.getItem(EXAM_SCORES_KEY) || '{}') || {}) }
    catch { }
    try { setExamMc(localStorage.getItem(EXAM_MC_KEY) || '') }
    catch { }
  }, [])
  const saveExamMc = (v: string) => {
    setExamMc(v)
    try { localStorage.setItem(EXAM_MC_KEY, v) }
    catch { }
  }
  const openExam = (problem?: string) => {
    if (problem) { setExamProblem(problem) }
    setExamAnswer('')
    flushSync(() => setExamOpen(true))
    try { examInputRef.current?.focus() }
    catch { }
  }
  const closeExam = () => {
    setExamOpen(false)
    blurActive()
  }
  const examSendingRef = useRef(false)
  const sendExam = async () => {
    if (isResponding || examSendingRef.current) { return }
    const ans = examAnswer.replace(/\s+/g, ' ').trim()
    if (!ans) {
      logError(`${examProblem}の答案を入力してください`)
      return
    }
    if (checkCanSend && !checkCanSend()) { return }
    // その問の採点基準(速報)を取りに行き、あれば答案の後ろに付ける(表示では隠す)
    examSendingRef.current = true
    const rubric = await fetchExamRubric(examProblem)
    examSendingRef.current = false
    // 基準がまだ無い問はDifyに送らない(AIが自分で基準を作って採点してしまうため)。回数も消費しない
    if (!rubric) {
      notify({ type: 'info', message: `${examProblem}の採点基準は準備中です。予備校各社の解答例がそろいしだい(今夜20時ごろ〜)採点できます`, duration: 5000 })
      return
    }
    examPendingRef.current = examProblem
    const msg = `${buildExamMessage(examProblem, ans)}\n\n${RUBRIC_HEAD}\n${rubric}`
    setQuery(msg)
    queryRef.current = msg
    handleSend()
    setExamOpen(false)
    blurActive()
  }
  // 本試験の採点が返ってきたら「◯/20」を読んで問番号ごとに保存する
  useEffect(() => {
    if (isResponding || !examPendingRef.current) { return }
    const problem = examPendingRef.current
    examPendingRef.current = null
    const last = chatList[chatList.length - 1]
    if (!last || !last.isAnswer || !last.content) { return }
    const sc = lastScoreOf(last.content)
    if (sc < 0 || sc > 20) { return }
    setExamScores((prev) => {
      const next = { ...prev, [problem]: sc }
      try { localStorage.setItem(EXAM_SCORES_KEY, JSON.stringify(next)) }
      catch { }
      return next
    })
  }, [isResponding])

  const handleSend = () => {
    if (isResponding) { return }
    if (!valid() || (checkCanSend && !checkCanSend())) { return }
    const hasPendingImageUploads = files.some(file => file.progress !== -1 && file.progress < 100)
    const hasPendingAttachmentUploads = attachmentFiles.some(file => file.progress !== -1 && file.progress < 100)
    if (hasPendingImageUploads || hasPendingAttachmentUploads) {
      logError(t('app.errorMessage.waitForFileUpload'))
      return
    }
    const trimmedQuery = queryRef.current.trim()
    if (!trimmedQuery) { return }
    // 答案の送信だけ無料枠を消費する(「出題スタート」はノーカウント・累計制)
    // 本試験モード(本試験 問44 採点：…)は無料枠を消費しない・返金ロジックにも乗せない
    const isExamSend = !!examProblemOf(trimmedQuery)
    const isAnswerSend = trimmedQuery !== '出題スタート' && !isExamSend
    // 新規ユーザーは、無料で出せる問題が5問まで(6問目から購入画面)
    if (trimmedQuery === '出題スタート' && !premium && limitedQ) {
      let qUsed = 0
      try { qUsed = Number(localStorage.getItem(FREE_Q_KEY)) || 0 }
      catch { }
      if (qUsed >= FREE_Q_LIMIT) {
        setFreeQUsed(qUsed)
        checkNativeRef.current()
        setPaywallReason('question')
        setShowPaywall(true)
        return
      }
      try { localStorage.setItem(FREE_Q_KEY, String(qUsed + 1)) }
      catch { }
      setFreeQUsed(qUsed + 1)
    }
    if (isAnswerSend && !premium) {
      const used = readUsed()
      if (used >= FREE_LIMIT) {
        setUsedToday(used)
        checkNativeRef.current()
        setPaywallReason('grade')
        setShowPaywall(true)
        return
      }
      try { localStorage.setItem(QUOTA_KEY, String(used + 1)) }
      catch { }
      chargePendingRef.current = true
      setUsedToday(used + 1)
    }
    if (isAnswerSend) { gradePendingRef.current = true }
    const imageFiles: VisionFile[] = files.filter(file => file.progress !== -1).map(fileItem => ({
      type: 'image',
      transfer_method: fileItem.type,
      url: fileItem.url,
      upload_file_id: fileItem.fileId,
    }))
    const docAndOtherFiles: VisionFile[] = getProcessedFiles(attachmentFiles)
    const combinedFiles: VisionFile[] = [...imageFiles, ...docAndOtherFiles]
    onSend(trimmedQuery, combinedFiles)
    if (!files.find(item => item.type === TransferMethod.local_file && !item.fileId)) {
      if (files.length) { onClear() }
      if (!isResponding) {
        setQuery('')
        queryRef.current = ''
      }
    }
    if (!attachmentFiles.find(item => item.transferMethod === TransferMethod.local_file && !item.uploadedId)) { setAttachmentFiles([]) }
  }

  const handleKeyUp = (e: any) => {
    if (e.code === 'Enter') {
      e.preventDefault()
      if (!e.shiftKey && !isUseInputMethod.current && !isResponding) {
        sendAnswer()
      }
    }
  }

  const handleKeyDown = (e: any) => {
    isUseInputMethod.current = e.nativeEvent.isComposing
    if (e.code === 'Enter' && !e.shiftKey) {
      const result = query.replace(/\n$/, '')
      setQuery(result)
      queryRef.current = result
      e.preventDefault()
    }
  }

  const suggestionClick = (suggestion: string) => {
    setQuery(suggestion)
    queryRef.current = suggestion
    handleSend()
  }

  // 新しい会話(まだ自分の送信がない)のときはホーム画面を出す
  const hasUserMessage = chatList.some(item => !item.isAnswer)

  // ---- 画面の流れ ----
  // 答案は全画面のシートで書く(問題文を見ながら入力)。採点中〜採点後は入力欄を出さず、解説を画面いっぱいに見せる。
  // 注記・監修者リンク・プライバシーポリシーは画面の一番下(スクロールの最後)に置く。
  // いまどの場面か: 出題待ち / 答案を書く / 採点待ち / 採点結果を読む
  const lastItem = chatList[chatList.length - 1]
  const lastUserItem = [...chatList].reverse().find(item => !item.isAnswer)
  const lastIsStart = !!lastUserItem && lastUserItem.content.trim() === '出題スタート'
  const lastIsExam = !!lastUserItem && !!examProblemOf(lastUserItem.content)
  // 本試験の採点結果カードは、いちばん新しい本試験の返事の下に1つだけ出す
  const lastExamAnswerId = (() => {
    for (let i = chatList.length - 1; i >= 1; i--) {
      const it = chatList[i]
      const prev = chatList[i - 1]
      if (it.isAnswer && it.content && prev && !prev.isAnswer && examProblemOf(prev.content)) { return it.id }
    }
    return null
  })()
  const lastQuestionItem = [...chatList].reverse().find(item => item.isAnswer && isQuestion(item.content))
  const phase: 'home' | 'asking' | 'answering' | 'grading' | 'graded' = !hasUserMessage
    ? 'home'
    : isResponding
      ? (lastIsStart ? 'asking' : 'grading')
      : (lastIsStart ? 'answering' : 'graded')
  const questionReady = phase === 'answering' && !!lastItem?.isAnswer && !!lastItem.content
  const canSaveLast = phase === 'graded' && !lastIsExam && !!lastItem?.isAnswer && !!lastItem.content
  // 練習の採点結果(最後)から読んだ点数。「結果をXに投稿」はこれが読めたときだけ出す
  const lastPracticeScore = (phase === 'graded' && !lastIsExam && lastItem?.isAnswer && lastItem.content) ? lastScoreOf(lastItem.content) : -1
  const practiceShareText = lastPracticeScore >= 0
    ? `コスモスKで記述式を練習中 今日の採点 ${Number.isInteger(lastPracticeScore) ? lastPracticeScore : lastPracticeScore.toFixed(1)}/20\n${EXAM_MODE.storeUrl}\n#行政書士試験 #コスモスK`
    : ''
  const practiceLineText = lastPracticeScore >= 0
    ? `行政書士試験の記述式、コスモスKで練習中。今日の採点 ${Number.isInteger(lastPracticeScore) ? lastPracticeScore : lastPracticeScore.toFixed(1)}/20\n${EXAM_MODE.storeUrl}`
    : ''

  const blurActive = () => {
    try { (document.activeElement as HTMLElement | null)?.blur?.() }
    catch { }
  }

  // 全画面の答案シート。端末の「戻る」でも閉じられるよう履歴を1つ積む
  // 全画面の答案シート(パターン3)。端末の「戻る」でも閉じられるよう履歴を1つ積む
  const [sheetOpen, setSheetOpen] = React.useState(false)
  const sheetInputRef = useRef<any>(null)
  const openSheet = () => {
    flushSync(() => setSheetOpen(true))
    try { sheetInputRef.current?.focus() }
    catch { }
    try { window.history.pushState({ cosmosSheet: 1 }, '') }
    catch { }
  }
  const closeSheet = () => {
    setSheetOpen(false)
    blurActive()
    try {
      if (window.history.state?.cosmosSheet) { window.history.back() }
    }
    catch { }
  }
  useEffect(() => {
    if (!sheetOpen) { return }
    const onPop = () => {
      setSheetOpen(false)
      blurActive()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [sheetOpen])

  // 書き直し: 直前の答案を入れた状態で開く(1語足すだけで済むように)
  const openRewrite = () => {
    if (!queryRef.current.trim() && lastUserItem && !lastIsStart) {
      setQuery(lastUserItem.content)
      queryRef.current = lastUserItem.content
    }
    openSheet()
  }

  // 送信したらキーボードを閉じる(採点結果をキーボードで隠さない)
  const sendAnswer = () => {
    if (isResponding || !queryRef.current.trim()) { return }
    handleSend()
    blurActive()
    if (sheetOpen) { closeSheet() }
  }

  // 採点が終わったら「あなたの答案」の位置まで戻して、点数から読めるようにする
  const lastUserDomRef = useRef<HTMLDivElement>(null)
  const wasRespondingRef = useRef(false)
  useEffect(() => {
    const was = wasRespondingRef.current
    wasRespondingRef.current = !!isResponding
    if (!was || isResponding || lastIsStart) { return }
    const timer = setTimeout(() => {
      try { lastUserDomRef.current?.scrollIntoView({ block: 'start' }) }
      catch { }
    }, 150)
    return () => clearTimeout(timer)
  }, [isResponding])

  const saveFavAt = (idx: number) => {
    const item = chatList[idx]
    const prevUser = chatList[idx - 1]
    const prevQ = chatList[idx - 2]
    if (!item || !prevUser) { return }
    try {
      const favs: { id: string, content: string, date: string }[] = JSON.parse(localStorage.getItem('cosmosk_favs') || '[]')
      if (favs.some(f => f.id === item.id)) {
        notify({ type: 'info', message: 'この問題はすでに保存済みです', duration: 2000 })
        return
      }
      const content = [
        (prevQ && prevQ.isAnswer) ? `## 【問題】\n\n${prevQ.content}` : '',
        `## 【あなたの答案】\n\n${prevUser.content}`,
        `## 【採点結果】\n\n${item.content}`,
      ].filter(Boolean).join('\n\n---\n\n')
      favs.unshift({ id: item.id, content, date: new Date().toLocaleString('ja-JP') })
      localStorage.setItem('cosmosk_favs', JSON.stringify(favs))
      notify({ type: 'success', message: '⭐ お気に入りに保存しました', duration: 2000 })
    }
    catch {
      notify({ type: 'error', message: '保存に失敗しました', duration: 2000 })
    }
  }
  const [showHowTo, setShowHowTo] = React.useState(false)
  const [stats, setStats] = React.useState<{ n: number, sum: number }>({ n: 0, sum: 0 })
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem('cosmosk_stats') || '{}')
      setStats({ n: Number(v.n) || 0, sum: Number(v.sum) || 0 })
    }
    catch { }
  }, [hasUserMessage])
  // 「新しくなりました」のお知らせ(使ったことがある人に1回だけ。新規の人には出さない)
  const WHATSNEW_KEY = 'cosmosk_whatsnew_seen'
  const WHATSNEW_ID = '2026-10-13'
  const [showWhatsNew, setShowWhatsNew] = React.useState(false)
  useEffect(() => {
    try {
      if (localStorage.getItem(WHATSNEW_KEY) === WHATSNEW_ID) { return }
      const returning = ['cosmosk_free_used', 'cosmosk_grade_success', 'cosmosk_favs', 'cosmosk_premium'].some(k => localStorage.getItem(k) !== null)
      if (returning) { setShowWhatsNew(true) }
      else { localStorage.setItem(WHATSNEW_KEY, WHATSNEW_ID) }
    }
    catch { }
  }, [])
  const closeWhatsNew = () => {
    try { localStorage.setItem(WHATSNEW_KEY, WHATSNEW_ID) }
    catch { }
    setShowWhatsNew(false)
  }
  // 採点の見本(初めて開いた人に1回だけ自動で出す。ホームの「採点の見本を見る」からはいつでも開ける)
  // 購入ボタンを押したあとの様子(2026/12/25)。押しても何も起きないように見えるのを防ぐ。買えたら課金の画面ごと閉じる
  const [buyState, setBuyState] = React.useState<BuyState | null>(null)
  useEffect(() => {
    if (showPaywall) { setBuyState(null) }
  }, [showPaywall])
  const SAMPLE_KEY = 'cosmosk_sample_seen'
  const [showSample, setShowSample] = React.useState(false)
  const [sampleScrolled, setSampleScrolled] = React.useState(false)
  useEffect(() => {
    try {
      if (localStorage.getItem(SAMPLE_KEY) !== null) { return }
      const returning = ['cosmosk_free_used', 'cosmosk_grade_success', 'cosmosk_favs', 'cosmosk_premium', 'cosmosk_stats'].some(k => localStorage.getItem(k) !== null)
      if (returning) { localStorage.setItem(SAMPLE_KEY, '1') }
      else { setShowSample(true) }
    }
    catch { }
  }, [])
  const closeSample = () => {
    try { localStorage.setItem(SAMPLE_KEY, '1') }
    catch { }
    setShowSample(false)
  }
  const SAMPLE_GRADE: Grade = {
    total: 14,
    rest: [
      '### 講評',
      '「誰を被告に」「何を請求するか」の2つを聞く問題です。詐害行為取消権を使うこと、贈与を取り消すことは書けているので、制度の選び方は合っています。落としたのは被告です。訴える相手は、財産を手放した債務者Bではなく、財産を受け取った受益者Cです。ここは平成29年の民法改正で条文に書かれた所で、本試験でも狙われます。もう1つ、「取り戻す」だけでは何を請求するのかが足りません。不動産なら「所有権移転登記の抹消」まで書いて満点です。',
      '',
      '### 満点へのひと言',
      '「Bを被告として」を「Cを被告として」に、「甲土地を取り戻す」を「所有権移転登記の抹消を請求する」に直せば満点です。',
      '',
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
    ].join('\n'),
    items: [
      { mark: 'ng', label: '「Cを被告として」と記述していること', max: 4, got: 0, reason: '「Bを被告として」とあります。被告は受益者Cです。' },
      { mark: 'ok', label: '「詐害行為取消権に基づき」と記述していること', max: 8, got: 8 },
      { mark: 'ok', label: '「贈与の取消し」を請求する旨を記述していること', max: 4, got: 4 },
      { mark: 'part', label: '「所有権移転登記の抹消」を請求する旨を記述していること', max: 4, got: 2, reason: '「取り戻す」とあるだけで、登記の抹消を請求することが書かれていません。' },
    ],
  }
  const daysToExam = (() => {
    const exam = new Date('2026-11-08T00:00:00+09:00').getTime()
    const d = Math.ceil((exam - Date.now()) / 86400000)
    return d
  })()
  const avg = stats.n > 0 ? (stats.sum / stats.n).toFixed(1) : '—'

  return (
    <div className={cn(!feedbackDisabled && 'px-3.5', 'min-h-full -mb-[90px]')}>
      {hasUserMessage && (
        <div className="fixed z-20 top-[54px] left-1/2 transform -translate-x-1/2 pc:ml-[122px] tablet:ml-[96px] mobile:ml-0 pc:w-[794px] tablet:w-[794px] max-w-full mobile:w-full px-3 flex items-center justify-between gap-2 pointer-events-none">
          {examVisible && !examOpen
            ? <button type="button" onClick={() => openExam()} className="pointer-events-auto min-w-0 truncate text-[11.5px] font-bold rounded-full px-3 py-1 shadow-sm" style={{ background: NAVY, color: GOLD_LIGHT, border: `1px solid ${GOLD}` }}>📝 本試験の記述を採点(問44〜46)</button>
            : <span />}
          <a href="/favorites" className="pointer-events-auto shrink-0 text-xs font-bold rounded-full px-3 py-1 shadow-sm" style={{ background: '#fff', color: NAVY, border: '1px solid #e7e0d0' }}>★ 保存した問題</a>
        </div>
      )}
      {!hasUserMessage && (
        <div className="-mx-3.5 -mt-[68px] pb-10">
          <div className="px-5 pt-4 pb-16 rounded-b-[28px]" style={{ background: 'linear-gradient(160deg,#0f1d38 0%,#1b3160 100%)', color: '#f4e7c8' }}>
            <div className="flex items-center justify-between gap-2">
              <div className="text-[12px] opacity-80">行政書士試験 記述式トレーニング</div>
              {examVisible && (
                <button type="button" onClick={() => openExam()} className="shrink-0 text-[11px] font-bold rounded-full px-2.5 py-1" style={{ background: 'rgba(241,215,154,.14)', border: `1px solid ${GOLD}`, color: GOLD_LIGHT }}>📝 本試験の記述を採点(問44〜46)</button>
              )}
            </div>
            <h1 className="mt-2 text-[24px] leading-[1.45] font-bold" style={{ fontFamily: SERIF }}>40字で書いて、<br />その場で20点採点。</h1>
            <p className="text-[12.5px] opacity-80 mt-1.5">行政書士が監修した記述式92問 ・ 部分点つき</p>
            {daysToExam > 0 && (
              <div className="inline-flex items-center gap-1.5 mt-3 text-[12px] px-3 py-1 rounded-full" style={{ background: 'rgba(241,215,154,.14)', border: '1px solid rgba(241,215,154,.35)', color: GOLD_LIGHT }}>⏳ 本試験まで <b>{daysToExam}日</b></div>
            )}
          </div>
          <div className="px-4 -mt-11">
            <div className="grid grid-cols-3 gap-2.5">
              {[['92', '収録問題'], [String(stats.n), '採点した数'], [avg, '平均点']].map(([b, l]) => (
                <div key={l} className="bg-white rounded-2xl py-3 text-center" style={{ border: '1px solid #e7e0d0', boxShadow: '0 10px 30px rgba(15,29,56,.10)' }}>
                  <b className="block text-[22px] leading-tight" style={{ fontFamily: SERIF, color: NAVY }}>{b}</b>
                  <small className="text-[10.5px] text-gray-500">{l}</small>
                </div>
              ))}
            </div>
            <button
              onClick={() => suggestionClick('出題スタート')}
              disabled={!!isResponding}
              className={`mt-4 w-full rounded-[20px] px-5 py-5 flex items-center justify-between text-left ${isResponding ? 'opacity-50' : ''}`}
              style={{ background: 'linear-gradient(160deg,#0f1d38 0%,#1b3160 100%)', border: `1px solid ${GOLD}`, boxShadow: '0 10px 30px rgba(15,29,56,.18)' }}
            >
              <span>
                <span className="block text-[21px] font-bold tracking-wide" style={{ fontFamily: SERIF, color: GOLD_LIGHT }}>問題を解く</span>
                <span className="block text-[11.5px] mt-0.5" style={{ color: 'rgba(244,231,200,.8)' }}>ランダムに1問出題 ・ 時間制限なし</span>
              </span>
              <span className="w-12 h-12 rounded-full flex items-center justify-center text-lg" style={{ background: GOLD_LIGHT, color: NAVY }}>▶</span>
            </button>
            <button
              type="button"
              onClick={() => { setSampleScrolled(false); setShowSample(true) }}
              className="mt-2 w-full rounded-full py-2 text-[12.5px] font-bold bg-white"
              style={{ border: '1px solid #e7e0d0', color: NAVY }}
            >👀 書く前に、採点と解説の見本を見る</button>
            {examVisible && (
              <button
                type="button"
                onClick={() => openExam()}
                disabled={!!isResponding}
                className={`mt-3 w-full rounded-[20px] px-5 py-4 flex items-center justify-between text-left bg-white ${isResponding ? 'opacity-50' : ''}`}
                style={{ border: `1.5px solid ${GOLD}`, boxShadow: '0 10px 30px rgba(15,29,56,.10)' }}
              >
                <span className="min-w-0">
                  <span className="block text-[17px] font-bold" style={{ fontFamily: SERIF, color: NAVY }}>📝 本試験の記述を採点(問44〜46)</span>
                  <span className="block text-[11.5px] mt-0.5 text-gray-500">答案を入力 → AIが20点満点で予想採点 ・ 無料・回数制限なし</span>
                  <span className="block text-[11px] mt-1 font-bold" style={{ color: GOLD }}>結果はLINE・X・インスタで送れます</span>
                </span>
                <span className="shrink-0 w-10 h-10 rounded-full flex items-center justify-center text-base ml-2" style={{ background: NAVY, color: GOLD_LIGHT }}>▶</span>
              </button>
            )}
            <div className="grid grid-cols-2 gap-2.5 mt-3">
              <a href="/favorites" className="bg-white rounded-2xl px-3 py-3 text-[13px] flex items-center gap-2" style={{ border: '1px solid #e7e0d0', color: '#1b2236' }}><span style={{ color: GOLD }}>★</span>保存した問題</a>
              <button onClick={() => setShowHowTo(v => !v)} className="bg-white rounded-2xl px-3 py-3 text-[13px] flex items-center gap-2 text-left" style={{ border: '1px solid #e7e0d0', color: '#1b2236' }}><span>📖</span>使い方</button>
            </div>
            {showHowTo && (
              <ol className="mt-3 bg-white rounded-2xl p-4 space-y-2 text-[13px] text-gray-700" style={{ border: '1px solid #e7e0d0' }}>
                {['「問題を解く」で記述式問題が1問出ます', '答案を40字以内で書いて送信', 'AIが20点満点で採点。採点基準ごとに✓・△(部分点)・✕と点数が出ます', '「▶ 次の問題」で続けられます。気になる問題は★で保存'].map((t, i) => (
                  <li key={i} className="flex gap-2"><span className="shrink-0 w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center" style={{ background: NAVY, color: GOLD_LIGHT }}>{i + 1}</span><span>{t}</span></li>
                ))}
              </ol>
            )}
            {/* 「★ レビューで応援する」の細い1行(2026/12/13)。ホームの「保存した問題・使い方」の下に常設 */}
            <a
              href="https://play.google.com/store/apps/details?id=com.cosmosk.app"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackEvent('review_tap', { place: 'home' })}
              className="mt-3 flex items-center justify-center rounded-full px-4 text-[15px] font-extrabold"
              style={{ minHeight: 46, border: '1.5px solid #C9A227', background: '#FFFBEC', color: '#7A5B00' }}
            >
              ★ レビューで応援する ›
            </a>
            <div className="mt-3 text-center text-[11.5px] text-gray-500">
              {premium ? '採点し放題プランをご利用中' : <>AI採点は無料で{FREE_LIMIT}回(<b style={{ color: GOLD }}>あと{remaining}回</b>){limitedQ && <> ・ 問題は無料で{FREE_Q_LIMIT}問(<b style={{ color: GOLD }}>あと{Math.max(0, FREE_Q_LIMIT - freeQUsed)}問</b>)</>}</>}
            </div>
            <SpreadCard className="mt-4" n={stats.n} avg={avg} freeLimit={FREE_LIMIT} />
            <a href="/about" className="mt-3 flex items-center gap-3 bg-white rounded-2xl px-4 py-3" style={{ border: '1px solid #e7e0d0' }}>
              <span className="w-9 h-9 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0" style={{ background: NAVY, color: GOLD_LIGHT, border: `1.5px solid ${GOLD}` }}>監修</span>
              <span className="flex-1"><span className="block text-[11px] text-gray-500">企画・監修</span><span className="block text-[13.5px]" style={{ color: '#1b2236' }}>行政書士 加藤貴大</span></span>
              <span className="text-[11px]" style={{ color: GOLD }}>相談・感想 →</span>
            </a>
            <div className="mt-3 text-center text-[10px] text-gray-400">※AIによる採点のため、不正確な場合があります ・ <a href="/terms" className="underline">利用規約</a> ・ <a href="/privacy" className="underline">プライバシーポリシー</a></div>
          </div>
        </div>
      )}
      {showFree5Notice && !premium && !showPaywall && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/40 px-6" onClick={closeFree5Notice}>
          <div className="w-full max-w-sm bg-white rounded-2xl p-5 shadow-lg" onClick={e => e.stopPropagation()}>
            <div className="text-center text-2xl mb-2">📢</div>
            <div className="text-center text-base font-bold text-gray-800 mb-3">無料で解ける問題が5問になりました</div>
            <div className="text-sm text-gray-600 leading-relaxed">
              いつもコスモスKをご利用いただき、ありがとうございます。<br />
              2027年度の試験に向けて、無料で解ける問題を、本試験によく出る論点から選んだ5問にしました。<br />
              92問すべては「試験まで使い放題パス」または採点し放題プランでご利用いただけます。<br />
              ★で保存した問題は、これまでどおり見直せます。
            </div>
            <button onClick={closeFree5Notice} className="mt-4 w-full py-3 rounded-xl text-[14px] font-bold" style={{ background: 'linear-gradient(160deg,#0f1d38 0%,#1b3160 100%)', color: GOLD_LIGHT }}>OK</button>
          </div>
        </div>
      )}
      {showWhatsNew && !showFree5Notice && !showPaywall && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 px-6" onClick={closeWhatsNew}>
          <div className="w-full max-w-sm rounded-2xl overflow-hidden shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="px-5 pt-5 pb-4 text-center" style={{ background: 'linear-gradient(160deg,#0f1d38 0%,#1b3160 100%)' }}>
              <div className="text-[12px] font-bold" style={{ color: GOLD_LIGHT }}>✨ アップデートのお知らせ</div>
              <div className="mt-1 text-[20px] font-bold" style={{ fontFamily: SERIF, color: '#f4e7c8' }}>コスモスKが新しくなりました</div>
            </div>
            <div className="bg-white px-5 py-4">
              <ul className="space-y-2.5 text-[13.5px] text-gray-700">
                <li className="flex gap-2"><span style={{ color: GOLD }}>◆</span><span><b>採点結果が見やすく</b>。20点メーターと、採点基準ごとの ✓・<b>△部分点</b>・✕ を一目で</span></li>
                <li className="flex gap-2"><span style={{ color: GOLD }}>◆</span><span><b>ホーム画面</b>を新設。「問題を解く」ボタンひとつで出題</span></li>
                <li className="flex gap-2"><span style={{ color: GOLD }}>◆</span><span>採点した数・平均点・本試験までの日数を表示</span></li>
              </ul>
              <button onClick={() => { closeWhatsNew(); if (!hasUserMessage) { suggestionClick('出題スタート') } }} className="mt-4 w-full py-3 rounded-xl text-[14px] font-bold" style={{ background: 'linear-gradient(160deg,#0f1d38 0%,#1b3160 100%)', color: GOLD_LIGHT }}>{hasUserMessage ? 'OK' : '▶ さっそく1問解く'}</button>
              <button onClick={closeWhatsNew} className="mt-2 w-full py-2 text-[12px] text-gray-500">閉じる</button>
            </div>
          </div>
        </div>
      )}
      {showSample && !showWhatsNew && !showPaywall && !hasUserMessage && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 px-3 py-4" onClick={closeSample}>
          <div className="w-full max-w-sm h-full max-h-[720px] flex flex-col rounded-2xl overflow-hidden shadow-xl" style={{ background: CREAM }} onClick={e => e.stopPropagation()}>
            <div className="shrink-0 px-4 pt-3.5 pb-3 text-center" style={{ background: 'linear-gradient(160deg,#0f1d38 0%,#1b3160 100%)' }}>
              <div className="text-[11.5px] font-bold" style={{ color: GOLD_LIGHT }}>👀 採点と解説の見本</div>
              <div className="mt-0.5 text-[18px] font-bold leading-snug" style={{ fontFamily: SERIF, color: '#f4e7c8' }}>40字書くと、ここまで返ってきます</div>
              <div className="mt-2 grid grid-cols-4 gap-1 text-[10.5px] font-bold leading-tight">
                {['20点満点\nで採点', '基準ごと\nの理由', '条文つき\nの解説', '解答例と\n誤答例'].map((t, i) => (
                  <span key={i} className="rounded-lg py-1.5 whitespace-pre-line" style={{ background: 'rgba(241,215,154,.14)', color: GOLD_LIGHT, border: '1px solid rgba(241,215,154,.35)' }}>{t}</span>
                ))}
              </div>
            </div>
            <div className="relative flex-1 min-h-0">
              <div className="h-full overflow-y-auto px-3.5 pt-3 pb-12" onScroll={(e) => { if (e.currentTarget.scrollTop > 40) { setSampleScrolled(true) } }}>
                <div className="rounded-xl bg-white px-3 py-2.5 text-[12.5px] leading-relaxed text-gray-700" style={{ border: '1px solid #e7e0d0' }}>
                  <div className="text-[11px] font-bold mb-0.5" style={{ color: GOLD }}>例題(民法・債権)</div>
                  Aは、Bに1000万円を貸している。Bは、Aを害すると知りながら、唯一の財産である甲土地を、事情を知るCに贈与し、登記も移した。Aは、甲土地をBの財産に戻すため、誰を被告として、どのような権利に基づき、何を請求できるか。
                  <div className="text-[11px] font-bold mt-2 mb-0.5" style={{ color: GOLD }}>答案の例</div>
                  <span className="font-bold" style={{ color: NAVY }}>Bを被告として、詐害行為取消権に基づき贈与を取り消し、甲土地を取り戻す。</span>
                </div>
                <div className="text-center text-[13px] my-1.5" style={{ color: GOLD }}>▼ AIが数秒で採点して、解説まで書きます</div>
                <GradeCard grade={SAMPLE_GRADE} />
                <p className="mt-2 text-[10.5px] text-gray-400">※これは表示の見本です。実際の点数と解説は、答案ごとにAIが作ります。</p>
              </div>
              {!sampleScrolled && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 pt-8 pb-2 text-center text-[12.5px] font-bold" style={{ background: 'linear-gradient(180deg,rgba(246,243,236,0) 0%,#f6f3ec 55%)', color: NAVY }}>▼ 下に、講評・解説・解答例が続きます</div>
              )}
            </div>
            <div className="shrink-0 bg-white px-4 pt-3 pb-3" style={{ borderTop: '1px solid #e7e0d0' }}>
              <button onClick={() => { closeSample(); suggestionClick('出題スタート') }} disabled={!!isResponding} className="w-full py-3 rounded-xl text-[15px] font-bold" style={{ background: 'linear-gradient(160deg,#0f1d38 0%,#1b3160 100%)', color: GOLD_LIGHT }}>▶ 自分でも1問解く(無料)</button>
              <button onClick={closeSample} className="mt-1 w-full py-1.5 text-[12px] text-gray-500">あとで</button>
            </div>
          </div>
        </div>
      )}
      {showPaywall && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/40 px-6" onClick={() => setShowPaywall(false)}>
          <div className="w-full max-w-sm max-h-[92%] overflow-y-auto bg-white rounded-2xl p-5 shadow-lg text-center" onClick={e => e.stopPropagation()}>
            <div className="text-2xl mb-2">🌸</div>
            <div className="text-base font-bold text-gray-800 mb-2">{paywallReason === 'question' ? `無料で解ける問題（${FREE_Q_LIMIT}問）は終了しました` : `無料の採点（${FREE_LIMIT}回分）は終了しました`}</div>
            <div className="text-sm text-gray-600 mb-4">{canBuyPass ? '下のどちらかで' : '採点し放題プラン（月700円）で'}、92問すべてを何度でも{paywallReason === 'question' ? '解いて採点' : '採点'}できます。{!limitedQ && <><br />新しい問題を見るのは、このまま無料で続けられます。</>}</div>
            {isNativeApp
              ? (
                <>
                  {canBuyPass && (
                    <>
                      <button
                        onClick={() => buyWithTracking('exam_pass', () => (window as any).CosmosBilling.subscribeExamPass(), setBuyState)}
                        className="w-full py-3 px-3 rounded-2xl mb-2"
                        style={{ background: NAVY, color: GOLD_LIGHT }}
                      >
                        <span className="block text-[15px] font-bold">試験まで使い放題パス<span className="ml-2">2,980円</span></span>
                        <span className="block text-xs mt-0.5">1回払い・自動更新なし・2027年11月30日まで</span>
                      </button>
                      <div className="text-xs text-gray-500 mb-4">月700円のプランの約4か月分の料金です。期限が来たら自動で終わり、追加の請求はありません。</div>
                    </>
                  )}
                  <button
                    onClick={() => buyWithTracking('monthly', () => (window as any).CosmosBilling.subscribe(), setBuyState)}
                    className="w-full py-2 rounded-full text-sm font-bold mb-2"
                    style={canBuyPass ? { background: '#fff', color: NAVY, border: `1.5px solid ${NAVY}` } : { background: NAVY, color: GOLD_LIGHT }}
                  >
                    採点し放題プラン（月700円）に登録
                  </button>
                  {buyState === 'opening' && (
                    <div className="text-xs rounded-xl px-3 py-2 mb-2 text-left" style={{ background: '#f6f3ec', color: NAVY }}>Google Playの購入画面を開いています…</div>
                  )}
                  {(buyState === 'no_screen' || buyState === 'error' || buyState === 'closed') && (
                    <div className="text-xs rounded-xl px-3 py-2 mb-2 text-left leading-relaxed" style={{ background: '#fff4f2', color: '#8a1c13', border: '1px solid #f1c4bd' }}>
                      <b>まだ購入は完了していません。</b>
                      {buyState === 'closed'
                        ? '途中でエラーが出た時は、少し時間をおいて、もう一度お試しください。'
                        : '購入画面が出ない時は、Google Playストアのアプリを最新にして、このアプリを開き直してから、もう一度お試しください。'}
                    </div>
                  )}
                  <div className="text-xs text-gray-500 mb-2">※月額700円・1か月ごとに自動更新されるプランです。いつでも解約でき、次回の更新日より前に解約すれば追加の請求はありません。（試験が終わっても自動では終了しないため、不要になったら解約してください）</div>
                  <div className="text-xs text-gray-500 mb-2">{canBuyPass && '月額プランの'}解約は、iPhoneは「設定」→「サブスクリプション」、Androidは「Google Play」→「定期購入」から。</div>
                  <div className="text-xs mb-4"><a href="/terms" className="text-blue-600 underline">利用規約</a><span className="mx-1 text-gray-400">・</span><a href="/privacy" className="text-blue-600 underline">プライバシーポリシー</a></div>
                </>
              )
              : (
                <>
                  <div className="text-xs text-gray-400 mb-2">採点し放題プランは、アプリ版でご利用いただけます</div>
                  <div className="text-xs mb-2"><a href="/terms" className="text-blue-600 underline">利用規約</a><span className="mx-1 text-gray-400">・</span><a href="/privacy" className="text-blue-600 underline">プライバシーポリシー</a></div>
                </>
              )}
            <button onClick={() => setShowPaywall(false)} className="w-full py-2 rounded-full border border-gray-300 text-gray-600 text-sm">閉じる</button>
          </div>
        </div>
      )}
      {/* Chat List */}
      <div className="space-y-[30px]">
        {chatList.map((item, idx) => {
          if (item.isAnswer) {
            const isLast = item.id === chatList[chatList.length - 1].id
            const prevUser = chatList[idx - 1]
            const isDone = !item.isOpeningStatement && !(isResponding && isLast) && !!item.content && !!prevUser && !prevUser.isAnswer
            const isExamAnswer = isDone && !!examProblemOf(prevUser.content)
            const canSave = isDone && !isExamAnswer && prevUser.content.trim() !== '出題スタート'
            const saveFav = () => saveFavAt(idx)
            // 最後の採点結果のボタンは画面下の固定バーに出す(問題の下の「次の問題」は残す)
            const showInlineActions = isDone && !isExamAnswer && !(isLast && phase === 'graded')
            return (
              <div key={item.id}>
                <Answer
                  item={item}
                  feedbackDisabled={feedbackDisabled}
                  onFeedback={onFeedback}
                  isResponding={isResponding && isLast}
                  suggestionClick={suggestionClick}
                />
                {isExamAnswer && item.id === lastExamAnswerId && (
                  <ExamResultCard
                    problems={EXAM_MODE.problems}
                    scores={examScores}
                    mcInput={examMc}
                    onMcChange={saveExamMc}
                    storeUrl={EXAM_MODE.storeUrl}
                    utm={EXAM_MODE.utm}
                  />
                )}
                {isExamAnswer && !(isResponding && isLast) && (
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {EXAM_MODE.problems.map(p => (
                      <button key={p} type="button" onClick={() => openExam(p)} disabled={!!isResponding} className="text-[13px] font-bold rounded-xl px-2 py-3 bg-white" style={{ color: NAVY, border: `1px solid ${typeof examScores[p] === 'number' ? '#e7e0d0' : GOLD}` }}>
                        {typeof examScores[p] === 'number' ? `${p} 再採点` : `${p} を採点`}
                      </button>
                    ))}
                  </div>
                )}
                {showInlineActions && (
                  <div className="mt-3 flex gap-2">
                    {canSave && <button onClick={saveFav} className="shrink-0 text-[13px] font-bold rounded-xl px-4 py-3 bg-white" style={{ color: NAVY, border: '1px solid #e7e0d0' }}>★ 保存</button>}
                    <button onClick={() => suggestionClick('出題スタート')} className="flex-1 text-[14px] font-bold rounded-xl px-4 py-3" style={{ background: 'linear-gradient(160deg,#0f1d38 0%,#1b3160 100%)', color: GOLD_LIGHT }}>▶ 次の問題</button>
                  </div>

                )}
              </div>
            )
          }
          return (
            <div key={item.id} ref={item.id === lastUserItem?.id ? lastUserDomRef : undefined} style={{ scrollMarginTop: 44 }}>
              <Question
                id={item.id}
                content={item.content}
                useCurrentUserAvatar={useCurrentUserAvatar}
                imgSrcs={(item.message_files && item.message_files?.length > 0) ? item.message_files.map(item => item.url) : []}
              />
            </div>
          )
        })}
      </div>
      {hasUserMessage && phase !== 'asking' && phase !== 'grading' && (
        <SpreadCard className="mt-6" n={stats.n} avg={avg} freeLimit={FREE_LIMIT} />
      )}
      {hasUserMessage && (
        <div className="mt-8 text-center text-[10.5px] leading-[1.9] text-gray-400">
          <div>※AIによる採点のため、不正確な場合があります</div>
          <div><a href="/about" className="underline" style={{ color: NAVY }}>📩 監修者に相談・感想 →</a></div>
          <div><a href="/about" className="text-gray-500 underline">👤企画・監修:行政書士 加藤貴大</a><span className="mx-1">・</span><a href="/terms" className="text-gray-500 underline">利用規約</a><span className="mx-1">・</span><a href="/privacy" className="text-gray-500 underline">プライバシーポリシー</a></div>
        </div>
      )}
      {!isHideSendInput && hasUserMessage && phase !== 'asking' && phase !== 'grading' && (() => {
        const wrapClass = 'fixed z-10 left-1/2 transform -translate-x-1/2 pc:ml-[122px] tablet:ml-[96px] mobile:ml-0 pc:w-[794px] tablet:w-[794px] max-w-full mobile:w-full px-3.5'
        const wrapStyle = {
          bottom: keyboardOffset > 0 ? `${keyboardOffset}px` : '0px',
          background: CREAM,
          borderTop: '1px solid #e7e0d0',
          paddingTop: '6px',
          paddingBottom: keyboardOffset > 0 ? '6px' : 'calc(env(safe-area-inset-bottom, 0px) + 6px)',
        }
        const navyBtn = { background: 'linear-gradient(160deg,#0f1d38 0%,#1b3160 100%)', color: GOLD_LIGHT }
        const whiteBtn = { color: NAVY, border: '1px solid #e7e0d0' }
        const freeLeft = !premium ? <span className="text-gray-500">無料採点 あと{remaining}回</span> : <span />
        const reviewLink = showReviewLink
          ? <a href="https://play.google.com/store/apps/details?id=com.cosmosk.app" target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">🌸 Google Playで評価する</a>
          : null
        // 練習の採点結果(◯/20が読めたとき)だけ、控えめに「結果を X / LINE」を出す
        const practiceShare = practiceShareText
          ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="text-gray-500">結果を</span>
              <button type="button" onClick={() => doShare('x', practiceShareText)} className="inline-flex items-center gap-0.5 text-blue-600 underline"><XIcon size={10} />X</button>
              <button type="button" onClick={() => doShare('line', practiceLineText)} className="inline-flex items-center gap-0.5 underline" style={{ color: '#06A447' }}><LineIcon size={11} />LINE</button>
            </span>
          )
          : null
        const rightLinks = (reviewLink || practiceShare)
          ? <span className="flex items-center gap-2">{practiceShare}{reviewLink}</span>
          : null
        const infoLine = (rightLinks || !premium) && (
          <div className="flex items-center justify-between text-[11px] mb-1 px-1">{freeLeft}{rightLinks}</div>
        )
        if (phase === 'graded' && lastIsExam) {
          return (
            <div className={wrapClass} style={wrapStyle}>
              <div className="flex gap-2">
                <button type="button" onClick={() => suggestionClick('出題スタート')} className="shrink-0 text-[13px] font-bold rounded-xl px-3.5 py-3 bg-white" style={whiteBtn}>▶ 練習問題</button>
                <button type="button" onClick={() => openExam()} className="flex-1 text-[14px] font-bold rounded-xl px-3 py-3" style={navyBtn}>📝 別の問を採点(問44〜46)</button>
              </div>
            </div>
          )
        }
        if (phase === 'graded') {
          return (
            <div className={wrapClass} style={wrapStyle}>
              {infoLine}
              <div className="flex gap-2">
                {canSaveLast && <button type="button" onClick={() => saveFavAt(chatList.length - 1)} className="shrink-0 text-[13px] font-bold rounded-xl px-3.5 py-3 bg-white" style={whiteBtn}>★ 保存</button>}
                <button type="button" onClick={openRewrite} className="shrink-0 text-[13px] font-bold rounded-xl px-3.5 py-3 bg-white" style={whiteBtn}>✏️ 書き直す</button>
                <button type="button" onClick={() => suggestionClick('出題スタート')} className="flex-1 text-[14px] font-bold rounded-xl px-3 py-3" style={navyBtn}>▶ 次の問題</button>
              </div>
            </div>
          )
        }
        // 答案を書く場面。問題が届いていないときは出し直しボタンだけ出す
        return (
          <div className={wrapClass} style={wrapStyle}>
            {infoLine}
            {/* まだ1回も採点していない人向けのひと言(2026/12/24)。白紙で帰る人が多いので、書くハードルを下げる */}
            {questionReady && stats.n === 0 && !query.trim() && (
              <div className="text-[11.5px] text-center mb-1.5 leading-[1.5]" style={{ color: '#6b6250' }}>わからなくても大丈夫。<b style={{ color: NAVY }}>キーワードだけ</b>送れば、解答例と解説が読めます</div>
            )}
            {questionReady
              ? <button type="button" onClick={openSheet} className="w-full text-[15px] font-bold rounded-xl px-4 py-3.5" style={navyBtn}>✏️ 答案を書く{query.trim() ? '(続きから)' : ''}</button>
              : <button type="button" onClick={() => suggestionClick('出題スタート')} className="w-full text-[14px] font-bold rounded-xl px-4 py-3" style={navyBtn}>▶ 問題を出す</button>}
          </div>
        )
      })()}
      {examOpen && (
        <div className="fixed left-0 right-0 z-30 flex flex-col" style={{ top: viewBox ? `${viewBox.top}px` : 0, height: viewBox ? `${viewBox.height}px` : '100%', background: CREAM, overscrollBehavior: 'contain' }}>
          <div className="shrink-0" style={{ background: '#0f1d38' }}>
            <div className="flex items-center justify-between h-11 px-2 w-full max-w-[794px] mx-auto">
              <button type="button" onClick={closeExam} className="text-[13px] font-bold px-2 py-2" style={{ color: GOLD_LIGHT }}>✕ 閉じる</button>
              <span className="text-[14px] font-bold" style={{ color: '#f4e7c8', fontFamily: SERIF }}>📝 本試験の記述を採点</span>
              <span className="min-w-[76px] pr-2 text-right text-[11px]" style={{ color: 'rgba(244,231,200,.8)' }}>無料・回数制限なし</span>
            </div>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto py-4" style={{ overscrollBehavior: 'contain' }}>
            <div className="px-4 w-full max-w-[794px] mx-auto">
              <div className="text-[12px] text-gray-500 mb-2">採点する問を選んでください</div>
              <div className="grid grid-cols-3 gap-2">
                {EXAM_MODE.problems.map((p) => {
                  const active = p === examProblem
                  const sc = examScores[p]
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setExamProblem(p)}
                      className="rounded-xl py-3 text-center"
                      style={active
                        ? { background: 'linear-gradient(160deg,#0f1d38 0%,#1b3160 100%)', border: `1.5px solid ${GOLD}`, color: GOLD_LIGHT }
                        : { background: '#fff', border: '1px solid #e7e0d0', color: NAVY }}
                    >
                      <span className="block text-[16px] font-bold" style={{ fontFamily: SERIF }}>{p}</span>
                      <span className="block text-[10.5px] mt-0.5" style={{ opacity: 0.8 }}>{typeof sc === 'number' ? `採点済 ${Number.isInteger(sc) ? sc : sc.toFixed(1)}/20` : '未採点'}</span>
                    </button>
                  )
                })}
              </div>
              <div className="mt-5 rounded-2xl bg-white p-4" style={{ border: '1px solid #e7e0d0' }}>
                <div className="text-[15px] font-bold" style={{ fontFamily: SERIF, color: NAVY }}>{examProblem}の答案を入力</div>
                <div className="text-[12px] text-gray-500 mt-1 leading-relaxed">本試験で書いた答案を、そのまま40字程度で入力してください。問題文は表示しません。</div>
                <ol className="mt-3 space-y-1.5 text-[12px] text-gray-600">
                  {['答案を入力して「AI採点する」', '採点結果に「採点結果 ◯/20」が出ます', '問44〜46をそれぞれ採点すると記述の予想合計が出ます', '択一の自己採点を足せば合格ライン(180点)までの差も出ます'].map((t, i) => (
                    <li key={i} className="flex gap-2"><span className="shrink-0 w-[18px] h-[18px] rounded-full text-[10px] font-bold flex items-center justify-center" style={{ background: NAVY, color: GOLD_LIGHT }}>{i + 1}</span><span>{t}</span></li>
                  ))}
                </ol>
              </div>
              <div className="mt-3 text-[10.5px] leading-[1.7] text-gray-400">注記: 確定版の予想採点です(各予備校の予想配点ベース)。公式の配点・採点基準は公表されていません<br />※AIによる採点のため、不正確な場合があります。無料枠は消費しません。</div>
            </div>
          </div>
          <div className="shrink-0 pt-2 bg-white" style={{ borderTop: '1px solid #e7e0d0', paddingBottom: keyboardOffset > 0 ? '8px' : 'calc(env(safe-area-inset-bottom, 0px) + 8px)' }}>
            <div className="flex items-end gap-2 px-3.5 w-full max-w-[794px] mx-auto">
              <div className="flex-1 min-w-0 rounded-2xl border-[1.5px] px-2 py-1" style={{ borderColor: GOLD }}>
                <Textarea
                  ref={examInputRef}
                  className="block w-full px-1 py-1 leading-6 max-h-none text-base text-gray-700 outline-none appearance-none resize-none bg-transparent"
                  value={examAnswer}
                  onChange={(e: any) => setExamAnswer(e.target.value)}
                  onKeyDown={(e: any) => { isUseInputMethod.current = e.nativeEvent.isComposing; if (e.code === 'Enter' && !e.shiftKey) { e.preventDefault() } }}
                  onKeyUp={(e: any) => { if (e.code === 'Enter' && !e.shiftKey && !isUseInputMethod.current && !isResponding) { sendExam() } }}
                  placeholder={`${examProblem}の答案を40字以内で入力`}
                  autoSize={{ minRows: 3, maxRows: 5 }}
                />
              </div>
              <div className="shrink-0 flex flex-col items-center gap-1.5">
                <span className={`h-5 leading-5 px-2 rounded-md text-[12px] ${examAnswer.length > 40 ? 'bg-red-50 text-red-600 font-bold' : 'bg-gray-50 text-gray-500'}`}>{examAnswer.length > 40 ? `${examAnswer.length}/40 +${examAnswer.length - 40}` : `${examAnswer.length}/40`}</span>
                <button type="button" onClick={sendExam} disabled={!!isResponding} className="rounded-xl px-3.5 py-3 text-[14px] font-bold whitespace-nowrap" style={{ background: examAnswer.trim() && !isResponding ? NAVY : '#d9d4c7', color: examAnswer.trim() && !isResponding ? GOLD_LIGHT : '#fff' }}>AI採点する</button>
              </div>
            </div>
          </div>
        </div>
      )}
      {sheetOpen && (
        <div className="fixed left-0 right-0 z-30 flex flex-col" style={{ top: viewBox ? `${viewBox.top}px` : 0, height: viewBox ? `${viewBox.height}px` : '100%', background: CREAM, overscrollBehavior: 'contain' }}>
          <div className="shrink-0" style={{ background: '#0f1d38' }}>
            <div className="flex items-center justify-between h-11 px-2 w-full max-w-[794px] mx-auto">
              <button type="button" onClick={closeSheet} className="text-[13px] font-bold px-2 py-2" style={{ color: GOLD_LIGHT }}>✕ 閉じる</button>
              <span className="text-[14px] font-bold" style={{ color: '#f4e7c8', fontFamily: SERIF }}>答案を書く</span>
              <span className="min-w-[76px] pr-2 text-right text-[11px]" style={{ color: 'rgba(244,231,200,.8)' }}>{!premium ? `無料 あと${remaining}回` : ''}</span>
            </div>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto py-3" style={{ overscrollBehavior: 'contain' }}>
            <div className="px-4 w-full max-w-[794px] mx-auto">
              <div className="text-[12px] font-bold mb-1" style={{ color: GOLD, fontFamily: SERIF }}>【問題】</div>
              <div className="text-[14px] leading-[1.8] text-gray-800 whitespace-pre-wrap">{(lastQuestionItem?.content || '').replace(/^\s*【問題】\s*/, '')}</div>
            </div>
          </div>
          <div className="shrink-0 pt-2 bg-white" style={{ borderTop: '1px solid #e7e0d0', paddingBottom: keyboardOffset > 0 ? '8px' : 'calc(env(safe-area-inset-bottom, 0px) + 8px)' }}>
            {/* 何も書いていない間だけ出す案内(2026/12/24)。書き始めたら消えて、入力の場所を広く使う */}
            {!query.trim() && (
              <div className="px-4 mb-1.5 w-full max-w-[794px] mx-auto text-[11.5px] leading-[1.6]" style={{ color: '#6b6250' }}>
                <div>💡 <b style={{ color: NAVY }}>キーワードだけでもOK。</b>足りない所と、解答例・解説が返ってきます</div>
                <div>🎤 キーボードのマイクを押せば、声でも入力できます</div>
              </div>
            )}
            <div className="flex items-end gap-2 px-3.5 w-full max-w-[794px] mx-auto">
              <div className="flex-1 min-w-0 rounded-2xl border-[1.5px] px-2 py-1" style={{ borderColor: GOLD }}>
                <Textarea
                  ref={sheetInputRef}
                  className="block w-full px-1 py-1 leading-6 max-h-none text-base text-gray-700 outline-none appearance-none resize-none bg-transparent"
                  value={query}
                  onChange={handleContentChange}
                  onKeyUp={handleKeyUp}
                  onKeyDown={handleKeyDown}
                  placeholder='答案を40字以内で入力(短くてもOK)'
                  autoSize={{ minRows: 3, maxRows: 5 }}
                />
              </div>
              <div className="shrink-0 flex flex-col items-center gap-1.5">
                <span className={`h-5 leading-5 px-2 rounded-md text-[12px] ${query.length > 40 ? 'bg-red-50 text-red-600 font-bold' : 'bg-gray-50 text-gray-500'}`}>{query.length > 40 ? `${query.length}/40 +${query.length - 40}` : `${query.length}/40`}</span>
                <button type="button" onClick={sendAnswer} className="rounded-xl px-3.5 py-3 text-[14px] font-bold whitespace-nowrap" style={{ background: query.trim() ? NAVY : '#d9d4c7', color: query.trim() ? GOLD_LIGHT : '#fff' }}>採点 ➤</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default React.memo(Chat)
