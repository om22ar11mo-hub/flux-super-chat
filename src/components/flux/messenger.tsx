import { supabase } from '@/integrations/supabase/client'
import { isStickerBody, STORY_TOKEN } from './msg-extras'
import type { LucideIcon } from 'lucide-react'
import { MessageCircle, Square, UsersRound, Phone, Image, Video, FileText, Music, Camera, MapPin, Plus } from 'lucide-react'
import { useSignedUrl } from '@/lib/flux/media'
import { Button } from '@/components/ui/button'
import { useState, useRef, useEffect } from 'react'
import type { User } from '@supabase/supabase-js'
import { type ReportType } from './report-sheet'
import { useTheme } from './primitives'
import { useI18n } from '@/lib/flux/i18n'
import { useChatPrefs, useLongPress } from './overlays'
import { useNavigate } from '@tanstack/react-router'
import { useFluxCall } from './call'
import { useVault } from './vault'
import { toast } from 'sonner'

export type Person = { id: string; username: string; display_name: string | null; avatar_url: string | null; public_id: string }

export type Conv = { id: string; kind: string; title: string | null; members: string[]; self?: boolean; peer?: Person | undefined; favorite: boolean; lastBody: string; lastAt: string; unread: number; mentions?: number; lastRead?: string | undefined; communityId?: string | undefined; channel?: boolean; ownerId?: string | undefined }

export type Msg = { id: string; body: string; kind: string; attachment_path: string | null; sender_id: string; created_at: string; reply_to: string | null; deleted_at: string | null; updated_at?: string | null; conversation_id?: string; _k?: string; _local?: string }

export type Reaction = { message_id: string; user_id: string; emoji: string }

export const MSG_COLS_FULL = 'id,body,kind,attachment_path,sender_id,created_at,reply_to,deleted_at,updated_at,conversation_id'

export const MSG_COLS_BASE = 'id,body,kind,attachment_path,sender_id,created_at,reply_to,deleted_at,conversation_id'

// shared by every part: falls back to the base list if the database has no updated_at column
export const msgCols = { value: MSG_COLS_FULL }

// contact_names is created by the SQL file and is not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const sbx = supabase as any


/** Mark a chat as read using the SERVER clock (falls back to the old way if the SQL function is not installed yet). */
export async function markReadSrv(cid: string, uid: string) {
  const r = await sbx.rpc('flux_mark_read', { cid })
  if (r.error) await supabase.from('conversation_members').update({ last_read_at: new Date().toISOString() }).eq('conversation_id', cid).eq('user_id', uid)
}

export const isColErr = (e?: { message?: string } | null) => !!e && /updated_at|column|schema cache/i.test(e.message ?? '')

export const dayKey = (iso: string) => new Date(iso).toDateString()

export const friendlyBody = (b: string | null | undefined) => { const t = b ?? ''; if (isStickerBody(t)) return '🏷️ ملصق'; if (STORY_TOKEN.test(t)) return '↩️ رد على حالة: ' + t.replace(STORY_TOKEN, '').slice(0, 60); return t }

export function dayLabel(iso: string) {
  const d = new Date(iso); const n = new Date(); const y = new Date(); y.setDate(n.getDate() - 1)
  if (d.toDateString() === n.toDateString()) return 'اليوم'
  if (d.toDateString() === y.toDateString()) return 'أمس'
  return d.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })
}

export const EMOJIS = ['❤️', '😂', '👍', '😮', '😢', '🙏']

export const ALL_EMOJIS = [...'😀😃😄😁😆😅🤣😂🙂🙃😉😊😇🥰😍🤩😘😗😚😙😋😛😜🤪😝🤑🤗🤭🤫🤔🤐🤨😐😑😶😏😒🙄😬😮‍💨🤥😌😔😪🤤😴😷🤒🤕🤢🤮🥵🥶🥴😵🤯🤠🥳😎🤓🧐😕😟🙁😮😯😲😳🥺😦😧😨😰😥😢😭😱😖😣😞😓😩😫🥱😤😡😠🤬😈👿💀💩🤡👻👽🤖😺😸😹😻😼😽🙀😿😾🙈🙉🙊💋💌💘💝💖💗💓💞💕💟❣💔🧡💛💚💙💜🤎🖤🤍💯💢💥💫💦💨💬💭💤👋🤚🖐✋🖖👌🤌🤏✌🤞🤟🤘🤙👈👉👆🖕👇👍👎✊👊🤛🤜👏🙌👐🤲🤝🙏💪🦾👀👁👅👄🌹🌸🌺🌻🌼🌷🍀🔥⭐🌟✨⚡☀🌙🌈☁❄🎉🎊🎁🎈🎂🍰☕🍕🍔🍟⚽🏆🎮🎧🎵🎶📱💻📷🎬📚✅❌⚠❓❗🇪🇬🇸🇦'].filter(c => !/[\u200d\ufe0f]/.test(c))

export type Community = { id: string; name: string; description: string; kind: string; owner_id: string; conversation_id: string | null; members: number; joined: boolean }

export type Status = { id: string; user_id: string; body: string; media_path: string | null; media_kind: string | null; created_at: string; expires_at?: string | null; bg?: string | null }

export type Friendship = { id: string; requester_id: string; addressee_id: string; status: string }


export const tabs: { id: string; label: string; icon: LucideIcon }[] = [
  { id: 'chats', label: 'الدردشات', icon: MessageCircle },
  { id: 'status', label: 'الحالات', icon: Square },
  { id: 'communities', label: 'المجتمعات', icon: UsersRound },
  { id: 'calls', label: 'المكالمات', icon: Phone }
]

export const attachments: { id: string; label: string; icon: LucideIcon; accept: string; color: number; capture?: boolean }[] = [
  { id: 'photo', label: 'صورة', icon: Image, accept: 'image/*', color: 0 },
  { id: 'video', label: 'فيديو', icon: Video, accept: 'video/*', color: 3 },
  { id: 'document', label: 'مستند', icon: FileText, accept: '.pdf,.doc,.docx,.txt,.zip,.xlsx,.pptx', color: 1 },
  { id: 'audio', label: 'ملف صوتي', icon: Music, accept: 'audio/*', color: 4 },
  { id: 'camera', label: 'كاميرا', icon: Camera, accept: 'image/*,video/*', color: 2, capture: true },
  { id: 'location', label: 'موقع', icon: MapPin, accept: '', color: 4 }
]

export const label = (p?: Person) => p ? (p.display_name || p.username) : 'مستخدم'

export function MediaImage({ path, local, onOpen }: { path: string; local?: string | undefined; onOpen: (u: string) => void }) {
  const url = useSignedUrl('attachments', path, local ?? null)
  if (!url) return <div className="media-placeholder">📷</div>
  return <img src={url} alt="صورة" className="bubble-media-img" decoding="async" draggable={false} onClick={() => onOpen(url)} />
}


export function MediaVideo({ path, local }: { path: string; local?: string | undefined }) {
  const url = useSignedUrl('attachments', path, local ?? null)
  if (!url) return <div className="media-placeholder">🎬</div>
  return <video src={url} controls playsInline preload="metadata" className="bubble-media-video" />
}


export function FileAttachment({ path, name }: { path: string; name: string }) {
  const url = useSignedUrl('attachments', path)
  return <a href={url || undefined} target="_blank" rel="noopener noreferrer" className="bubble-file-link">
    <FileText size={18} />
    <span>{name}</span>
  </a>
}


export function Empty({ icon: Icon, title, text, action, onAction }: { icon: LucideIcon; title: string; text: string; action?: string; onAction?: () => void }) {
  return <div className="empty-state">
    <div><Icon /></div>
    <h3>{title}</h3>
    <p>{text}</p>
    {action && <Button onClick={onAction}>{action} <Plus /></Button>}
  </div>
                }

/** Messenger logic, part 1 of 3. */
export function useMessengerPart1() {
  const [user, setUser] = useState<User | null>(null)

  const [me, setMe] = useState<Person | null>(null)

  const [tab, setTab] = useState('chats')

  const [filter, setFilter] = useState('all')

  const [search, setSearch] = useState('')

  const [convs, setConvs] = useState<Conv[]>([])

  const [selectedId, setSelectedId] = useState<string | null>(null)

  const [messages, setMessages] = useState<Msg[]>([])

  const [people, setPeople] = useState<Record<string, Person>>({})

  const [avatars, setAvatars] = useState<Record<string, string>>({})

  const [friendships, setFriendships] = useState<Friendship[]>([])

  const [communities, setCommunities] = useState<Community[]>([])

  const [statuses, setStatuses] = useState<Status[]>([])

  const [calls, setCalls] = useState<{ id: string; caller_id: string; recipient_id: string; status: string; created_at: string }[]>([])

  const [reactions, setReactions] = useState<Record<string, Reaction[]>>({})

  const [reads, setReads] = useState<string[]>([])

  const isRead = (m: Msg) => reads.length > 0 && reads.every(r => !!r && r >= m.created_at)

  const [input, setInput] = useState('')

  const [busy, setBusy] = useState(false)

  const [modal, setModal] = useState('')

  const [formValue, setFormValue] = useState('')

  const [formExtra, setFormExtra] = useState('')

  const [picked, setPicked] = useState<string[]>([])

  const [replyTo, setReplyTo] = useState<Msg | null>(null)

  const [actionFor, setActionFor] = useState<Msg | null>(null)

  const [viewer, setViewer] = useState<{ list: Status[]; index: number } | null>(null)

  const [showEmoji, setShowEmoji] = useState(false)

  const [showAttach, setShowAttach] = useState(false)

  const [recSec, setRecSec] = useState(-1)

  const [showAi, setShowAi] = useState(false)

  const [viewedIds, setViewedIds] = useState<Set<string>>(new Set())

  const [composer, setComposer] = useState<{ file: File | null } | null>(null)

  const [vaultOpen, setVaultOpen] = useState(false)

  const [pendingHide, setPendingHide] = useState<string | null>(null)

  const [lightbox, setLightbox] = useState('')

  const [stickerFor, setStickerFor] = useState<Msg | null>(null)

  const [stickerEdit, setStickerEdit] = useState<{ file: File; author: string } | null>(null)

  const [profileFor, setProfileFor] = useState<string | null>(null)

  const [reportFor, setReportFor] = useState<{ type: ReportType; id: string; label?: string } | null>(null)

  const [infoFor, setInfoFor] = useState<Msg | null>(null)

  const [reactionsFor, setReactionsFor] = useState<string | null>(null)

  const [mentionQ, setMentionQ] = useState<string | null>(null)

  const [mentionIds, setMentionIds] = useState<string[]>([])

  const taRef = useRef<HTMLTextAreaElement>(null)

  const openLastRead = useRef<string | undefined>(undefined)

  const [convPaths, setConvPaths] = useState<Record<string, string>>({})

  const [adminConvs, setAdminConvs] = useState<Set<string>>(new Set())

  const swipe = useRef<{ x: number; y: number } | null>(null)

  const [showDown, setShowDown] = useState(false)

  const [newBelow, setNewBelow] = useState(0)

  const [newUsername, setNewUsername] = useState('')

  const [usernameBusy, setUsernameBusy] = useState(false)

  const [usernameErr, setUsernameErr] = useState('')


  const { dark, toggle } = useTheme()

  const { tr, dir } = useI18n()

  const { prefs, toggle: togglePref } = useChatPrefs()

  const lp = useLongPress()

  const [rowMenu, setRowMenu] = useState<Conv | null>(null)

  const [editing, setEditing] = useState<Msg | null>(null)

  const [levels, setLevels] = useState<number[]>([])

  const audioCtx = useRef<AudioContext | null>(null)

  const rafId = useRef(0)

  const navigate = useNavigate()

  const bottom = useRef<HTMLDivElement>(null)

  const fileRef = useRef<HTMLInputElement>(null)

  const statusFileRef = useRef<HTMLInputElement>(null)

  const recorder = useRef<MediaRecorder | null>(null)

  const recChunks = useRef<Blob[]>([])

  const recTimer = useRef<number | undefined>(undefined)

  const selfId = useRef<string | null>(null)

  const selectedRef = useRef<string | null>(null)

  selectedRef.current = selectedId

  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && selectedRef.current) setSelectedId(null) }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [])


  const callState = useFluxCall(user?.id ?? null, label(me ?? undefined))

  const vault = useVault(user?.id ?? null)

  const savedRef = useRef<string | null>(null)

  const errAt = useRef(0)

  const loadErr = (m: string) => { if (Date.now() - errAt.current > 15000) { errAt.current = Date.now(); toast.error(m) } }


    useEffect(() => {
    const { data: authSub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        setUser(session.user)
        selfId.current = session.user.id
      } else if (event === 'SIGNED_OUT') {
        void navigate({ to: '/auth', replace: true })
      }
    })

    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user) {
        setUser(data.session.user)
        selfId.current = data.session.user.id
      } else {
        const hasAuthParams = window.location.hash.includes('access_token') || window.location.search.includes('code=')
        if (!hasAuthParams) {
          // give the OAuth callback a moment to store the session before deciding the user is signed out
          window.setTimeout(() => {
            void supabase.auth.getSession().then(({ data: again }) => {
              if (again.session?.user) { setUser(again.session.user); selfId.current = again.session.user.id }
              else void navigate({ to: '/auth', replace: true })
            })
          }, 1500)
        }
      }
    })

    return () => authSub.subscription.unsubscribe()
  }, [navigate])

  return { user, setUser, me, setMe, tab, setTab, filter, setFilter, search, setSearch, convs, setConvs, selectedId, setSelectedId, messages, setMessages, people, setPeople, avatars, setAvatars, friendships, setFriendships, communities, setCommunities, statuses, setStatuses, calls, setCalls, reactions, setReactions, reads, setReads, isRead, input, setInput, busy, setBusy, modal, setModal, formValue, setFormValue, formExtra, setFormExtra, picked, setPicked, replyTo, setReplyTo, actionFor, setActionFor, viewer, setViewer, showEmoji, setShowEmoji, showAttach, setShowAttach, recSec, setRecSec, showAi, setShowAi, viewedIds, setViewedIds, composer, setComposer, vaultOpen, setVaultOpen, pendingHide, setPendingHide, lightbox, setLightbox, stickerFor, setStickerFor, stickerEdit, setStickerEdit, profileFor, setProfileFor, reportFor, setReportFor, infoFor, setInfoFor, reactionsFor, setReactionsFor, mentionQ, setMentionQ, mentionIds, setMentionIds, taRef, openLastRead, convPaths, setConvPaths, adminConvs, setAdminConvs, swipe, showDown, setShowDown, newBelow, setNewBelow, newUsername, setNewUsername, usernameBusy, setUsernameBusy, usernameErr, setUsernameErr, dark, toggle, tr, dir, prefs, togglePref, lp, rowMenu, setRowMenu, editing, setEditing, levels, setLevels, audioCtx, rafId, navigate, bottom, fileRef, statusFileRef, recorder, recChunks, recTimer, selfId, selectedRef, callState, vault, savedRef, errAt, loadErr }
}

export type Part1 = ReturnType<typeof useMessengerPart1>
import { useCallback, useEffect, useRef, useMemo } from 'react'
import { supabase } from '@/integrations/supabase/client'
import { signedUrl } from '@/lib/flux/media'
import { isMentionOf } from './msg-extras'
import { startAccountSync } from '@/lib/flux/accounts'
import { Person, sbx, Conv, label, friendlyBody, Friendship, Status, Community, msgCols, isColErr, MSG_COLS_BASE, Msg, Reaction, markReadSrv } from './messenger-part-1'
import type { Part1 } from './messenger-part-1'

/** Messenger logic, part 2 of 3. */
export function useMessengerPart2(prev: Part1) {
  const { user, savedRef, setViewedIds, setPeople, setMe, setConvPaths, setAdminConvs, setAvatars, setCommunities, selectedRef, setConvs, setFriendships, setStatuses, setCalls, taRef, input, search, vault, setSearch, setVaultOpen, selectedId, setSelectedId, loadErr, setMessages, setReactions, setReads, selfId, openLastRead, convs, setMentionIds, setReplyTo, setShowDown, setNewBelow, messages, me, bottom, friendships, people, avatars, prefs, filter } = prev



  const loadData = useCallback(async () => {
    if (!user) return
    const uid = user.id
    const saved = savedRef.current ? { data: savedRef.current } : await supabase.rpc('start_flux_conversation', { peer: uid })
    if (saved.data) savedRef.current = saved.data as string
    const [mine, convRows, fr, comm, cm, st, cl, sv] = await Promise.all([
      supabase.from('conversation_members').select('conversation_id,favorite,last_read_at').eq('user_id', uid),
      supabase.from('conversations').select('id,title,kind,created_by'),
      supabase.from('friendships').select('*'),
      supabase.from('communities').select('*').eq('status', 'active'),
      supabase.from('community_members').select('community_id,user_id'),
      supabase.from('statuses').select('*').gt('expires_at', new Date().toISOString()).order('created_at'),
      supabase.from('call_logs').select('*').order('created_at', { ascending: false }).limit(50),
      supabase.from('status_views').select('status_id').eq('viewer_id', uid)
    ])
    setViewedIds(prev => { const n = new Set((sv.data ?? []).map(x => x.status_id as string)); prev.forEach(x => n.add(x)); return n })
    const ids = (convRows.data ?? []).map(c => c.id)
    const [allMembers, lastMsgs] = await Promise.all([
      ids.length ? supabase.from('conversation_members').select('conversation_id,user_id').in('conversation_id', ids) : Promise.resolve({ data: [] as { conversation_id: string; user_id: string }[] }),
      supabase.from('messages').select('id,conversation_id,body,sender_id,created_at').order('created_at', { ascending: false }).limit(500)
    ])

    const personIds = new Set<string>([uid])
    allMembers.data?.forEach(m => personIds.add(m.user_id))
    fr.data?.forEach(f => { personIds.add(f.requester_id); personIds.add(f.addressee_id) })
    st.data?.forEach(s => personIds.add(s.user_id))
    cl.data?.forEach(c => { personIds.add(c.caller_id); personIds.add(c.recipient_id) })

    const profs = await supabase.from('profiles').select('id,username,display_name,avatar_url,public_id').in('id', [...personIds])
    const map: Record<string, Person> = {}
    const nk = await sbx.from('contact_names').select('contact_id,name').eq('owner_id', uid)
    const nick: Record<string, string> = {}
    ;((nk.data ?? []) as { contact_id: string; name: string }[]).forEach(x => { nick[x.contact_id] = x.name })
    profs.data?.forEach(p => { map[p.id] = nick[p.id] && p.id !== uid ? { ...p, display_name: nick[p.id]! } : p })
    setPeople(prev => JSON.stringify(prev) === JSON.stringify(map) ? prev : map)
    setMe(prev => (prev && JSON.stringify(prev) === JSON.stringify(map[uid]) ? prev : map[uid] ?? null))

    const av: Record<string, string> = {}
    await Promise.all(Object.values(map).filter(p => p.avatar_url).map(async p => { av[p.id] = await signedUrl('avatars', p.avatar_url) }))
    // group / community photos + the chats where I am an admin (columns come from flux_sql_part3.sql; errors are ignored)
    const gp = await sbx.from('conversations').select('id,avatar_path').not('avatar_path', 'is', null)
    const paths: Record<string, string> = {}
    await Promise.all(((gp.data ?? []) as { id: string; avatar_path: string }[]).map(async g => { paths[g.id] = g.avatar_path; av['c:' + g.id] = await signedUrl('avatars', g.avatar_path) }))
    setConvPaths(prev => JSON.stringify(prev) === JSON.stringify(paths) ? prev : paths)
    const am = await sbx.from('conversation_members').select('conversation_id').eq('user_id', uid).eq('role', 'admin')
    setAdminConvs(new Set(((am.data ?? []) as { conversation_id: string }[]).map(x => x.conversation_id)))
    setAvatars(prev => JSON.stringify(prev) === JSON.stringify(av) ? prev : av)

    const commList = (comm.data ?? []).map(c => ({ ...c, members: (cm.data ?? []).filter(m => m.community_id === c.id).length, joined: (cm.data ?? []).some(m => m.community_id === c.id && m.user_id === uid) }))
    setCommunities(commList)

    const list: Conv[] = (convRows.data ?? []).filter(c => (mine.data ?? []).some(m => m.conversation_id === c.id)).map(c => {
      const members = (allMembers.data ?? []).filter(m => m.conversation_id === c.id).map(m => m.user_id)
      const myRow = mine.data?.find(m => m.conversation_id === c.id)
      const msgs = (lastMsgs.data ?? []).filter(m => m.conversation_id === c.id)
      const last = msgs[0]
      const community = commList.find(x => x.conversation_id === c.id)
      const peerId = members.find(m => m !== uid)
      return {
        id: c.id,
        kind: c.kind,
        title: c.title,
        members,
        self: c.kind === 'direct' && !peerId,
        peer: peerId && c.kind === 'direct' ? map[peerId] : undefined,
        favorite: !!myRow?.favorite,
        lastBody: last ? `${c.kind === 'group' && last.sender_id !== uid ? label(map[last.sender_id]) + ': ' : ''}${friendlyBody(last.body)}` : (c.kind === 'direct' && !peerId ? 'أرسل رسائل لنفسك واحفظها هنا' : 'ابدأ المحادثة'),
        lastAt: last?.created_at ?? '',
        unread: c.id === selectedRef.current ? 0 : msgs.filter(m => m.sender_id !== uid && myRow?.last_read_at && m.created_at > myRow.last_read_at).length,
        mentions: c.id === selectedRef.current ? 0 : msgs.filter(m => m.sender_id !== uid && myRow?.last_read_at && m.created_at > myRow.last_read_at && isMentionOf(m.body ?? '', map[uid]?.username)).length,
        lastRead: myRow?.last_read_at ?? undefined,
        communityId: community?.id,
        channel: community?.kind === 'channel',
        ownerId: community?.owner_id ?? (c as { created_by?: string }).created_by
      }
    }).sort((a, b) => (b.self ? 1 : 0) - (a.self ? 1 : 0) || b.lastAt.localeCompare(a.lastAt))

    if (saved.data && !list.some(c => c.id === saved.data)) {
      list.unshift({ id: saved.data, kind: 'direct', title: null, members: [uid], self: true, favorite: false, lastBody: 'أرسل رسائل لنفسك واحفظها هنا', lastAt: '', unread: 0 })
    }
    setConvs(list)
    setFriendships((fr.data ?? []) as Friendship[])
    setStatuses((st.data ?? []) as Status[])
    try { localStorage.setItem('flux-cache:' + uid, JSON.stringify({ convs: list, people: map, communities: commList, statuses: st.data ?? [] })) } catch { /* storage full or unavailable */ }
    setCalls((cl.data ?? []) as { id: string; caller_id: string; recipient_id: string; status: string; created_at: string }[])
  }, [user])


  useEffect(() => { void loadData() }, [loadData])


  // show the last known data immediately, then refresh in the background
  useEffect(() => {
    if (!user) return
    try {
      const c = JSON.parse(localStorage.getItem('flux-cache:' + user.id) ?? 'null') as { convs?: Conv[]; people?: Record<string, Person>; communities?: Community[]; statuses?: Status[] } | null
      if (!c) return
      if (c.convs) setConvs(prev => prev.length ? prev : c.convs!)
      if (c.people) setPeople(prev => Object.keys(prev).length ? prev : c.people!)
      if (c.communities) setCommunities(prev => prev.length ? prev : c.communities!)
      if (c.statuses) setStatuses(prev => prev.length ? prev : c.statuses!)
    } catch { /* ignore a broken cache */ }
  }, [user?.id])
 // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => startAccountSync(), [])


  // the message box grows with the text (like WhatsApp), up to a limit
  useEffect(() => { const t = taRef.current; if (t) { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 140) + 'px' } }, [input])


  // typing the vault password in the search box opens the hidden chats
  useEffect(() => {
    const q = search.trim()
    if (!vault.hasPassword || vault.unlocked || q.length < 4) return
    const t = window.setTimeout(() => { void vault.unlock(q).then(ok => { if (ok) { setSearch(''); setVaultOpen(true) } }) }, 600)
    return () => window.clearTimeout(t)
   }, [search, vault.hasPassword, vault.unlocked])
 // eslint-disable-line react-hooks/exhaustive-deps

  // Android back button closes the open chat instead of leaving the app
  useEffect(() => {
    const st = window.history.state as { fluxChat?: boolean } | null
    if (selectedId) { if (!st?.fluxChat) window.history.pushState({ ...(st ?? {}), fluxChat: true }, '') }
    else if (st?.fluxChat) window.history.back()
  }, [selectedId])

  useEffect(() => {
    const pop = () => { if (selectedRef.current) setSelectedId(null) }
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [])

  const loadThread = useCallback(async (cid: string) => {
    let r = await supabase.from('messages').select(msgCols.value).eq('conversation_id', cid).order('created_at', { ascending: false }).limit(200)
    if (r.error && isColErr(r.error) && msgCols.value !== MSG_COLS_BASE) { msgCols.value = MSG_COLS_BASE; r = await supabase.from('messages').select(msgCols.value).eq('conversation_id', cid).order('created_at', { ascending: false }).limit(200) }
    if (r.error) { loadErr(`تعذر تحميل الرسائل: ${r.error.message}`); return }
    const list = ((r.data ?? []) as unknown as Msg[]).reverse()
    const ids = list.map(m => m.id)
    const [h, re] = ids.length ? await Promise.all([
      supabase.from('message_hidden').select('message_id').in('message_id', ids),
      supabase.from('message_reactions').select('message_id,user_id,emoji').in('message_id', ids)
    ]) : [{ data: [] as { message_id: string }[] }, { data: [] as Reaction[] }]
    const rm = await supabase.from('conversation_members').select('user_id,last_read_at').eq('conversation_id', cid)
    if (selectedRef.current !== cid) return
    const hidden = new Set((h.data ?? []).map(x => x.message_id))
    const g: Record<string, Reaction[]> = {}
    ;(re.data ?? []).forEach(x => { (g[x.message_id] ??= []).push(x) })
    setMessages(list.filter(m => !hidden.has(m.id)))
    setReactions(g)
    setReads((rm.data ?? []).filter(x => x.user_id !== selfId.current).map(x => x.last_read_at ?? ''))
  }, [])


  useEffect(() => {
    if (!user) return
    let t: number | undefined; let tt: number | undefined
    const later = () => { window.clearTimeout(t); t = window.setTimeout(() => void loadData(), 1200) }
    const thread = () => { window.clearTimeout(tt); tt = window.setTimeout(() => { if (selectedRef.current) void loadThread(selectedRef.current) }, 120) }
    const ch = supabase.channel(`flux-live-${user.id}-${Date.now()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, payload => {
        const m = payload.new as Msg
        if (m.conversation_id === selectedRef.current) {
          setMessages(ms => ms.some(x => x.id === m.id) ? ms : [...ms, m])
          if (m.sender_id !== user.id && document.visibilityState === 'visible') void markReadSrv(m.conversation_id, user.id)
        }
        later()
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages' }, payload => {
        const m = payload.new as Msg
        if (m.conversation_id === selectedRef.current) setMessages(ms => ms.map(x => x.id === m.id ? { ...x, ...m } : x))
        later()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions' }, thread)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, later)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'statuses' }, later)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'status_views' }, later)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'conversation_members' }, later)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversation_members' }, payload => {
        const r = payload.new as { conversation_id: string; user_id: string }
        if (r.conversation_id === selectedRef.current && r.user_id !== user.id) thread()
      }).subscribe()

    const poll = window.setInterval(() => { if (document.visibilityState === 'visible') thread() }, 3000)
    return () => { window.clearTimeout(t); window.clearTimeout(tt); window.clearInterval(poll); void supabase.removeChannel(ch) }
  }, [user, loadData, loadThread])


  useEffect(() => {
    if (!selectedId || !user) return
    openLastRead.current = convs.find(c => c.id === selectedId)?.lastRead; setMentionIds([])
    setMessages([]); setReactions({}); setReplyTo(null); void loadThread(selectedId)
    const cid = selectedId; const uid = user.id
    setConvs(cs => cs.map(c => c.id === cid ? { ...c, unread: 0 } : c))
    if (document.visibilityState === 'visible') void markReadSrv(cid, uid).then(() => loadData())
  }, [selectedId, user, loadThread, loadData])


  // coming back to the app (or the network returning) = refresh the list and the open chat by itself,
  // and mark the open chat read now (never while the app is in the background)
  useEffect(() => {
    if (!user) return
    let last = 0
    const vis = () => {
      if (document.visibilityState !== 'visible') return
      const now = Date.now(); if (now - last < 1500) return; last = now
      void loadData()
      const cid = selectedRef.current
      if (cid) { void loadThread(cid); void markReadSrv(cid, user.id).then(() => loadData()) }
    }
    document.addEventListener('visibilitychange', vis)
    window.addEventListener('online', vis)
    window.addEventListener('pageshow', vis)
    return () => { document.removeEventListener('visibilitychange', vis); window.removeEventListener('online', vis); window.removeEventListener('pageshow', vis) }
  }, [user, loadData, loadThread])

const messagesAreaRef = useRef<HTMLDivElement>(null)

const isNearBottomRef = useRef(true)


const handleScroll = () => {
  const el = messagesAreaRef.current
  if (!el) return
  const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight
  isNearBottomRef.current = distanceToBottom < 150
  setShowDown(distanceToBottom > 400)
  if (distanceToBottom < 150) setNewBelow(0)
}

const prevCount = useRef(0)

useEffect(() => {
  // scroll only when the conversation first loads or when a NEW message arrives.
  // the 4-second refresh replaces the list with the same length and must never move the screen.
  const added = messages.length - prevCount.current
  const first = prevCount.current === 0 && messages.length > 0
  const lastMine = messages[messages.length - 1]?.sender_id === user?.id
  if (first) {
    const lr = openLastRead.current
    const firstUnread = lr ? messages.find(m => m.sender_id !== user?.id && m.created_at > lr) : undefined
    if (lr) setMentionIds(messages.filter(m => m.sender_id !== user?.id && m.created_at > lr && (isMentionOf(m.body ?? '', me?.username) || (!!m.reply_to && messages.find(x => x.id === m.reply_to)?.sender_id === user?.id))).map(m => m.id))
    if (firstUnread && messages.length > 8) window.setTimeout(() => document.getElementById('msg-' + firstUnread.id)?.scrollIntoView({ behavior: 'auto', block: 'start' }), 60)
    else bottom.current?.scrollIntoView({ behavior: 'auto', block: 'end' })
  } else if (added > 0) {
    if (isNearBottomRef.current || lastMine) bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
    else {
      setNewBelow(n => n + added)
      const fresh = messages.slice(-added).filter(m => m.sender_id !== user?.id && (isMentionOf(m.body ?? '', me?.username) || (!!m.reply_to && messages.find(x => x.id === m.reply_to)?.sender_id === user?.id))).map(m => m.id)
      if (fresh.length) setMentionIds(ids => [...ids, ...fresh])
    }
  }
  prevCount.current = messages.length
}, [messages])
 // eslint-disable-line react-hooks/exhaustive-deps
useEffect(() => { prevCount.current = 0; isNearBottomRef.current = true; setShowDown(false); setNewBelow(0) }, [selectedId])

  const scrollDown = () => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); setNewBelow(0) }


const friends = useMemo(() => friendships.filter(f => f.status === 'accepted').map(f => people[f.requester_id === user?.id ? f.addressee_id : f.requester_id]).filter((p): p is Person => !!p), [friendships, people, user])

const incoming = friendships.filter(f => f.status === 'pending' && f.addressee_id === user?.id)

const convName = (c: Conv) => c.self ? 'أنت (رسائلي المحفوظة)' : c.title ?? label(c.peer)

const convAvatar = (c: Conv) => c.self ? (user ? avatars[user.id] : '') : c.peer ? avatars[c.peer.id] : avatars['c:' + c.id]


const selected = convs.find(c => c.id === selectedId)

useEffect(() => { if (selectedId && vault.hidden.includes(selectedId) && !vault.unlocked) setSelectedId(null) }, [selectedId, vault.hidden, vault.unlocked])

const prevSel = useRef<string | null>(null)

useEffect(() => { if (prevSel.current && prevSel.current !== selectedId && vault.hidden.includes(prevSel.current)) vault.lock(); prevSel.current = selectedId }, [selectedId])
 // eslint-disable-line react-hooks/exhaustive-deps
const isChannelReadOnly = !!selected?.channel && selected.ownerId !== user?.id

const filtered = useMemo(() => {
  let list = convs.filter(c => !prefs.hidden.includes(c.id) && !vault.hidden.includes(c.id))
  list = filter === 'archived' ? list.filter(c => prefs.archived.includes(c.id)) : list.filter(c => !prefs.archived.includes(c.id))
  if (filter === 'unread') list = list.filter(c => c.unread > 0)
  else if (filter === 'favorites') list = list.filter(c => c.favorite)
  else if (filter === 'groups') list = list.filter(c => c.kind === 'group')
  if (search.trim()) { const q = search.toLowerCase(); list = list.filter(c => convName(c).toLowerCase().includes(q)) }
  return [...list].sort((a, b) => (prefs.pinned.includes(b.id) ? 1 : 0) - (prefs.pinned.includes(a.id) ? 1 : 0))
}, [convs, filter, search, prefs, vault.hidden])

  return { loadData, loadThread, messagesAreaRef, isNearBottomRef, handleScroll, prevCount, scrollDown, friends, incoming, convName, convAvatar, selected, prevSel, isChannelReadOnly, filtered }
}

export type Part2 = ReturnType<typeof useMessengerPart2>
import { supabase } from '@/integrations/supabase/client'
import { toast } from 'sonner'
import { notifyMessage } from '@/lib/flux/push.functions'
import { stickerBody } from './msg-extras'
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
  const row = { conversation_id: selected.id, sender_id: user.id, body, kind: 'text', reply_to: replyTo?.id ?? null }
  let r = await supabase.from('messages').insert(row).select(msgCols.value).single()
  if (r.error && isColErr(r.error) && msgCols.value !== MSG_COLS_BASE) { msgCols.value = MSG_COLS_BASE; r = await supabase.from('messages').insert(row).select(msgCols.value).single() }
  setReplyTo(null)
  if (r.error) { toast.error(isChannelReadOnly ? 'النشر في القناة لمالكها فقط' : `تعذر الإرسال: ${r.error.message}`); setInput(body); return }
  const saved = r.data as unknown as Msg
  setMessages(ms => ms.some(x => x.id === saved.id) ? ms : [...ms, saved])
  void notifyMessage({ data: { conversation_id: selected.id, body: body.slice(0, 300), kind: 'text' } }).catch(() => undefined)
}


  function jumpMention() {
    const id = mentionIds[0]; if (!id) return
    setMentionIds(ids => ids.slice(1))
    const el = document.getElementById('msg-' + id)
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.style.outline = '2px solid #ff9f1c'; window.setTimeout(() => { el.style.outline = '' }, 1600) }
  }

  async function sendSticker(path: string, author: string | null) {
    setShowEmoji(false)
    const dl = await supabase.storage.from('stickers').download(path)
    if (dl.error || !dl.data) { toast.error('تعذر تحميل الملصق'); return }
    const ext = path.split('.').pop() ?? 'webp'
    await sendFile(new File([dl.data], `sticker.${ext}`, { type: dl.data.type || 'image/webp' }), 'image', stickerBody(author))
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
  setMessages(prev => [...prev, optimisticMsg])
  setReplyTo(null)

  // 2. الرفع في السيرفر في الخلفية مع تمرير convId لسياسة الأمان RLS
  try {
    const up = await uploadMedia(file, user.id, convId)
    if (!up.path) {
      toast.error(`تعذر رفع الملف: ${up.error ?? 'حاول مرة أخرى'}`)
      setMessages(prev => prev.filter(m => m.id !== tempId))
      return
    }
    const row = { conversation_id: convId, sender_id: user.id, body: bodyOverride ?? (file.name.slice(0, 200) || 'ملف'), kind, attachment_path: up.path, reply_to: optimisticMsg.reply_to }
    let r = await supabase.from('messages').insert(row).select(msgCols.value).single()
    if (r.error && isColErr(r.error) && msgCols.value !== MSG_COLS_BASE) { msgCols.value = MSG_COLS_BASE; r = await supabase.from('messages').insert(row).select(msgCols.value).single() }

    if (r.error) {
      toast.error(isChannelReadOnly ? 'النشر في القناة لمالكها فقط' : `تعذر الإرسال: ${r.error.message}`)
      setMessages(prev => prev.filter(m => m.id !== tempId))
    } else {
      // keep the same React key + local preview so the image/video never reloads when the real row arrives
      void notifyMessage({ data: { conversation_id: convId, body: (bodyOverride ?? file.name).slice(0, 300), kind } }).catch(() => undefined)
      const real = { ...(r.data as unknown as Msg), _k: tempId, _local: localUrl }
      setMessages(prev => {
        const withoutDup = prev.filter(m => m.id !== real.id)
        return withoutDup.map(m => m.id === tempId ? real : m)
      })
    }
  } catch {
    toast.error('حدث خطأ أثناء الرفع')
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

async function respondFriendship(f: Friendship, accept: boolean) { const r = accept ? await supabase.from('friendships').update({ status: 'accepted' }).eq('id', f.id) : await supabase.from('friendships').delete().eq('id', f.id); if (r.error) toast.error(r.error.message); else { toast.success(accept ? 'تم قبول الطلب' : 'تم رفض الطلب'); void loadData() } }

async function removeFriendship(f: Friendship) { await supabase.from('friendships').delete().eq('id', f.id); void loadData() }

async function createGroup() { if (!formValue.trim()) return; setBusy(true); const r = await supabase.rpc('flux_create_group', { group_title: formValue, members: picked }); setBusy(false); if (r.error) { toast.error(r.error.message); return } toast.success('تم إنشاء المجموعة'); await loadData(); openConv(r.data) }

async function createCommunity(kind: string) { if (!formValue.trim()) return; setBusy(true); const r = await supabase.rpc('flux_create_community', { community_name: formValue, community_kind: kind, community_description: formExtra }); setBusy(false); if (r.error) { toast.error(r.error.message); return } toast.success(kind === 'channel' ? 'تم إنشاء القناة' : 'تم إنشاء المجتمع'); await loadData(); const c = await supabase.from('communities').select('conversation_id').eq('id', r.data).single(); if (c.data?.conversation_id) openConv(c.data.conversation_id); else setModal('') }


async function joinCommunity(c: Community) {
  if (c.joined && c.conversation_id && convs.some(x => x.id === c.conversation_id)) { setTab('chats'); openConv(c.conversation_id); return }
  // joins (or repairs an old community that has no chat yet) and always returns the chat id
  const r = await supabase.rpc('flux_join_community', { comm: c.id })
  if (r.error) { toast.error(`تعذر فتح ${c.kind === 'channel' ? 'القناة' : 'المجتمع'}: ${r.error.message}`); return }
  if (!c.joined) toast.success(c.kind === 'channel' ? 'تمت متابعة القناة' : 'انضممت إلى المجتمع')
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

async function signOut() { await supabase.auth.signOut(); void navigate({ to: '/auth' }) }

function menuAction(v: string) { if (v === 'favorites') { setFilter('favorites'); setTab('chats') } else if (v === 'signout') void signOut(); else void navigate({ to: '/settings', search: { section: v === 'settings' ? undefined : v } }) }

  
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

function pickAttach(id: string) {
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
  el.accept = a.accept; if (a.capture) el.setAttribute('capture', 'environment'); else el.removeAttribute('capture'); el.click()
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
import { Logo, IconButton, Avatar, AppMenu } from './primitives'
import { Sparkles, Sun, Moon, Settings, Search, UserPlus, Plus, ChevronLeft, Lock, Bookmark, Radio, UsersRound, Pin, Star, CheckCheck, MessageCircle, ShieldCheck, Type, Camera, Phone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PushManager } from './push'
import { InboxRows } from './inbox'
import type { Part1 } from './messenger-part-1'
import type { Part2 } from './messenger-part-2'
import type { Part3 } from './messenger-part-3'
import { tabs, label, Empty } from './messenger-part-1'

/** Part 4 of 6: the side rail and the chat list column. */
export function MessengerSidebar({ m }: { m: Part1 & Part2 & Part3 }) {
  const { tr, setTab, setSelectedId, tab, setShowAi, dark, toggle, menuAction, me, avatars, user, selected, openModal, incoming, convs, search, setSearch, filter, setFilter, prefs, setPendingHide, setVaultOpen, vault, filtered, selectedId, openConv, lp, setRowMenu, convName, convAvatar, timeLabel, myStatuses, setViewer, setComposer, statusFileRef, sortedStatusUsers, statusGroups, viewedIds, people, otherStatusUsers, communities, joinCommunity, calls, startCall } = m
  if (!user) return null
  return <>
<div className="desktop-rail">
      <Logo />
      <div className="rail-tabs">
        {tabs.map(t => <IconButton key={t.id} label={tr('tab_' + t.id)} onClick={() => { setTab(t.id); setSelectedId(null) }} className={tab === t.id ? 'active' : ''}><t.icon /></IconButton>)}
      </div>
      <div className="rail-bottom">
        <IconButton label="مساعد FLUX AI" onClick={() => setShowAi(true)} className="ai-rail-btn"><Sparkles /></IconButton>
        <IconButton label={dark ? tr('day_mode') : tr('night_mode')} onClick={toggle}>{dark ? <Sun /> : <Moon />}</IconButton>
        <IconButton label={tr('settings')} onClick={() => menuAction('settings')}><Settings /></IconButton>
        <Button variant="ghost" className="rail-avatar" aria-label={tr('my_account')} onClick={() => menuAction('account')}><Avatar name={label(me ?? undefined)} small src={avatars[user.id]} /></Button>
      </div>
    </div>

    <aside className={`conversation-sidebar ${selected ? 'has-selection' : ''}`}>
      <header className="sidebar-header">
        <div className="sidebar-brand">
          <Logo />
          <div className="header-actions">
            <IconButton label="مساعد FLUX AI" onClick={() => setShowAi(true)} className="ai-sparkle-btn"><Sparkles /></IconButton>
            <IconButton label="بحث" onClick={() => { setTab('chats'); setTimeout(() => document.getElementById('chat-search')?.focus(), 0) }}><Search /></IconButton>
            <IconButton label={tr('add_friend')} onClick={() => openModal('addfriend')}><UserPlus />{incoming.length > 0 && <b className="badge-dot">{incoming.length}</b>}</IconButton>
            <IconButton label="محادثة جديدة" onClick={() => openModal('newchat')}><Plus /></IconButton>
            <span className="mobile-only"><AppMenu dark={dark} toggle={toggle} onSelect={menuAction} signedIn /></span>
          </div>
        </div>
        <div className="section-heading">
          <h1>{tr('tab_' + tab)}</h1>
          {tab === 'chats' && <span>{convs.length}</span>}
          {tab !== 'chats' && <IconButton label={tab === 'calls' ? 'مكالمة جديدة' : tab === 'status' ? 'إضافة حالة' : 'إنشاء مجتمع'} onClick={() => openModal(tab === 'calls' ? 'newchat' : tab === 'status' ? 'status' : 'community')}><Plus /></IconButton>}
        </div>
        {tab === 'chats' && <>
          <div className="search-field"><Search size={17} /><input id="chat-search" placeholder={tr('search_chats')} aria-label={tr('search_chats')} value={search} onChange={e => setSearch(e.target.value)} /></div>
          <div className="filter-bar">{[{ id: 'all', label: tr('filter_all') }, { id: 'unread', label: tr('filter_unread') }, { id: 'favorites', label: tr('filter_favorites') }, { id: 'groups', label: tr('filter_groups') }, { id: 'archived', label: tr('filter_archived') }].map(f => <Button variant="ghost" key={f.id} className={filter === f.id ? 'selected' : ''} onClick={() => setFilter(f.id)}>{f.label}</Button>)}</div>
        </>}
      </header>

      <div className="sidebar-content">
        {tab === 'chats' && <>
          {incoming.length > 0 && <Button variant="ghost" className="contact-row request-row" onClick={() => openModal('addfriend')}>
            <span className="setting-icon avatar-0"><UserPlus /></span>
            <div className="contact-copy"><span className="contact-name">طلبات الصداقة</span><span className="contact-excerpt">لديك {incoming.length} طلب جديد</span></div>
            <ChevronLeft size={17} />
          </Button>}
          <PushManager userId={user.id} muted={prefs.muted} />
          <InboxRows uid={user.id} />
          <button type="button" className="vault-entry" onClick={() => { setPendingHide(null); setVaultOpen(true) }}>
            <span className="fx-ico"><Lock size={18} /></span>
            <span><b>المحادثات المخفية</b><small>{vault.hasPassword ? `${vault.hidden.length} محادثة · محمية بباسورد` : 'اعمل باسورد لإخفاء محادثاتك'}</small></span>
          </button>
          {filtered.map((c, i) => <Button variant="ghost" key={c.id} className={`contact-row no-select ${selectedId === c.id ? 'selected' : ''}`} onClick={() => openConv(c.id)} {...lp(() => setRowMenu(c))}>
            {c.self ? <span className="flux-avatar avatar-0 saved-avatar"><Bookmark /></span> : <Avatar name={convName(c)} color={i} src={convAvatar(c)} />}
            <div className="contact-copy">
              <span className="contact-name">{convName(c)}{c.kind === 'group' && (c.channel ? <Radio size={13} /> : <UsersRound size={13} />)}</span>
              <span className="contact-excerpt">{c.lastBody}</span>
            </div>
            <div className="contact-meta">
              <time>{c.lastAt ? timeLabel(c.lastAt) : ''}</time>
              {(c.mentions ?? 0) > 0 && <b style={{ background: '#ff9f1c', marginInlineEnd: 4 }}>@</b>}
              {c.unread > 0 ? <b className={prefs.muted.includes(c.id) ? 'muted' : ''}>{c.unread}</b> : prefs.pinned.includes(c.id) ? <Pin size={13} /> : c.favorite ? <Star size={13} /> : <CheckCheck size={14} />}
            </div>
          </Button>)}
          {!filtered.length && <Empty icon={MessageCircle} title="لا توجد دردشات" text="أضف أصدقاءك وابدأ الدردشة الآن." action="إضافة صديق" onAction={() => openModal('addfriend')} />}
          <div className="list-end"><ShieldCheck size={13} /> رسائلك خاصة بأعضاء المحادثة فقط</div>
        </>}

        {tab === 'status' && <>
          <div className="contact-row my-status">
            <Button variant="ghost" className="status-main" onClick={() => myStatuses.length ? setViewer({ list: myStatuses, index: 0 }) : setComposer({ file: null })}>
              <div className={myStatuses.length ? 'status-ring' : 'status-avatar'}><Avatar name={label(me ?? undefined)} src={avatars[user.id]} />{!myStatuses.length && <span>+</span>}</div>
              <span className="contact-copy"><span className="contact-name">حالتي</span><span className="contact-excerpt">{myStatuses.length ? `${myStatuses.length} حالة` : 'اضغط لإضافة حالة'}</span></span>
            </Button>
            <IconButton label="حالة نصية" onClick={() => setComposer({ file: null })}><Type /></IconButton>
            <IconButton label="صورة أو فيديو" onClick={() => statusFileRef.current?.click()}><Camera /></IconButton>
          </div>
          <h2 className="list-label">آخر الحالات</h2>
          {sortedStatusUsers.map(id => { const lst = statusGroups[id]!; const firstUnseen = lst.findIndex(x => !viewedIds.has(x.id)); const allSeen = firstUnseen < 0
            return <Button variant="ghost" className="contact-row" key={id} onClick={() => setViewer({ list: lst, index: allSeen ? 0 : firstUnseen })}>
              <div className={`status-ring ${allSeen ? 'seen' : ''}`}><Avatar name={label(people[id])} src={avatars[id]} /></div>
              <div className="contact-copy"><span className="contact-name">{label(people[id])}</span><p className="contact-excerpt">{timeLabel(lst[lst.length - 1]!.created_at)} · {lst.length} حالة</p></div>
            </Button> })}
          {!otherStatusUsers.length && <p className="fx-empty">مفيش حالات جديدة دلوقتي.</p>}
          <div className="section-row"><h2 className="list-label">{tr('channels')}</h2><IconButton label={tr('create_channel')} onClick={() => openModal('channel')}><Plus /></IconButton></div>
          {communities.filter(c => c.kind === 'channel').map(c => <Button variant="ghost" className="contact-row" key={c.id} onClick={() => void joinCommunity(c)}>
            <span className="flux-avatar avatar-2"><Radio size={18} /></span>
            <div className="contact-copy"><span className="contact-name">{c.name}</span><p className="contact-excerpt">{c.members} {tr('member')} · {c.description || tr('channels')}</p></div>
            <span className="pill">{c.joined ? tr('following') : tr('follow')}</span>
          </Button>)}
        </>}

        {tab === 'communities' && <>
          {communities.filter(c => c.kind !== 'channel').map(c => <Button variant="ghost" className="contact-row" key={c.id} onClick={() => void joinCommunity(c)}>
            <span className="flux-avatar avatar-1"><UsersRound size={18} /></span>
            <div className="contact-copy"><span className="contact-name">{c.name}</span><p className="contact-excerpt">{c.members} {tr('member')} · {c.description || 'FLUX'}</p></div>
            <span className="pill">{c.joined ? tr('joined') : tr('join')}</span>
          </Button>)}
        </>}

        {tab === 'calls' && <>
          {calls.map(c => {
            const peerId = c.caller_id === user.id ? c.recipient_id : c.caller_id
            return <Button variant="ghost" className="contact-row" key={c.id} onClick={() => startCall(peerId, 'audio')}>
              <Avatar name={label(people[peerId])} src={avatars[peerId]} />
              <div className="contact-copy"><span className="contact-name">{label(people[peerId])}</span><p className="contact-excerpt">{timeLabel(c.created_at)} · {c.status === 'completed' || c.status === 'answered' ? 'مكتملة' : 'لم يُرد عليها'}</p></div>
              <Phone size={16} />
            </Button>
          })}
        </>}
      </div>
    </aside>
  </>
}
import { IconButton, Avatar, Logo } from './primitives'
import { ChevronLeft, Phone, Video, MoreVertical, X, CheckCheck, ArrowDown, Radio, Smile, Plus, Send, Mic, Sparkles } from 'lucide-react'
import { Fragment } from 'react'
import { isStickerBody, STORY_TOKEN, StoryRef, MentionText, MentionPicker } from './msg-extras'
import { VoiceBubble, RecorderBar } from './voice'
import { EmojiStickerPanel } from './stickers'
import { AttachPanel } from './overlays'
import { Button } from '@/components/ui/button'
import type { Part1 } from './messenger-part-1'
import type { Part2 } from './messenger-part-2'
import type { Part3 } from './messenger-part-3'
import { dayKey, dayLabel, label, friendlyBody, MediaImage, MediaVideo, FileAttachment, attachments } from './messenger-part-1'

/** Part 5 of 6: the open chat (messages, composer, header). */
export function MessengerChat({ m }: { m: Part1 & Part2 & Part3 }) {
  const { selected, setSelectedId, setProfileFor, openModal, convName, convAvatar, startCall, tr, messagesAreaRef, handleScroll, setShowEmoji, setShowAttach, messages, user, reactions, lp, setActionFor, swipe, setReplyTo, people, avatars, setStickerFor, setLightbox, me, timeLabel, isRead, setReactionsFor, bottom, mentionIds, jumpMention, showDown, scrollDown, newBelow, replyTo, editing, setEditing, setInput, mentionQ, setMentionQ, taRef, showEmoji, sendSticker, showAttach, pickAttach, recSec, levels, stopRecording, isChannelReadOnly, fileRef, sendFile, input, sendText, startRecording, setShowAi } = m
  if (!user) return null
  return <>
<section className={`conversation-main ${selected ? 'is-open' : ''}`}>
      {selected ? <>
        <header className="chat-header">
          <IconButton label="رجوع" className="mobile-back" onClick={() => setSelectedId(null)}><ChevronLeft /></IconButton>
          <div className="chat-partner">
            <button type="button" aria-label="الملف الشخصي" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }} onClick={() => { if (selected.peer) setProfileFor(selected.peer.id); else openModal('chatinfo') }}><Avatar name={convName(selected)} src={convAvatar(selected)} /></button>
            <div>
              <h2>{convName(selected)}</h2>
              <p className="chat-status">{selected.kind === 'direct' ? (selected.peer?.username ? `@${selected.peer.username}` : 'متصل') : `${selected.members.length} عضو`}</p>
            </div>
          </div>
          <div className="chat-actions">
            {selected.peer && <>
              <IconButton label="مكالمة صوتية" onClick={() => startCall(selected.peer?.id, 'audio')}><Phone /></IconButton>
              <IconButton label="مكالمة فيديو" onClick={() => startCall(selected.peer?.id, 'video')}><Video /></IconButton>
            </>}
            <IconButton label="خيارات" onClick={() => openModal('chatinfo')}><MoreVertical /></IconButton>
            <IconButton label={tr('back')} className="desktop-close" onClick={() => setSelectedId(null)}><X /></IconButton>
          </div>
        </header>

        <div className="messages-area" ref={messagesAreaRef} onScroll={handleScroll} onClick={() => { setShowEmoji(false); setShowAttach(false) }}>
          {messages.map((m, mi) => {
            const isMe = m.sender_id === user.id
            const rList = reactions[m.id] ?? []
            const newDay = mi === 0 || dayKey(messages[mi - 1]!.created_at) !== dayKey(m.created_at)
            return <Fragment key={m._k ?? m.id}>
            {newDay && <div className="fx-day">{dayLabel(m.created_at)}</div>}
            
            <div className={`message-bubble no-select ${isMe ? 'outgoing' : 'incoming'} ${m.deleted_at ? 'deleted' : ''} ${m.id.startsWith('temp-') ? 'sending' : ''}`} id={`msg-${m.id}`} style={isStickerBody(m.body) && m.kind === 'image' ? { background: 'transparent', boxShadow: 'none' } : undefined} {...lp(() => setActionFor(m))}
              onTouchStart={e => { const t = e.touches[0]; swipe.current = t ? { x: t.clientX, y: t.clientY } : null }}
              onTouchEnd={e => { const t = e.changedTouches[0]; const o = swipe.current; swipe.current = null; if (!t || !o || m.deleted_at || m.id.startsWith('temp-')) return; const dx = t.clientX - o.x; const dy = Math.abs(t.clientY - o.y); if (Math.abs(dx) > 70 && dy < 35) { setReplyTo(m); try { navigator.vibrate?.(15) } catch { /* unsupported */ } } }}>
              {selected.kind !== 'direct' && !isMe && <button type="button" onClick={() => setProfileFor(m.sender_id)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 0, padding: 0, marginBottom: 4, fontWeight: 700, fontSize: 12, color: 'inherit', opacity: .9, cursor: 'pointer' }}><Avatar name={label(people[m.sender_id])} src={avatars[m.sender_id]} small /><span>{label(people[m.sender_id])}</span></button>}
              {m.reply_to && (() => { const o = messages.find(x => x.id === m.reply_to); return <div style={{ borderInlineStart: '3px solid currentColor', padding: '2px 8px', marginBottom: 4, opacity: .75, fontSize: 12, borderRadius: 4 }}><b>{o ? (o.sender_id === user.id ? 'أنت' : label(people[o.sender_id])) : ''}</b><p style={{ margin: 0 }}>{o ? (o.deleted_at ? 'رسالة محذوفة' : (friendlyBody(o.body) || 'مرفق')) : 'رسالة غير متاحة'}</p></div> })()}
              {m.kind === 'image' && m.attachment_path && (isStickerBody(m.body) ? <div style={{ width: 150 }}><MediaImage path={m.attachment_path} local={m._local} onOpen={() => { if (!m.id.startsWith('temp-')) setStickerFor(m) }} /></div> : <MediaImage path={m.attachment_path} local={m._local} onOpen={setLightbox} />)}
              {m.kind === 'video' && m.attachment_path && <MediaVideo path={m.attachment_path} local={m._local} />}
              {m.kind === 'voice' && m.attachment_path && <VoiceBubble path={m._local ?? m.attachment_path} mine={isMe} />}
              {m.kind === 'file' && m.attachment_path && <FileAttachment path={m.attachment_path} name={m.body} />}
              {m.kind === 'text' && (() => { const sm = STORY_TOKEN.exec(m.body); const body = sm ? m.body.replace(STORY_TOKEN, '') : m.body; return <>{sm && <StoryRef id={sm[1]!} />}<MentionText body={body} me={me?.username} /></> })()}
                        <div className="message-meta">
                <time>{timeLabel(m.created_at)}</time>
                {m.updated_at && !m.deleted_at && <span className="edited-badge" style={{ fontSize: '10px', opacity: 0.7 }}>(مُعدلة)</span>}
                {isMe && (
                  m.id.startsWith('temp-') ? (
                    <span title="جاري الرفع..." style={{ display: 'inline-block', animation: 'spin 1s linear infinite' }}>⏳</span>
                  ) : (
                    <CheckCheck size={13} className={isRead(m) ? 'read' : ''} />
                  )
                )}
              </div>

              {rList.length > 0 && <div className="reactions-pill" style={{ cursor: 'pointer' }} onClick={e => { e.stopPropagation(); setReactionsFor(m.id) }}>
                {rList.map((r, idx) => <span key={idx}>{r.emoji}</span>)}
              </div>}
            </div>
            </Fragment>
          })}
          <div ref={bottom} />
          {mentionIds.length > 0 && <button type="button" className="fx-down show" style={{ bottom: 64 }} aria-label="الإشارات" onClick={jumpMention}><b>{mentionIds.length}</b>@</button>}
          <button type="button" className={`fx-down ${showDown ? 'show' : ''}`} aria-label="لآخر الرسائل" onClick={scrollDown}>{newBelow > 0 && <b>{newBelow}</b>}<ArrowDown size={18} /></button>
        </div>

        {replyTo && <div className="reply-preview">
          <div><span>الرد على:</span><p>{replyTo.body || 'مرفق'}</p></div>
          <IconButton label="إلغاء" onClick={() => setReplyTo(null)}><X size={14} /></IconButton>
        </div>}

        {editing && <div className="reply-preview"><div><span>{tr('editing')}</span><p>{editing.body}</p></div><IconButton label={tr('cancel')} onClick={() => { setEditing(null); setInput('') }}><X size={14} /></IconButton></div>}
        {mentionQ !== null && selected && selected.kind !== 'direct' && <MentionPicker query={mentionQ} members={selected.members.filter(id => id !== user.id)} people={people} avatars={avatars} onPick={h => { setInput(v => v.replace(/(^|\s)@([\w\u0600-\u06FF._-]*)$/, `$1@${h} `)); setMentionQ(null); taRef.current?.focus() }} />}
        {showEmoji && <EmojiStickerPanel userId={user.id} onEmoji={e => setInput(v => v + e)} onSticker={(p, a) => void sendSticker(p, a)} />}
        {showAttach && <AttachPanel items={attachments.map(a => ({ id: a.id, label: tr(a.id), icon: a.icon, color: a.color }))} onPick={pickAttach} />}
        {recSec >= 0 && <RecorderBar seconds={recSec} levels={levels} onCancel={() => stopRecording(false)} onSend={() => stopRecording(true)} cancelLabel={tr('cancel')} sendLabel={tr('send')} />}
        {isChannelReadOnly ? <div className="fx-readonly"><Radio size={16} /> القناة دي للقراءة فقط — صاحب القناة بس هو اللي بينشر</div> : <footer className={`chat-composer ${recSec >= 0 ? 'is-recording' : ''}`}>
          <div className="composer-tools">
            <IconButton label="إيموجي" onClick={() => setShowEmoji(!showEmoji)}><Smile /></IconButton>
            <IconButton label="مرفق" onClick={() => setShowAttach(!showAttach)}><Plus /></IconButton>
            <input type="file" ref={fileRef} hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void sendFile(f) }} />
          </div>
          <textarea
            ref={taRef}
            value={input}
            onChange={e => { const v = e.target.value; setInput(v); const pos = e.target.selectionStart ?? v.length; const mm = /(^|\s)@([\w\u0600-\u06FF._-]*)$/.exec(v.slice(0, pos)); setMentionQ(selected && selected.kind !== 'direct' && mm ? mm[2]! : null) }}
            placeholder={editing ? tr('editing') : tr('type_message')}
            rows={1}
            style={{ maxHeight: 140, overflowY: 'auto' }}
          />
          {input.trim() ? (
            <IconButton label="إرسال" onClick={() => void sendText()} className="send-btn"><Send /></IconButton>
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
  </>
}
import { AiPanel } from './ai-panel'
import { Dock, MessageMenu, ChatRowMenu, AddFriendModal, NewChatModal, CreateModal, ChatInfoModal } from './overlays'
import { StickerActionSheet, StickerMaker } from './stickers'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { rpcLoose } from '@/lib/flux/rpc'
import { ChatManage } from './chat-manage'
import { StatusViewer, StatusComposer } from './story'
import { VaultModal } from './vault'
import { MessageInfoSheet, ReactionsSheet } from './msg-extras'
import { ReportSheet } from './report-sheet'
import { ProfileMenu } from './profile-menu'
import { X } from 'lucide-react'
import { CallOverlay } from './call'
import { AccountGuard } from './account-guard'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Logo } from './primitives'
import { useMessengerPart1, type Part1 } from './messenger-part-1'
import { useMessengerPart2, type Part2 } from './messenger-part-2'
import { useMessengerPart3, type Part3 } from './messenger-part-3'
import { MessengerSidebar } from './messenger-part-4'
import { MessengerChat } from './messenger-part-5'
import { label, tabs, EMOJIS } from './messenger-part-1'

/**
 * FLUX messenger. The big old file is now 6 files of similar size:
 *  messenger-part-1  types, helpers, media bubbles + loading logic (1/3)
 *  messenger-part-2  logic (2/3)
 *  messenger-part-3  logic (3/3)
 *  messenger-part-4  side rail + chat list column
 *  messenger-part-5  the open chat
 *  messenger.tsx     this file: puts the parts together + dialogs and overlays
 */
export function Messenger() {
  const p1 = useMessengerPart1()
  const p2 = useMessengerPart2(p1)
  const p3 = useMessengerPart3({ ...p1, ...p2 })
  return <MessengerView m={{ ...p1, ...p2, ...p3 }} />
}

function MessengerView({ m }: { m: Part1 & Part2 & Part3 }) {
  const { showAi, me, selected, convName, messages, user, people, setShowAi, tr, tab, convs, prefs, vault, setTab, setSelectedId, stickerFor, setStickerFor, setStickerEdit, stickerEdit, actionFor, reactions, adminConvs, setInfoFor, setActionFor, setReportFor, react, setReplyTo, copyMsg, startEdit, deleteForMe, deleteForAll, rowMenu, setRowMenu, openConv, togglePref, toggleFavorite, selectedId, setPendingHide, setVaultOpen, deleteChatForMe, modal, incoming, avatars, respondFriendship, loadData, setModal, friends, startDirectWith, openModal, busy, setFormValue, setFormExtra, setPicked, setBusy, convPaths, addMembers, removeMember, viewer, replyToStory, setViewer, setViewedIds, composer, setComposer, vaultOpen, pendingHide, convAvatar, infoFor, reactionsFor, setReactionsFor, reportFor, profileFor, setProfileFor, setLightbox, startCall, lightbox, statusFileRef, callState, signOut, isGoogleUserWithoutUsername, setSkipName, newUsername, setNewUsername, saveUsername, usernameErr, usernameBusy, dir } = m
  if (!user) return <main className="messenger-page loading-page" dir="rtl"><Logo large /></main>

  return (
  <main className="messenger-page" dir={dir}>
    <MessengerSidebar m={m} />
    <MessengerChat m={m} />
{showAi && <AiPanel name={label(me ?? undefined)} context={selected ? `محادثة: ${convName(selected)}\n` + messages.slice(-20).filter(m => m.kind === 'text').map(m => `${m.sender_id === user.id ? 'أنا' : label(people[m.sender_id])}: ${m.body}`).join('\n') : 'محادثات FLUX'} onClose={() => setShowAi(false)} />}

    {!selected && <Dock items={tabs.map(t => ({ id: t.id, label: tr('tab_' + t.id), icon: t.icon }))} active={tab} badge={{ chats: convs.reduce((n, c) => n + (prefs.muted.includes(c.id) || vault.hidden.includes(c.id) ? 0 : c.unread), 0) }} onChange={id => { setTab(id); setSelectedId(null) }} onAi={() => setShowAi(true)} />}

    {stickerFor?.attachment_path && <StickerActionSheet path={stickerFor.attachment_path} body={stickerFor.body} mine={stickerFor.sender_id === user.id} userId={user.id} onClose={() => setStickerFor(null)} onEdit={(file, author) => { setStickerFor(null); setStickerEdit({ file, author }) }} />}
    {stickerEdit && <StickerMaker userId={user.id} initialFile={stickerEdit.file} initialAuthor={stickerEdit.author} onClose={() => setStickerEdit(null)} onSaved={() => setStickerEdit(null)} />}
    {actionFor && <MessageMenu msg={actionFor} isMe={actionFor.sender_id === user.id} mineEmoji={reactions[actionFor.id]?.find(r => r.user_id === user.id)?.emoji} emojis={EMOJIS} canEdit={actionFor.sender_id === user.id && !actionFor.id.startsWith('temp-')}
      canModerate={!!selected && selected.kind !== 'direct' && (selected.ownerId === user.id || adminConvs.has(selected.id))} onInfo={() => { setInfoFor(actionFor); setActionFor(null) }} onReport={() => { setReportFor({ type: 'message', id: actionFor.id, label: actionFor.body }); setActionFor(null) }} onClose={() => setActionFor(null)} onReact={e => void react(actionFor, e)} onReply={() => { setReplyTo(actionFor); setActionFor(null) }} onCopy={() => void copyMsg(actionFor)} onEdit={() => startEdit(actionFor)} onDeleteMe={() => void deleteForMe(actionFor)} onDeleteAll={() => void deleteForAll(actionFor)} />}

    {rowMenu && <ChatRowMenu conv={rowMenu} name={convName(rowMenu)} selfId={user.id} people={people} pinned={prefs.pinned.includes(rowMenu.id)} muted={prefs.muted.includes(rowMenu.id)} archived={prefs.archived.includes(rowMenu.id)}
      onClose={() => setRowMenu(null)} onOpen={() => { const id = rowMenu.id; setRowMenu(null); void openConv(id) }}
      onPin={() => { togglePref('pinned', rowMenu.id); setRowMenu(null) }} onMute={() => { togglePref('muted', rowMenu.id); setRowMenu(null) }} onArchive={() => { togglePref('archived', rowMenu.id); setRowMenu(null) }}
      onFavorite={() => void toggleFavorite(rowMenu)} onHide={() => { const id = rowMenu.id; setRowMenu(null); if (vault.hasPassword) { void vault.hide(id); toast.success('اتخبّت. لفتحها اكتب الباسورد في خانة البحث', { duration: 8000 }); if (selectedId === id) setSelectedId(null) } else { setPendingHide(id); setVaultOpen(true) } }} onDelete={() => void deleteChatForMe(rowMenu)} />}

    {modal === 'addfriend' && <AddFriendModal incoming={incoming} people={people} avatars={avatars} onAccept={id => { const f = incoming.find(x => x.id === id); if (f) void respondFriendship(f, true) }} onReject={id => { const f = incoming.find(x => x.id === id); if (f) void respondFriendship(f, false) }} onChanged={() => void loadData()} onClose={() => setModal('')} />}
    {modal === 'newchat' && <NewChatModal friends={friends} avatars={avatars} onPick={id => void startDirectWith(id)} onGroup={() => openModal('group')} onClose={() => setModal('')} />}
    {(modal === 'group' || modal === 'community' || modal === 'channel') && <CreateModal mode={modal} friends={friends} avatars={avatars} busy={busy} onClose={() => setModal('')}
      onCreate={(name, desc, pk) => { setFormValue(name); setFormExtra(desc); setPicked(pk); void (async () => {
        setBusy(true)
        if (modal === 'group') { const r = await supabase.rpc('flux_create_group', { group_title: name, members: pk }); setBusy(false); if (r.error) { toast.error(r.error.message); return } toast.success(tr('done')); await loadData(); void openConv(r.data); return }
        const r = await supabase.rpc('flux_create_community', { community_name: name, community_kind: modal, community_description: desc })
        if (r.error) { setBusy(false); toast.error(r.error.message); return }
        if (modal === 'community' && pk.length && r.data) { const cc = await supabase.from('communities').select('conversation_id').eq('id', r.data).single(); if (cc.data?.conversation_id) await rpcLoose('flux_add_group_members', { cid: cc.data.conversation_id, new_members: pk }) }
        setBusy(false); toast.success(tr('done')); await loadData()
        const c = await supabase.from('communities').select('conversation_id').eq('id', r.data).single(); if (c.data?.conversation_id) void openConv(c.data.conversation_id); else setModal('')
      })() }} />}
 {modal === 'chatinfo' && selected && (selected.kind === 'group'
      ? <ChatManage conv={selected} selfId={user.id} people={people} friends={friends} avatars={avatars} photoPath={convPaths[selected.id]} onClose={() => setModal('')} onChanged={() => void loadData()} />
      : <ChatInfoModal conv={selected} name={convName(selected)} selfId={user.id} people={people} friends={friends} avatars={avatars} onClose={() => setModal('')} onFavorite={() => void toggleFavorite(selected)} onAdd={addMembers} onRemove={removeMember} />)}
    {viewer && <StatusViewer list={viewer.list} index={viewer.index} people={people} avatars={avatars} me={user.id} friends={friends} onChanged={() => void loadData()} onReply={replyToStory} onReport={st => setReportFor({ type: 'story', id: st.id, label: st.body })} onClose={() => setViewer(null)} onViewed={id => setViewedIds(v => new Set(v).add(id))} />}
    {composer && <StatusComposer me={user.id} friends={friends} avatars={avatars} initialFile={composer.file} onClose={() => setComposer(null)} onPosted={() => void loadData()} />}
    {vaultOpen && <VaultModal vault={vault} pendingHide={pendingHide} chats={convs.map(c => ({ id: c.id, name: convName(c), lastBody: c.lastBody, avatar: convAvatar(c) }))}
      onWiped={() => void loadData()} onClose={() => { setVaultOpen(false); setPendingHide(null) }} onOpen={id => { setVaultOpen(false); setTab('chats'); setSelectedId(id) }} />}
    {infoFor && selected && <MessageInfoSheet msg={infoFor} convId={selected.id} memberIds={selected.members} communityId={selected.communityId} selfId={user.id} people={people} avatars={avatars} onClose={() => setInfoFor(null)} />}
    {reactionsFor && <ReactionsSheet items={reactions[reactionsFor] ?? []} people={people} avatars={avatars} onClose={() => setReactionsFor(null)} />}
    {reportFor && <ReportSheet type={reportFor.type} id={reportFor.id} label={reportFor.label} onClose={() => setReportFor(null)} />}
    {profileFor && people[profileFor] && <ProfileMenu person={people[profileFor]!} avatar={avatars[profileFor]} isSelf={profileFor === user.id} onClose={() => setProfileFor(null)} onViewPhoto={setLightbox} onCall={k => startCall(profileFor, k)} onMessage={() => void startDirectWith(profileFor)} onRenamed={() => void loadData()} />}
    {lightbox && <div className="fx-lightbox" onClick={() => setLightbox('')}><button type="button" aria-label="إغلاق" onClick={() => setLightbox('')}><X size={22} /></button><img src={lightbox} alt="" /></div>}

    <input type="file" ref={statusFileRef} hidden accept="image/*,video/*" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setComposer({ file: f }) }} />
    <CallOverlay call={callState} />
    <AccountGuard uid={user.id} onSignOut={() => void signOut()} />

    <Dialog open={isGoogleUserWithoutUsername} onOpenChange={o => { if (!o) { setSkipName(true); try { sessionStorage.setItem('flux-skip-username', '1') } catch { /* ignore */ } } }}>
      <DialogContent dir="rtl">
        <DialogTitle>اختر اسم المستخدم</DialogTitle>
        <DialogDescription>اسم فريد من 3 إلى 24 حرفاً إنجليزياً أو أرقاماً أو _ ليجدك أصدقاؤك به.</DialogDescription>
        <input dir="ltr" className="fx-textarea" value={newUsername} maxLength={24} placeholder="username" onChange={e => setNewUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))} onKeyDown={e => { if (e.key === 'Enter') void saveUsername() }} />
        {usernameErr && <p role="alert" className="form-error">{usernameErr}</p>}
        <Button disabled={usernameBusy || newUsername.length < 3} onClick={() => void saveUsername()}>حفظ</Button>
        <Button variant="ghost" onClick={() => { setSkipName(true); try { sessionStorage.setItem('flux-skip-username', '1') } catch { /* ignore */ } }}>لاحقاً</Button>
      </DialogContent>
    </Dialog>
  </main>
  )
}
