import { chatSelect } from './chat-select'
import { FolderPicker } from './folder-picker'
import { folderJump } from './folder-jump'
import { StoryCircles } from './story-circles'
import { useEffect, useState } from 'react'
import { startViewportSync } from '@/lib/flux/viewport'
import { useNavigate } from '@tanstack/react-router'
import { AiPanel } from './ai-panel'
import { Dock } from './dock'
import { BulkSendModal } from './scheduled'
import { MessageMenu, ChatRowMenu, AddFriendModal, NewChatModal, CreateModal, ChatInfoModal } from './overlays'
import { StickerActionSheet, StickerMaker } from './stickers'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { rpcLoose } from '@/lib/flux/rpc'
import { ChatManage } from './chat-manage'
import { StatusViewer, StatusComposer } from './story'
import { VaultModal } from './vault'
import { MessageInfoSheet, ReactionsSheet } from './msg-extras'
import { ReportSheet } from './report-sheet'
import { TranslateSheet } from './translate'
import { ProfileMenu } from './profile-menu'
import { X } from 'lucide-react'
import { useFolders } from '@/lib/flux/folders'
import { lockedConvIds, useUnlockedFolders } from '@/lib/flux/folder-lock'
import { CallOverlay } from './call'
import { AppLock } from './app-lock'
import { togglePinnedMessage, usePinnedMessages, MAX_PINNED_MESSAGES } from '@/lib/flux/pins'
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
  const navigate = useNavigate()
  // an invite link opened before signing in: continue with it right after the login
  useEffect(() => startViewportSync(), [])
  useEffect(() => { let code = ''; try { code = sessionStorage.getItem('flux-join-code') ?? ''; sessionStorage.removeItem('flux-join-code') } catch { /* ignore */ } if (code) void navigate({ to: '/join/$code', params: { code } }) }, [navigate])
  const p1 = useMessengerPart1()
  const p2 = useMessengerPart2(p1)
  const p3 = useMessengerPart3({ ...p1, ...p2 })
  return <MessengerView m={{ ...p1, ...p2, ...p3 }} />
}

function MessengerView({ m }: { m: Part1 & Part2 & Part3 }) {
  const { showAi, me, selected, convName, messages, user, people, setShowAi, tr, tab, convs, prefs, vault, setTab, setSelectedId, stickerFor, setStickerFor, setStickerEdit, stickerEdit, actionFor, reactions, adminConvs, setInfoFor, setActionFor, setReportFor, react, setReplyTo, copyMsg, startEdit, deleteForMe, deleteForAll, rowMenu, setRowMenu, openConv, togglePref, toggleFavorite, selectedId, setPendingHide, setVaultOpen, deleteChatForMe, modal, incoming, avatars, respondFriendship, loadData, setModal, friends, startDirectWith, openModal, busy, setFormValue, setFormExtra, setPicked, setBusy, convPaths, addMembers, removeMember, viewer, replyToStory, setViewer, setViewedIds, composer, setComposer, vaultOpen, pendingHide, convAvatar, infoFor, reactionsFor, setReactionsFor, reportFor, profileFor, setProfileFor, setLightbox, startCall, lightbox, statusFileRef, callState, signOut, isGoogleUserWithoutUsername, setSkipName, newUsername, setNewUsername, saveUsername, usernameErr, usernameBusy, dir } = m
  const pinnedIds = usePinnedMessages(user?.id, selected?.id)
  const [trText, setTrText] = useState<string | null>(null)
  const [folderFor, setFolderFor] = useState<string | null>(null)
  const { folders: allFolders } = useFolders(user?.id)
  const lockedNow = lockedConvIds(allFolders, useUnlockedFolders())
  if (!user) return <main className="messenger-page loading-page" dir="rtl"><Logo large /></main>

  return (
  <main className="messenger-page" dir={dir}>
    <AppLock />
    <MessengerSidebar m={m} />
    <MessengerChat m={m} />
{showAi && <AiPanel name={label(me ?? undefined)} context={selected ? `محادثة: ${convName(selected)}\n` + messages.slice(-20).filter(m => m.kind === 'text').map(m => `${m.sender_id === user.id ? 'أنا' : label(people[m.sender_id])}: ${m.body}`).join('\n') : 'محادثات FLUX'} onClose={() => setShowAi(false)} />}

    {!selected && <Dock items={tabs.map(t => ({ id: t.id, label: tr('tab_' + t.id), icon: t.icon }))} active={tab} badge={{ chats: convs.reduce((n, c) => n + (prefs.muted.includes(c.id) || vault.hidden.includes(c.id) || lockedNow.includes(c.id) ? 0 : c.unread), 0) }} onHold={id => { if (id === 'chats') folderJump.open() }} onChange={id => { setTab(id); setSelectedId(null) }} onAi={() => setShowAi(true)} meId={user.id} meName={label(me ?? undefined)} meSrc={avatars[user.id]} />}

    {trText !== null && <TranslateSheet text={trText} onClose={() => setTrText(null)} />}

    {stickerFor?.attachment_path && <StickerActionSheet path={stickerFor.attachment_path} body={stickerFor.body} mine={stickerFor.sender_id === user.id} userId={user.id} onClose={() => setStickerFor(null)} onEdit={(file, author) => { setStickerFor(null); setStickerEdit({ file, author }) }} />}
    {stickerEdit && <StickerMaker userId={user.id} initialFile={stickerEdit.file} initialAuthor={stickerEdit.author} onClose={() => setStickerEdit(null)} onSaved={() => setStickerEdit(null)} />}
    {actionFor && <MessageMenu msg={actionFor} isMe={actionFor.sender_id === user.id} mineEmoji={reactions[actionFor.id]?.find(r => r.user_id === user.id)?.emoji} emojis={EMOJIS} canEdit={actionFor.sender_id === user.id && !actionFor.id.startsWith('temp-')}
      canModerate={!!selected && selected.kind !== 'direct' && (selected.ownerId === user.id || adminConvs.has(selected.id))} onInfo={() => { setInfoFor(actionFor); setActionFor(null) }} pinned={pinnedIds.includes(actionFor.id)} onPin={() => { if (!selected) return; const r = togglePinnedMessage(user.id, selected.id, actionFor.id); setActionFor(null); if (r === 'full') toast.error(`ما ينفعش تثبّت أكتر من ${MAX_PINNED_MESSAGES} رسائل في المحادثة. شيل تثبيت واحدة الأول`); else toast.success(r === 'pinned' ? 'اتثبتت الرسالة' : 'اتشال التثبيت') }} onReport={() => { setReportFor({ type: 'message', id: actionFor.id, label: actionFor.body }); setActionFor(null) }} onClose={() => setActionFor(null)} onReact={e => void react(actionFor, e)} onReply={() => { setReplyTo(actionFor); setActionFor(null) }} onCopy={() => void copyMsg(actionFor)} onTranslate={() => { setTrText(actionFor.body); setActionFor(null) }} onEdit={() => startEdit(actionFor)} onDeleteMe={() => void deleteForMe(actionFor)} onDeleteAll={() => void deleteForAll(actionFor)} />}

    {rowMenu && <ChatRowMenu conv={rowMenu} name={convName(rowMenu)} selfId={user.id} people={people} pinned={prefs.pinned.includes(rowMenu.id)} muted={prefs.muted.includes(rowMenu.id)} archived={prefs.archived.includes(rowMenu.id)}
      onClose={() => setRowMenu(null)} onOpen={() => { const id = rowMenu.id; setRowMenu(null); void openConv(id) }}
      onPin={() => { if (!prefs.pinned.includes(rowMenu.id) && prefs.pinned.length >= 4) { toast.error('ما ينفعش تثبّت أكتر من 4 محادثات. شيل تثبيت واحدة الأول'); setRowMenu(null); return } togglePref('pinned', rowMenu.id); setRowMenu(null) }} onMute={() => { togglePref('muted', rowMenu.id); setRowMenu(null) }} onArchive={() => { togglePref('archived', rowMenu.id); setRowMenu(null) }}
      onFavorite={() => void toggleFavorite(rowMenu)} onHide={() => { const id = rowMenu.id; setRowMenu(null); if (vault.hasPassword) { void vault.hide(id); toast.success('اتخبّت. لفتحها اكتب الباسورد في خانة البحث', { duration: 8000 }); if (selectedId === id) setSelectedId(null) } else { setPendingHide(id); setVaultOpen(true) } }} onDelete={() => void deleteChatForMe(rowMenu)} onSelect={() => { chatSelect.start(rowMenu.id); setRowMenu(null) }} onFolder={() => { setFolderFor(rowMenu.id); setRowMenu(null) }} />}
    {folderFor && user && <FolderPicker uid={user.id} convIds={[folderFor]} onClose={() => setFolderFor(null)} />}

    {modal === 'addfriend' && <AddFriendModal incoming={incoming} people={people} avatars={avatars} onAccept={id => { const f = incoming.find(x => x.id === id); if (f) void respondFriendship(f, true) }} onReject={id => { const f = incoming.find(x => x.id === id); if (f) void respondFriendship(f, false) }} onChanged={() => void loadData()} onClose={() => setModal('')} />}
    {modal === 'newchat' && <NewChatModal friends={friends} avatars={avatars} onPick={id => void startDirectWith(id)} onGroup={() => openModal('group')} onBulk={() => setModal('bulk')} onClose={() => setModal('')} />}
    {modal === 'bulk' && user && <BulkSendModal uid={user.id} friends={friends} avatars={avatars} onClose={() => setModal('')} onDone={() => void loadData()} />}
    {(modal === 'group' || modal === 'community' || modal === 'channel') && <CreateModal mode={modal} friends={friends} avatars={avatars} busy={busy} onClose={() => setModal('')}
      onCreate={(name, desc, pk, opts) => { setFormValue(name); setFormExtra(desc); setPicked(pk); void (async () => {
        setBusy(true)
        if (modal === 'group') { const r = await supabase.rpc('flux_create_group', { group_title: name, members: pk }); setBusy(false); if (r.error) { toast.error(r.error.message); return } toast.success(tr('done')); await loadData(); void openConv(r.data); return }
        // flux_create_room (v13 SQL) also saves privacy + who can write; without it the old function is used (public rooms only)
        let r: { data: unknown; error: { message: string } | null } = await rpcLoose('flux_create_room', { room_name: name, room_kind: modal, room_description: desc, room_visibility: opts.visibility, room_write: opts.write })
        if (r.error && /flux_create_room|schema cache|does not exist/i.test(r.error.message)) {
          if (opts.visibility === 'private' || opts.write === 'admins') { setBusy(false); toast.error('الخصوصية ومين يكتب محتاجين تشغّل ملف flux_v13_rooms.sql الأول'); return }
          r = await supabase.rpc('flux_create_community', { community_name: name, community_kind: modal, community_description: desc })
        }
        if (r.error) { setBusy(false); toast.error(r.error.message); return }
        const rid = r.data as string
        if (modal === 'community' && pk.length && rid) { const cc = await supabase.from('communities').select('conversation_id').eq('id', rid).single(); if (cc.data?.conversation_id) await rpcLoose('flux_add_group_members', { cid: cc.data.conversation_id, new_members: pk }) }
        setBusy(false); toast.success(tr('done')); await loadData()
        const c = await supabase.from('communities').select('conversation_id').eq('id', rid).single(); if (c.data?.conversation_id) void openConv(c.data.conversation_id); else setModal('')
      })() }} />}
 {modal === 'chatinfo' && selected && (selected.kind === 'group'
      ? <ChatManage conv={selected} selfId={user.id} people={people} friends={friends} avatars={avatars} photoPath={convPaths[selected.id]} onClose={() => setModal('')} onChanged={() => void loadData()} />
      : <ChatInfoModal conv={selected} name={convName(selected)} selfId={user.id} people={people} friends={friends} avatars={avatars} onClose={() => setModal('')} onFavorite={() => void toggleFavorite(selected)} onAdd={addMembers} onRemove={removeMember} />)}
    {viewer && <StatusViewer list={viewer.list} index={viewer.index} people={people} avatars={avatars} me={user.id} friends={friends} onChanged={() => void loadData()} onReply={replyToStory} onReport={st => setReportFor({ type: 'story', id: st.id, label: st.body })} onClose={() => setViewer(null)} onViewed={id => setViewedIds(v => new Set(v).add(id))} onUseSong={mu => { setViewer(null); setComposer({ file: null, music: mu }) }} />}
    {composer && <StatusComposer me={user.id} friends={friends} avatars={avatars} initialFile={composer.file} initialMusic={composer.music ?? null} onClose={() => setComposer(null)} onPosted={() => void loadData()} />}
    {vaultOpen && <VaultModal vault={vault} pendingHide={pendingHide} chats={convs.map(c => ({ id: c.id, name: convName(c), lastBody: c.lastBody, avatar: convAvatar(c) }))}
      extra={(() => { const hs = vault.hidden.filter(x => x.startsWith('story:')).map(x => x.slice(6)); return hs.length ? <div style={{ paddingBottom: 8 }}><p className="fx-vault-text">قصص مخفية (اضغط مطوّل على قصة لإظهارها)</p><StoryCircles hideMe meName="" myCount={0} order={hs} groups={m.statusGroups} viewed={m.viewedIds} people={people} avatars={avatars} officialId={null} onMine={() => undefined} onAdd={() => undefined} onOpen={(id, index) => { setVaultOpen(false); setViewer({ list: m.statusGroups[id]!, index }) }} onHold={id => { void vault.unhide('story:' + id); toast.success('رجعت القصص للقايمة') }} /></div> : null })()} onWiped={() => void loadData()} onClose={() => { setVaultOpen(false); setPendingHide(null) }} onOpen={id => { setVaultOpen(false); setTab('chats'); setSelectedId(id) }} />}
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
