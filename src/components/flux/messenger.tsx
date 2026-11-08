import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { MessageCircle, UsersRound, Phone, Square, Search, Plus, ArrowRight, ArrowUpLeft, ArrowDownRight, CheckCheck, Mic, Send, Smile, Image, Video, FileText, Music, Camera, MapPin, ShieldCheck, LockKeyhole, ChevronLeft, Star, X, Settings, Moon, Sun, Radio, UserPlus, Bookmark, Trash2, Check, Pause, Type, MoreVertical, Reply, Eye, Pencil, Play, RefreshCw, Forward, Heart, Sparkles } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { askFluxAi } from '@/lib/flux/ai.functions'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { supabase } from '@/integrations/supabase/client'
import type { User } from '@supabase/supabase-js'
import { Logo, Avatar, IconButton, AppMenu, useTheme } from './primitives'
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
const ALL_EMOJIS = [...'😀😃😄😁😆😅🤣😂🙂🙃😉😊😇🥰😍🤩😘😗😚😙😋😛😜🤪😝🤑🤗🤭🤫🤔🤐🤨😐😑😶😏😒🙄😬😮‍💨🤥😌😔😪🤤😴😷🤒🤕🤢🤮🥵🥶🥴😵🤯🤠🥳😎🤓🧐😕😟🙁😮😯😲😳🥺😦😧😨😰😥😢😭😱😖😣😞😓😩😫🥱😤😡😠🤬😈👿💀💩🤡👻👽🤖😺😸😹😻😼😽🙀😿😾🙈🙉🙊💋💌💘💝💖💗💓💞💕💟❣💔🧡💛💚💙💜🤎🖤🤍💯💢💥💫💦💨💬💭💤👋🤚🖐✋🖖👌🤌🤏✌🤞🤟🤘🤙👈👉👆🖕👇👍👎✊👊🤛🤜👏🙌👐🤲🤝🙏💪🦾👀👁👅👄🌹🌸🌺🌻🌼🌷🍀🔥⭐🌟✨⚡☀🌙🌈☁❄🎉🎊🎁🎈🎂🍰☕🍕🍔🍟⚽🏆🎮🎧🎵🎶📱💻📷🎬📚✅❌⚠❓❗🇪🇬🇸🇦']
  .filter(c => !/[\u200d\ufe0f]/.test(c))
type Community = { id: string; name: string; description: string; kind: string; owner_id: string; conversation_id: string | null; members: number; joined: boolean }
type Status = { id: string; user_id: string; body: string; media_path: string | null; media_kind: string | null; created_at: string }
type Friendship = { id: string; requester_id: string; addressee_id: string; status: string }

const tabs: { id: string; label: string; icon: LucideIcon }[] = [{ id: 'chats', label: 'الدردشات', icon: MessageCircle }, { id: 'status', label: 'الحالات', icon: Square }, { id: 'communities', label: 'المجتمعات', icon: UsersRound }, { id: 'calls', label: 'المكالمات', icon: Phone }]
const attachments: { label: string; icon: LucideIcon; accept: string; color: number; capture?: boolean }[] = [{ label: 'صورة', icon: Image, accept: 'image/*', color: 0 }, { label: 'فيديو', icon: Video, accept: 'video/*', color: 3 }, { label: 'مستند', icon: FileText, accept: '.pdf,.doc,.docx,.txt,.zip,.xlsx,.pptx', color: 1 }, { label: 'ملف صوتي', icon: Music, accept: 'audio/*', color: 4 }, { label: 'كاميرا', icon: Camera, accept: 'image/*,video/*', color: 2, capture: true }, { label: 'موقع', icon: MapPin, accept: '', color: 4 }]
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
      supabase.from('conversation_members').select('conversation_id,favorite,last_read_at').eq('user_id', uid),
      supabase.from('conversations').select('id,title,kind'),
      supabase.from('friendships').select('*'),
      supabase.from('communities').select('*').eq('status', 'active'),
      supabase.from('community_members').select('community_id,user_id'),
      supabase.from('statuses').select('*').gt('expires_at', new Date().toISOString()).order('created_at'),
      supabase.from('call_logs').select('*').order('created_at', { ascending: false }).limit(50),
    ])
    const ids = (convRows.data ?? []).map(c => c.id)
    const [allMembers, lastMsgs] = await Promise.all([
      ids.length ? supabase.from('conversation_members').select('conversation_id,user_id').in('conversation_id', ids) : Promise.resolve({ data: [] as { conversation_id: string; user_id: string }[] }),
      supabase.from('messages').select('id,conversation_id,body,sender_id,created_at').order('created_at', { ascending: false }).limit(500),
    ])
    const personIds = new Set<string>([uid]); (allMembers.data ?? []).forEach(m => personIds.add(m.user_id)); (fr.data ?? []).forEach(f => { personIds.add(f.requester_id); personIds.add(f.addressee_id) }); (st.data ?? []).forEach(s => personIds.add(s.user_id)); (cl.data ?? []).forEach(c => { personIds.add(c.caller_id); personIds.add(c.recipient_id) })
    const profs = await supabase.from('profiles').select('id,username,display_name,avatar_url,public_id').in('id', [...personIds])
    const map: Record<string, Person> = {}; (profs.data ?? []).forEach(p => { map[p.id] = p })
    setPeople(map); setMe(map[uid] ?? null)
    const av: Record<string, string> = {}; await Promise.all(Object.values(map).filter(p => p.avatar_url).map(async p => { av[p.id] = await signedUrl('avatars', p.avatar_url) })); setAvatars(av)
    const commList = (comm.data ?? []).map(c => ({ ...c, members: (cm.data ?? []).filter(m => m.community_id === c.id).length, joined: (cm.data ?? []).some(m => m.community_id === c.id && m.user_id === uid) }))
    setCommunities(commList)
    const list: Conv[] = (convRows.data ?? []).filter(c => (mine.data ?? []).some(m => m.conversation_id === c.id)).map(c => {
      const members = (allMembers.data ?? []).filter(m => m.conversation_id === c.id).map(m => m.user_id)
      const myRow = mine.data?.find(m => m.conversation_id === c.id)
      const msgs = (lastMsgs.data ?? []).filter(m => m.conversation_id === c.id)
      const last = msgs[0]
      const community = commList.find(x => x.conversation_id === c.id)
      const peerId = members.find(m => m !== uid)
      return { id: c.id, kind: c.kind, title: c.title, members, self: c.kind === 'direct' && !peerId, peer: peerId && c.kind === 'direct' ? map[peerId] : undefined, favorite: !!myRow?.favorite, lastBody: last ? `${c.kind === 'group' && last.sender_id !== uid ? label(map[last.sender_id]) + ': ' : ''}${last.body}` : (c.kind === 'direct' && !peerId ? 'أرسل رسائل لنفسك واحفظها هنا' : 'ابدأ المحادثة'), lastAt: last?.created_at ?? '', unread: msgs.filter(m => m.sender_id !== uid && myRow?.last_read_at && m.created_at > myRow.last_read_at).length, communityId: community?.id, channel: community?.kind === 'channel', ownerId: community?.owner_id }
    }).sort((a, b) => (b.self ? 1 : 0) - (a.self ? 1 : 0) || b.lastAt.localeCompare(a.lastAt))
    if (saved.data && !list.some(c => c.id === saved.data)) list.unshift({ id: saved.data, kind: 'direct', title: null, members: [uid], self: true, favorite: false, lastBody: 'أرسل رسائل لنفسك واحفظها هنا', lastAt: '', unread: 0 })
    setConvs(list); setFriendships(fr.data ?? []); setStatuses(st.data ?? []); setCalls(cl.data ?? [])
  }, [user])

  useEffect(() => { if (!user) return; try { const c = JSON.parse(localStorage.getItem(`flux-cache-${user.id}`) ?? 'null') as { convs: Conv[]; people: Record<string, Person> } | null; if (c) { setConvs(x => x.length ? x : c.convs); setPeople(x => Object.keys(x).length ? x : c.people); setMe(m => m ?? c.people[user.id] ?? null) } } catch { /* ignore */ } }, [user])
  useEffect(() => { if (user && convs.length) try { localStorage.setItem(`flux-cache-${user.id}`, JSON.stringify({ convs, people })) } catch { /* ignore */ } }, [user, convs, people])
  useEffect(() => { void loadData() }, [loadData])
  const loadThread = useCallback(async (cid: string) => {
    const r = await supabase.from('messages').select(MSG_COLS).eq('conversation_id', cid).order('created_at', { ascending: false }).limit(200)
    const list = (r.data ?? []).reverse(); const ids = list.map(m => m.id)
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
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, payload => { const m = payload.new as Msg; if (m.conversation_id === selectedRef.current) { setMessages(ms => ms.some(x => x.id === m.id) ? ms : [...ms, m]); if (m.sender_id !== user.id) void supabase.from('conversation_members').update({ last_read_at: new Date().toISOString() }).eq('conversation_id', m.conversation_id).eq('user_id', user.id) }
        if (m.sender_id !== user.id && (m.conversation_id !== selectedRef.current || document.hidden)) { const text = m.kind === 'voice' ? '🎤 رسالة صوتية' : m.body.slice(0, 120); if (document.hidden && 'Notification' in window && Notification.permission === 'granted') { try { new Notification('FLUX — رسالة جديدة', { body: text, icon: '/favicon.svg', tag: m.conversation_id ?? '' }) } catch { /* ignore */ } } else toast(text, { description: 'رسالة جديدة', action: { label: 'فتح', onClick: () => setSelectedId(m.conversation_id ?? null) } }) }
        later() })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages' }, payload => { const m = payload.new as Msg; if (m.conversation_id === selectedRef.current) setMessages(ms => ms.map(x => x.id === m.id ? { ...x, ...m } : x)); later() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions' }, thread)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, later)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'statuses' }, later)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'conversation_members' }, later)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversation_members' }, payload => { const r = payload.new as { conversation_id: string; user_id: string }; if (r.conversation_id === selectedRef.current && r.user_id !== user.id) thread() }).subscribe()
    // safety net: keep things fresh even if the live connection drops
    const poll = window.setInterval(() => { if (document.visibilityState === 'visible') { thread(); } }, 4000)
    const pollList = window.setInterval(() => { if (document.visibilityState === 'visible') later() }, 15000)
    const onFocus = () => { thread(); later() }
    window.addEventListener('focus', onFocus)
    return () => { window.clearTimeout(t); window.clearTimeout(tt); window.clearInterval(poll); window.clearInterval(pollList); window.removeEventListener('focus', onFocus); void supabase.removeChannel(ch) }
  }, [user, loadData, loadThread])
  useEffect(() => {
    if (!selectedId || !user) return
    setMessages([]); setReactions({}); setReplyTo(null); void loadThread(selectedId)
    const cid = selectedId; const uid = user.id
    const markRead = () => { setConvs(cs => cs.map(c => c.id === cid ? { ...c, unread: 0 } : c)); return supabase.from('conversation_members').update({ last_read_at: new Date().toISOString() }).eq('conversation_id', cid).eq('user_id', uid).then(() => { setConvs(cs => cs.map(c => c.id === cid ? { ...c, unread: 0 } : c)) }) }
    void markRead()
    return () => { void markRead().then(() => void loadData()) }
  }, [selectedId, user, loadThread, loadData])
  // device back button: step back inside the app instead of leaving it
  const navState = useRef({ viewer: false, modal: false, chat: false }); navState.current = { viewer: !!viewer, modal: !!modal, chat: !!selectedId }
  const depth = (viewer ? 1 : 0) + (modal ? 1 : 0) + (selectedId ? 1 : 0)
  const lastDepth = useRef(0)
  useEffect(() => { if (depth > lastDepth.current) window.history.pushState({ flux: depth }, ''); lastDepth.current = depth }, [depth])
  useEffect(() => {
    const onPop = () => { const n = navState.current; lastDepth.current = Math.max(0, lastDepth.current - 1); if (n.viewer) setViewer(null); else if (n.modal) setModal(''); else if (n.chat) setSelectedId(null) }
    window.addEventListener('popstate', onPop); return () => window.removeEventListener('popstate', onPop)
  }, [])
  // notifications for new messages outside the open chat
  useEffect(() => { if (user && 'Notification' in window && Notification.permission === 'default') void Notification.requestPermission() }, [user])
    // مراقبة مكان التمرير: التمرير للأسفل فقط إذا كان المستخدم قريباً من آخر رسالة
  const messagesAreaRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);

  const handleScroll = () => {
    const el = messagesAreaRef.current;
    if (!el) return;
    // إذا كانت المسافة بين مكانك ونهاية الشات أقل من 150 بكسل، فالمستخدم في الأسفل
    const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceToBottom < 150;
  };

  useEffect(() => {
    if (isNearBottomRef.current) {
      bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages]);


  const friends = useMemo(() => friendships.filter(f => f.status === 'accepted').map(f => people[f.requester_id === user?.id ? f.addressee_id : f.requester_id]).filter((p): p is Person => !!p), [friendships, people, user])
  const incoming = friendships.filter(f => f.status === 'pending' && f.addressee_id === user?.id)
  const outgoing = friendships.filter(f => f.status === 'pending' && f.requester_id === user?.id)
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
  async function joinCommunity(c: Community) { if (c.joined && c.conversation_id) { openConv(c.conversation_id); return } const r = await supabase.rpc('flux_join_community', { comm: c.id }); if (r.error) { toast.error(r.error.message); return } toast.success(c.kind === 'channel' ? 'تمت متابعة القناة' : 'انضممت إلى المجتمع'); await loadData(); if (r.data) openConv(r.data) }
  async function postStatus(file?: File) {
    if (!user) return
    if (!file && !formValue.trim()) return
    if (file && file.size > 50 * 1024 * 1024) { toast.error('الحد الأقصى 50 ميغابايت'); return }
    setBusy(true)
    let media_path: string | null = null; let media_kind: 'image' | 'video' | null = null
    if (file) { const k = mediaKind(file); if (k !== 'image' && k !== 'video') { toast.error('اختر صورة أو فيديو'); setBusy(false); return } media_kind = k; media_path = `${user.id}/${crypto.randomUUID()}-${file.name.replace(/[^\w.\-]/g, '_').slice(-60)}`; const up = await supabase.storage.from('statuses').upload(media_path, file, { contentType: file.type }); if (up.error) { toast.error(up.error.message); setBusy(false); return } }
    const r = await supabase.from('statuses').insert({ user_id: user.id, body: formValue.trim() || (media_kind === 'video' ? '🎬' : '📷'), media_path, media_kind })
    setBusy(false)
    if (r.error) toast.error(r.error.message); else { toast.success('تم نشر حالتك'); setModal(''); setFormValue(''); void loadData() }
  }
  async function deleteStatus(s: Status) { await supabase.from('statuses').delete().eq('id', s.id); setViewer(null); void loadData() }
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
  async function toggleFavorite() { if (!selected || !user) return; const fav = !selected.favorite; setConvs(cs => cs.map(c => c.id === selected.id ? { ...c, favorite: fav } : c)); await supabase.from('conversation_members').update({ favorite: fav }).eq('conversation_id', selected.id).eq('user_id', user.id); toast.success(fav ? 'أضيفت إلى المفضلة' : 'أزيلت من المفضلة'); setModal('') }
  async function react(m: Msg, emoji: string) {
    if (!user) return; setActionFor(null)
    const mineR = reactions[m.id]?.find(r => r.user_id === user.id)
    setReactions(g => ({ ...g, [m.id]: [...(g[m.id] ?? []).filter(r => r.user_id !== user.id), ...(mineR?.emoji === emoji ? [] : [{ message_id: m.id, user_id: user.id, emoji }])] }))
    const r = mineR?.emoji === emoji ? await supabase.from('message_reactions').delete().eq('message_id', m.id).eq('user_id', user.id) : await supabase.from('message_reactions').upsert({ message_id: m.id, user_id: user.id, emoji })
    if (r.error) toast.error('تعذر إضافة التفاعل')
  }
  async function deleteForMe(m: Msg) { setActionFor(null); setMessages(ms => ms.filter(x => x.id !== m.id)); const r = await supabase.from('message_hidden').insert({ message_id: m.id }); if (r.error) toast.error('تعذر الحذف'); else toast.success('حُذفت الرسالة لديك فقط') }
  async function deleteForAll(m: Msg) { setActionFor(null); const r = await supabase.rpc('flux_delete_message', { mid: m.id }); if (r.error) toast.error(r.error.message); else { setMessages(ms => ms.map(x => x.id === m.id ? { ...x, deleted_at: new Date().toISOString(), body: 'تم حذف هذه الرسالة', attachment_path: null, kind: 'text' } : x)); toast.success('حُذفت الرسالة لدى الجميع') } }
  async function editStatus(st: Status, body: string) { const r = await supabase.from('statuses').update({ body }).eq('id', st.id); if (r.error) { toast.error('تعذر التعديل'); return false } setStatuses(ss => ss.map(x => x.id === st.id ? { ...x, body } : x)); toast.success('تم تعديل الحالة'); return true }
  async function sync() { setSyncing(true); await Promise.all([loadData(), selectedId ? loadThread(selectedId) : Promise.resolve()]); setSyncing(false) }
  async function sendTo(personId: string, body: string) { const c = await supabase.rpc('start_flux_conversation', { peer: personId }); if (c.error || !user) { toast.error('تعذر الإرسال'); return false } const r = await supabase.from('messages').insert({ conversation_id: c.data, sender_id: user.id, body, kind: 'text' }); if (r.error) { toast.error(r.error.message); return false } void loadData(); return true }
  async function doForward(m: Msg, cid: string) { if (!user) return; const r = await supabase.from('messages').insert({ conversation_id: cid, sender_id: user.id, body: m.body, kind: m.kind, attachment_path: m.attachment_path }); setForward(null); setModal(''); if (r.error) toast.error(r.error.message); else { toast.success('تمت إعادة التوجيه'); void loadData() } }
  async function signOut() { await supabase.auth.signOut(); await navigate({ to: '/auth' }) }
  function menuAction(v: string) { if (v === 'favorites') { setFilter('favorites'); setTab('chats') } else if (v === 'signout') void signOut(); else void navigate({ to: '/settings', search: { section: v === 'settings' ? undefined : v } }) }

  const q = search.trim().toLowerCase().replace(/^@/, '')
  const filtered = convs.filter(c => (filter !== 'unread' || c.unread > 0) && (filter !== 'favorites' || c.favorite) && (filter !== 'groups' || c.kind === 'group') && (!q || convName(c).toLowerCase().includes(q) || (c.peer?.username.includes(q) ?? false)))
  const statusGroups = useMemo(() => { const g: Record<string, Status[]> = {}; statuses.forEach(s => { (g[s.user_id] ??= []).push(s) }); return g }, [statuses])
  const myStatuses = user ? statusGroups[user.id] ?? [] : []
  const otherStatusUsers = Object.keys(statusGroups).filter(id => id !== user?.id)
  const canWrite = !selected?.channel || selected.ownerId === user?.id

  if (!user) return <main className="messenger-page loading-page" dir="rtl"><Logo large /></main>

  return <main className="messenger-page" dir="rtl"><div className="desktop-rail"><Logo /><div className="rail-tabs">{tabs.map(t => <IconButton key={t.id} label={t.label} onClick={() => { setTab(t.id); setSelectedId(null) }} className={tab === t.id ? 'active' : ''}><t.icon /></IconButton>)}</div><div className="rail-bottom"><IconButton label={dark ? 'الوضع النهاري' : 'الوضع الليلي'} onClick={toggle}>{dark ? <Sun /> : <Moon />}</IconButton><IconButton label="الإعدادات" onClick={() => menuAction('settings')}><Settings /></IconButton><Button variant="ghost" className="rail-avatar" aria-label="حسابي" onClick={() => menuAction('account')}><Avatar name={label(me ?? undefined)} small src={avatars[user.id]} /></Button></div></div>
    <aside className={`conversation-sidebar ${selected ? 'has-selection' : ''}`}><header className="sidebar-header"><div className="sidebar-brand"><Logo /><div className="header-actions"><IconButton label="بحث" onClick={() => { setTab('chats'); setTimeout(() => document.getElementById('chat-search')?.focus(), 0) }}><Search /></IconButton><IconButton label="إضافة صديق" onClick={() => openModal('addfriend')}><UserPlus />{incoming.length > 0 && <b className="badge-dot">{incoming.length}</b>}</IconButton><IconButton label="محادثة جديدة" onClick={() => openModal('newchat')}><Plus /></IconButton><AppMenu dark={dark} toggle={toggle} onSelect={menuAction} signedIn /></div></div>
      <div className="section-heading"><h1>{tabs.find(t => t.id === tab)?.label}</h1>{tab === 'chats' && <span>{convs.length}</span>}{tab !== 'chats' && <IconButton label={tab === 'calls' ? 'مكالمة جديدة' : tab === 'status' ? 'إضافة حالة' : 'إنشاء مجتمع'} onClick={() => openModal(tab === 'calls' ? 'newchat' : tab === 'status' ? 'status' : 'community')}><Plus /></IconButton>}</div>
      {tab === 'chats' && <><div className="search-field"><Search size={17} /><input id="chat-search" placeholder="البحث في الدردشات" aria-label="البحث في الدردشات" value={search} onChange={e => setSearch(e.target.value)} /></div><div className="filter-bar">{[{ id: 'all', label: 'الكل' }, { id: 'unread', label: 'غير مقروء' }, { id: 'favorites', label: 'المفضلة' }, { id: 'groups', label: 'المجموعات' }].map(f => <Button variant="ghost" key={f.id} className={filter === f.id ? 'selected' : ''} onClick={() => setFilter(f.id)}>{f.label}</Button>)}</div></>}</header>
      <div className="sidebar-content">
        {tab === 'chats' ? <>{incoming.length > 0 && <Button variant="ghost" className="contact-row request-row" onClick={() => openModal('addfriend')}><span className="setting-icon avatar-0"><UserPlus /></span><span className="contact-copy"><span className="contact-name">طلبات الصداقة</span><span className="contact-excerpt">لديك {incoming.length} طلب جديد</span></span><ChevronLeft size={17} /></Button>}
          {filtered.map((c, i) => <Button variant="ghost" key={c.id} className={`contact-row ${selectedId === c.id ? 'selected' : ''}`} onClick={() => openConv(c.id)}>{c.self ? <span className="flux-avatar avatar-0 saved-avatar"><Bookmark /></span> : <Avatar name={convName(c)} color={i} src={convAvatar(c)} />}<span className="contact-copy"><span className="contact-name">{convName(c)}{c.kind === 'group' && (c.channel ? <Radio size={13} /> : <UsersRound size={13} />)}</span><span className="contact-excerpt">{c.lastBody}</span></span><span className="contact-meta"><time>{c.lastAt ? timeLabel(c.lastAt) : ''}</time>{c.unread > 0 ? <b>{c.unread}</b> : c.favorite ? <Star size={13} /> : <CheckCheck size={14} />}</span></Button>)}
          {!filtered.length && <Empty icon={MessageCircle} title={q ? 'لا توجد نتائج' : 'لا توجد دردشات'} text={q ? 'البحث هنا داخل دردشاتك فقط. لإضافة شخص جديد استخدم «إضافة صديق».' : 'أضف أصدقاءك باسم المستخدم أو المعرّف وابدأ الدردشة.'} action="إضافة صديق" onAction={() => openModal('addfriend')} />}
          <div className="list-end"><ShieldCheck size={13} /> رسائلك الخاصة، تبقى خاصة</div></>
          : tab === 'status' ? <>
            <div className="contact-row my-status"><Button variant="ghost" className="status-main" onClick={() => myStatuses.length ? setViewer({ list: myStatuses, index: 0 }) : openModal('status')}><div className={myStatuses.length ? 'status-ring' : 'status-avatar'}><Avatar name={label(me ?? undefined)} src={avatars[user.id]} />{!myStatuses.length && <span>+</span>}</div><span className="contact-copy"><span className="contact-name">حالتي</span><span className="contact-excerpt">{myStatuses.length ? `${myStatuses.length} حالة · ${timeLabel(myStatuses[myStatuses.length - 1]!.created_at)}` : 'اضغط لإضافة حالة'}</span></span></Button><IconButton label="حالة نصية" onClick={() => openModal('status')}><Type /></IconButton><IconButton label="صورة أو فيديو" onClick={() => statusFileRef.current?.click()}><Camera /></IconButton></div>
            <h3 className="list-label">الحالات الأخيرة</h3>
            {otherStatusUsers.length ? otherStatusUsers.map((id, i) => { const list = statusGroups[id]!; return <Button variant="ghost" className="contact-row" key={id} onClick={() => setViewer({ list, index: 0 })}><div className="status-ring"><Avatar name={label(people[id])} color={i} src={avatars[id]} /></div><span className="contact-copy"><span className="contact-name">{label(people[id])}</span><span className="contact-excerpt">{timeLabel(list[list.length - 1]!.created_at)}</span></span></Button> }) : <p className="subtle list-note">لا توجد حالات من أصدقائك الآن.</p>}
            <h3 className="list-label">القنوات</h3>
            {communities.filter(c => c.kind === 'channel').map((c, i) => <Button variant="ghost" key={c.id} className="contact-row" onClick={() => void joinCommunity(c)}><Avatar name={c.name} color={i + 3} /><span className="contact-copy"><span className="contact-name">{c.name}</span><span className="contact-excerpt">{c.description || `${c.members} متابع`}</span></span>{c.joined ? <ChevronLeft size={17} /> : <span className="pill">متابعة</span>}</Button>)}
            <Button variant="outline" className="sidebar-action" onClick={() => openModal('channel')}><Plus /> إنشاء قناة</Button></>
            : tab === 'communities' ? <>
              <h3 className="list-label">مجتمعاتي</h3>
              {communities.filter(c => c.kind === 'community' && c.joined).map((c, i) => <Button variant="ghost" className="contact-row" key={c.id} onClick={() => void joinCommunity(c)}><Avatar name={c.name} color={i} /><span className="contact-copy"><span className="contact-name">{c.name}</span><span className="contact-excerpt">{c.members} عضو{c.description ? ` · ${c.description}` : ''}</span></span><ChevronLeft size={17} /></Button>)}
              {!communities.some(c => c.kind === 'community' && c.joined) && <p className="subtle list-note">لم تنضم إلى أي مجتمع بعد.</p>}
              <h3 className="list-label">اكتشف مجتمعات</h3>
              {communities.filter(c => c.kind === 'community' && !c.joined).map((c, i) => <div className="contact-row" key={c.id}><Avatar name={c.name} color={i + 2} /><span className="contact-copy"><span className="contact-name">{c.name}</span><span className="contact-excerpt">{c.members} عضو</span></span><Button size="sm" onClick={() => void joinCommunity(c)}>انضمام</Button></div>)}
              <Button className="sidebar-action" onClick={() => openModal('community')}><Plus /> إنشاء مجتمع</Button></>
              : <><h3 className="list-label">المكالمات الأخيرة</h3>{calls.map((c, i) => { const other = c.caller_id === user.id ? c.recipient_id : c.caller_id; const p = people[other]; return <div className="contact-row" key={c.id}><Avatar name={label(p)} color={i} src={avatars[other]} /><div className="contact-copy"><span className="contact-name">{label(p)}</span><span className={`contact-excerpt call-${c.status}`}>{c.caller_id === user.id ? <ArrowUpLeft size={14} /> : <ArrowDownRight size={14} />} {c.caller_id === user.id ? 'صادرة' : 'فائتة'} · {timeLabel(c.created_at)}</span></div><IconButton label={`اتصال بـ ${label(p)}`} onClick={() => startCall(other, 'audio')}><Phone /></IconButton></div> })}{!calls.length && <Empty icon={Phone} title="لا توجد مكالمات" text="ستظهر مكالماتك الأخيرة هنا." />}</>}
      </div>
      <nav className="bottom-nav" aria-label="التنقل الرئيسي">{tabs.map(t => <Button variant="ghost" key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => { setTab(t.id); setSelectedId(null) }}><span><t.icon size={20} /></span>{t.label}</Button>)}</nav></aside>

    <section className={`chat-panel ${selected ? 'is-open' : ''}`}>{selected ? <><header className="chat-header"><div className="chat-person"><IconButton label="رجوع للدردشات" className="mobile-back" onClick={() => setSelectedId(null)}><ArrowRight /></IconButton><Button variant="ghost" className="chat-person-link" onClick={() => { if (selected.peer) void navigate({ to: '/u/$id', params: { id: selected.peer.id } }); else if (selected.self) menuAction('account'); else openModal('members') }}>{selected.self ? <span className="flux-avatar small avatar-0 saved-avatar"><Bookmark /></span> : <Avatar name={convName(selected)} small src={convAvatar(selected)} />}<div><h2>{convName(selected)}</h2><p className="chat-sub">{selected.self ? 'مساحتك الخاصة' : selected.kind === 'group' ? `${selected.members.length} ${selected.channel ? 'متابع' : 'عضو'}` : `@${selected.peer?.username ?? ''}`}</p></div></Button></div><div className="chat-actions">{!selected.self && selected.kind === 'direct' && <><IconButton label="اتصال صوتي" onClick={() => startCall(selected.peer?.id, 'audio')}><Phone /></IconButton><IconButton label="اتصال فيديو" onClick={() => startCall(selected.peer?.id, 'video')}><Video /></IconButton><span className="vertical-separator" /></>}<IconButton label="المساعد الذكي" onClick={() => openModal('ai')}><Sparkles /></IconButton><IconButton label="تحديث المحادثة" onClick={() => void sync()}><RefreshCw className={syncing ? 'spin' : ''} /></IconButton><IconButton label="بحث في المحادثة" onClick={() => openModal('searchmessages')}><Search /></IconButton><IconButton label="خيارات المحادثة" onClick={() => openModal('chatoptions')}><MoreVertical /></IconButton></div></header>
<div className="messages-area" ref={messagesAreaRef} onScroll={handleScroll}>
  <div className="chat-security"><ShieldCheck size={14} /><span>{selected.self ? 'رسائلك المحفوظة مرئية لك وحدك.' : 'هذه المحادثة خاصة. لا يطّلع عليها فريق FLUX.'}</span></div>{!messages.length && <div className="chat-empty"><Empty icon={selected.self ? Bookmark : MessageCircle} title={selected.self ? 'احفظ أي شيء هنا' : 'ابدأ المحادثة'} text={selected.self ? 'ملاحظات، صور، روابط، ورسائل صوتية لنفسك.' : `أرسل أول رسالة إلى ${convName(selected)}.`} /></div>}<div className="message-list">{messages.map((m, i) => { const mine = m.sender_id === user.id; const prev = messages[i - 1]; const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString(); return <div key={m.id}>{newDay && <span className="day-divider">{new Date(m.created_at).toDateString() === new Date().toDateString() ? 'اليوم' : new Date(m.created_at).toLocaleDateString('ar', { weekday: 'long', day: 'numeric', month: 'long' })}</span>}<div className={`message-line ${mine ? 'mine' : 'theirs'}`} style={swipe?.id === m.id ? { transform: `translateX(${swipe.dx}px)` } : undefined} onTouchStart={e => { if (!m.deleted_at && canWrite) setSwipe({ id: m.id, x: e.touches[0]!.clientX, dx: 0 }) }} onTouchMove={e => { if (swipe?.id === m.id) { const dx = Math.max(-80, Math.min(80, e.touches[0]!.clientX - swipe.x)); setSwipe({ ...swipe, dx }) } }} onTouchEnd={() => { if (swipe?.id === m.id && Math.abs(swipe.dx) > 55) { setReplyTo(m); navigator.vibrate?.(15) } setSwipe(null) }}>{swipe?.id === m.id && Math.abs(swipe.dx) > 20 && <span className="swipe-reply-icon"><Reply size={16} /></span>}<div className={`message-bubble ${m.attachment_path && m.kind !== 'file' ? 'media-bubble' : ''} ${m.deleted_at ? 'deleted-bubble' : ''}`} onContextMenu={e => { e.preventDefault(); setActionFor(m) }} onDoubleClick={() => { if (!m.deleted_at) void react(m, '❤️') }}>{selected.kind === 'group' && !mine && <b className="sender-name">{label(people[m.sender_id])}</b>}{m.reply_to && !m.deleted_at && (() => { const o = messages.find(x => x.id === m.reply_to); return <span className="reply-quote"><b>{o ? (o.sender_id === user.id ? 'أنت' : label(people[o.sender_id])) : 'رسالة'}</b><span>{o ? (o.deleted_at ? 'تم حذف هذه الرسالة' : o.body) : 'رسالة غير متاحة'}</span></span> })()}{m.deleted_at ? <span className="message-text deleted-text"><Trash2 size={13} /> {mine ? 'لقد حذفت هذه الرسالة' : 'تم حذف هذه الرسالة'}</span> : m.attachment_path ? <Attachment m={m} /> : <span className="message-text">{m.body}</span>}<span className="bubble-meta"><time>{new Date(m.created_at).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' })}</time>{mine && !m.deleted_at && (selected.self || reads.some(r => r && r >= m.created_at) ? <CheckCheck size={15} className="tick-read" /> : <Check size={15} className="tick-sent" />)}</span>{!m.deleted_at && <button type="button" className="bubble-more" aria-label="خيارات الرسالة" onClick={() => setActionFor(m)}><MoreVertical size={14} /></button>}{!!reactions[m.id]?.length && <span className="bubble-reactions">{[...new Set(reactions[m.id]!.map(r => r.emoji))].join('')}{reactions[m.id]!.length > 1 && <small>{reactions[m.id]!.length}</small>}</span>}</div></div></div> })}</div><div ref={bottom} /></div>
      <div className="composer-wrap">{!canWrite ? <p className="channel-note"><Radio size={14} /> مالك القناة فقط يمكنه النشر هنا.</p> : <>{attach && <div className="attachment-panel"><div className="attachment-handle" /><div className="attachment-grid">{attachments.map(a => <Button variant="ghost" key={a.label} onClick={() => { if (a.label === 'موقع') { if (!navigator.geolocation) { toast.error('الموقع غير متاح'); return } navigator.geolocation.getCurrentPosition(pos => void send(`📍 موقعي: https://maps.google.com/?q=${pos.coords.latitude},${pos.coords.longitude}`), () => toast.error('تعذر الوصول للموقع')); return } setAccept(a.accept); setCapture(!!a.capture); setTimeout(() => fileRef.current?.click(), 0) }}><span className={`attachment-icon avatar-${a.color}`}><a.icon /></span>{a.label}</Button>)}</div></div>}
        {recSec >= 0 ? <div className="composer recording"><IconButton label="إلغاء التسجيل" onClick={() => stopRecording(false)}><Trash2 /></IconButton><div className="rec-indicator"><i /> جارٍ التسجيل <b dir="ltr">{Math.floor(recSec / 60)}:{String(recSec % 60).padStart(2, '0')}</b></div><Button size="icon" className="send-button" aria-label="إرسال الرسالة الصوتية" onClick={() => stopRecording(true)}><Send /></Button></div>
          : <>{replyTo && <div className="reply-bar"><Reply size={16} /><div><b>الرد على {replyTo.sender_id === user.id ? 'نفسك' : label(people[replyTo.sender_id])}</b><span>{replyTo.body}</span></div><IconButton label="إلغاء الرد" onClick={() => setReplyTo(null)}><X /></IconButton></div>}{emojiPanel && <div className="emoji-panel" role="listbox" aria-label="الرموز التعبيرية">{ALL_EMOJIS.map(e => <button type="button" key={e} onClick={() => setInput(s => s + e)}>{e}</button>)}</div>}<form className="composer" onSubmit={e => { e.preventDefault(); void send() }}><IconButton label="إضافة مرفق" onClick={() => setAttach(!attach)} className={attach ? 'active' : ''}>{attach ? <X /> : <Plus />}</IconButton><div className="composer-input"><input aria-label="اكتب رسالة" placeholder={busy ? 'جارٍ الرفع…' : 'اكتب رسالة…'} maxLength={4000} value={input} onChange={e => setInput(e.target.value)} /><IconButton label="إضافة رمز تعبيري" className={emojiPanel ? 'active' : ''} onClick={() => setEmojiPanel(v => !v)}><Smile /></IconButton></div>{input.trim() ? <Button size="icon" type="submit" className="send-button" aria-label="إرسال الرسالة"><Send /></Button> : <IconButton label="تسجيل رسالة صوتية" className="mic-button" onClick={() => void startRecording()}><Mic /></IconButton>}</form></>}</>}</div></>
      : <div className="desktop-empty"><Logo large /><h2>{tab === 'chats' ? 'كل محادثة، بداية جديدة.' : tab === 'status' ? 'شارك لحظاتك.' : tab === 'communities' ? 'معاً، أقرب.' : 'صوتك يصل.'}</h2><p>{tab === 'chats' ? 'اختر محادثة أو أضف صديقاً جديداً.' : tab === 'status' ? 'نص، صورة أو فيديو يختفي بعد 24 ساعة.' : tab === 'communities' ? 'مساحة تجمعك بمن يشاركونك اهتماماتك.' : 'سجل مكالماتك هنا.'}</p><Button onClick={() => openModal(tab === 'chats' ? 'addfriend' : tab === 'status' ? 'status' : tab === 'communities' ? 'community' : 'newchat')}><Plus />{tab === 'chats' ? 'إضافة صديق' : tab === 'status' ? 'إضافة حالة' : tab === 'communities' ? 'إنشاء مجتمع' : 'مكالمة جديدة'}</Button><div><ShieldCheck size={15} /> خصوصيتك في قلب FLUX</div></div>}</section>

    <input hidden ref={fileRef} type="file" accept={accept} capture={capture ? 'environment' : undefined} onChange={e => { void sendFile(e.target.files?.[0]); e.target.value = '' }} />
    <input hidden ref={statusFileRef} type="file" accept="image/*,video/*" onChange={e => { void postStatus(e.target.files?.[0]); e.target.value = '' }} />

    {viewer && <StatusViewer viewer={viewer} setViewer={setViewer} people={people} avatars={avatars} mine={viewer.list[0]?.user_id === user.id} onDelete={s => void deleteStatus(s)} onEdit={editStatus} onReply={async (id, text, st) => { const ok = await sendTo(id, `↩️ رد على حالتك «${st.body.slice(0, 80)}»\n${text}`); if (ok) toast.success('تم إرسال ردك') }} onLike={async (id, st) => { const ok = await sendTo(id, `❤️ أعجبتني حالتك «${st.body.slice(0, 80)}»`); if (ok) toast.success('تم إرسال الإعجاب') }} />}
    <Dialog open={!!actionFor} onOpenChange={o => { if (!o) { setActionFor(null); setMoreEmoji(false) } }}><DialogContent dir="rtl" className="flux-dialog message-actions ios-sheet"><DialogTitle className="sr-only">خيارات الرسالة</DialogTitle><DialogDescription className="sr-only">رد، تفاعل أو حذف</DialogDescription>{actionFor && <>
      {!actionFor.deleted_at && <div className="reaction-picker">{EMOJIS.map(e => <button type="button" key={e} className={reactions[actionFor.id]?.some(r => r.user_id === user.id && r.emoji === e) ? 'picked' : ''} onClick={() => { setMoreEmoji(false); void react(actionFor, e) }}>{e}</button>)}<button type="button" className="more-emoji" aria-label="كل الرموز" onClick={() => setMoreEmoji(v => !v)}><Plus size={18} /></button></div>}
      {moreEmoji && <div className="emoji-panel in-sheet">{ALL_EMOJIS.map(e => <button type="button" key={e} onClick={() => { setMoreEmoji(false); void react(actionFor, e) }}>{e}</button>)}</div>}
      <div className="sheet-preview">{actionFor.deleted_at ? 'تم حذف هذه الرسالة' : actionFor.body}</div>
      {!!reactions[actionFor.id]?.length && <p className="subtle">{reactions[actionFor.id]!.map(r => `${r.emoji} ${r.user_id === user.id ? 'أنت' : label(people[r.user_id])}`).join(' · ')}</p>}
      <div className="sheet-list">
      {!actionFor.deleted_at && canWrite && <button type="button" onClick={() => { setReplyTo(actionFor); setActionFor(null) }}>رد <Reply /></button>}
      {!actionFor.deleted_at && actionFor.kind === 'text' && <button type="button" onClick={() => { void navigator.clipboard?.writeText(actionFor.body); toast.success('تم النسخ'); setActionFor(null) }}>نسخ <FileText /></button>}
      {!actionFor.deleted_at && <button type="button" onClick={() => { setForward(actionFor); setActionFor(null); setModal('forward') }}>إعادة توجيه <Forward /></button>}
      <button type="button" onClick={() => void deleteForMe(actionFor)}>حذف لدي <Trash2 /></button>
      {actionFor.sender_id === user.id && !actionFor.deleted_at && <button type="button" className="danger" onClick={() => void deleteForAll(actionFor)}>إلغاء الإرسال <Trash2 /></button>}
      </div>
    </>}</DialogContent></Dialog>

    <Dialog open={!!modal} onOpenChange={o => { if (!o) setModal('') }}><DialogContent dir="rtl" className="flux-dialog"><DialogTitle>{({ ai: 'المساعد الذكي FLUX AI', addfriend: 'إضافة صديق', newchat: 'محادثة جديدة', group: 'مجموعة جديدة', status: 'حالة نصية', community: 'إنشاء مجتمع', channel: 'إنشاء قناة', call: 'مكالمة', searchmessages: 'البحث في المحادثة', forward: 'إعادة توجيه إلى', chatoptions: 'خيارات المحادثة', report: 'الإبلاغ عن مستخدم', members: 'الأعضاء' } as Record<string, string>)[modal] ?? 'FLUX'}</DialogTitle><DialogDescription className="sr-only">خيارات FLUX</DialogDescription>
      {modal === 'addfriend' ? <>
        <p className="subtle">اكتب اسم المستخدم أو المعرّف الرقمي (ID) للشخص الذي تريد إضافته.</p>
        <form className="add-friend-form" onSubmit={e => { e.preventDefault(); void addFriend() }}><div className="search-field"><UserPlus size={17} /><input dir="ltr" autoFocus aria-label="اسم المستخدم أو المعرّف" placeholder="@username أو 12345678" value={formValue} maxLength={40} onChange={e => setFormValue(e.target.value)} /></div><Button disabled={busy || !formValue.trim()}>إضافة</Button></form>
        {me && <p className="my-id">معرّفك: <b dir="ltr">@{me.username}</b> · <b dir="ltr">ID {me.public_id}</b></p>}
        {incoming.length > 0 && <><h3 className="list-label">طلبات واردة</h3>{incoming.map(f => { const p = people[f.requester_id]; return <div className="contact-row compact" key={f.id}><Avatar name={label(p)} src={avatars[f.requester_id]} /><span className="contact-copy"><b>{label(p)}</b><small dir="ltr">@{p?.username}</small></span><IconButton label="قبول" onClick={() => void acceptFriend(f)}><Check /></IconButton><IconButton label="رفض" onClick={() => void removeFriendship(f)}><X /></IconButton></div> })}</>}
        {outgoing.length > 0 && <><h3 className="list-label">طلبات مُرسلة</h3>{outgoing.map(f => { const p = people[f.addressee_id]; return <div className="contact-row compact" key={f.id}><Avatar name={label(p)} src={avatars[f.addressee_id]} /><span className="contact-copy"><b>{label(p)}</b><small>بانتظار القبول</small></span><IconButton label="إلغاء الطلب" onClick={() => void removeFriendship(f)}><X /></IconButton></div> })}</>}
        <h3 className="list-label">أصدقائي ({friends.length})</h3>{friends.map(p => <Button variant="ghost" className="contact-row compact" key={p.id} onClick={() => void chatWith(p.id)}><Avatar name={label(p)} src={avatars[p.id]} /><span className="contact-copy"><b>{label(p)}</b><small dir="ltr">@{p.username}</small></span><MessageCircle /></Button>)}{!friends.length && <p className="subtle">لا يوجد أصدقاء بعد.</p>}</>
        : modal === 'newchat' ? <>
          <Button variant="outline" className="new-group-btn" onClick={() => openModal('group')}><UsersRound /> مجموعة جديدة</Button>
          <Button variant="outline" className="new-group-btn" onClick={() => openModal('addfriend')}><UserPlus /> إضافة صديق</Button>
          {user && <Button variant="ghost" className="contact-row compact" onClick={() => void chatWith(user.id)}><span className="flux-avatar avatar-0 saved-avatar"><Bookmark /></span><span className="contact-copy"><b>أنت</b><small>رسائلي المحفوظة</small></span></Button>}
          <h3 className="list-label">الأصدقاء</h3>{friends.map(p => <Button variant="ghost" className="contact-row compact" key={p.id} onClick={() => void chatWith(p.id)}><Avatar name={label(p)} src={avatars[p.id]} /><span className="contact-copy"><b>{label(p)}</b><small dir="ltr">@{p.username}</small></span><MessageCircle /></Button>)}{!friends.length && <p className="subtle">أضف أصدقاء أولاً لبدء محادثة معهم.</p>}</>
          : modal === 'group' ? <><label className="field">اسم المجموعة<input maxLength={100} value={formValue} onChange={e => setFormValue(e.target.value)} placeholder="مثلاً: أصدقاء الجامعة" /></label><h3 className="list-label">اختر الأعضاء</h3>{friends.map(p => <label className="contact-row compact pick-row" key={p.id}><input type="checkbox" checked={picked.includes(p.id)} onChange={e => setPicked(s => e.target.checked ? [...s, p.id] : s.filter(x => x !== p.id))} /><Avatar name={label(p)} src={avatars[p.id]} /><span className="contact-copy"><b>{label(p)}</b><small dir="ltr">@{p.username}</small></span></label>)}{!friends.length && <p className="subtle">أضف أصدقاء لإضافتهم إلى المجموعة.</p>}<Button disabled={busy || !formValue.trim()} onClick={() => void createGroup()}>إنشاء المجموعة</Button></>
            : modal === 'status' ? <><label className="field">ما الذي تود مشاركته؟<textarea maxLength={700} value={formValue} onChange={e => setFormValue(e.target.value)} placeholder="اكتب حالتك…" /></label><div className="dialog-row"><Button disabled={busy || !formValue.trim()} onClick={() => void postStatus()}>نشر الحالة</Button><Button variant="outline" onClick={() => statusFileRef.current?.click()}><Camera /> صورة أو فيديو</Button></div></>
              : modal === 'community' || modal === 'channel' ? <><label className="field">الاسم<input maxLength={100} value={formValue} onChange={e => setFormValue(e.target.value)} placeholder={modal === 'channel' ? 'اسم القناة' : 'اسم المجتمع'} /></label><label className="field">الوصف<textarea maxLength={300} value={formExtra} onChange={e => setFormExtra(e.target.value)} placeholder="عمّ يتحدث؟" /></label><Button disabled={busy || !formValue.trim()} onClick={() => void createCommunity(modal)}>إنشاء</Button></>
                : modal === 'call' ? <div className="call-modal"><Phone className="confirmation-icon" /><p className="subtle center-title">المكالمات الصوتية والمرئية المباشرة قادمة قريباً. يمكنك الآن إرسال رسالة صوتية من المحادثة.</p><Button onClick={() => { setModal(''); void loadData() }}>حسناً</Button></div>
                  : modal === 'searchmessages' ? <><input className="standalone-input" autoFocus placeholder="ابحث عن رسالة…" value={formValue} onChange={e => setFormValue(e.target.value)} />{formValue && messages.filter(m => m.body.includes(formValue)).map(m => <div className="search-result" key={m.id}>{m.body}<small>{timeLabel(m.created_at)}</small></div>)}</>
                    : modal === 'members' && selected ? <>{selected.members.map(id => <Button variant="ghost" className="contact-row compact" key={id} onClick={() => { setModal(''); if (id === user.id) menuAction('account'); else void navigate({ to: '/u/$id', params: { id } }) }}><Avatar name={label(people[id])} src={avatars[id]} /><span className="contact-copy"><b>{id === user.id ? 'أنت' : label(people[id])}</b><small dir="ltr">@{people[id]?.username}</small></span>{selected.ownerId === id && <span className="pill">المالك</span>}</Button>)}</>
                      : modal === 'chatoptions' ? <>{selected?.kind === 'group' && <Button variant="outline" onClick={() => setModal('members')}><UsersRound /> الأعضاء</Button>}{selected?.peer && <Button variant="outline" onClick={() => { setModal(''); void navigate({ to: '/u/$id', params: { id: selected.peer!.id } }) }}><UsersRound /> عرض الملف الشخصي</Button>}<Button variant="outline" onClick={() => void toggleFavorite()}><Star /> {selected?.favorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}</Button>{selected?.peer && <Button variant="destructive" onClick={() => openModal('report')}>الإبلاغ عن المستخدم</Button>}</>
                        : modal === 'forward' && forward ? <>{convs.map((c, i) => <Button variant="ghost" className="contact-row compact" key={c.id} onClick={() => void doForward(forward, c.id)}>{c.self ? <span className="flux-avatar avatar-0 saved-avatar"><Bookmark /></span> : <Avatar name={convName(c)} color={i} src={convAvatar(c)} />}<span className="contact-copy"><b>{convName(c)}</b></span><Forward /></Button>)}</>
                        : modal === 'ai' ? <AiPanel context={messages.filter(m => m.kind === 'text').slice(-30).map(m => `${m.sender_id === user?.id ? 'أنا' : 'الطرف الآخر'}: ${m.body}`).join('\n')} onUse={t => { setInput(t); setModal('') }} /> : modal === 'report' ? <><p className="subtle">ستُرفق آخر 50 رسالة من المحادثة وقت البلاغ لمراجعتها من فريق الإدارة.</p><textarea className="standalone-input" maxLength={1000} placeholder="سبب البلاغ" value={formValue} onChange={e => setFormValue(e.target.value)} /><Button disabled={!formValue.trim()} onClick={async () => { if (!selected?.peer) return; const r = await supabase.rpc('report_flux_conversation', { cid: selected.id, reason_text: formValue, reported_user: selected.peer.id }); if (r.error) toast.error(r.error.message); else { toast.success('تم إرسال البلاغ'); setModal('') } }}>إرسال البلاغ</Button></> : null}
    </DialogContent></Dialog>
    <Dialog open={needsUsername}><DialogContent dir="rtl" onInteractOutside={e => e.preventDefault()} onEscapeKeyDown={e => e.preventDefault()}><DialogTitle>اختر اسم المستخدم الخاص بك</DialogTitle><DialogDescription>بهذا الاسم يجدك أصدقاؤك في FLUX. أحرف إنجليزية صغيرة وأرقام و _ فقط، من 3 إلى 24 حرفاً.</DialogDescription><form onSubmit={e => { e.preventDefault(); void saveUsername() }}><label className="field">@اسم المستخدم<input dir="ltr" placeholder="@username" value={newUsername} maxLength={25} autoFocus onChange={e => { setNewUsername(e.target.value); setUsernameErr('') }} required /></label>{usernameErr && <p role="alert" className="form-error">{usernameErr}</p>}<Button className="auth-submit" disabled={usernameBusy}>{usernameBusy ? 'جارٍ الحفظ…' : 'حفظ'}</Button></form></DialogContent></Dialog>
    <CallOverlay call={callState} /></main>
}

function Attachment({ m }: { m: Msg }) {
  const [url, setUrl] = useState('')
  useEffect(() => { let live = true; void signedUrl('attachments', m.attachment_path).then(u => { if (live) setUrl(u) }); return () => { live = false } }, [m.attachment_path])
  if (!url) return <span className="media-loading">{m.body}</span>
  if (m.kind === 'image') return <a href={url} target="_blank" rel="noopener noreferrer"><img className="bubble-media" src={url} alt="صورة" loading="lazy" /></a>
  if (m.kind === 'video') return <video className="bubble-media" src={url} controls playsInline preload="metadata" />
  if (m.kind === 'voice') return <VoicePlayer url={url} />
  return <a className="attachment-download" href={url} target="_blank" rel="noopener noreferrer"><FileText /> {m.body.replace(/^📎 /, '')}</a>
}

function StatusViewer({ viewer, setViewer, people, avatars, mine, onDelete, onEdit, onReply, onLike }: { viewer: { list: Status[]; index: number }; setViewer: (v: { list: Status[]; index: number } | null) => void; people: Record<string, Person>; avatars: Record<string, string>; mine: boolean; onDelete: (s: Status) => void; onEdit: (s: Status, body: string) => Promise<boolean>; onReply: (id: string, text: string, s: Status) => Promise<void>; onLike: (id: string, s: Status) => Promise<void> }) {
  const s = viewer.list[viewer.index]!
  const [url, setUrl] = useState(''); const [paused, setPaused] = useState(false); const [progress, setProgress] = useState(0)
  const [views, setViews] = useState<{ viewer_id: string; viewed_at: string }[]>([]); const [showViews, setShowViews] = useState(false); const [editing, setEditing] = useState<string | null>(null); const [reply, setReply] = useState(''); const [liked, setLiked] = useState(false); const [typing, setTyping] = useState(false)
  const elapsed = useRef(0)
  const hold = paused || showViews || editing !== null || typing
  const next = useCallback(() => { if (viewer.index < viewer.list.length - 1) setViewer({ ...viewer, index: viewer.index + 1 }); else setViewer(null) }, [viewer, setViewer])
  const prev = () => { if (viewer.index > 0) setViewer({ ...viewer, index: viewer.index - 1 }) }
  useEffect(() => { setUrl(''); elapsed.current = 0; setProgress(0); setShowViews(false); setEditing(null); setReply(''); setLiked(false); if (s.media_path) void signedUrl('statuses', s.media_path).then(setUrl) }, [s.id, s.media_path])
  useEffect(() => {
    if (hold || s.media_kind === 'video') return
    let last = performance.now(); let raf = 0
    const tick = (now: number) => { elapsed.current += now - last; last = now; const p = Math.min(1, elapsed.current / 6000); setProgress(p); if (p >= 1) next(); else raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf)
  }, [s.id, hold, next, s.media_kind])
  useEffect(() => {
    if (mine) {
      let live = true
      const load = () => void supabase.from('status_views').select('viewer_id,viewed_at').eq('status_id', s.id).order('viewed_at', { ascending: false }).then(r => { if (live) setViews(r.data ?? []) })
      load()
      const ch = supabase.channel(`views-${s.id}-${Date.now()}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'status_views', filter: `status_id=eq.${s.id}` }, load).subscribe()
      return () => { live = false; void supabase.removeChannel(ch) }
    }
    void supabase.from('status_views').upsert({ status_id: s.id }, { onConflict: 'status_id,viewer_id', ignoreDuplicates: true })
    return undefined
  }, [s.id, mine])
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setViewer(null); if (e.key === 'ArrowLeft') next(); if (e.key === 'ArrowRight') prev() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) })
  const p = people[s.user_id]
  const caption = s.media_kind && !['📷', '🎬'].includes(s.body)
  return <div className="status-viewer" role="dialog" aria-label="عرض الحالة"><div className="status-bars">{viewer.list.map((x, i) => <span key={x.id}><i style={{ transform: `scaleX(${i < viewer.index ? 1 : i === viewer.index ? progress : 0})` }} /></span>)}</div>
    <header><Avatar name={label(p)} small src={avatars[s.user_id]} /><div><b>{mine ? 'حالتي' : label(p)}</b><small>{timeLabel(s.created_at)}</small></div><IconButton label={paused ? 'تشغيل' : 'إيقاف مؤقت'} onClick={() => setPaused(!paused)}>{paused ? <Play /> : <Pause />}</IconButton>{mine && <IconButton label="تعديل الحالة" onClick={() => setEditing(s.body)}><Pencil /></IconButton>}{mine && <IconButton label="حذف الحالة" onClick={() => onDelete(s)}><Trash2 /></IconButton>}<IconButton label="إغلاق" onClick={() => setViewer(null)}><X /></IconButton></header>
    <div className="status-stage" onPointerDown={() => setPaused(true)} onPointerUp={() => setPaused(false)} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); if (e.clientX - r.left > r.width / 2) prev(); else next() }}>{s.media_kind === 'image' ? (url ? <img src={url} alt="" /> : null) : s.media_kind === 'video' ? (url ? <video src={url} autoPlay playsInline ref={v => { if (v) { if (hold) v.pause(); else void v.play().catch(() => undefined) } }} onTimeUpdate={e => { const v = e.currentTarget; if (v.duration) setProgress(v.currentTime / v.duration) }} onEnded={next} /> : null) : <div className="status-text">{s.body}</div>}{caption && <p className="status-caption">{s.body}</p>}</div>
    {editing !== null && <form className="status-edit" onSubmit={async e => { e.preventDefault(); if (editing.trim() && await onEdit(s, editing.trim())) { viewer.list[viewer.index] = { ...s, body: editing.trim() }; setEditing(null) } }}><input autoFocus maxLength={700} value={editing} onChange={e => setEditing(e.target.value)} aria-label="نص الحالة" /><Button type="submit">حفظ</Button><Button type="button" variant="secondary" onClick={() => setEditing(null)}>إلغاء</Button></form>}
    {mine ? <footer><Button variant="secondary" onClick={() => setShowViews(!showViews)}><Eye /> {views.length} مشاهدة</Button></footer> : <form className="status-reply" onSubmit={e => { e.preventDefault(); if (reply.trim()) { void onReply(s.user_id, reply.trim(), s); setReply(''); setTyping(false) } }}><input placeholder="رد أو علّق على الحالة…" maxLength={500} value={reply} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} onChange={e => setReply(e.target.value)} aria-label="رد على الحالة" />{reply.trim() ? <Button size="icon" type="submit" aria-label="إرسال الرد"><Send /></Button> : <Button size="icon" type="button" variant="ghost" aria-label="إعجاب" className={liked ? 'liked' : ''} onClick={() => { if (!liked) { setLiked(true); void onLike(s.user_id, s) } }}><Heart fill={liked ? 'currentColor' : 'none'} /></Button>}</form>}
    {mine && showViews && <div className="views-sheet"><h3>شاهدها {views.length}</h3>{views.map(v => <div className="contact-row compact" key={v.viewer_id}><Avatar name={label(people[v.viewer_id])} small src={avatars[v.viewer_id]} /><span className="contact-copy"><b>{label(people[v.viewer_id])}</b><small>{timeLabel(v.viewed_at)}</small></span></div>)}{!views.length && <p className="subtle">لم يشاهدها أحد بعد.</p>}</div>}</div>
}

function Empty({ icon: Icon, title, text, action, onAction }: { icon: LucideIcon; title: string; text: string; action?: string; onAction?: () => void }) { return <div className="empty-state"><div><Icon /></div><h3>{title}</h3><p>{text}</p>{action && <Button onClick={onAction}>{action} <Plus /></Button>}</div> }

function VoicePlayer({ url }: { url: string }) {
  const a = useRef<HTMLAudioElement>(null); const [playing, setPlaying] = useState(false); const [t, setT] = useState(0); const [d, setD] = useState(0)
  const fmt = (x: number) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`
  const bars = useMemo(() => Array.from({ length: 28 }, (_, i) => 30 + Math.abs(Math.sin(i * 1.7 + url.length)) * 70), [url])
  const pct = d ? t / d : 0
  return <div className="voice-player" dir="ltr">
    <audio ref={a} src={url} preload="metadata" onLoadedMetadata={e => setD(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)} onTimeUpdate={e => setT(e.currentTarget.currentTime)} onEnded={() => { setPlaying(false); setT(0) }} />
    <button type="button" className="voice-play" aria-label={playing ? 'إيقاف' : 'تشغيل'} onClick={() => { const el = a.current; if (!el) return; if (el.paused) { void el.play(); setPlaying(true) } else { el.pause(); setPlaying(false) } }}>{playing ? <Pause /> : <Play />}</button>
    <div className="voice-wave" onClick={e => { const el = a.current; if (!el || !d) return; const r = e.currentTarget.getBoundingClientRect(); el.currentTime = ((e.clientX - r.left) / r.width) * d }}>{bars.map((h, i) => <span key={i} style={{ height: `${h}%` }} className={i / bars.length <= pct ? 'on' : ''} />)}</div>
    <span className="voice-time">{fmt(playing || t ? t : d)}</span>
  </div>
}

function AiPanel({ context, onUse }: { context: string; onUse: (t: string) => void }) {
  const [q, setQ] = useState(''); const [a, setA] = useState(''); const [busy, setBusy] = useState(false)
  async function run(mode: string, question = '') { setBusy(true); setA(''); try { const r = await askFluxAi({ data: { mode, question, context } }); setA(r.answer) } catch { toast.error('تعذر الوصول للمساعد الآن') } setBusy(false) }
  return <div className="ai-panel">
    <div className="ai-chips"><Button variant="outline" size="sm" disabled={busy} onClick={() => void run('summary')}>لخّص المحادثة</Button><Button variant="outline" size="sm" disabled={busy} onClick={() => void run('reply')}>اقترح رداً</Button><Button variant="outline" size="sm" disabled={busy} onClick={() => void run('translate')}>ترجم آخر رسالة</Button></div>
    <textarea className="standalone-input" maxLength={1000} placeholder="اسأل المساعد أي شيء…" value={q} onChange={e => setQ(e.target.value)} />
    <Button disabled={busy || !q.trim()} onClick={() => void run('ask', q)}>{busy ? 'يفكّر…' : 'اسأل'}</Button>
    {a && <div className="ai-answer"><p>{a}</p><Button size="sm" variant="ghost" onClick={() => onUse(a)}>استخدمه كرسالة</Button></div>}
  </div>
}
