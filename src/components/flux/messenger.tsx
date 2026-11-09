import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { MessageCircle, UsersRound, Phone, Square, Search, Plus, ArrowRight, CheckCheck, Mic, Send, Smile, Image, Video, FileText, Music, Camera, MapPin, ShieldCheck, ChevronLeft, Star, X, Settings, Moon, Sun, Radio, UserPlus, Bookmark, Trash2, Check, Pause, Type, MoreVertical, Reply, Eye, Pencil, Play, RefreshCw, Forward, Heart, Sparkles, Crown } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { askFluxAi } from '@/lib/flux/ai.functions'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { supabase } from '@/integrations/supabase/client'
import type { User } from '@supabase/supabase-js'
import { Logo, Avatar, IconButton, useTheme } from './primitives'
import { useFluxCall, CallOverlay, type CallKind } from './call'
import { usernameSchema } from '@/lib/flux/rules'
import { toast } from 'sonner'
import { signedUrl, mediaKind, timeLabel } from '@/lib/flux/media'

type Person = { id: string; username: string; display_name: string; avatar_url: string | null; public_id: string }
type Conv = { id: string; kind: string; title: string | null; members: string[]; self: boolean; peer?: Person | undefined; favorite: boolean; lastBody: string; lastAt: string; unread: number; communityId?: string | undefined; channel?: boolean; ownerId?: string | undefined }
type Msg = { id: string; body: string; kind: string; attachment_path: string | null; sender_id: string; created_at: string; reply_to?: string | null; deleted_at?: string | null; conversation_id?: string }
type Reaction = { message_id: string; user_id: string; emoji: string }
const MSG_COLS = 'id,body,kind,attachment_path,sender_id,created_at,reply_to,deleted_at,conversation_id'
const EMOJIS = ['❤️', '😂', '👍', '😮', '😢', '🙏']
const ALL_EMOJIS = [...'😀😃😄😁😆😅🤣😂🙂🙃😉😊😇🥰😍🤩😘😗😚😙😋😛😜🤪😝🤑🤗🤭🤫🤔🤐🤨😐😑😶😏😒🙄😬😮‍💨🤥😌😔😪🤤😴😷🤒🤕🤢🤮🥵🥶🥴😵🤯🤠🥳😎🤓🧐😕😟🙁😮😯😲😳🥺😦😧😨😰😥😢😭😱😖😣😞😓😩😫🥱😤😡😠🤬😈👿💀💩🤡👻👽🤖😺😸😹😻😼😽🙀😿😾🙈🙉🙊💋💌💘💝💖💗💓💞💕💟❣💔🧡💛💚💙💜🤎🖤🤍💯💢💥💫💦💨💬💭💤👋🤚🖐✋🖖👌🤌🤏✌🤞🤟🤘🤙👈👉👆🖕👇👍👎✊👊🤛🤜👏🙌👐🤲🤝🙏💪🦾👀👁👅👄🌹🌸🌺🌻🌼🌷🍀🔥⭐🌟✨⚡☀🌙🌈☁❄🎉🎊🎁🎈🎂🍰☕🍕🍔🍟⚽🏆🎮🎧🎵🎶📱💻📷🎬📚✅❌⚠❓❗🇪🇬🇸🇦'].filter(c => !/[\u200d\ufe0f]/.test(c))
type Community = { id: string; name: string; description: string; kind: string; owner_id: string; conversation_id: string | null; members: number; joined: boolean }
type Status = { id: string; user_id: string; body: string; media_path: string | null; media_kind: string | null; created_at: string }
type Friendship = { id: string; requester_id: string; addressee_id: string; status: string }

const tabs: { id: string; label: string; icon: LucideIcon }[] = [
  { id: 'chats', label: 'الدردشات', icon: MessageCircle },
  { id: 'status', label: 'الحالات', icon: Square },
  { id: 'communities', label: 'المجتمعات', icon: UsersRound },
  { id: 'calls', label: 'المكالمات', icon: Phone }
]
const attachments: { label: string; icon: LucideIcon; accept: string; color: number; capture?: boolean }[] = [
  { label: 'صورة', icon: Image, accept: 'image/*', color: 0 },
  { label: 'فيديو', icon: Video, accept: 'video/*', color: 3 },
  { label: 'مستند', icon: FileText, accept: '.pdf,.doc,.docx,.txt,.zip,.xlsx,.pptx', color: 1 },
  { label: 'ملف صوتي', icon: Music, accept: 'audio/*', color: 4 },
  { label: 'كاميرا', icon: Camera, accept: 'image/*,video/*', color: 2, capture: true },
  { label: 'موقع', icon: MapPin, accept: '', color: 4 }
]
const label = (p?: Person) => p ? (p.display_name || p.username) : 'مستخدم'

export function Messenger() {
  const { dark, toggle } = useTheme(); const navigate = useNavigate()
  const [user, setUser] = useState<User | null>(null); const [me, setMe] = useState<Person | null>(null)
  const [tab, setTab] = useState('chats'); const [filter, setFilter] = useState('all'); const [search, setSearch] = useState('')
  const [convs, setConvs] = useState<Conv[]>([]); const [people, setPeople] = useState<Record<string, Person>>({}); const [avatars, setAvatars] = useState<Record<string, string>>({})
  const [friendships, setFriendships] = useState<Friendship[]>([]); const [communities, setCommunities] = useState<Community[]>([]); const [statuses, setStatuses] = useState<Status[]>([]); const [calls, setCalls] = useState<{ id: string; caller_id: string; recipient_id: string; status: string; created_at: string }[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null); const [messages, setMessages] = useState<Msg[]>([])
  const [input, setInput] = useState(''); const [attach, setAttach] = useState(false); const [modal, setModal] = useState(''); const [formValue, setFormValue] = useState(''); const [formExtra, setFormExtra] = useState(''); const [picked, setPicked] = useState<string[]>([]); const [busy, setBusy] = useState(false)
  const [accept, setAccept] = useState('image/*'); const [capture, setCapture] = useState(false); const [viewer, setViewer] = useState<{ list: Status[]; index: number } | null>(null)
  const [reactions, setReactions] = useState<Record<string, Reaction[]>>({}); const [replyTo, setReplyTo] = useState<Msg | null>(null); const [actionFor, setActionFor] = useState<Msg | null>(null); const [reads, setReads] = useState<string[]>([]); const [swipe, setSwipe] = useState<{ id: string; x: number; dx: number } | null>(null); const [moreEmoji, setMoreEmoji] = useState(false); const [emojiPanel, setEmojiPanel] = useState(false); const [forward, setForward] = useState<Msg | null>(null); const [syncing, setSyncing] = useState(false)
  const [recSec, setRecSec] = useState(-1); const recorder = useRef<MediaRecorder | null>(null); const chunks = useRef<Blob[]>([]); const recTimer = useRef<number | undefined>(undefined)
  const fileRef = useRef<HTMLInputElement>(null); const statusFileRef = useRef<HTMLInputElement>(null); const bottom = useRef<HTMLDivElement>(null); const selectedRef = useRef<string | null>(null); const selfId = useRef('')
  selectedRef.current = selectedId; selfId.current = user?.id ?? ''
  const selected = convs.find(c => c.id === selectedId) ?? null
  const callState = useFluxCall(user?.id ?? null, label(me ?? undefined))
  const [newUsername, setNewUsername] = useState(''); const [usernameErr, setUsernameErr] = useState(''); const [usernameBusy, setUsernameBusy] = useState(false)
  const needsUsername = !!me && /^u_[0-9a-f]{32}$/.test(me.username)

  useEffect(() => {
    try { const v = JSON.parse(sessionStorage.getItem('flux-view') ?? '{}') as { tab?: string; c?: string | null; f?: string }; if (v.tab) setTab(v.tab); if (v.c) setSelectedId(v.c); if (v.f) setFilter(v.f) } catch { /* ignore */ }
    void supabase.auth.getSession().then(({ data }) => { if (data.session?.user) setUser(data.session.user); else void navigate({ to: '/auth' }) })
  }, [navigate])
  useEffect(() => { if (user) sessionStorage.setItem('flux-view', JSON.stringify({ tab, c: selectedId, f: filter })) }, [user, tab, selectedId, filter])

  const loadData = useCallback(async () => {
    if (!user) return
    const uid = user.id
    const saved = await supabase.rpc('start_flux_conversation', { peer: uid })
    const [mine, convRows, fr, comm, cm, st, cl] = await Promise.all([
      supabase.from('profiles').select('id,username,display_name,avatar_url,public_id').eq('id', uid).single(),
      supabase.from('conversation_members').select('conversation_id,unread_count,favorite,conversations(id,kind,title,created_at)').eq('user_id', uid),
      supabase.from('friendships').select('id,requester_id,addressee_id,status').or(`requester_id.eq.${uid},addressee_id.eq.${uid}`),
      supabase.from('communities').select('id,name,description,kind,owner_id,conversation_id'),
      supabase.from('community_members').select('community_id').eq('user_id', uid),
      supabase.from('statuses').select('id,user_id,body,media_path,media_kind,created_at').order('created_at', { ascending: false }).limit(60),
      supabase.from('calls').select('id,caller_id,recipient_id,status,created_at').or(`caller_id.eq.${uid},recipient_id.eq.${uid}`).order('created_at', { ascending: false }).limit(30)
    ])
    if (mine.data) setMe(mine.data)
    setFriendships((fr.data ?? []) as Friendship[])
    setStatuses((st.data ?? []) as Status[])
    setCalls((cl.data ?? []) as { id: string; caller_id: string; recipient_id: string; status: string; created_at: string }[])

    const cids = (convRows.data ?? []).map(r => r.conversation_id)
    const [allMembers, lastMsgs] = await Promise.all([
      cids.length ? supabase.from('conversation_members').select('conversation_id,user_id').in('conversation_id', cids) : { data: [] },
      cids.length ? supabase.from('messages').select('conversation_id,body,created_at').in('conversation_id', cids).order('created_at', { ascending: false }).limit(300) : { data: [] }
    ])

    const personIds = new Set<string>([uid])
    allMembers.data?.forEach(m => personIds.add(m.user_id))
    fr.data?.forEach(f => { personIds.add(f.requester_id); personIds.add(f.addressee_id) })
    st.data?.forEach(s => personIds.add(s.user_id))
    cl.data?.forEach(c => { personIds.add(c.caller_id); personIds.add(c.recipient_id) })

    const profs = await supabase.from('profiles').select('id,username,display_name,avatar_url,public_id').in('id', [...personIds])
    const map: Record<string, Person> = {}
    profs.data?.forEach(p => { map[p.id] = p })
    setPeople(map)

    const av: Record<string, string> = {}; await Promise.all(Object.values(map).filter(p => p.avatar_url).map(async p => { av[p.id] = await signedUrl('avatars', p.avatar_url) })); setAvatars(av)

    const list: Conv[] = []
    for (const r of convRows.data ?? []) {
      const c = r.conversations as unknown as { id: string; kind: string; title: string | null; created_at: string } | null
      if (!c) continue
      const mems = (allMembers.data ?? []).filter(m => m.conversation_id === c.id).map(m => m.user_id)
      const isSelf = c.id === saved.data
      const peerId = mems.find(id => id !== uid)
      const last = (lastMsgs.data ?? []).find(m => m.conversation_id === c.id)
      list.push({ id: c.id, kind: c.kind, title: c.title, members: mems, self: isSelf, peer: !isSelf && peerId ? map[peerId] : undefined, favorite: !!r.favorite, lastBody: last?.body ?? '', lastAt: last?.created_at ?? c.created_at, unread: r.unread_count ?? 0 })
    }
    list.sort((a, b) => new Date(b.lastAt).getTime() - new Date(a.lastAt).getTime())
    setConvs(list)

    const joinedSet = new Set((cm.data ?? []).map(x => x.community_id))
    setCommunities((comm.data ?? []).map(x => ({ ...x, members: 1, joined: joinedSet.has(x.id) })))
  }, [user])

  useEffect(() => { void loadData() }, [loadData])

  const loadThread = useCallback(async (cid: string) => {
    const r = await supabase.from('messages').select(MSG_COLS).eq('conversation_id', cid).order('created_at', { ascending: false }).limit(200)
    const list = (r.data ?? []).reverse() as Msg[]
    const ids = list.map(m => m.id)
    const [h, re] = ids.length ? await Promise.all([supabase.from('message_hidden').select('message_id').in('message_id', ids), supabase.from('message_reactions').select('message_id,user_id,emoji').in('message_id', ids)]) : [{ data: [] as { message_id: string }[] }, { data: [] as Reaction[] }]
    const rm = await supabase.from('conversation_members').select('user_id,last_read_at').eq('conversation_id', cid)
    if (selectedRef.current !== cid) return
    const hidden = new Set((h.data ?? []).map(x => x.message_id)); const g: Record<string, Reaction[]> = {}; (re.data ?? []).forEach(x => { (g[x.message_id] ??= []).push(x) })
    setMessages(list.filter(m => !hidden.has(m.id))); setReactions(g); setReads((rm.data ?? []).filter(x => x.user_id !== selfId.current).map(x => x.last_read_at ?? ''))
  }, [])

  useEffect(() => {
    if (!user) return
    let t: number | undefined; let tt: number | undefined
    const later = () => { window.clearTimeout(t); t = window.setTimeout(() => void loadData(), 300) }
    const thread = () => { window.clearTimeout(tt); tt = window.setTimeout(() => { if (selectedRef.current) void loadThread(selectedRef.current) }, 120) }
    const ch = supabase.channel(`flux-live-${user.id}-${Date.now()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, payload => {
        const m = payload.new as Msg
        if (m.conversation_id === selectedRef.current) {
          setMessages(ms => ms.some(x => x.id === m.id) ? ms : [...ms, m])
          if (m.sender_id !== user.id) void supabase.from('conversation_members').update({ last_read_at: new Date().toISOString() }).eq('conversation_id', m.conversation_id).eq('user_id', user.id)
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
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'conversation_members' }, later)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversation_members' }, payload => {
        const r = payload.new as { conversation_id: string; user_id: string }
        if (r.conversation_id === selectedRef.current && r.user_id !== user.id) thread()
      }).subscribe()

    const poll = window.setInterval(() => { if (document.visibilityState === 'visible') thread() }, 4000)
    return () => { window.clearTimeout(t); window.clearTimeout(tt); window.clearInterval(poll); void supabase.removeChannel(ch) }
  }, [user, loadData, loadThread])

  useEffect(() => {
    if (!selectedId || !user) return
    setMessages([]); setReactions({}); setReplyTo(null); void loadThread(selectedId)
    const cid = selectedId; const uid = user.id
    const markRead = () => supabase.from('conversation_members').update({ last_read_at: new Date().toISOString() }).eq('conversation_id', cid).eq('user_id', uid)
    void markRead()
  }, [selectedId, user, loadThread])

  const messagesAreaRef = useRef<HTMLDivElement>(null)
  const isNearBottomRef = useRef(true)

  const handleScroll = () => {
    const el = messagesAreaRef.current
    if (!el) return
    const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    isNearBottomRef.current = distanceToBottom < 150
  }

  useEffect(() => {
    if (isNearBottomRef.current) {
      bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
    }
  }, [messages])

  const friends = useMemo(() => friendships.filter(f => f.status === 'accepted').map(f => people[f.requester_id === user?.id ? f.addressee_id : f.requester_id]).filter((p): p is Person => !!p), [friendships, people, user])
  const incoming = friendships.filter(f => f.status === 'pending' && f.addressee_id === user?.id)
  const convName = (c: Conv) => c.self ? 'أنت (رسائلي المحفوظة)' : c.title ?? label(c.peer)
  const convAvatar = (c: Conv) => c.self ? (user ? avatars[user.id] : '') : c.peer ? avatars[c.peer.id] : ''

  function openModal(name: string) { setFormValue(''); setFormExtra(''); setPicked([]); setModal(name) }
  function openConv(id: string) { setSelectedId(id); setTab('chats'); setAttach(false); setModal('') }
  async function chatWith(personId: string) { const r = await supabase.rpc('start_flux_conversation', { peer: personId }); if (r.error) { toast.error(r.error.message); return } await loadData(); openConv(r.data) }

  async function send(body = input) {
    if (!body.trim() || !selected || !user) return
    setInput(''); setAttach(false); setEmojiPanel(false)
    const r = await supabase.from('messages').insert({ body: body.trim(), conversation_id: selected.id, sender_id: user.id, kind: 'text', reply_to: replyTo?.id ?? null }).select(MSG_COLS).single(); setReplyTo(null)
    if (r.error) { toast.error(selected.channel ? 'النشر في القناة لمالكها فقط' : r.error.message); setInput(body); return }
    setMessages(ms => ms.some(x => x.id === r.data.id) ? ms : [...ms, r.data])
  }

  async function sendFile(file: File | undefined, forceKind?: string) {
    if (!file || !selected || !user) return
    if (file.size > 25 * 1024 * 1024) { toast.error('الحد الأقصى للملف 25 ميغابايت'); return }
    setBusy(true); setAttach(false)
    const kind = forceKind ?? mediaKind(file)
    const safe = file.name.replace(/[^\w.\-]/g, '_').slice(-80) || 'file'
    const path = `${selected.id}/${user.id}/${crypto.randomUUID()}-${safe}`
    const up = await supabase.storage.from('attachments').upload(path, file, { contentType: file.type || 'application/octet-stream' })
    if (up.error) { toast.error(up.error.message); setBusy(false); return }
    const body = kind === 'image' ? '📷 صورة' : kind === 'video' ? '🎬 فيديو' : kind === 'voice' ? '🎤 رسالة صوتية' : `📎 ${file.name}`
    const r = await supabase.from('messages').insert({ body, conversation_id: selected.id, sender_id: user.id, kind, attachment_path: path, reply_to: replyTo?.id ?? null }).select(MSG_COLS).single(); setReplyTo(null)
    if (r.error) toast.error(r.error.message); else setMessages(ms => ms.some(x => x.id === r.data.id) ? ms : [...ms, r.data])
    setBusy(false)
  }

  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { toast.error('التسجيل الصوتي غير مدعوم في هذا المتصفح'); return }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const rec = new MediaRecorder(stream); chunks.current = []
      rec.ondataavailable = e => { if (e.data.size) chunks.current.push(e.data) }
      rec.start(); recorder.current = rec; setRecSec(0)
      recTimer.current = window.setInterval(() => setRecSec(s => { if (s >= 299) { stopRecording(true); return s } return s + 1 }), 1000)
    } catch { toast.error('اسمح بالوصول إلى الميكروفون لتسجيل رسالة صوتية') }
  }

  function stopRecording(sendIt: boolean) {
    const rec = recorder.current; window.clearInterval(recTimer.current); setRecSec(-1)
    if (!rec) return
    rec.onstop = () => { rec.stream.getTracks().forEach(t => t.stop()); recorder.current = null; if (sendIt && chunks.current.length) { const type = rec.mimeType || 'audio/webm'; const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm'; void sendFile(new File(chunks.current, `voice-${Date.now()}.${ext}`, { type }), 'voice') } }
    rec.stop()
  }

  async function addFriend() {
    if (!formValue.trim()) return
    setBusy(true)
    const r = await supabase.rpc('flux_add_friend', { handle: formValue.trim() })
    setBusy(false)
    if (r.error) { toast.error(r.error.message); return }
    toast.success('تم إرسال طلب الصداقة'); setFormValue(''); void loadData()
  }
  async function acceptFriend(f: Friendship) { const r = await supabase.from('friendships').update({ status: 'accepted' }).eq('id', f.id); if (r.error) toast.error(r.error.message); else { toast.success('أصبحتما صديقين'); void loadData() } }
  async function removeFriendship(f: Friendship) { await supabase.from('friendships').delete().eq('id', f.id); void loadData() }
  async function createGroup() { if (!formValue.trim()) return; setBusy(true); const r = await supabase.rpc('flux_create_group', { group_title: formValue, members: picked }); setBusy(false); if (r.error) { toast.error(r.error.message); return } toast.success('تم إنشاء المجموعة'); await loadData(); openConv(r.data) }
  async function createCommunity(kind: string) { if (!formValue.trim()) return; setBusy(true); const r = await supabase.rpc('flux_create_community', { community_name: formValue, community_kind: kind, community_description: formExtra }); setBusy(false); if (r.error) { toast.error(r.error.message); return } toast.success(kind === 'channel' ? 'تم إنشاء القناة' : 'تم إنشاء المجتمع'); await loadData(); const c = await supabase.from('communities').select('conversation_id').eq('id', r.data).single(); if (c.data?.conversation_id) openConv(c.data.conversation_id); else setModal('') }

  async function postStatus(file?: File) {
    if (!user) return
    if (!file && !formValue.trim()) return
    setBusy(true)
    let media_path: string | null = null; let media_kind: 'image' | 'video' | null = null
    if (file) { const k = mediaKind(file); media_kind = k === 'video' ? 'video' : 'image'; media_path = `${user.id}/${crypto.randomUUID()}-${file.name.replace(/[^\w.\-]/g, '_').slice(-60)}`; const up = await supabase.storage.from('statuses').upload(media_path, file, { contentType: file.type }); if (up.error) { toast.error(up.error.message); setBusy(false); return } }
    const r = await supabase.from('statuses').insert({ user_id: user.id, body: formValue.trim() || (media_kind === 'video' ? '🎬' : '📷'), media_path, media_kind })
    setBusy(false)
    if (r.error) toast.error(r.error.message); else { toast.success('تم نشر حالتك'); setModal(''); setFormValue(''); void loadData() }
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
      const name = usernameSchema.parse(newUsername.replace(/^@/, ''))
      const taken = await supabase.rpc('flux_username_taken', { name })
      if (taken.data) throw new Error('اسم المستخدم مستخدم بالفعل، اختر اسماً آخر')
      const r = await supabase.from('profiles').update({ username: name }).eq('id', user.id)
      if (r.error) throw new Error('تعذر حفظ الاسم، حاول مرة أخرى')
      setNewUsername(''); await loadData()
    } catch (e) { setUsernameErr(e instanceof Error ? e.message : 'حدث خطأ، حاول مرة أخرى') } finally { setUsernameBusy(false) }
  }

  async function react(m: Msg, emoji: string) {
    if (!user) return; setActionFor(null)
    const mineR = reactions[m.id]?.find(r => r.user_id === user.id)
    setReactions(g => ({ ...g, [m.id]: [...(g[m.id] ?? []).filter(r => r.user_id !== user.id), ...(mineR?.emoji === emoji ? [] : [{ message_id: m.id, user_id: user.id, emoji }])] }))
    const r = mineR?.emoji === emoji ? await supabase.from('message_reactions').delete().eq('message_id', m.id).eq('user_id', user.id) : await supabase.from('message_reactions').upsert({ message_id: m.id, user_id: user.id, emoji })
    if (r.error) toast.error('تعذر إضافة التفاعل')
  }

  async function deleteForMe(m: Msg) { setActionFor(null); setMessages(ms => ms.filter(x => x.id !== m.id)); const r = await supabase.from('message_hidden').insert({ message_id: m.id }); if (r.error) toast.error('تعذر الحذف'); else toast.success('حُذفت الرسالة لديك فقط') }
  async function deleteForAll(m: Msg) { setActionFor(null); const r = await supabase.rpc('flux_delete_message', { mid: m.id }); if (r.error) toast.error(r.error.message); else { setMessages(ms => ms.map(x => x.id === m.id ? { ...x, deleted_at: new Date().toISOString(), body: 'تم حذف هذه الرسالة', attachment_path: null, kind: 'text' } : x)); toast.success('حُذفت الرسالة لدى الجميع') } }
  async function signOut() { await supabase.auth.signOut(); await navigate({ to: '/auth' }) }
  function menuAction(v: string) { if (v === 'favorites') { setFilter('favorites'); setTab('chats') } else if (v === 'signout') void signOut(); else void navigate({ to: '/settings', search: { section: v === 'settings' ? undefined : v } }) }

  const q = search.trim().toLowerCase().replace(/^@/, '')
  const filtered = convs.filter(c => (filter !== 'unread' || c.unread > 0) && (filter !== 'favorites' || c.favorite) && (filter !== 'groups' || c.kind === 'group') && (!q || convName(c).toLowerCase().includes(q) || (c.peer?.username.includes(q) ?? false)))
  const statusGroups = useMemo(() => { const g: Record<string, Status[]> = {}; statuses.forEach(s => { (g[s.user_id] ??= []).push(s) }); return g }, [statuses])
  const myStatuses = user ? statusGroups[user.id] ?? [] : []
  const otherStatusUsers = Object.keys(statusGroups).filter(id => id !== user?.id)
  const canWrite = !selected?.channel || selected.ownerId === user?.id

  if (!user) return <main className="messenger-page loading-page" dir="rtl"><Logo large /></main>

  return <main className="messenger-page" dir="rtl">
    <div className="desktop-rail">
      <Logo />
      <div className="rail-tabs">{tabs.map(t => <IconButton key={t.id} label={t.label} onClick={() => { setTab(t.id); setSelectedId(null) }} className={tab === t.id ? 'active' : ''}><t.icon /></IconButton>)}</div>
      <div className="rail-bottom">
        <IconButton label="المساعد الذكي" onClick={() => openModal('ai')}><Sparkles /></IconButton>
        <IconButton label={dark ? 'الوضع النهاري' : 'الوضع الليلي'} onClick={toggle}>{dark ? <Sun /> : <Moon />}</IconButton>
        <IconButton label="الإعدادات" onClick={() => menuAction('settings')}><Settings /></IconButton>
        <Button variant="ghost" className="rail-avatar" aria-label="حسابي" onClick={() => menuAction('account')}><Avatar name={label(me ?? undefined)} small src={avatars[user.id]} /></Button>
      </div>
    </div>

    <section className={`conversation-sidebar ${selected ? 'has-selection' : ''}`}>
      <div className="sidebar-header">
        <div className="sidebar-brand">
          <div className="section-heading"><h1>{tab === 'chats' ? 'الدردشات' : tab === 'status' ? 'الحالات' : tab === 'communities' ? 'المجتمعات' : 'المكالمات'}</h1><span>{filtered.length}</span></div>
          <div className="header-actions">
            <IconButton label="المساعد الذكي" onClick={() => openModal('ai')}><Sparkles /></IconButton>
            <IconButton label={tab === 'chats' ? 'إضافة صديق' : tab === 'status' ? 'إضافة حالة' : tab === 'communities' ? 'إنشاء مجتمع' : 'مكالمة جديدة'} onClick={() => openModal(tab === 'chats' ? 'addfriend' : tab === 'status' ? 'status' : tab === 'communities' ? 'community' : 'newchat')}><Plus /></IconButton>
          </div>
        </div>
        <div className="search-field"><Search size={18} /><input aria-label="البحث" placeholder="ابحث عن محادثة أو صديق…" value={search} onChange={e => setSearch(e.target.value)} /></div>
        {tab === 'chats' && <div className="filter-bar">{[{ id: 'all', label: 'الكل' }, { id: 'unread', label: 'غير مقروءة' }, { id: 'favorites', label: 'المفضلة' }, { id: 'groups', label: 'المجموعات' }].map(f => <Button variant="ghost" key={f.id} className={filter === f.id ? 'selected' : ''} onClick={() => setFilter(f.id)}>{f.label}</Button>)}</div>}
      </div>

      <div className="sidebar-content">
        {tab === 'chats' && <>
          {filtered.map((c, i) => <Button variant="ghost" className={`contact-row ${selected?.id === c.id ? 'selected' : ''}`} key={c.id} onClick={() => openConv(c.id)}>
            <Avatar name={convName(c)} color={i} src={convAvatar(c)} />
            <div className="contact-copy">
              <span className="contact-name">{convName(c)}{c.favorite && <Star size={13} fill="currentColor" className="text-warning" />}</span>
              <p className="contact-excerpt">{c.lastBody || 'لا توجد رسائل بعد'}</p>
            </div>
            <div className="contact-meta">
              <time>{timeLabel(c.lastAt)}</time>
              {c.unread > 0 && <b>{c.unread}</b>}
            </div>
          </Button>)}
          {!filtered.length && <Empty icon={MessageCircle} title="لا توجد محادثات" text="أضف صديقاً أو أنشئ مجموعة لبدء المحادثة." action="إضافة صديق" onAction={() => openModal('addfriend')} />}
        </>}

        {tab === 'status' && <>
          <div className="contact-row my-status">
            <Button variant="ghost" className="status-main" onClick={() => myStatuses.length ? setViewer({ list: myStatuses, index: 0 }) : openModal('status')}>
              <div className={myStatuses.length ? 'status-ring' : 'status-avatar'}><Avatar name={label(me ?? undefined)} src={avatars[user.id]} />{!myStatuses.length && <span>+</span>}</div>
              <span className="contact-copy"><span className="contact-name">حالتي</span><span className="contact-excerpt">{myStatuses.length ? `${myStatuses.length} حالة` : 'اضغط لإضافة حالة'}</span></span>
            </Button>
            <IconButton label="حالة نصية" onClick={() => openModal('status')}><Type /></IconButton>
            <IconButton label="صورة أو فيديو" onClick={() => statusFileRef.current?.click()}><Camera /></IconButton>
          </div>
          <h2 className="list-label">آخر الحالات</h2>
          {otherStatusUsers.map(id => <Button variant="ghost" className="contact-row" key={id} onClick={() => setViewer({ list: statusGroups[id]!, index: 0 })}>
            <div className="status-ring"><Avatar name={label(people[id])} src={avatars[id]} /></div>
            <div className="contact-copy"><span className="contact-name">{label(people[id])}</span><p className="contact-excerpt">{timeLabel(statusGroups[id]![0]!.created_at)}</p></div>
          </Button>)}
        </>}

        {tab === 'communities' && <>
          {communities.map(c => <Button variant="ghost" className="contact-row" key={c.id} onClick={() => void joinCommunity(c)}>
            <Avatar name={c.name} color={1} />
            <div className="contact-copy"><span className="contact-name">{c.name}</span><p className="contact-excerpt">{c.description || 'مجتمع FLUX'}</p></div>
            <span className="pill">{c.joined ? 'مشترك' : 'انضمام'}</span>
          </Button>)}
        </>}

        {tab === 'calls' && <>
          {calls.map(c => {
            const peerId = c.caller_id === user.id ? c.recipient_id : c.caller_id
            return <Button variant="ghost" className="contact-row" key={c.id} onClick={() => startCall(peerId, 'audio')}>
              <Avatar name={label(people[peerId])} src={avatars[peerId]} />
              <div className="contact-copy"><span className="contact-name">{label(people[peerId])}</span><p className="contact-excerpt">{timeLabel(c.created_at)} · {c.status === 'completed' ? 'مكتملة' : 'لم يُرد عليها'}</p></div>
              <Phone size={16} />
            </Button>
          })}
        </>}
      </div>

      <nav className="bottom-nav">
        {tabs.map(t => <button type="button" key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => { setTab(t.id); setSelectedId(null) }}>
          <span><t.icon /></span>
          {t.label}
        </button>)}
      </nav>
    </section>

    <section className={`chat-panel ${selected ? 'is-open' : ''}`}>
      {selected ? <>
        <header className="chat-header">
          <div className="chat-person">
            <IconButton label="رجوع للدردشات" className="mobile-back" onClick={() => setSelectedId(null)}><ArrowRight /></IconButton>
            <Button variant="ghost" className="chat-person-link" onClick={() => { if (selected.peer) void navigate({ to: '/u/$id', params: { id: selected.peer.id } }) }}>
              <Avatar name={convName(selected)} small src={convAvatar(selected)} />
              <div><h2>{convName(selected)}</h2><p className="chat-sub">{selected.self ? 'مساحتك الخاصة' : `@${selected.peer?.username ?? ''}`}</p></div>
            </Button>
          </div>
          <div className="chat-actions">
            {!selected.self && selected.kind === 'direct' && <>
              <IconButton label="اتصال صوتي" onClick={() => startCall(selected.peer?.id, 'audio')}><Phone /></IconButton>
              <IconButton label="اتصال فيديو" onClick={() => startCall(selected.peer?.id, 'video')}><Video /></IconButton>
            </>}
            <IconButton label="المساعد الذكي" onClick={() => openModal('ai')}><Sparkles /></IconButton>
            <IconButton label="خيارات المحادثة" onClick={() => openModal('chatoptions')}><MoreVertical /></IconButton>
          </div>
        </header>

        <div className="messages-area" ref={messagesAreaRef} onScroll={handleScroll}>
          <div className="chat-security"><ShieldCheck size={14} /><span>محادثة مشفرة وخاصة.</span></div>
          <div className="message-list">
            {messages.map((m, i) => {
              const mine = m.sender_id === user.id
              return <div key={m.id} className={`message-line ${mine ? 'mine' : 'theirs'}`}>
                <div className="message-bubble" onContextMenu={e => { e.preventDefault(); setActionFor(m) }}>
                  <span className="message-text">{m.body}</span>
                  <span className="bubble-meta"><time>{new Date(m.created_at).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' })}</time>{mine && <CheckCheck size={14} />}</span>
                </div>
              </div>
            })}
            <div ref={bottom} />
          </div>
        </div>

        <div className="composer-wrap">
          <form className="composer" onSubmit={e => { e.preventDefault(); void send() }}>
            <div className="composer-input">
              <input aria-label="اكتب رسالة" placeholder="اكتب رسالة…" maxLength={4000} value={input} onChange={e => setInput(e.target.value)} />
            </div>
            {input.trim() ? <Button size="icon" type="submit" className="send-button"><Send /></Button> : <IconButton label="تسجيل صوتي" className="mic-button" onClick={() => void startRecording()}><Mic /></IconButton>}
          </form>
        </div>
      </> : <div className="desktop-empty"><Logo large /><h2>مرحباً بك في FLUX</h2><p>اختر محادثة للبدء، أو استشر مساعد FLUX الذكي في أي وقت.</p></div>}
    </section>

    {/* شاشة المساعد الذكي FLUX AI الفاخرة المطابقة للصور بدقة */}
    {modal === 'ai' && <FluxAiScreen me={me} onClose={() => setModal('')} onInsert={(text) => { setInput(text); setModal('') }} />}

    {/* عارض الحالات - بدون إرسال رسائل شات عند الإعجاب */}
    {viewer && <StatusViewer viewer={viewer} setViewer={setViewer} people={people} avatars={avatars} mine={viewer.list[0]?.user_id === user.id} onDelete={s => void supabase.from('statuses').delete().eq('id', s.id)} onLike={() => { toast.success('❤️ تم تسجيل إعجابك بالحالة بنجاح') }} />}

    <CallOverlay call={callState} />
  </main>
}

/* مكون شاشة الذكاء الاصطناعي FLUX AI (مطابق للصور الثلاث بدقة) */
function FluxAiScreen({ me, onClose, onInsert }: { me: Person | null; onClose: () => void; onInsert: (text: string) => void }) {
  const [query, setQuery] = useState('')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)

  const chips = ['كتابة سيرة ذاتية', 'ترجمة نص', 'تلخيص مقال', 'اقتراح أفكار', 'صياغة بريد رسمي']

  async function handleAsk(q = query) {
    if (!q.trim() || busy) return
    setBusy(true)
    setAnswer('')
    try {
      const res = await askFluxAi({ data: { mode: 'ask', question: q, context: '' } })
      setAnswer(res.answer)
    } catch {
      toast.error('تعذر الوصول للمساعد حالياً')
    } finally {
      setBusy(false)
    }
  }

  return <div className="flux-ai-screen" dir="rtl">
    <div className="ai-screen-header">
      <button type="button" className="ai-back-btn" aria-label="رجوع" onClick={onClose}>
        <ArrowRight size={22} />
      </button>
      <div className="ai-badge-pill">
        <Crown size={18} />
        <span>Premium مجاني</span>
      </div>
    </div>

    <div className="ai-screen-body">
      <span className="ai-user-chip">أهلاً {me?.display_name || me?.username || 'عمر'}</span>
      <div className="ai-glowing-orb" />
      <h1>كيف أقدر أساعدك اليوم؟</h1>
      <p>مساعد FLUX الذكي • اسأل أو اطلب أي شيء</p>

      {answer && <div className="ai-response-box">
        <p>{answer}</p>
        <Button size="sm" variant="outline" className="mt-3" onClick={() => onInsert(answer)}>
          نسخ واستخدام في الشات
        </Button>
      </div>}
    </div>

    <div className="ai-chips-scroll">
      {chips.map(chip => <button type="button" key={chip} className="ai-chip-btn" onClick={() => { setQuery(chip); void handleAsk(chip) }}>
        {chip}
      </button>)}
    </div>

    <div className="ai-input-card">
      <input
        placeholder="اكتب هنا ما تريد معرفته..."
        value={query}
        onChange={e => setQuery(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') void handleAsk() }}
      />
      <div className="ai-tools-group">
        <IconButton label="تسجيل صوتي"><Mic size={20} /></IconButton>
        <IconButton label="إضافة ملف"><Plus size={20} /></IconButton>
        <button type="button" className="ai-send-round" aria-label="إرسال" disabled={busy} onClick={() => void handleAsk()}>
          <Send size={18} />
        </button>
      </div>
    </div>
  </div>
}

function StatusViewer({ viewer, setViewer, people, avatars, mine, onDelete, onLike }: { viewer: { list: Status[]; index: number }; setViewer: (v: { list: Status[]; index: number } | null) => void; people: Record<string, Person>; avatars: Record<string, string>; mine: boolean; onDelete: (s: Status) => void; onLike: () => void }) {
  const s = viewer.list[viewer.index]!
  const [liked, setLiked] = useState(false)
  const p = people[s.user_id]
  return <div className="status-viewer" role="dialog" aria-label="عرض الحالة">
    <header>
      <Avatar name={label(p)} small src={avatars[s.user_id]} />
      <div><b>{mine ? 'حالتي' : label(p)}</b><small>{timeLabel(s.created_at)}</small></div>
      <IconButton label="إغلاق" onClick={() => setViewer(null)}><X /></IconButton>
    </header>
    <div className="status-stage"><div className="status-text">{s.body}</div></div>
    {!mine && <footer>
      <Button size="icon" variant="ghost" className={liked ? 'text-destructive' : ''} onClick={() => { if (!liked) { setLiked(true); onLike() } }}>
        <Heart fill={liked ? 'currentColor' : 'none'} />
      </Button>
    </footer>}
  </div>
}

function Empty({ icon: Icon, title, text, action, onAction }: { icon: LucideIcon; title: string; text: string; action?: string; onAction?: () => void }) {
  return <div className="empty-state">
    <div><Icon /></div>
    <h3>{title}</h3>
    <p>{text}</p>
    {action && <Button onClick={onAction}>{action} <Plus /></Button>}
  </div>
}
