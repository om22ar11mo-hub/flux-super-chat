import { supabase } from '@/integrations/supabase/client'
import { isStickerBody, STORY_TOKEN, captionOf } from './msg-extras'
import { FxVideoFromPath } from './video-player'
import type { LucideIcon } from 'lucide-react'
import { MessageCircle, Square, UsersRound, Phone, Image, Video, FileText, Music, Camera, MapPin, Plus } from 'lucide-react'
import { useSignedUrl } from '@/lib/flux/media'
import { autoDownloadAllowed } from './settings-extras'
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

export type Person = { id: string; username: string; display_name: string | null; avatar_url: string | null; public_id: string; verified?: boolean | null | undefined }

export type Conv = { lastMine?: boolean; lastSeen?: boolean; lastDelivered?: boolean; id: string; kind: string; title: string | null; members: string[]; self?: boolean; peer?: Person | undefined; favorite: boolean; lastBody: string; lastAt: string; unread: number; mentions?: number; lastRead?: string | undefined; communityId?: string | undefined; channel?: boolean; ownerId?: string | undefined; verified?: boolean | undefined; writeMode?: string | undefined; visibility?: string | undefined }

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

export const friendlyBody = (b: string | null | undefined) => { const t = captionOf(b) || (b ?? ''); if (isStickerBody(t)) return '🏷️ ملصق'; if (STORY_TOKEN.test(t)) return '↩️ رد على حالة: ' + t.replace(STORY_TOKEN, '').slice(0, 60); return t }

export function dayLabel(iso: string) {
  const d = new Date(iso); const n = new Date(); const y = new Date(); y.setDate(n.getDate() - 1)
  if (d.toDateString() === n.toDateString()) return 'اليوم'
  if (d.toDateString() === y.toDateString()) return 'أمس'
  return d.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })
}

export const EMOJIS = ['❤️', '😂', '👍', '😮', '😢', '🙏']

export const ALL_EMOJIS = [...'😀😃😄😁😆😅🤣😂🙂🙃😉😊😇🥰😍🤩😘😗😚😙😋😛😜🤪😝🤑🤗🤭🤫🤔🤐🤨😐😑😶😏😒🙄😬😮‍💨🤥😌😔😪🤤😴😷🤒🤕🤢🤮🥵🥶🥴😵🤯🤠🥳😎🤓🧐😕😟🙁😮😯😲😳🥺😦😧😨😰😥😢😭😱😖😣😞😓😩😫🥱😤😡😠🤬😈👿💀💩🤡👻👽🤖😺😸😹😻😼😽🙀😿😾🙈🙉🙊💋💌💘💝💖💗💓💞💕💟❣💔🧡💛💚💙💜🤎🖤🤍💯💢💥💫💦💨💬💭💤👋🤚🖐✋🖖👌🤌🤏✌🤞🤟🤘🤙👈👉👆🖕👇👍👎✊👊🤛🤜👏🙌👐🤲🤝🙏💪🦾👀👁👅👄🌹🌸🌺🌻🌼🌷🍀🔥⭐🌟✨⚡☀🌙🌈☁❄🎉🎊🎁🎈🎂🍰☕🍕🍔🍟⚽🏆🎮🎧🎵🎶📱💻📷🎬📚✅❌⚠❓❗🇪🇬🇸🇦'].filter(c => !/[\u200d\ufe0f]/.test(c))

export type Community = { id: string; name: string; description: string; kind: string; owner_id: string; conversation_id: string | null; members: number; joined: boolean; visibility?: string | null; write_mode?: string | null }

export type Status = { id: string; user_id: string; body: string; media_path: string | null; media_kind: string | null; created_at: string; expires_at?: string | null; bg?: string | null }

export type Friendship = { id: string; requester_id: string; addressee_id: string; status: string; created_at?: string }


export const tabs: { id: string; label: string; icon: LucideIcon }[] = [
  { id: 'chats', label: 'الدردشات', icon: MessageCircle },
  { id: 'status', label: 'الحالات', icon: Square },
  { id: 'communities', label: 'الرومات', icon: UsersRound },
  { id: 'calls', label: 'المكالمات', icon: Phone }
]

export const attachments: { id: string; label: string; icon: LucideIcon; accept: string; color: number; capture?: boolean }[] = [
  { id: 'photo', label: 'صورة', icon: Image, accept: 'image/*,video/*', color: 0 },
  { id: 'video', label: 'فيديو', icon: Video, accept: 'video/*', color: 3 },
  { id: 'document', label: 'مستند', icon: FileText, accept: '.pdf,.doc,.docx,.txt,.zip,.xlsx,.pptx', color: 1 },
  { id: 'audio', label: 'ملف صوتي', icon: Music, accept: 'audio/*', color: 4 },
  { id: 'camera', label: 'كاميرا', icon: Camera, accept: 'image/*,video/*', color: 2, capture: true },
  { id: 'location', label: 'موقع', icon: MapPin, accept: '', color: 4 }
]

export const label = (p?: Person) => p ? (p.display_name || p.username) : 'مستخدم'

const fxLoaded = new Set<string>() // paths the user already chose to download in this session

function TapToLoad({ icon, label, onTap }: { icon: string; label: string; onTap: () => void }) {
  return <button type="button" className="media-placeholder" onClick={onTap} style={{ display: 'grid', placeItems: 'center', gap: 6, width: '100%', minHeight: 140, border: 0, color: 'inherit', cursor: 'pointer' }}><span style={{ fontSize: 30 }}>{icon}</span><small>{label}</small></button>
}

export function MediaImage({ path, local, onOpen }: { path: string; local?: string | undefined; onOpen: (u: string) => void }) {
  const [manual, setManual] = useState(() => fxLoaded.has(path))
  const allowed = !!local || manual || autoDownloadAllowed('image')
  const url = useSignedUrl('attachments', allowed ? path : '', local ?? null)
  if (!allowed) return <TapToLoad icon="📷" label="اضغط لتحميل الصورة" onTap={() => { fxLoaded.add(path); setManual(true) }} />
  if (!url) return <div className="media-placeholder">📷</div>
  return <img src={url} alt="صورة" className="bubble-media-img" decoding="async" draggable={false} onClick={() => onOpen(url)} />
}


export function MediaVideo({ path, local, uploadKey }: { path: string; local?: string | undefined; uploadKey?: string | undefined }) {
  const [manual, setManual] = useState(() => fxLoaded.has(path))
  const allowed = !!local || !!uploadKey || manual || autoDownloadAllowed('video')
  if (!allowed) return <TapToLoad icon="🎬" label="اضغط لتحميل الفيديو" onTap={() => { fxLoaded.add(path); setManual(true) }} />
  return <FxVideoFromPath bucket="attachments" path={path} local={local} uploadKey={uploadKey} />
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

  const [calls, setCalls] = useState<{ id: string; caller_id: string; recipient_id: string; status: string; created_at: string; kind?: string | null; started_at?: string | null; answered_at?: string | null; ended_at?: string | null; duration_seconds?: number | null }[]>([])

  const [reactions, setReactions] = useState<Record<string, Reaction[]>>({})

  const [reads, setReads] = useState<string[]>([])
  const [delivs, setDelivs] = useState<string[] | null>([])

  const isRead = (m: Msg) => reads.length > 0 && reads.every(r => !!r && r >= m.created_at)
  /** null = the delivered column is not installed yet: keep the old look (two grey ticks) */
  const isDelivered = (m: Msg) => delivs === null || (delivs.length > 0 && delivs.every(d => !!d && d >= m.created_at))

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

  const [composer, setComposer] = useState<{ file: File | null; music?: import('./story-tools').MusicPick | null } | null>(null)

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

  return { user, setUser, me, setMe, tab, setTab, filter, setFilter, search, setSearch, convs, setConvs, selectedId, setSelectedId, messages, setMessages, people, setPeople, avatars, setAvatars, friendships, setFriendships, communities, setCommunities, statuses, setStatuses, calls, setCalls, reactions, setReactions, reads, setReads, isRead, delivs, setDelivs, isDelivered, input, setInput, busy, setBusy, modal, setModal, formValue, setFormValue, formExtra, setFormExtra, picked, setPicked, replyTo, setReplyTo, actionFor, setActionFor, viewer, setViewer, showEmoji, setShowEmoji, showAttach, setShowAttach, recSec, setRecSec, showAi, setShowAi, viewedIds, setViewedIds, composer, setComposer, vaultOpen, setVaultOpen, pendingHide, setPendingHide, lightbox, setLightbox, stickerFor, setStickerFor, stickerEdit, setStickerEdit, profileFor, setProfileFor, reportFor, setReportFor, infoFor, setInfoFor, reactionsFor, setReactionsFor, mentionQ, setMentionQ, mentionIds, setMentionIds, taRef, openLastRead, convPaths, setConvPaths, adminConvs, setAdminConvs, swipe, showDown, setShowDown, newBelow, setNewBelow, newUsername, setNewUsername, usernameBusy, setUsernameBusy, usernameErr, setUsernameErr, dark, toggle, tr, dir, prefs, togglePref, lp, rowMenu, setRowMenu, editing, setEditing, levels, setLevels, audioCtx, rafId, navigate, bottom, fileRef, statusFileRef, recorder, recChunks, recTimer, selfId, selectedRef, callState, vault, savedRef, errAt, loadErr }
}

export type Part1 = ReturnType<typeof useMessengerPart1>
