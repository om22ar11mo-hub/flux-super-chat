import { pendingMsgs, rememberSent, clearThreadSnaps } from '@/lib/flux/pending'
import { supabase } from '@/integrations/supabase/client'
import { signOutLogged } from '@/lib/flux/signout-log'
import { toast } from 'sonner'
import { notifyMessage } from '@/lib/flux/push.functions'
import { stickerBody, animShapeOfPath } from './msg-extras'
import { reportUpload } from './video-player'
import { mediaKind, uploadMedia } from '@/lib/flux/media'
import { type CallKind } from './call'
import { usernameSchema } from '@/lib/flux/rules'
import { rpcLoose } from '@/lib/flux/rpc'
import { useMemo, useState } from 'react'
import { msgCols, isColErr, MSG_COLS_BASE, Msg, Friendship, Community, label, Conv, attachments, Status } from './messenger-part-1'
import type { Part1 } from './messenger-part-1'
import type { Part2 } from './messenger-part-2'

/** Messenger logic, part 3 of 3. */
export function useMessengerPart3(prev: Part1 & Part2) {
  const { input, selected, user, setInput, editing, setEditing, setMessages, replyTo, setReplyTo, isChannelReadOnly, mentionIds, setMentionIds, setShowEmoji, setShowAttach, recChunks, recorder, audioCtx, setLevels, rafId, setRecSec, recTimer, setSelectedId, setModal, loadData, formValue, setBusy, picked, formExtra, convs, setTab, people, callState, avatars, setUsernameBusy, setUsernameErr, newUsername, setNewUsername, setActionFor, reactions, navigate, setFilter, tr, setRowMenu, togglePref, selectedId, fileRef, setFormValue, setFormExtra, setPicked, statuses, viewedIds, me } = prev


async function sendText() {
  if (!input.trim() || !selected || !user) return
  const body = input.trim(); setInput('')
  if (editing) {
    const em = editing; setEditing(null)
    const u = await supabase.from('messages').update({ body }).eq('id', em.id)
    if (u.error) { toast.error(u.error.message); setInput(body); return }
    setMessages(ms => ms.map(x => x.id === em.id ? { ...x, body, updated_at: new Date().toISOString() } : x)); return
  }
  // show the message in the chat immediately (like WhatsApp / Telegram) and confirm it in the background
  const id = crypto.randomUUID()
  const convId = selected.id
  const row = { id, conversation_id: convId, sender_id: user.id, body, kind: 'text', reply_to: replyTo?.id ?? null }
  const optimistic: Msg = { id, body, kind: 'text', attachment_path: null, sender_id: user.id, created_at: new Date().toISOString(), reply_to: replyTo?.id ?? null, deleted_at: null, conversation_id: convId }
  pendingMsgs.set(id, optimistic)
  setMessages(ms => ms.some(x => x.id === id) ? ms : [...ms, optimistic])
  setReplyTo(null)
  let r = await supabase.from('messages').insert(row).select(msgCols.value).single()
  if (r.error && isColErr(r.error) && msgCols.value !== MSG_COLS_BASE) { msgCols.value = MSG_COLS_BASE; r = await supabase.from('messages').insert(row).select(msgCols.value).single() }
  if (r.error) {
    pendingMsgs.delete(id)
    setMessages(ms => ms.filter(x => x.id !== id))
    toast.error(isChannelReadOnly ? 'الكتابة هنا للمالك والمشرفين بس' : `تعذر الإرسال: ${r.error.message}`); setInput(body); return
  }
  const saved = r.data as unknown as Msg
  rememberSent(saved)
  pendingMsgs.delete(id)
  // keep the bubble where it is: only refresh its data (server time etc.)
  setMessages(ms => ms.some(x => x.id === saved.id) ? ms.map(x => x.id === saved.id ? { ...x, ...saved } : x) : [...ms, saved])
  void notifyMessage({ data: { conversation_id: selected.id, body: body.slice(0, 300), kind: 'text' } }).catch(() => undefined)
}


  function jumpMention() {
    const id = mentionIds[0]; if (!id) return
    setMentionIds(ids => ids.slice(1))
    const el = document.getElementById('msg-' + id)
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.style.outline = '2px solid #ff9f1c'; window.setTimeout(() => { el.style.outline = '' }, 1600) }
  }

  async function sendSticker(path: string, author: string | null, audioPath?: string | null) {
    setShowEmoji(false)
    const dl = await supabase.storage.from('stickers').download(path)
    if (dl.error || !dl.data) { toast.error('تعذر تحميل الملصق'); return }
    const ext = path.split('.').pop() ?? 'webp'
    // a sticker with a sound: the short sound is copied to this chat's files so everyone in it can play it
    let audioAtt: string | null = null
    if (audioPath && selected && user) {
      const ad = await supabase.storage.from('stickers').download(audioPath)
      if (!ad.error && ad.data) {
        const aext = audioPath.split('.').pop() ?? 'webm'
        const up = await uploadMedia(new File([ad.data], `sticker-sound.${aext}`, { type: ad.data.type || 'audio/webm' }), user.id, selected.id)
        if (up.path) audioAtt = up.path
      }
    }
    const anim = animShapeOfPath(path)
    await sendFile(new File([dl.data], `sticker.${ext}`, { type: dl.data.type || (anim ? (ext === 'mp4' ? 'video/mp4' : 'video/webm') : 'image/webp') }), 'image', stickerBody(author, audioAtt, anim ?? false))
  }

  async function sendFile(file: File | undefined, forceKind?: string, bodyOverride?: string) {
  if (!file || !selected || !user) return
  if (file.size > 50 * 1024 * 1024) { toast.error('الحد الأقصى للملف 50 ميغابايت'); return }

  // إغلاق قائمة المرفقات فوراً لعدم تعطيل المستخدم
  setShowAttach(false)
  const kind = forceKind ?? mediaKind(file)

  // إنشاء رابط معاينة محلي فوري للملف
  const localUrl = URL.createObjectURL(file)
  const tempId = `temp-${crypto.randomUUID()}`
  const convId = selected.id

  // 1. إضافة فقاعة الرسالة فوراً داخل الشات كمعاينة مباشرة
  const optimisticMsg: Msg = {
    id: tempId,
    _k: tempId,
    _local: localUrl,
    conversation_id: convId,
    sender_id: user.id,
    body: bodyOverride ?? file.name,
    kind,
    attachment_path: localUrl,
    created_at: new Date().toISOString(),
    reply_to: replyTo?.id ?? null,
    deleted_at: null
  }
  pendingMsgs.set(tempId, optimisticMsg) // a list refresh keeps this bubble in place while it uploads
  setMessages(prev => [...prev, optimisticMsg])
  setReplyTo(null)


  // 2. الرفع في السيرفر في الخلفية مع تمرير convId لسياسة الأمان RLS
  try {
    const up = await uploadMedia(file, user.id, convId, 'attachments', pct => reportUpload(tempId, pct))
    if (!up.path) {
      toast.error(`تعذر رفع الملف: ${up.error ?? 'حاول مرة أخرى'}`)
      pendingMsgs.delete(tempId)
      setMessages(prev => prev.filter(m => m.id !== tempId))
      return
    }
    const row = { conversation_id: convId, sender_id: user.id, body: bodyOverride ?? (file.name.slice(0, 200) || 'ملف'), kind, attachment_path: up.path, reply_to: optimisticMsg.reply_to }
    let r = await supabase.from('messages').insert(row).select(msgCols.value).single()
    if (r.error && isColErr(r.error) && msgCols.value !== MSG_COLS_BASE) { msgCols.value = MSG_COLS_BASE; r = await supabase.from('messages').insert(row).select(msgCols.value).single() }

    if (r.error) {
      toast.error(isChannelReadOnly ? 'الكتابة هنا للمالك والمشرفين بس' : `تعذر الإرسال: ${r.error.message}`)
      pendingMsgs.delete(tempId)
      setMessages(prev => prev.filter(m => m.id !== tempId))
    } else {
      // keep the same React key + local preview so the image/video never reloads when the real row arrives
      void notifyMessage({ data: { conversation_id: convId, body: (bodyOverride ?? file.name).slice(0, 300), kind } }).catch(() => undefined)
      const real = { ...(r.data as unknown as Msg), _k: tempId, _local: localUrl }
      rememberSent(real, { _k: tempId, _local: localUrl })
      pendingMsgs.delete(tempId)
      setMessages(prev => {
        const withoutDup = prev.filter(m => m.id !== real.id)
        return withoutDup.map(m => m.id === tempId ? real : m)
      })
    }
  } catch {
    toast.error('حدث خطأ أثناء الرفع')
    pendingMsgs.delete(tempId)
    setMessages(prev => prev.filter(m => m.id !== tempId))
  }
}



async function startRecording() {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { toast.error('التسجيل الصوتي غير مدعوم في هذا المتصفح'); return }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    recChunks.current = []
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(t))
    recorder.current = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream)
    recorder.current.ondataavailable = e => { if (e.data.size > 0) recChunks.current.push(e.data) }
    recorder.current.start(100)
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      const ctx = new AC(); audioCtx.current = ctx
      const an = ctx.createAnalyser(); an.fftSize = 256; ctx.createMediaStreamSource(stream).connect(an)
      const buf = new Uint8Array(an.fftSize); let last = 0
      const tick = (t: number) => {
  if (t - last > 55) { last = t; an.getByteTimeDomainData(buf); let mx = 0; for (const v of buf) mx = Math.max(mx, Math.abs(v - 128)); setLevels(l => [...l.slice(-31), Math.min(1, mx / 80)]) }
  rafId.current = requestAnimationFrame(tick)
}
rafId.current = requestAnimationFrame(tick)
} catch { /* analyser is optional */ }
setRecSec(0)
recTimer.current = window.setInterval(() => setRecSec(s => { if (s >= 299) { stopRecording(true); return s } return s + 1 }), 1000)
} catch { toast.error('اسمح بالوصول إلى الميكروفون لتسجيل رسالة صوتية') }
                                                                                                                                                 }

  
function stopRecording(sendIt: boolean) {
  const rec = recorder.current; window.clearInterval(recTimer.current); setRecSec(-1)
  cancelAnimationFrame(rafId.current); void audioCtx.current?.close().catch(() => undefined); audioCtx.current = null; setLevels([])
  if (!rec) return
  rec.onstop = async () => {
    rec.stream.getTracks().forEach(t => t.stop())
    if (!sendIt || !recChunks.current.length || !selected || !user) return
    const type = (rec.mimeType || 'audio/webm').split(';')[0] ?? 'audio/webm'
    const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm'
    const blob = new Blob(recChunks.current, { type })
    const file = new File([blob], `voice-${Date.now()}.${ext}`, { type })
    await sendFile(file, 'voice')
  }
  rec.stop()
}


async function openConv(cid: string) { setSelectedId(cid); setModal('') }

async function replyToStory(st: { id: string; user_id: string; body: string; media_kind: string | null }, text: string): Promise<boolean> {
    if (!user || st.user_id === user.id) return false
    const c = await supabase.rpc('start_flux_conversation', { peer: st.user_id })
    if (c.error || !c.data) return false
    const snippet = st.body && st.body !== '📷' && st.body !== '🎬' ? `: «${st.body.slice(0, 60)}»` : st.media_kind === 'video' ? ' (فيديو)' : st.media_kind === 'image' ? ' (صورة)' : ''
    const r = await supabase.from('messages').insert({ conversation_id: c.data, sender_id: user.id, body: `⟦story:${st.id}⟧\n${text}`, kind: 'text' } as never)
    if (r.error) return false
    void loadData(); return true
  }

  async function startDirectWith(personId: string) { const r = await supabase.rpc('start_flux_conversation', { peer: personId }); if (r.error) { toast.error(r.error.message); return } await loadData(); openConv(r.data) }

async function respondFriendship(f: Friendship, accept: boolean) { const r = accept ? await supabase.from('friendships').update({ status: 'accepted' }).eq('id', f.id) : await supabase.from('friendships').update({ status: 'declined' }).eq('id', f.id); if (r.error) toast.error(r.error.message); else { toast.success(accept ? 'تم قبول الطلب' : 'تم رفض الطلب'); void loadData() } }

async function removeFriendship(f: Friendship) { await supabase.from('friendships').delete().eq('id', f.id); void loadData() }

async function createGroup() { if (!formValue.trim()) return; setBusy(true); const r = await supabase.rpc('flux_create_group', { group_title: formValue, members: picked }); setBusy(false); if (r.error) { toast.error(r.error.message); return } toast.success('تم إنشاء المجموعة'); await loadData(); openConv(r.data) }

async function createCommunity(kind: string) { if (!formValue.trim()) return; setBusy(true); const r = await supabase.rpc('flux_create_community', { community_name: formValue, community_kind: kind, community_description: formExtra }); setBusy(false); if (r.error) { toast.error(r.error.message); return } toast.success(kind === 'channel' ? 'تم إنشاء القناة' : 'تم إنشاء الروم'); await loadData(); const c = await supabase.from('communities').select('conversation_id').eq('id', r.data).single(); if (c.data?.conversation_id) openConv(c.data.conversation_id); else setModal('') }


async function joinCommunity(c: Community) {
  if (c.joined && c.conversation_id && convs.some(x => x.id === c.conversation_id)) { setTab('chats'); openConv(c.conversation_id); return }
  // joins (or repairs an old community that has no chat yet) and always returns the chat id
  const r = await supabase.rpc('flux_join_community', { comm: c.id })
  if (r.error) { toast.error(`تعذر فتح ${c.kind === 'channel' ? 'القناة' : 'الروم'}: ${r.error.message}`); return }
  if (!c.joined) toast.success(c.kind === 'channel' ? 'تمت متابعة القناة' : 'انضممت إلى الروم')
  await loadData()
  if (r.data) { setTab('chats'); openConv(r.data as string) } else toast.error('الشات ده لسه مش جاهز — شغّل ملف flux_v3.sql')
}


function startCall(personId: string | undefined, kind: CallKind) {
  if (!user || !personId || personId === user.id) return
  const p = people[personId]
  callState.start(personId, label(p), kind, avatars[personId])
}


async function saveUsername() {
  if (!user) return
  setUsernameBusy(true); setUsernameErr('')
  try {
    usernameSchema.parse(newUsername.trim())
    const taken = await supabase.rpc('flux_username_taken', { name: newUsername.trim() })
    if (taken.data) { setUsernameErr('اسم المستخدم محجوز، اختر اسماً آخر'); setUsernameBusy(false); return }
    const up = await supabase.from('profiles').update({ username: newUsername.trim() }).eq('id', user.id)
    if (up.error) throw up.error
    toast.success('تم تعيين اسم المستخدم بنجاح!')
    setNewUsername(''); await loadData()
  } catch (e) { setUsernameErr(e instanceof Error ? e.message : 'حدث خطأ، حاول مرة أخرى') } finally { setUsernameBusy(false) }
}

  async function react(m: Msg, emoji: string) {
  if (!user) return; setActionFor(null)
  const mineR = reactions[m.id]?.find(r => r.user_id === user.id)
  const r = mineR?.emoji === emoji ? await supabase.from('message_reactions').delete().eq('message_id', m.id).eq('user_id', user.id) : await supabase.from('message_reactions').upsert({ message_id: m.id, user_id: user.id, emoji })
  if (r.error) toast.error('تعذر إضافة التفاعل')
}

async function deleteForMe(m: Msg) { setActionFor(null); setMessages(ms => ms.filter(x => x.id !== m.id)); const r = await supabase.from('message_hidden').insert({ message_id: m.id }); if (r.error) toast.error('تعذر الحذف'); else toast.success('حُذفت الرسالة لديك فقط') }

async function deleteForAll(m: Msg) { setActionFor(null); const r = m.sender_id !== user?.id && selected ? await rpcLoose('flux_chat_manage', { conv: selected.id, act: 'delete_message', target: m.id, val: null }) : await supabase.rpc('flux_delete_message', { mid: m.id }); if (r.error) toast.error(r.error.message); else { setMessages(ms => ms.map(x => x.id === m.id ? { ...x, deleted_at: new Date().toISOString(), body: 'تم حذف هذه الرسالة', attachment_path: null, kind: 'text' } : x)); toast.success('حُذفت الرسالة لدى الجميع') } }

async function signOut() { clearThreadSnaps(); await signOutLogged(); void navigate({ to: '/auth' }) }

function menuAction(v: string) { if (v === 'favorites') { setFilter('favorites'); setTab('chats') } else if (v === 'signout') void signOut(); else void navigate({ to: '/settings', search: { section: v === 'settings' ? undefined : v === 'account' ? 'profile' : v } }) }

  
async function copyMsg(m: Msg) { setActionFor(null); try { await navigator.clipboard.writeText(m.body); toast.success(tr('copied')) } catch { toast.error('—') } }

function startEdit(m: Msg) { setActionFor(null); setEditing(m); setInput(m.body) }

async function deleteChatForMe(c: Conv) {
  setRowMenu(null)
  const r = await supabase.from('messages').select('id').eq('conversation_id', c.id).limit(1000)
  const rows = (r.data ?? []).map(x => ({ message_id: x.id }))
  if (rows.length) await supabase.from('message_hidden').upsert(rows, { onConflict: 'message_id,user_id', ignoreDuplicates: true })
  togglePref('hidden', c.id, true); if (selectedId === c.id) setSelectedId(null); void loadData()
}

async function toggleFavorite(c: Conv) {
  setRowMenu(null); setModal('')
  const r = await supabase.from('conversation_members').update({ favorite: !c.favorite }).eq('conversation_id', c.id).eq('user_id', user?.id ?? '')
  if (r.error) toast.error(r.error.message); else void loadData()
}

async function addMembers(ids: string[]) { if (!selected) return; const r = await rpcLoose('flux_add_group_members', { cid: selected.id, new_members: ids }); if (r.error) toast.error(r.error.message); else { toast.success(tr('done')); await loadData() } }

async function removeMember(id: string) { if (!selected) return; const r = await rpcLoose('flux_remove_group_member', { cid: selected.id, target: id }); if (r.error) toast.error(r.error.message); else await loadData() }

function pickAttach(id: string, long = false) {
  setShowAttach(false)
  if (id === 'location') {
    navigator.geolocation?.getCurrentPosition(async pos => {
      if (!selected || !user) return
      const body = `https://maps.google.com/?q=${pos.coords.latitude},${pos.coords.longitude}`
      const r = await supabase.from('messages').insert({ conversation_id: selected.id, sender_id: user.id, body, kind: 'text' }).select(msgCols.value).single()
      if (r.data) setMessages(ms => [...ms, r.data as unknown as Msg])
    }, () => toast.error('—'))
    return
  }
 const a = attachments.find(x => x.id === id); const el = fileRef.current; if (!a || !el) return
  el.accept = long && (id === 'photo' || id === 'video') ? '' : a.accept; if (a.capture) el.setAttribute('capture', 'environment'); else el.removeAttribute('capture'); el.click()
}

function openModal(kind: string) { setModal(kind); setFormValue(''); setFormExtra(''); setPicked([]) }

function timeLabel(iso: string) { if (!iso) return ''; const d = new Date(iso); const now = new Date(); const isToday = d.toDateString() === now.toDateString(); return isToday ? d.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString('ar-EG', { month: 'numeric', day: 'numeric' }) }


const statusGroups = useMemo(() => { const g: Record<string, Status[]> = {}; statuses.filter(s => !s.expires_at || new Date(s.expires_at).getTime() > Date.now()).forEach(s => { (g[s.user_id] ??= []).push(s) }); return g }, [statuses])

const myStatuses = user ? statusGroups[user.id] ?? [] : []

const otherStatusUsers = Object.keys(statusGroups).filter(id => id !== user?.id)

const sortedStatusUsers = [...otherStatusUsers].sort((a, b) => {
  const ua = statusGroups[a]!.some(x => !viewedIds.has(x.id)) ? 0 : 1; const ub = statusGroups[b]!.some(x => !viewedIds.has(x.id)) ? 0 : 1
  return ua - ub || statusGroups[b]![statusGroups[b]!.length - 1]!.created_at.localeCompare(statusGroups[a]![statusGroups[a]!.length - 1]!.created_at)
})


const [skipName, setSkipName] = useState(() => { try { return sessionStorage.getItem('flux-skip-username') === '1' } catch { return false } })

const isGoogleUserWithoutUsername = !!user && !!me && !skipName && /^u_[0-9a-f]{12}$/.test(me.username)

  return { sendText, jumpMention, sendSticker, sendFile, startRecording, stopRecording, openConv, replyToStory, startDirectWith, respondFriendship, removeFriendship, createGroup, createCommunity, joinCommunity, startCall, saveUsername, react, deleteForMe, deleteForAll, signOut, menuAction, copyMsg, startEdit, deleteChatForMe, toggleFavorite, addMembers, removeMember, pickAttach, openModal, timeLabel, statusGroups, myStatuses, otherStatusUsers, sortedStatusUsers, skipName, setSkipName, isGoogleUserWithoutUsername }
}

export type Part3 = ReturnType<typeof useMessengerPart3>
