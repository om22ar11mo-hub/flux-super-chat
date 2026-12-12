import { IconButton, Avatar, Logo } from './primitives'
import { MsgHistorySheet } from './msg-history'
import { CallLine } from './call-line'
import { useFeatureExpiryWarning } from './feature-expiry'
import { ScheduleSheet, useScheduledCount, useSendDue } from './scheduled'
import { DeletedMark, useDeletedFeature } from './deleted-messages'
import { ChevronLeft, ChevronUp, ChevronDown, Search, Pin as PinIcon, Phone, Video, MoreVertical, X, CheckCheck, Check, Clock, ArrowDown, Radio, Smile, Plus, Send, Mic, Sparkles } from 'lucide-react'
import { usePresence, presenceText } from '@/lib/flux/presence'
import { Fragment, useEffect, useMemo, useState, useSyncExternalStore, useLayoutEffect, useRef } from 'react'
import { usePinnedMessages } from '@/lib/flux/pins'
import { ChatWallpaper } from './chat-wallpaper'
import { supabase } from '@/integrations/supabase/client'
import { msgCols, isColErr, MSG_COLS_BASE, type Msg } from './messenger-part-1'
import { useTyping } from '@/lib/flux/typing'
import { VName } from './verified'
import { Equalizer, TypingDots } from './fx-ui'
import { getOfflineState, getServerOfflineState, subscribeOffline } from '@/lib/flux/offline'
import { FxAnimStickerFromPath } from './video-player'
import { animShapeOf, animRadius } from './msg-extras'
import { isStickerBody, stickerAudio, STORY_TOKEN, StoryRef, MentionText, MentionPicker, captionOf, CAPTION_MARK } from './msg-extras'
import { MediaSendSheet } from './media-send'
import { VoiceBubble, RecorderBar } from './voice'
import { EmojiStickerPanel } from './stickers'
import { StickerSoundButton } from './sticker-sound'
import { AttachPanel } from './overlays'
import { Button } from '@/components/ui/button'
import type { Part1 } from './messenger-part-1'
import type { Part2 } from './messenger-part-2'
import type { Part3 } from './messenger-part-3'
import { dayKey, dayLabel, label, friendlyBody, MediaImage, MediaVideo, FileAttachment, attachments } from './messenger-part-1'

/** Part 5 of 6: the open chat (messages, composer, header). */
export function MessengerChat({ m }: { m: Part1 & Part2 & Part3 }) {
  const { selected, setSelectedId, setProfileFor, openModal, convName, convAvatar, startCall, tr, messagesAreaRef, handleScroll, setShowEmoji, setShowAttach, messages, user, reactions, lp, setActionFor, swipe, setReplyTo, people, avatars, setStickerFor, setLightbox, me, timeLabel, isRead, isDelivered, setReactionsFor, bottom, mentionIds, jumpMention, showDown, scrollDown, newBelow, replyTo, editing, setEditing, setInput, mentionQ, setMentionQ, taRef, showEmoji, sendSticker, showAttach, pickAttach, recSec, levels, stopRecording, isChannelReadOnly, fileRef, sendFile, input, sendText, startRecording, setShowAi, setMessages } = m
  const [mediaDraft, setMediaDraft] = useState<File | null>(null)
  const offlineSt = useSyncExternalStore(subscribeOffline, getOfflineState, getServerOfflineState)
  const typing = useTyping(selected?.id, user?.id)
  useEffect(() => { typing.send(input.trim() ? 'typing' : 'stop') }, [input]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { typing.send(recSec >= 0 ? 'recording' : (input.trim() ? 'typing' : 'stop')) }, [recSec >= 0]) // eslint-disable-line react-hooks/exhaustive-deps
  const pinnedIds = usePinnedMessages(user?.id, selected?.id)
  const [olderDone, setOlderDone] = useState(false)
  const [olderBusy, setOlderBusy] = useState(false)
  useEffect(() => { setOlderDone(false) }, [selected?.id])
  /** Pagination: the chat opens with the newest 200 messages; this loads 100 older ones at a time. */
  async function loadOlder() {
    const first = messages.find(x => !x.id.startsWith('temp-')); if (!first || !selected || olderBusy) return
    setOlderBusy(true)
    try {
      const q = (cols: string) => supabase.from('messages').select(cols).eq('conversation_id', selected.id).lt('created_at', first.created_at).order('created_at', { ascending: false }).limit(100)
      let r = await q(msgCols.value)
      if (r.error && isColErr(r.error) && msgCols.value !== MSG_COLS_BASE) r = await q(MSG_COLS_BASE)
      const older = ((r.data ?? []) as unknown as Msg[]).reverse()
      if (older.length < 100) setOlderDone(true)
      if (older.length) setMessages(ms => [...older.filter(o => !ms.some(x => x.id === o.id)), ...ms])
    } finally { setOlderBusy(false) }
  }
  const [findOpen, setFindOpen] = useState(false)
  const [findQ, setFindQ] = useState('')
  const [findAt, setFindAt] = useState(0)
  const premium = useDeletedFeature() === true
  const peerId = selected?.kind === 'direct' ? selected.peer?.id : undefined
  const presence = usePresence(peerId)
  const presenceLine = presenceText(presence)
  const chatCalls = useMemo(() => (peerId && user ? m.calls.filter(c => (c.caller_id === peerId && c.recipient_id === user.id) || (c.caller_id === user.id && c.recipient_id === peerId)).slice().sort((a, b) => a.created_at.localeCompare(b.created_at)) : []), [m.calls, peerId, user])
  const callsBetween = (from: string, to: string) => chatCalls.filter(c => c.created_at > from && c.created_at <= to)
  const [histFor, setHistFor] = useState<string | null>(null)
  const [schedBody, setSchedBody] = useState<string | null>(null)
  const schedCount = useScheduledCount(selected?.id)
  useSendDue(user?.id, m.loadData)
  useFeatureExpiryWarning(user?.id)
  const hits = useMemo(() => { const q = findQ.trim().toLowerCase(); return q.length < 1 ? [] : messages.filter(x => !x.deleted_at && x.kind === 'text' && x.body.toLowerCase().includes(q)).map(x => x.id) }, [findQ, messages])
  const [win, setWin] = useState(50)
  const [backTop, setBackTop] = useState<number | null>(null)
  const winStart = Math.max(0, messages.length - win)
  const keepH = useRef(0)
  const older = () => { const a = messagesAreaRef.current; keepH.current = a ? a.scrollHeight - a.scrollTop : 0; setWin(w => w + 50) }
  useLayoutEffect(() => { const a = messagesAreaRef.current; if (a && keepH.current) { a.scrollTop = a.scrollHeight - keepH.current; keepH.current = 0 } }, [win])
  useEffect(() => { setWin(50); setBackTop(null) }, [selected?.id])
  const jumpTo = (id: string | undefined, retry = true) => {
    if (!id) return
    const el = document.getElementById(`msg-${id}`)
    if (!el) { if (retry && winStart > 0) { setWin(messages.length); window.setTimeout(() => jumpTo(id, false), 60) } return }
    const area = messagesAreaRef.current; if (area && backTop == null) setBackTop(area.scrollTop)
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.style.transition = 'box-shadow .25s'; el.style.boxShadow = '0 0 0 3px var(--primary, #6d5dfc)'
    window.setTimeout(() => { el.style.boxShadow = '' }, 1400)
  }
  useEffect(() => { setFindOpen(false); setFindQ(''); setFindAt(0) }, [selected?.id])
  useEffect(() => { if (hits.length) { setFindAt(hits.length - 1); jumpTo(hits[hits.length - 1]) } }, [hits.length, findQ]) // eslint-disable-line react-hooks/exhaustive-deps
  const pinnedMsgs = pinnedIds.map(id => messages.find(x => x.id === id)).filter((x): x is NonNullable<typeof x> => !!x && !x.deleted_at)
  const typingIds = Object.keys(typing.others)
  const typingState = typingIds.some(id => typing.others[id] === 'recording') ? 'recording' : typingIds.length ? 'typing' : ''
  const typingWho = typingIds.length === 1 && selected?.kind !== 'direct' ? ((people[typingIds[0]!]?.display_name || people[typingIds[0]!]?.username || '') + ' ') : ''
  if (!user) return null
  return <>
<section className={`conversation-main ${selected ? 'is-open' : ''}`}>
      {selected ? <>
        <header className="chat-header">
          <IconButton label="رجوع" className="mobile-back" onClick={() => setSelectedId(null)}><ChevronLeft /></IconButton>
          <div className="chat-partner">
            <button type="button" aria-label="الملف الشخصي" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }} onClick={() => { if (selected.peer) setProfileFor(selected.peer.id); else openModal('chatinfo') }}><Avatar name={convName(selected)} src={convAvatar(selected)} presence={selected.kind === 'direct' ? presence : undefined} /></button>
            <div>
              <h2><VName name={convName(selected)} verified={selected.verified} size={19} /></h2>
              <p className="chat-status">{typingState ? <span style={{ color: 'var(--primary, #6d5dfc)', fontWeight: 600 }}>{typingWho}{typingState === 'recording' ? 'بيسجّل رسالة صوتية…' : 'بيكتب…'}</span> : selected.kind === 'direct' ? (presenceLine ? <span style={presence?.online ? { color: '#22c55e', fontWeight: 600 } : undefined}>{presenceLine}</span> : selected.peer?.username ? `@${selected.peer.username}` : '') : `${selected.members.length} عضو`}</p>
            </div>
          </div>
          <div className="chat-actions">
            {selected.peer && <>
              <IconButton label="مكالمة صوتية" onClick={() => startCall(selected.peer?.id, 'audio')}><Phone /></IconButton>
              <IconButton label="مكالمة فيديو" onClick={() => startCall(selected.peer?.id, 'video')}><Video /></IconButton>
            </>}
            <IconButton label="بحث في المحادثة" onClick={() => setFindOpen(o => !o)}><Search /></IconButton>
            <IconButton label="خيارات" onClick={() => openModal('chatinfo')}><MoreVertical /></IconButton>
            <IconButton label={tr('back')} className="desktop-close" onClick={() => setSelectedId(null)}><X /></IconButton>
          </div>
        </header>
        {findOpen && <div dir="rtl" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', background: 'var(--glass, rgba(127,127,127,.14))' }}>
          <Search size={16} style={{ opacity: .6 }} />
          <input autoFocus value={findQ} onChange={e => setFindQ(e.target.value)} placeholder="ابحث في المحادثة…" style={{ flex: 1, background: 'transparent', border: 0, outline: 'none', color: 'inherit', fontSize: 15 }} />
          <small style={{ opacity: .7, minWidth: 54, textAlign: 'center' }}>{findQ.trim() ? (hits.length ? `${findAt + 1} / ${hits.length}` : 'مفيش نتائج') : ''}</small>
          <button type="button" aria-label="الأقدم" disabled={!hits.length} onClick={() => { const n = (findAt - 1 + hits.length) % hits.length; setFindAt(n); jumpTo(hits[n]) }} style={{ background: 'none', border: 0, color: 'inherit' }}><ChevronUp size={18} /></button>
          <button type="button" aria-label="الأحدث" disabled={!hits.length} onClick={() => { const n = (findAt + 1) % hits.length; setFindAt(n); jumpTo(hits[n]) }} style={{ background: 'none', border: 0, color: 'inherit' }}><ChevronDown size={18} /></button>
          <button type="button" aria-label="إغلاق البحث" onClick={() => { setFindOpen(false); setFindQ('') }} style={{ background: 'none', border: 0, color: 'inherit' }}><X size={18} /></button>
        </div>}
{pinnedMsgs.length > 0 && <button type="button" dir="rtl" onClick={() => jumpTo(pinnedMsgs[pinnedMsgs.length - 1]!.id)} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '8px 14px', border: 0, borderBottom: '1px solid rgba(127,127,127,.2)', background: 'var(--glass, rgba(127,127,127,.12))', color: 'inherit', textAlign: 'start', cursor: 'pointer' }}>
          <PinIcon size={16} style={{ color: 'var(--primary, #6d5dfc)', flexShrink: 0 }} />
          <span style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 12.5, color: 'var(--primary, #6d5dfc)' }}>رسالة مثبتة{pinnedMsgs.length > 1 ? ` (${pinnedMsgs.length})` : ''}</b><span style={{ display: 'block', fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', opacity: .85 }}>{friendlyBody(pinnedMsgs[pinnedMsgs.length - 1]!.body)}</span></span>
        </button>}

        <div className="messages-area" style={{ isolation: 'isolate' }} ref={messagesAreaRef} onScroll={handleScroll} onClick={() => { setShowEmoji(false); setShowAttach(false) }}>
          <ChatWallpaper />
          {messages.length >= 200 && !olderDone && <button type="button" disabled={olderBusy} onClick={() => void loadOlder()} style={{ alignSelf: 'center', margin: '8px 0', padding: '8px 16px', borderRadius: 14, border: 0, background: 'var(--glass, rgba(127,127,127,.2))', color: 'inherit', cursor: 'pointer', flexShrink: 0 }}>{olderBusy ? 'جاري التحميل…' : 'تحميل رسائل أقدم'}</button>}
          {winStart > 0 && <button type="button" className="fx-older" onClick={older}>عرض رسائل أقدم ({winStart})</button>}
          {messages.slice(winStart).map((m, si) => { const mi = si + winStart;
            const isMe = m.sender_id === user.id
            const rList = reactions[m.id] ?? []
            const newDay = mi === 0 || dayKey(messages[mi - 1]!.created_at) !== dayKey(m.created_at)
            return <Fragment key={m._k ?? m.id}>
            {callsBetween(mi === 0 ? '' : messages[mi - 1]!.created_at, m.created_at).map(c => <CallLine key={`call-${c.id}`} c={c} me={user.id} onCall={k => startCall(peerId, k)} />)}
            {newDay && <div className="fx-day">{dayLabel(m.created_at)}</div>}
            
            <div className={`message-bubble no-select ${isMe ? 'outgoing' : 'incoming'} ${m.deleted_at ? 'deleted' : ''} ${m.id.startsWith('temp-') ? 'sending' : ''}`} id={`msg-${m.id}`} style={isStickerBody(m.body) && m.kind === 'image' ? { background: 'transparent', boxShadow: 'none' } : undefined} {...lp(() => setActionFor(m))}
              onTouchStart={e => { const t = e.touches[0]; swipe.current = t ? { x: t.clientX, y: t.clientY } : null }}
              onTouchEnd={e => { const t = e.changedTouches[0]; const o = swipe.current; swipe.current = null; if (!t || !o || m.deleted_at || m.id.startsWith('temp-')) return; const dx = t.clientX - o.x; const dy = Math.abs(t.clientY - o.y); if (Math.abs(dx) > 70 && dy < 35) { setReplyTo(m); try { navigator.vibrate?.(15) } catch { /* unsupported */ } } }}>
              {selected.kind !== 'direct' && !isMe && <button type="button" onClick={() => setProfileFor(m.sender_id)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 0, padding: 0, marginBottom: 4, fontWeight: 700, fontSize: 12, color: 'inherit', opacity: .9, cursor: 'pointer' }}><Avatar name={label(people[m.sender_id])} src={avatars[m.sender_id]} small /><VName name={label(people[m.sender_id])} verified={people[m.sender_id]?.verified} size={14} /></button>}
              {m.reply_to && (() => { const o = messages.find(x => x.id === m.reply_to); return <div role="button" onClick={e => { e.stopPropagation(); jumpTo(m.reply_to ?? undefined) }} style={{ borderInlineStart: '3px solid currentColor', padding: '2px 8px', marginBottom: 4, opacity: .75, fontSize: 12, borderRadius: 4, cursor: 'pointer' }}><b>{o ? (o.sender_id === user.id ? 'أنت' : label(people[o.sender_id])) : ''}</b><p style={{ margin: 0 }}>{o ? (o.deleted_at ? 'رسالة محذوفة' : (friendlyBody(o.body) || 'مرفق')) : 'رسالة غير متاحة'}</p></div> })()}
              {m.kind === 'image' && m.attachment_path && (isStickerBody(m.body) ? <div style={{ width: 150, position: 'relative' }}>{animShapeOf(m.body, m.attachment_path) ? <FxAnimStickerFromPath bucket="attachments" path={m.attachment_path} local={m._local} radius={animRadius(animShapeOf(m.body, m.attachment_path)!)} onTap={() => { if (!m.id.startsWith('temp-')) setStickerFor(m) }} /> : <MediaImage path={m.attachment_path} local={m._local} onOpen={() => { if (!m.id.startsWith('temp-')) setStickerFor(m) }} />}{stickerAudio(m.body) && <StickerSoundButton path={stickerAudio(m.body)} />}</div> : <MediaImage path={m.attachment_path} local={m._local} onOpen={setLightbox} />)}
              {m.kind === 'video' && m.attachment_path && <MediaVideo path={m.attachment_path} local={m._local} uploadKey={m._k ?? m.id} />}
              {(m.kind === 'image' || m.kind === 'video') && !isStickerBody(m.body) && captionOf(m.body) && <p style={{ margin: '6px 2px 0', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{captionOf(m.body)}</p>}
              {m.kind === 'voice' && m.attachment_path && <VoiceBubble path={m._local ?? m.attachment_path} mine={isMe} />}
              {m.kind === 'file' && m.attachment_path && <FileAttachment path={m.attachment_path} name={m.body} />}
              {m.kind === 'text' && (() => { const sm = STORY_TOKEN.exec(m.body); const body = sm ? m.body.replace(STORY_TOKEN, '') : m.body; return <>{sm && <StoryRef id={sm[1]!} />}<MentionText body={body} me={me?.username} /></> })()}
                        <div className="message-meta">
                <time>{timeLabel(m.created_at)}</time>
                {m.updated_at && !m.deleted_at && (premium ? <button type="button" className="edited-badge" style={{ fontSize: '10px', background: 'none', border: 0, padding: 0, color: '#f59e0b', fontWeight: 700, cursor: 'pointer' }} onClick={e => { e.stopPropagation(); setHistFor(m.id) }}>(مُعدلة · شوف الأصل)</button> : <span className="edited-badge" style={{ fontSize: '10px', opacity: 0.7 }}>(مُعدلة)</span>)}
                {m.deleted_at && premium && <button type="button" style={{ fontSize: '10px', background: 'none', border: 0, padding: 0, color: '#e5484d', fontWeight: 700, cursor: 'pointer' }} onClick={e => { e.stopPropagation(); setHistFor(m.id) }}><DeletedMark n={1} />(محذوفة · شوف الأصل)</button>}
                {isMe && (
                  m.id.startsWith('temp-') ? (
                    <span title="جاري الرفع..." style={{ display: 'inline-block', animation: 'spin 1s linear infinite' }}>⏳</span>
                  ) : offlineSt.queued.has(m.id) ? (
                    <Clock size={13} aria-label="بانتظار الإرسال" />
                  ) : (
                    isRead(m) ? <CheckCheck size={13} className="read" aria-label="اتقرأت" /> : isDelivered(m) ? <CheckCheck size={13} aria-label="وصلت" /> : <Check size={13} aria-label="اتبعتت" />
                  )
                )}
              </div>

              {rList.length > 0 && <div className="reactions-pill" style={{ cursor: 'pointer' }} onClick={e => { e.stopPropagation(); setReactionsFor(m.id) }}>
                {rList.map((r, idx) => <span key={idx}>{r.emoji}</span>)}
              </div>}
            </div>
            </Fragment>
          })}
          {callsBetween(messages.length ? messages[messages.length - 1]!.created_at : '', '9999').map(c => <CallLine key={`call-${c.id}`} c={c} me={user.id} onCall={k => startCall(peerId, k)} />)}
          {typingState && <div dir="rtl" aria-live="polite" style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '6px 12px', padding: '9px 14px', borderRadius: 18, width: 'fit-content', background: 'var(--glass, rgba(127,127,127,.16))' }}>
            {typingState === 'recording'
              ? <><Mic size={15} style={{ color: '#ef4444' }} /><Equalizer /><small>{typingWho}بيسجّل…</small></>
              : <TypingDots />}
          </div>}
          <div ref={bottom} />
          {mentionIds.length > 0 && <button type="button" className="fx-down show" style={{ bottom: 64 }} aria-label="الإشارات" onClick={jumpMention}><b>{mentionIds.length}</b>@</button>}
          {backTop != null && <button type="button" className="fx-down show" style={{ bottom: mentionIds.length > 0 ? 112 : 64 }} aria-label="رجوع لمكاني" onClick={() => { const a = messagesAreaRef.current; if (a) a.scrollTo({ top: backTop, behavior: 'smooth' }); setBackTop(null) }}><ChevronUp size={18} style={{ transform: 'rotate(180deg)' }} /></button>}
          <button type="button" className={`fx-down ${showDown ? 'show' : ''}`} aria-label="لآخر الرسائل" onClick={scrollDown}>{newBelow > 0 && <b>{newBelow}</b>}<ArrowDown size={18} /></button>
        </div>

        {replyTo && <div className="reply-preview">
          <div><span>الرد على:</span><p>{replyTo.body || 'مرفق'}</p></div>
          <IconButton label="إلغاء" onClick={() => setReplyTo(null)}><X size={14} /></IconButton>
        </div>}

        {editing && <div className="reply-preview"><div><span>{tr('editing')}</span><p>{editing.body}</p></div><IconButton label={tr('cancel')} onClick={() => { setEditing(null); setInput('') }}><X size={14} /></IconButton></div>}
        {mentionQ !== null && selected && selected.kind !== 'direct' && <MentionPicker query={mentionQ} members={selected.members.filter(id => id !== user.id)} people={people} avatars={avatars} onPick={h => { setInput(v => v.replace(/(^|\s)@([\w\u0600-\u06FF._-]*)$/, `$1@${h} `)); setMentionQ(null); taRef.current?.focus() }} />}
        {showEmoji && <EmojiStickerPanel userId={user.id} onEmoji={e => setInput(v => v + e)} onSticker={(p, a, au) => void sendSticker(p, a, au)} />}
        {showAttach && <AttachPanel items={attachments.map(a => ({ id: a.id, label: tr(a.id), icon: a.icon, color: a.color }))} onPick={pickAttach} onLong={id => pickAttach(id, true)} />}
        {recSec >= 0 && <RecorderBar seconds={recSec} levels={levels} onCancel={() => stopRecording(false)} onSend={() => stopRecording(true)} cancelLabel={tr('cancel')} sendLabel={tr('send')} />}
        {isChannelReadOnly ? <div className="fx-readonly"><Radio size={16} /> {selected.channel ? 'القناة دي للقراءة فقط — المالك والمشرفين بس هما اللي بينشروا' : 'الأدمن بس هو اللي بيكتب في الروم ده'}</div> : <footer className={`chat-composer ${recSec >= 0 ? 'is-recording' : ''}`}>
          <div className="composer-tools">
            <IconButton label="إيموجي" onClick={() => { setShowAttach(false); setShowEmoji(!showEmoji) }}><Smile /></IconButton>
            <IconButton label="مرفق" onClick={() => { setShowEmoji(false); setShowAttach(!showAttach) }}><Plus /></IconButton>
            <input type="file" ref={fileRef} hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f && (f.type.startsWith('image/') || f.type.startsWith('video/'))) setMediaDraft(f); else void sendFile(f) }} />
            {mediaDraft && <MediaSendSheet file={mediaDraft} to={convName(selected)} onClose={() => setMediaDraft(null)} onSend={(f, cap) => { setMediaDraft(null); void sendFile(f, undefined, cap ? CAPTION_MARK + cap : undefined) }} />}
          </div>
          {schedCount > 0 && <span className="fx-sched-clock"><IconButton label="رسائل مجدولة" onClick={() => setSchedBody('')}><Clock /></IconButton><b>{schedCount}</b></span>}
          <textarea
            ref={taRef}
            value={input}
            onChange={e => { const v = e.target.value; setInput(v); const pos = e.target.selectionStart ?? v.length; const mm = /(^|\s)@([\w\u0600-\u06FF._-]*)$/.exec(v.slice(0, pos)); setMentionQ(selected && selected.kind !== 'direct' && mm ? mm[2]! : null) }}
            placeholder={editing ? tr('editing') : tr('type_message')}
            rows={1}
            style={{ maxHeight: 168, overflowY: 'auto' }}
          />
          {input.trim() ? (
            <span {...lp(() => { if (!editing && input.trim()) setSchedBody(input.trim()) })} style={{ display: 'inline-flex', touchAction: 'manipulation' }}><IconButton label="إرسال (اضغط مطوّل للجدولة)" onClick={() => void sendText()} className="send-btn"><Send /></IconButton></span>
          ) : (
            <IconButton
              label={recSec >= 0 ? 'إيقاف وإرسال' : 'تسجيل صوتي'}
              onClick={() => (recSec >= 0 ? stopRecording(true) : void startRecording())}
              className={`record-btn ${recSec >= 0 ? 'recording' : ''}`}
            ><Mic /></IconButton>
          )}
        </footer>}
      </> : (
        <div className="no-chat-selected">
          <Logo large />
          <h2>{tr('welcome')}</h2>
          <p>{tr('pick_chat')}</p>
          <Button onClick={() => setShowAi(true)} className="ai-start-btn"><Sparkles /> تحدث مع FLUX AI</Button>
        </div>
      )}
    </section>
    {schedBody !== null && selected && user && <ScheduleSheet uid={user.id} convId={selected.id} body={schedBody} onClose={() => setSchedBody(null)} onScheduled={() => setInput('')} />}
    {histFor && selected && <MsgHistorySheet convId={selected.id} msgId={histFor} onClose={() => setHistFor(null)} />}
  </>
}
