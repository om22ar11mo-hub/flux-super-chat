import { toast } from 'sonner'
import { useState, useRef, useEffect, useMemo } from 'react'
import { usePresenceMap } from '@/lib/flux/presence'
import { IconButton, Avatar, AppMenu } from './primitives'
import { Sparkles, Sun, Moon, Settings, Search, UserPlus, Plus, ChevronLeft, Lock, Bookmark, Radio, UsersRound, Pin, Star, CheckCheck, Check, MessageCircle, ShieldCheck, Type, Camera, Phone, Video, Archive, ArrowDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PushManager } from './push'
import { InboxList, ChatListSkeleton } from './inbox'
import { useFirstLoadDone } from '@/lib/flux/loaded'
import { IncomingBanner } from './incoming-banner'
import { NewPeopleStrip } from './new-people'
import { StoryCircles, StoryHeader } from './story-circles'
import { chatSelect, useChatSelect } from './chat-select'
import { useFolders } from '@/lib/flux/folders'
import { lockedConvIds, useUnlockedFolders } from '@/lib/flux/folder-lock'
import { FolderUnlockSheet } from './folder-lock'
import { FolderJump, folderJump, useFolderJumpOpen } from './folder-jump'
import { Sheet } from './overlays'
import { PullZone } from './pull-zone'
import { ChatSelectBar } from './chat-select-bar'
import { useViewPrefs } from '@/lib/flux/viewprefs'
import { AdminInboxRow } from './admin-inbox'
import { ParentalRequestBanner } from './parental-banner'
import { useVaultEntryVisible } from '@/lib/flux/vault-entry'
import { friendlyBody } from './messenger-part-1'
import type { Conv } from './messenger-part-1'
import type { PointerEvent as RPointerEvent } from 'react'
import { VName, OfficialAvatar, BrandLogo } from './verified'
import { useOfficialId } from '@/lib/flux/official'
import type { Part1 } from './messenger-part-1'
import type { Part2 } from './messenger-part-2'
import type { Part3 } from './messenger-part-3'
import { tabs, label, Empty } from './messenger-part-1'

/** Part 4 of 6: the side rail and the chat list column. */
export function MessengerSidebar({ m }: { m: Part1 & Part2 & Part3 }) {
  const { tr, setTab, setSelectedId, tab, setShowAi, dark, toggle, menuAction, me, avatars, user, selected, openModal, incoming, convs, search, setSearch, filter, setFilter, prefs, setPendingHide, setVaultOpen, vault, filtered, selectedId, openConv, lp, setRowMenu, convName, convAvatar, timeLabel, myStatuses, setViewer, setComposer, statusFileRef, sortedStatusUsers, statusGroups, viewedIds, people, otherStatusUsers, communities, joinCommunity, calls, startCall, setProfileFor } = m
  const sel = useChatSelect()
  const jump = useFolderJumpOpen()
  const [storyMenu, setStoryMenu] = useState<string | null>(null)
  // البحث مخفي لحد ما تسحب لتحت أو تدوس على زر البحث: searchOn بيفتحه ويركّز عليه
  const [searchOn, setSearchOn] = useState(false)
  useEffect(() => { if (searchOn) { const id = window.setTimeout(() => document.getElementById('chat-search')?.focus(), 60); return () => window.clearTimeout(id) } return undefined }, [searchOn])
  const openSearch = () => { setTab('chats'); setSearchOn(true) }
  const hideStory = (id: string) => { const key = 'story:' + id; setStoryMenu(null); if (m.vault.hasPassword) { void m.vault.hide(key); toast.success('اتخفت القصص. هتلاقيها في المنطقة المخفية', { duration: 6000 }) } else { m.setPendingHide(key); m.setVaultOpen(true) } }
  const contentRef = useRef<HTMLDivElement>(null)
  const { folders, patch: patchFolder } = useFolders(user?.id)
  const unlockedF = useUnlockedFolders()
  const [unlockFor, setUnlockFor] = useState<string | null>(null)
  const lockedIds = lockedConvIds(folders, unlockedF)
  // أي تبويب مجلد مقفول بيطلب الفتح الأول؛ ولو اتقفل وانت جواه بنرجّعك لكل المحادثات
  const pickFilter = (id: string) => { const fo = id.startsWith('folder:') ? folders.find(x => x.id === id.slice(7)) : undefined; if (fo?.lock && !unlockedF.has(fo.id)) setUnlockFor(fo.id); else setFilter(id) }
  useEffect(() => { if (filter.startsWith('folder:')) { const fo = folders.find(x => x.id === filter.slice(7)); if (fo?.lock && !unlockedF.has(fo.id)) setFilter('all') } }, [filter, folders, unlockedF]) // eslint-disable-line react-hooks/exhaustive-deps
  const officialId = useOfficialId()
  const vp = useViewPrefs()
  // the official FLUX chat can be hidden, but it comes back by itself when it has something unread
  const shown = vp.hideOfficial && officialId ? filtered.filter(c => !(c.kind === 'direct' && c.peer?.id === officialId && !c.unread)) : filtered
  // long-press on a photo: a DM opens that person's menu (photo, name, call, info); a group opens the chat menu
  const avLp = (c: Conv) => {
    const h = lp(() => { if (c.peer) setProfileFor(c.peer.id); else setRowMenu(c) })
    return { ...h, onPointerDown: (e: RPointerEvent) => { e.stopPropagation(); h.onPointerDown(e) } }
  }
  const firstDone = useFirstLoadDone()
  const [vaultEntryOn] = useVaultEntryVisible()
  const presIds = useMemo(() => convs.filter(c => c.kind === 'direct' && !c.self && c.peer?.id).map(c => c.peer!.id).slice(0, 150), [convs])
  const presMap = usePresenceMap(presIds)
  if (!user) return null
  return <>
    <ParentalRequestBanner uid={user.id} />
    <IncomingBanner muted={[...prefs.muted, ...vault.hidden, ...lockedIds]}
      resolve={d => {
        if (d.kind === 'flux') return { title: 'FLUX ✔', body: d.body }
        if (d.kind === 'support') return { title: 'فريق الدعم', body: d.body }
        const c = convs.find(x => x.id === d.convId); if (!c) return null
        const sender = d.senderId ? people[d.senderId] : undefined
        const who = sender?.display_name || sender?.username || ''
        return c.kind === 'direct' ? { title: convName(c), body: friendlyBody(d.body) } : { title: convName(c), sub: who, body: friendlyBody(d.body) }
      }}
      onOpen={d => { if (d.kind === 'chat' && d.convId) openConv(d.convId) }} />
<div className="desktop-rail">
      <BrandLogo compact />
      <div className="rail-tabs">
        {tabs.map(t => <span key={t.id} style={{ display: 'contents' }} {...(t.id === 'chats' ? lp(() => folderJump.open()) : {})}><IconButton label={tr('tab_' + t.id)} onClick={() => { setTab(t.id); setSelectedId(null) }} className={tab === t.id ? 'active' : ''}><t.icon /></IconButton></span>)}
      </div>
      <div className="rail-bottom">
        <IconButton label="مساعد FLUX AI" onClick={() => setShowAi(true)} className="ai-rail-btn"><Sparkles /></IconButton>
        <IconButton label={dark ? tr('day_mode') : tr('night_mode')} onClick={toggle}>{dark ? <Sun /> : <Moon />}</IconButton>
        <IconButton label={tr('settings')} onClick={() => menuAction('settings')}><Settings /></IconButton>
        <Button variant="ghost" className="rail-avatar" aria-label={tr('my_account')} onClick={() => menuAction('account')}><Avatar name={label(me ?? undefined)} small src={avatars[user.id]} /></Button>
      </div>
    </div>

    {storyMenu && <Sheet title={(people[storyMenu]?.display_name || people[storyMenu]?.username || 'القصص')} onClose={() => setStoryMenu(null)}>
      <div style={{ display: 'grid', gap: 8, paddingBottom: 10 }}>
        <button type="button" className="fx-row" style={{ padding: '12px 14px', borderRadius: 14, border: 0, background: 'var(--glass)', color: 'inherit', textAlign: 'start' }} onClick={() => hideStory(storyMenu)}>إخفاء (بتتفتح بالرقم السري)</button>
        <button type="button" className="fx-row" style={{ padding: '12px 14px', borderRadius: 14, border: 0, background: 'var(--glass)', color: 'inherit', textAlign: 'start' }} onClick={() => { m.togglePref('archived', 'story:' + storyMenu); setStoryMenu(null) }}>{prefs.archived.includes('story:' + storyMenu) ? 'إلغاء الأرشفة' : 'أرشفة القصص'}</button>
      </div>
    </Sheet>}
    {unlockFor && user && (() => { const fo = folders.find(x => x.id === unlockFor); return fo ? <FolderUnlockSheet uid={user.id} folder={fo} onResetLock={l => patchFolder(fo.id, { lock: l })} onUnlocked={() => { setUnlockFor(null); setTab('chats'); setFilter(`folder:${fo.id}`); setSelectedId(null) }} onClose={() => setUnlockFor(null)} /> : null })()}
    {jump && <FolderJump folders={folders} filter={filter} onPick={id => { folderJump.close(); setTab('chats'); pickFilter(id); setSelectedId(null) }} onClose={() => folderJump.close()} />}
    <aside className={`conversation-sidebar ${selected ? 'has-selection' : ''}`}>
      {sel.active && <ChatSelectBar uid={user.id} prefs={prefs} togglePref={m.togglePref} convs={convs} deleteChatForMe={m.deleteChatForMe} />}
      <header className="sidebar-header" style={sel.active ? { display: 'none' } : undefined}>
        <div className="sidebar-brand">
          <BrandLogo />
          <div className="header-actions">
            <span className="fx-desk-only" style={{ display: 'inline-flex', gap: 'inherit' }}>
              <IconButton label="مساعد FLUX AI" onClick={() => setShowAi(true)} className="ai-sparkle-btn"><Sparkles /></IconButton>
              <IconButton label="بحث" onClick={openSearch}><Search /></IconButton>
              <IconButton label={tr('add_friend')} onClick={() => openModal('addfriend')}><UserPlus />{incoming.length > 0 && <b className="badge-dot">{incoming.length}</b>}</IconButton>
              <IconButton label="محادثة جديدة" onClick={() => openModal('newchat')}><Plus /></IconButton>
            </span>
            <span className="mobile-only"><IconButton label="بحث" onClick={openSearch}><Search /></IconButton></span>
            <span className="mobile-only"><AppMenu dark={dark} toggle={toggle} onSelect={menuAction} signedIn dot={incoming.length} extra={[
              { key: 'ai', label: 'مساعد FLUX AI', icon: Sparkles, accent: true, onSelect: () => setShowAi(true) },
              { key: 'search', label: 'بحث', icon: Search, onSelect: openSearch },
              { key: 'friend', label: tr('add_friend'), icon: UserPlus, badge: incoming.length, onSelect: () => openModal('addfriend') },
              { key: 'newchat', label: 'محادثة جديدة', icon: Plus, onSelect: () => openModal('newchat') },
            ]} /></span>
          </div>
        </div>
        <div className="section-heading">
          <h1>{tr('tab_' + tab)}</h1>
          {tab === 'chats' && filter === 'all' && !search.trim() && <StoryHeader meName={label(me ?? undefined)} meAvatar={avatars[user.id]} myCount={myStatuses.length} order={sortedStatusUsers.filter(id => !m.vault.hidden.includes('story:' + id) && !prefs.archived.includes('story:' + id))} archived={sortedStatusUsers.filter(id => !m.vault.hidden.includes('story:' + id) && prefs.archived.includes('story:' + id))} onHold={id => setStoryMenu(id)} groups={statusGroups} viewed={viewedIds} people={people} avatars={avatars} officialId={officialId} onMine={() => setViewer({ list: myStatuses, index: 0 })} onAdd={() => setComposer({ file: null })} onOpen={(id, index) => setViewer({ list: statusGroups[id]!, index })} />}
          {tab === 'chats' && <span>{convs.length}</span>}
          {tab !== 'chats' && <IconButton label={tab === 'calls' ? 'مكالمة جديدة' : tab === 'status' ? 'إضافة حالة' : 'إنشاء روم'} onClick={() => openModal(tab === 'calls' ? 'newchat' : tab === 'status' ? 'status' : 'community')}><Plus /></IconButton>}
        </div>
        {tab === 'chats' && <>
          <div className="fxz-search" data-force={searchOn || search.trim() ? '1' : '0'}><div className="search-field"><Search size={17} /><input id="chat-search" placeholder={tr('search_chats')} aria-label={tr('search_chats')} value={search} onChange={e => setSearch(e.target.value)} onBlur={() => { if (!search.trim()) setSearchOn(false) }} /></div></div>
          <div className="filter-bar">{[{ id: 'all', label: tr('filter_all') }, { id: 'unread', label: tr('filter_unread') }, { id: 'favorites', label: tr('filter_favorites') }, { id: 'groups', label: tr('filter_groups') }, { id: 'archived', label: tr('filter_archived') }, ...folders.map(fo => ({ id: `folder:${fo.id}`, label: fo.lock ? `🔒 ${fo.name}` : fo.name }))].map(f => <Button variant="ghost" key={f.id} className={filter === f.id ? 'selected' : ''} onClick={() => pickFilter(f.id)}>{f.label}</Button>)}</div>
        </>}
      </header>

      <div className="sidebar-content fxz-scroll" ref={contentRef}>
        {tab === 'chats' && <>
          {filter === 'all' && !search.trim() && <PullZone scrollRef={contentRef}>
            {convs.filter(c => prefs.archived.includes(c.id)).length > 0 && <div className="fxz-arch-wrap"><Button variant="ghost" className="contact-row request-row" onClick={() => setFilter('archived')}>
              <span className="setting-icon avatar-0 fxz-arch-ic"><Archive /></span>
              <div className="contact-copy"><span className="contact-name">المحادثات المؤرشفة</span><span className="contact-excerpt">{convs.filter(c => prefs.archived.includes(c.id)).length} محادثة</span></div>
              <ChevronLeft size={17} />
            </Button><div className="fxz-bar" aria-hidden><i><ArrowDown size={16} /></i><span className="t-pull">اسحب لعرض الأرشيف</span><span className="t-rel">أفلت لرؤية الأرشيف</span></div></div>}
          </PullZone>}
          {filter === 'all' && !search.trim() && !vp.hideSuggest && <NewPeopleStrip uid={user.id} friendships={m.friendships} people={m.people} avatars={avatars} convs={convs} incoming={incoming.length} onAdd={() => openModal('addfriend')} onChat={id => void m.startDirectWith(id)} onProfile={id => m.setProfileFor(id)} />}
          {incoming.length > 0 && <Button variant="ghost" className="contact-row request-row" onClick={() => openModal('addfriend')}>
            <span className="setting-icon avatar-0"><UserPlus /></span>
            <div className="contact-copy"><span className="contact-name">طلبات الصداقة</span><span className="contact-excerpt">لديك {incoming.length} طلب جديد</span></div>
            <ChevronLeft size={17} />
          </Button>}
          <AdminInboxRow uid={user.id} />
          <PushManager userId={user.id} muted={[...prefs.muted, ...vault.hidden, ...lockedIds]} onAi={() => setShowAi(true)} />
          {(vaultEntryOn || !vault.hasPassword) && <button type="button" className="vault-entry" onClick={() => { setPendingHide(null); setVaultOpen(true) }}>
            <span className="fx-ico"><Lock size={18} /></span>
            <span><b>المحادثات المخفية</b><small>{vault.hasPassword ? `${vault.hidden.length} محادثة · محمية بباسورد` : 'اعمل باسورد لإخفاء محادثاتك'}</small></span>
          </button>}
          {!firstDone && !shown.length && <ChatListSkeleton />}
          <InboxList uid={user.id} show={filter === 'all' && !search.trim()} rows={shown.map((c, i) => ({ key: c.id, at: c.self ? '9999' : (c.lastAt || ''), node: <Button variant="ghost" key={c.id} className={`contact-row no-select ${selectedId === c.id ? 'selected' : ''} ${sel.ids.includes(c.id) ? 'selected-multi' : ''}`} onClick={() => { if (sel.active) chatSelect.toggle(c.id); else void openConv(c.id) }} {...lp(() => { if (sel.active) chatSelect.toggle(c.id); else setRowMenu(c) })}>
            {c.self ? <span className="flux-avatar avatar-0 saved-avatar"><Bookmark /></span> : <span className="fx-avlp" {...avLp(c)}><Avatar name={convName(c)} color={i} src={convAvatar(c)} presence={c.kind === 'direct' && c.peer?.id ? presMap.get(c.peer.id) : undefined} />{sel.ids.includes(c.id) && <i className="fx-selchk">✓</i>}</span>}
            <div className="contact-copy">
              <span className="contact-name"><VName name={convName(c)} verified={c.verified} />{c.kind === 'group' && (c.channel ? <Radio size={13} /> : <UsersRound size={13} />)}</span>
              <span className="contact-excerpt">{c.lastMine && (c.lastDelivered === false ? <Check size={15} className="fx-tick" /> : <CheckCheck size={15} className={`fx-tick ${c.lastSeen ? 'seen' : ''}`} />)}{c.lastBody}</span>
            </div>
            <div className="contact-meta">
              <time>{c.lastAt ? timeLabel(c.lastAt) : ''}</time>
              {(c.mentions ?? 0) > 0 && <b style={{ background: '#ff9f1c', marginInlineEnd: 4 }}>@</b>}
              {c.unread > 0 ? <b className={prefs.muted.includes(c.id) ? 'muted' : ''}>{c.unread}</b> : prefs.pinned.includes(c.id) ? <Pin size={13} /> : c.favorite ? <Star size={13} /> : null}
            </div>
          </Button> }))} />
          {!shown.length && <Empty icon={MessageCircle} title="لا توجد دردشات" text="أضف أصدقاءك وابدأ الدردشة الآن." action="إضافة صديق" onAction={() => openModal('addfriend')} />}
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
              <div className={`status-ring ${allSeen ? 'seen' : ''} ${id === officialId || people[id]?.verified ? 'official' : ''}`}>{id === officialId ? <OfficialAvatar size={48} /> : <Avatar name={label(people[id])} src={avatars[id]} />}</div>
              <div className="contact-copy"><span className="contact-name"><VName name={id === officialId ? 'FLUX' : label(people[id])} verified={id === officialId || !!people[id]?.verified} /></span><p className="contact-excerpt">{timeLabel(lst[lst.length - 1]!.created_at)} · {lst.length} حالة</p></div>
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
            const out = c.caller_id === user.id
            const peerId = out ? c.recipient_id : c.caller_id
            const done = c.status === 'completed' || c.status === 'answered'
            const bad = !done && !out
            const video = c.kind === 'video'
            const secs = c.duration_seconds ?? 0
            const dur = secs >= 3600 ? `${Math.floor(secs / 3600)}:${String(Math.floor((secs % 3600) / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}` : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
            const clock = (iso?: string | null) => iso ? new Date(iso).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : ''
            const from = clock(c.started_at ?? c.created_at); const to = clock(c.ended_at)
            const state = done ? `مكتملة · ${dur}` : c.status === 'rejected' ? (out ? 'اترفضت' : 'رفضتها') : out ? 'ما ردّش' : 'فايتة'
            return <Button variant="ghost" className="contact-row" key={c.id} onClick={() => startCall(peerId, video ? 'video' : 'audio')}>
              <Avatar name={label(people[peerId])} src={avatars[peerId]} />
              <div className="contact-copy">
                <span className="contact-name" style={bad ? { color: '#e5484d' } : undefined}>{label(people[peerId])}</span>
                <p className="contact-excerpt" style={bad ? { color: '#e5484d' } : undefined}>{out ? '↗ صادرة' : '↙ واردة'} · {state}</p>
                <p className="contact-excerpt">{timeLabel(c.created_at)}{from ? ` · من ${from}` : ''}{to ? ` إلى ${to}` : ''}</p>
              </div>
              {video ? <Video size={16} /> : <Phone size={16} />}
            </Button>
          })}
        </>}
      </div>
    </aside>
  </>
}
