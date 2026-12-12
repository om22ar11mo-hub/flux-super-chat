import { useCallback, useEffect, useRef, useMemo } from 'react'
import { supabase } from '@/integrations/supabase/client'
import { toast } from 'sonner'
import { applyTextScale, getAppearance } from '@/lib/flux/appearance'
import { signedUrl, peekSigned } from '@/lib/flux/media'
import { isMentionOf } from './msg-extras'
import { startAccountSync } from '@/lib/flux/accounts'
import { useFolders } from '@/lib/flux/folders'
import { useUnlockedFolders } from '@/lib/flux/folder-lock'
import { startDeviceHeartbeat, getDeviceKey } from '@/lib/flux/device'
import { startExtras } from './settings-extras'
import { pendingMsgs, decorate, recentFor, hasPendingUpload, getThreadSnap, putThreadSnap } from '@/lib/flux/pending'
import { markLoaded } from '@/lib/flux/loaded'
import { Person, sbx, Conv, label, friendlyBody, Friendship, Status, Community, msgCols, isColErr, MSG_COLS_BASE, Msg, Reaction, markReadSrv } from './messenger-part-1'
import type { Part1 } from './messenger-part-1'
import { readReceiptsOn, syncPrivacy } from '@/lib/flux/privacy'
import { rpcLoose } from '@/lib/flux/rpc'
import { createSingleFlight } from '@/lib/flux/single-flight'
import { markDelivered, startPresenceHeartbeat } from '@/lib/flux/presence'

const declinedSeen = new Set<string>()

/** Messenger logic, part 2 of 3. */
export function useMessengerPart2(prev: Part1) {
  const { user, adminConvs, savedRef, setViewedIds, setPeople, setMe, setConvPaths, setAdminConvs, setAvatars, setCommunities, selectedRef, setConvs, setFriendships, setStatuses, setCalls, taRef, input, search, vault, setSearch, setVaultOpen, selectedId, setSelectedId, loadErr, setMessages, setReactions, setReads, setDelivs, selfId, openLastRead, convs, setMentionIds, setReplyTo, setShowDown, setNewBelow, messages, me, bottom, friendships, people, avatars, prefs, filter } = prev



  const loadFails = useRef(0)
  const threadSig = useRef({ cid: '', sig: '', at: 0 })
  const retryTimer = useRef<number | undefined>(undefined)
  const loadDataRef = useRef<() => Promise<void>>(async () => undefined)
  const flight = useRef<{ uid: string; run: () => Promise<void> } | null>(null)
  const peopleRef = useRef(people); peopleRef.current = people
  const resubRef = useRef<(() => void) | null>(null)
  /** A failed load must never blank the list: keep what is shown and try again a little later. */
  const retryLoad = () => {
    loadFails.current += 1
    if (loadFails.current > 6) return
    window.clearTimeout(retryTimer.current)
    retryTimer.current = window.setTimeout(() => void loadDataRef.current(), Math.min(1000 * loadFails.current, 5000))
  }
  /**
   * Load the chat list. Fast on purpose:
   *  - everything that does not depend on something else is asked at the same time (it was a long one-after-another chain),
   *  - the list and names are shown as soon as they are ready; photos are signed after that and never block the screen,
   *  - while one load is running, extra calls (every new message used to start a full reload) are merged into ONE more run.
   */
  const loadData = useCallback(async () => {
    if (!user) return
    // one load at a time; a load stuck on a dead connection (phone slept) is abandoned after 8 s instead of blocking every later refresh forever
    if (!flight.current || flight.current.uid !== user.id) {
      const uid0 = user.id
      flight.current = { uid: uid0, run: createSingleFlight(isCurrent => runLoad(uid0, isCurrent), 8000) }
    }
    await flight.current.run()
    async function runLoad(uid: string, isCurrent: () => boolean) {
    void syncPrivacy(uid)
    void (async () => { try { await (supabase as unknown as { rpc: (f: string) => PromiseLike<unknown> }).rpc('flux_expire_suspensions') } catch { /* v6 SQL not installed yet */ } })()
    const savedP = savedRef.current ? Promise.resolve({ data: savedRef.current as string | null }) : supabase.rpc('start_flux_conversation', { peer: uid })
    const [saved, mine, convRows, fr, comm, cm, st, cl, sv, lastMsgs, vc, nk, gp, am, rc, rx] = await Promise.all([
      savedP,
      supabase.from('conversation_members').select('conversation_id,favorite,last_read_at').eq('user_id', uid),
      supabase.from('conversations').select('id,title,kind,created_by'),
      supabase.from('friendships').select('*'),
      supabase.from('communities').select('*').eq('status', 'active'),
      supabase.from('community_members').select('community_id,user_id'),
      supabase.from('statuses').select('*').gt('expires_at', new Date().toISOString()).order('created_at'),
      supabase.from('call_logs').select('*').order('created_at', { ascending: false }).limit(50),
      supabase.from('status_views').select('status_id').eq('viewer_id', uid),
      supabase.from('messages').select('id,conversation_id,body,sender_id,created_at').order('created_at', { ascending: false }).limit(500),
      sbx.from('conversations').select('id').eq('verified', true),
      sbx.from('contact_names').select('contact_id,name').eq('owner_id', uid),
      sbx.from('conversations').select('id,avatar_path').not('avatar_path', 'is', null),
      sbx.from('conversation_members').select('conversation_id').eq('user_id', uid).eq('role', 'admin'),
      rpcLoose('flux_room_counts', {}),
      sbx.from('message_reactions').select('message_id,user_id,emoji,created_at').order('created_at', { ascending: false }).limit(150),
    ])
    if (!isCurrent()) return
    // a failed request must not wipe the list (it used to show an empty / old list until the next event)
    if (convRows.error || mine.error || lastMsgs.error) { retryLoad(); return }
    loadFails.current = 0
    markDelivered() // this phone now has everything that was sent to it
    if (saved.data) savedRef.current = saved.data as string
    setViewedIds(prev => { const n = new Set((sv.data ?? []).map(x => x.status_id as string)); prev.forEach(x => n.add(x)); return n })
    const ids = (convRows.data ?? []).map(c => c.id)
    type MemberRow = { conversation_id: string; user_id: string; last_read_at?: string | null; delivered_at?: string | null }
    let allMembers: { data: MemberRow[] | null; error?: unknown } = ids.length ? await sbx.from('conversation_members').select('conversation_id,user_id,last_read_at,delivered_at').in('conversation_id', ids) : { data: [] }
    const deliveredOk = !allMembers.error // false until the v14 SQL adds the delivered_at column
    if (!deliveredOk) allMembers = await sbx.from('conversation_members').select('conversation_id,user_id,last_read_at').in('conversation_id', ids)

    const personIds = new Set<string>([uid])
    allMembers.data?.forEach(m => personIds.add(m.user_id))
    fr.data?.forEach(f => { personIds.add(f.requester_id); personIds.add(f.addressee_id) })
    st.data?.forEach(s => personIds.add(s.user_id))
    cl.data?.forEach(c => { personIds.add(c.caller_id); personIds.add(c.recipient_id) })

    // `verified` comes from the v9 SQL; until it is installed the plain list is used
    let profs = await sbx.from('profiles').select('id,username,display_name,avatar_url,public_id,verified').in('id', [...personIds])
    if (profs.error) profs = await sbx.from('profiles').select('id,username,display_name,avatar_url,public_id').in('id', [...personIds])
    if (!isCurrent()) return
    const vconv = new Set<string>(((vc.data ?? []) as { id: string }[]).map(x => x.id))
    const map: Record<string, Person> = {}
    const nick: Record<string, string> = {}
    ;((nk.data ?? []) as { contact_id: string; name: string }[]).forEach(x => { nick[x.contact_id] = x.name })
    ;((profs.data ?? []) as Person[]).forEach(p => { map[p.id] = nick[p.id] && p.id !== uid ? { ...p, display_name: nick[p.id]! } : p })
    setPeople(prev => JSON.stringify(prev) === JSON.stringify(map) ? prev : map)
    setMe(prev => (prev && JSON.stringify(prev) === JSON.stringify(map[uid]) ? prev : map[uid] ?? null))

    const paths: Record<string, string> = {}
    ;((gp.data ?? []) as { id: string; avatar_path: string }[]).forEach(g => { paths[g.id] = g.avatar_path })
    setConvPaths(prev => JSON.stringify(prev) === JSON.stringify(paths) ? prev : paths)
    setAdminConvs(new Set(((am.data ?? []) as { conversation_id: string }[]).map(x => x.conversation_id)))

    // member counts come from the server (a channel hides its members, so counting rows here would give 1)
    const counts = new Map<string, number>()
    if (!rc.error) ((rc.data ?? []) as { community_id: string; n: number }[]).forEach(x => counts.set(x.community_id, Number(x.n)))
    const commList = (comm.data ?? []).map(c => ({ ...c, members: counts.get(c.id) ?? (cm.data ?? []).filter(m => m.community_id === c.id).length, joined: (cm.data ?? []).some(m => m.community_id === c.id && m.user_id === uid) }))
    setCommunities(commList)

    // newest reaction per chat: it counts as the latest thing that happened there (like a new message)
    const msgById = new Map((lastMsgs.data ?? []).map(m => [m.id as string, m]))
    const reactByConv = new Map<string, { who: string; emoji: string; at: string; body: string }>()
    ;((rx.data ?? []) as { message_id: string; user_id: string; emoji: string; created_at: string }[]).forEach(r => {
      const m = msgById.get(r.message_id)
      if (!m || reactByConv.has(m.conversation_id as string)) return
      reactByConv.set(m.conversation_id as string, { who: r.user_id === uid ? 'أنت' : label(map[r.user_id]), emoji: r.emoji, at: r.created_at, body: friendlyBody(m.body as string).slice(0, 40) })
    })
    const showSeen = readReceiptsOn(uid)
    const list: Conv[] = (convRows.data ?? []).filter(c => (mine.data ?? []).some(m => m.conversation_id === c.id)).map(c => {
      const members = (allMembers.data ?? []).filter(m => m.conversation_id === c.id).map(m => m.user_id)
      const myRow = mine.data?.find(m => m.conversation_id === c.id)
      const msgs = (lastMsgs.data ?? []).filter(m => m.conversation_id === c.id)
      const last = msgs[0]
      const others = (allMembers.data ?? []).filter(m => m.conversation_id === c.id && m.user_id !== uid) as { last_read_at?: string | null; delivered_at?: string | null }[]
      const reaction = reactByConv.get(c.id)
      const reactionNewer = !!reaction && (!last || reaction.at > last.created_at)
      const pid = c.kind === 'direct' ? members.find(x => x !== uid) : undefined
      const call = pid ? (cl.data ?? []).find(x => (x.caller_id === pid && x.recipient_id === uid) || (x.caller_id === uid && x.recipient_id === pid)) : undefined
      const callNewer = !!call && (!last || call.created_at > last.created_at) && (!reaction || call.created_at > reaction.at)
      const callText = call ? (() => { const secs = call.duration_seconds ?? 0; const v = call.kind === 'video'; const out = call.caller_id === uid; const done = secs > 0 || call.status === 'completed' || call.status === 'answered'; return `${v ? '📹' : '📞'} ${done ? `مكالمة ${v ? 'فيديو' : 'صوتية'} · ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : out ? `مكالمة ${v ? 'فيديو' : 'صوتية'} · ما ردّش` : `مكالمة ${v ? 'فيديو' : 'صوتية'} فايتة`}` })() : ''
      const lastMine = !reactionNewer && !callNewer && !!last && last.sender_id === uid
      const lastSeen = lastMine && showSeen && others.some(o => !!o.last_read_at && o.last_read_at >= last!.created_at)
      const lastDelivered = !deliveredOk || lastSeen || (lastMine && others.some(o => (!!o.delivered_at && o.delivered_at >= last!.created_at) || (!!o.last_read_at && o.last_read_at >= last!.created_at)))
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
        lastMine, lastSeen, lastDelivered,
        lastBody: callNewer ? callText : reactionNewer && !callNewer ? `${reaction!.who} تفاعل ${reaction!.emoji} على «${reaction!.body}»` : last ? `${c.kind === 'group' && last.sender_id !== uid ? label(map[last.sender_id]) + ': ' : ''}${friendlyBody(last.body)}` : (c.kind === 'direct' && !peerId ? 'أرسل رسائل لنفسك واحفظها هنا' : 'ابدأ المحادثة'),
        lastAt: callNewer ? call!.created_at : reactionNewer ? reaction!.at : (last?.created_at ?? ''),
        unread: c.id === selectedRef.current ? 0 : msgs.filter(m => m.sender_id !== uid && myRow?.last_read_at && m.created_at > myRow.last_read_at).length,
        mentions: c.id === selectedRef.current ? 0 : msgs.filter(m => m.sender_id !== uid && myRow?.last_read_at && m.created_at > myRow.last_read_at && isMentionOf(m.body ?? '', map[uid]?.username)).length,
        lastRead: myRow?.last_read_at ?? undefined,
        communityId: community?.id,
        channel: community?.kind === 'channel',
        writeMode: (community as { write_mode?: string } | undefined)?.write_mode ?? undefined,
        visibility: (community as { visibility?: string } | undefined)?.visibility ?? undefined,
        ownerId: community?.owner_id ?? (c as { created_by?: string }).created_by,
        verified: vconv.has(c.id) || !!(peerId && c.kind === 'direct' && map[peerId]?.verified)
      }
    }).sort((a, b) => (b.self ? 1 : 0) - (a.self ? 1 : 0) || b.lastAt.localeCompare(a.lastAt))

    if (saved.data && !list.some(c => c.id === saved.data)) {
      list.unshift({ id: saved.data, kind: 'direct', title: null, members: [uid], self: true, favorite: false, lastBody: 'أرسل رسائل لنفسك واحفظها هنا', lastAt: '', unread: 0 })
    }
    if (saved.data && !list.some(c => c.id === saved.data)) {
      list.unshift({ id: saved.data as string, kind: 'direct', title: null, members: [uid], self: true, favorite: false, lastBody: 'أرسل رسائل لنفسك واحفظها هنا', lastAt: '', unread: 0 })
    }
    setConvs(list)
    markLoaded()
    // الطرف اللي بعت الطلب بيعرف إنه اتّرفض (مرة واحدة) وبعدها الصف بيتمسح عشان يقدر يبعت تاني لو عايز
    const frRows = (fr.data ?? []) as Friendship[]
    for (const f of frRows) {
      if (f.status !== 'declined' || f.requester_id !== uid || declinedSeen.has(f.id)) continue
      declinedSeen.add(f.id)
      const who = map[f.addressee_id] as { display_name?: string | null; username?: string | null } | undefined
      toast(`${who?.display_name || who?.username || 'المستخدم'} رفض طلب الصداقة`)
      void supabase.from('friendships').delete().eq('id', f.id).then(() => undefined)
    }
    setFriendships(frRows.filter(f => f.status !== 'declined'))
    setStatuses((st.data ?? []) as Status[])
    setCalls((cl.data ?? []) as { id: string; caller_id: string; recipient_id: string; status: string; created_at: string; kind?: string | null; started_at?: string | null; answered_at?: string | null; ended_at?: string | null; duration_seconds?: number | null }[])

    // photos last: the ones already signed show at once, the rest fill in without blocking anything
    const av: Record<string, string> = {}
    const pending: Promise<void>[] = []
    const addAv = (key: string, path: string | null | undefined) => {
      if (!path) return
      const hit = peekSigned('avatars', path)
      if (hit) { av[key] = hit; return }
      pending.push(signedUrl('avatars', path).then(u => { if (u) av[key] = u }))
    }
    Object.values(map).forEach(p => addAv(p.id, p.avatar_url))
    Object.entries(paths).forEach(([cid, path]) => addAv('c:' + cid, path))
    setAvatars(prev => ({ ...prev, ...av }))
    if (pending.length) await Promise.all(pending)
    if (!isCurrent()) return
    setAvatars(prev => JSON.stringify(prev) === JSON.stringify(av) ? prev : av)
    try { localStorage.setItem('flux-cache:' + uid, JSON.stringify({ convs: list, people: map, communities: commList, statuses: st.data ?? [], friendships: fr.data ?? [], avatars: av, at: Date.now() })) } catch { /* storage full or unavailable */ }
    }
  }, [user])
  loadDataRef.current = loadData


  useEffect(() => { void loadData() }, [loadData])


  // show the last known data immediately, then refresh in the background
  useEffect(() => {
    if (!user) return
    try {
      const c = JSON.parse(localStorage.getItem('flux-cache:' + user.id) ?? 'null') as { convs?: Conv[]; people?: Record<string, Person>; communities?: Community[]; statuses?: Status[]; friendships?: Friendship[]; avatars?: Record<string, string>; at?: number } | null
      if (!c) return
      if (c.avatars && c.at && Date.now() - c.at < 20 * 3600 * 1000) setAvatars(prev => Object.keys(prev).length ? prev : c.avatars!)
      if (c.convs) setConvs(prev => prev.length ? prev : c.convs!)
      if (c.people) setPeople(prev => Object.keys(prev).length ? prev : c.people!)
      if (c.communities) setCommunities(prev => prev.length ? prev : c.communities!)
      if (c.statuses) setStatuses(prev => prev.length ? prev : c.statuses!)
      if (c.friendships) setFriendships(prev => prev.length ? prev : c.friendships!)
    } catch { /* ignore a broken cache */ }
  }, [user?.id])
 // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => startAccountSync(), [])
  useEffect(() => { applyTextScale(getAppearance().fontScale) }, [])
  useEffect(() => { if (!user?.id) return; return startDeviceHeartbeat() }, [user?.id])
  useEffect(() => { if (!user?.id) return; return startPresenceHeartbeat() }, [user?.id])
  useEffect(() => startExtras(), [])
  // warn the other devices of this account when a new device signs in
  useEffect(() => {
    if (!user?.id) return
    const ch = supabase.channel(`secev:${user.id}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'security_events', filter: `user_id=eq.${user.id}` }, (p: { new: unknown }) => {
      const e = p.new as { kind?: string; label?: string; device_key?: string }
      if (e.kind !== 'new_device' || e.device_key === getDeviceKey()) return
      toast.warning(`تم تسجيل دخول لحسابك من جهاز جديد: ${e.label || 'جهاز'}. لو مش أنت، افتح الإعدادات > الخصوصية واخرج من باقي الأجهزة وغيّر الباسورد.`, { duration: 15000 })
    }).subscribe()
    return () => { void supabase.removeChannel(ch) }
  }, [user?.id])


  // the message box grows with the text (like WhatsApp), up to a limit
  useEffect(() => { const t = taRef.current; if (t) { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 168) + 'px' } }, [input])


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
    // the receipts query does not depend on the messages: run both at the same time (one round trip less on every refresh)
    const membersP = Promise.resolve(sbx.from('conversation_members').select('user_id,receipt_read_at,delivered_at').eq('conversation_id', cid)) as Promise<{ data: { user_id: string; receipt_read_at?: string | null; last_read_at?: string | null; delivered_at?: string | null }[] | null; error?: unknown }>
    let r = await supabase.from('messages').select(msgCols.value).eq('conversation_id', cid).order('created_at', { ascending: false }).limit(200)
    if (r.error && isColErr(r.error) && msgCols.value !== MSG_COLS_BASE) { msgCols.value = MSG_COLS_BASE; r = await supabase.from('messages').select(msgCols.value).eq('conversation_id', cid).order('created_at', { ascending: false }).limit(200) }
    if (r.error) { loadErr(`تعذر تحميل الرسائل: ${r.error.message}`); return }
    const list = ((r.data ?? []) as unknown as Msg[]).reverse()
    const ids = list.map(m => m.id)
    const [h, re] = ids.length ? await Promise.all([
      supabase.from('message_hidden').select('message_id').in('message_id', ids),
      supabase.from('message_reactions').select('message_id,user_id,emoji').in('message_id', ids)
    ]) : [{ data: [] as { message_id: string }[] }, { data: [] as Reaction[] }]
    // what others may see: receipt_read_at (v9 SQL). Without that column the old last_read_at is used.
    type ThreadMember = { user_id: string; receipt_read_at?: string | null; last_read_at?: string | null; delivered_at?: string | null }
    let rm: { data: ThreadMember[] | null; error?: unknown } = await membersP
    const delivOk = !rm.error // the delivered_at column comes with the v14 SQL
    if (!delivOk) rm = await sbx.from('conversation_members').select('user_id,receipt_read_at').eq('conversation_id', cid)
    const viaReceipt = !rm.error
    if (!viaReceipt) rm = await sbx.from('conversation_members').select('user_id,last_read_at').eq('conversation_id', cid)
    if (selectedRef.current !== cid) return
    const hidden = new Set((h.data ?? []).map(x => x.message_id))
    const g: Record<string, Reaction[]> = {}
    ;(re.data ?? []).forEach(x => { (g[x.message_id] ??= []).push(x) })
    const shown = list.filter(m => !hidden.has(m.id)).map(decorate)
    const have = new Set(shown.map(x => x.id))
    // keep what was just sent from this phone even if this refresh started before the server had it (no vanish / reappear)
    const recent = recentFor(cid, have); recent.forEach(m => have.add(m.id))
    const waiting = [...pendingMsgs.values()].filter(m => m.conversation_id === cid && !have.has(m.id))
    const finalList = [...shown, ...recent, ...waiting]
    // receipts off = you do not see anyone's "seen" either (same rule as WhatsApp)
    const readsNow = selfId.current && !readReceiptsOn(selfId.current) ? [] : (rm.data ?? []).filter(x => x.user_id !== selfId.current).map(x => (viaReceipt ? x.receipt_read_at : x.last_read_at) ?? '')
    const delivNow = delivOk ? (rm.data ?? []).filter(x => x.user_id !== selfId.current).map(x => x.delivered_at ?? '') : null
    // the background refresh runs every few seconds: if nothing changed, do not rebuild the whole message list (that was the heavy feeling)
    const sig = JSON.stringify([finalList, g, readsNow, delivNow])
    const prevSig = threadSig.current
    if (prevSig.cid === cid && prevSig.sig === sig && Date.now() - prevSig.at < 20000) return
    threadSig.current = { cid, sig, at: Date.now() }
    setMessages(finalList)
    setReactions(g)
    setReads(readsNow)
    setDelivs(delivNow)
    if (selfId.current) putThreadSnap(selfId.current, cid, { messages: finalList, reactions: g, reads: readsNow, delivs: delivNow })
  }, [])


  useEffect(() => {
    if (!user) return
    let t: number | undefined; let tt: number | undefined
    const later = (ms = 1200) => { window.clearTimeout(t); t = window.setTimeout(() => void loadData(), ms) }
    const thread = () => { window.clearTimeout(tt); tt = window.setTimeout(() => { if (selectedRef.current) void loadThread(selectedRef.current) }, 120) }
    // events that happened while the connection was down are never replayed: after every re-connect, fetch what was missed
    const catchUp = () => { void loadData(); if (selectedRef.current) void loadThread(selectedRef.current) }
    let ch: ReturnType<typeof supabase.channel> | null = null
    let seenSubscribed = false
    const open = () => {
    if (ch) void supabase.removeChannel(ch)
    ch = supabase.channel(`flux-live-${user.id}-${Date.now()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, payload => {
        const m = payload.new as Msg
        if (m.sender_id !== user.id && (m.conversation_id !== selectedRef.current || document.visibilityState !== 'visible')) window.dispatchEvent(new CustomEvent('flux:incoming', { detail: { id: m.id, kind: 'chat', convId: m.conversation_id, senderId: m.sender_id, body: m.body } }))
        if (m.conversation_id === selectedRef.current) {
          // my own upload that is still being confirmed adds its real bubble by itself (otherwise it would show twice for a moment)
          if (!(m.sender_id === user.id && hasPendingUpload(m.conversation_id))) setMessages(ms => ms.some(x => x.id === m.id) ? ms : [...ms, decorate(m)])
          if (m.sender_id !== user.id && document.visibilityState === 'visible') void markReadSrv(m.conversation_id, user.id)
          if (m.sender_id !== user.id) markDelivered([m.conversation_id])
        }
        // the chat list shows the new message right away; the full reload a moment later only corrects details
        setConvs(cs => {
          const i = cs.findIndex(c => c.id === m.conversation_id)
          if (i < 0) return cs
          const c = cs[i]!
          const mineMsg = m.sender_id === user.id
          const looking = m.conversation_id === selectedRef.current && document.visibilityState === 'visible'
          const who = c.kind === 'group' && !mineMsg ? label(peopleRef.current[m.sender_id]) + ': ' : ''
          const upd = { ...c, lastBody: who + friendlyBody(m.body), lastAt: m.created_at, lastMine: mineMsg, lastSeen: false, lastDelivered: false, unread: mineMsg || looking ? 0 : (c.unread ?? 0) + 1 }
          const next = [...cs.slice(0, i), upd, ...cs.slice(i + 1)]
          return next.sort((a, b) => (b.self ? 1 : 0) - (a.self ? 1 : 0) || b.lastAt.localeCompare(a.lastAt))
        })
        later(1500)
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages' }, payload => {
        const m = payload.new as Msg
        if (m.conversation_id === selectedRef.current) setMessages(ms => ms.map(x => x.id === m.id ? { ...x, ...m } : x))
        later()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions' }, thread)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, () => later())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions' }, () => later())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'statuses' }, () => later())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'status_views' }, () => later())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'conversation_members' }, () => later())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversation_members' }, payload => {
        const r = payload.new as { conversation_id: string; user_id: string }
        if (r.conversation_id === selectedRef.current && r.user_id !== user.id) thread()
      }).subscribe(status => { if (status === 'SUBSCRIBED') { if (seenSubscribed) catchUp(); seenSubscribed = true } })
    }
    open()
    resubRef.current = open

    let tick = 0
    const poll = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      // live connection up: the poll is only a safety net (every 9 s); connection down: every 3 s
      tick += 1
      if (!supabase.realtime.isConnected() || tick % 3 === 0) thread()
      // no live connection (weak signal / phone just woke): do not wait for an event that will never come
      if (!supabase.realtime.isConnected()) void loadData()
    }, 3000)
    return () => { window.clearTimeout(t); window.clearTimeout(tt); window.clearInterval(poll); resubRef.current = null; if (ch) void supabase.removeChannel(ch) }
  }, [user, loadData, loadThread])


  useEffect(() => {
    if (!selectedId || !user) return
    openLastRead.current = convs.find(c => c.id === selectedId)?.lastRead; setMentionIds([])
    const snap = getThreadSnap(user.id, selectedId) // last messages of this chat are shown at once; fresh ones replace them a moment later
    setMessages(snap?.messages ?? []); setReactions(snap?.reactions ?? {}); setReads(snap?.reads ?? []); setDelivs(snap?.delivs === undefined ? [] : snap.delivs); threadSig.current = { cid: '', sig: '', at: 0 }; setReplyTo(null); void loadThread(selectedId)
    const cid = selectedId; const uid = user.id
    setConvs(cs => cs.map(c => c.id === cid ? { ...c, unread: 0 } : c))
    if (document.visibilityState === 'visible') void markReadSrv(cid, uid).then(() => loadData())
  }, [selectedId, user, loadThread, loadData])


  // coming back to the app (or the network returning) = refresh the list and the open chat by itself,
  // and mark the open chat read now (never while the app is in the background)
  useEffect(() => {
    if (!user) return
    let last = 0
    let hiddenAt = 0
    const vis = () => {
      if (document.visibilityState !== 'visible') { hiddenAt = Date.now(); return }
      const now = Date.now(); if (now - last < 800) return; last = now
      // after the phone slept the old socket is usually dead: open a fresh live connection (its first answer also fetches what was missed)
      if ((hiddenAt && now - hiddenAt > 4000) || !supabase.realtime.isConnected()) resubRef.current?.()
      hiddenAt = 0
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
// a channel, or a room whose owner limited writing to admins: only the owner and the admins can write
const isChannelReadOnly = !!selected?.communityId && (!!selected.channel || selected.writeMode === 'admins') && selected.ownerId !== user?.id && !adminConvs.has(selected.id)

const { folders } = useFolders(user?.id)
const unlockedFolders = useUnlockedFolders()
  const filtered = useMemo(() => {
  let list = convs.filter(c => !prefs.hidden.includes(c.id) && !vault.hidden.includes(c.id))
  // محادثات المجلدات المقفولة بتختفي من كل مكان بره المجلد، وجوه المجلد بتظهر بس لما يتفتح
  const lockedFs = folders.filter(f => f.lock)
  if (lockedFs.length) {
    const inLocked = new Set(lockedFs.flatMap(f => f.conv_ids))
    const cur = filter.startsWith('folder:') ? lockedFs.find(f => f.id === filter.slice(7)) : undefined
    const visible = new Set(cur && unlockedFolders.has(cur.id) ? cur.conv_ids : [])
    list = list.filter(c => !inLocked.has(c.id) || visible.has(c.id))
  }
  list = filter === 'archived' ? list.filter(c => prefs.archived.includes(c.id)) : list.filter(c => !prefs.archived.includes(c.id))
  if (filter === 'unread') list = list.filter(c => c.unread > 0)
  else if (filter === 'favorites') list = list.filter(c => c.favorite)
  else if (filter === 'groups') list = list.filter(c => c.kind === 'group')
  else if (filter.startsWith('folder:')) { const fo = folders.find(x => x.id === filter.slice(7)); list = fo ? list.filter(c => fo.conv_ids.includes(c.id)) : list }
  if (search.trim()) { const q = search.toLowerCase(); list = list.filter(c => convName(c).toLowerCase().includes(q)) }
  return [...list].sort((a, b) => (prefs.pinned.includes(b.id) ? 1 : 0) - (prefs.pinned.includes(a.id) ? 1 : 0))
}, [convs, filter, search, prefs, vault.hidden, folders, unlockedFolders])

  return { loadData, loadThread, messagesAreaRef, isNearBottomRef, handleScroll, prevCount, scrollDown, friends, incoming, convName, convAvatar, selected, prevSel, isChannelReadOnly, filtered }
}

export type Part2 = ReturnType<typeof useMessengerPart2>
