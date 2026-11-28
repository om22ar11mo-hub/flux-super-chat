
import { useCallback, useSyncExternalStore } from 'react'

export type Lang = 'ar' | 'en'
// To add a language later: add its code to Lang, LANGS, and a new column in DICT.
export const LANGS: { id: Lang; name: string }[] = [{ id: 'ar', name: 'العربية' }, { id: 'en', name: 'English' }]
const KEY = 'flux-lang'
const listeners = new Set<() => void>()

const DICT: Record<string, Record<Lang, string>> = {
  tab_chats: { ar: 'الدردشات', en: 'Chats' },
  tab_status: { ar: 'الحالات', en: 'Status' },
  tab_communities: { ar: 'الرومات', en: 'Rooms' },
  tab_calls: { ar: 'المكالمات', en: 'Calls' },
  filter_all: { ar: 'الكل', en: 'All' },
  filter_unread: { ar: 'غير مقروء', en: 'Unread' },
  filter_favorites: { ar: 'المفضلة', en: 'Favorites' },
  filter_groups: { ar: 'المجموعات', en: 'Groups' },
  filter_archived: { ar: 'المؤرشفة', en: 'Archived' },
  search_chats: { ar: 'البحث في الدردشات', en: 'Search chats' },
  add_friend: { ar: 'إضافة صديق', en: 'Add friend' },
  new_chat: { ar: 'محادثة جديدة', en: 'New chat' },
  new_group: { ar: 'مجموعة جديدة', en: 'New group' },
  my_account: { ar: 'حسابي', en: 'My account' },
  settings: { ar: 'الإعدادات', en: 'Settings' },
  language: { ar: 'اللغة', en: 'Language' },
  ai_assistant: { ar: 'مساعد FLUX AI', en: 'FLUX AI assistant' },
  type_message: { ar: 'اكتب رسالة...', en: 'Type a message...' },
  day_mode: { ar: 'الوضع النهاري', en: 'Light mode' },
  night_mode: { ar: 'الوضع الليلي', en: 'Dark mode' },
  my_status: { ar: 'حالتي', en: 'My status' },
  tap_add_status: { ar: 'اضغط لإضافة حالة', en: 'Tap to add a status' },
  latest_status: { ar: 'آخر الحالات', en: 'Recent updates' },
  channels: { ar: 'القنوات', en: 'Channels' },
  discover: { ar: 'اكتشف', en: 'Discover' },
  join: { ar: 'انضمام', en: 'Join' },
  joined: { ar: 'مشترك', en: 'Joined' },
  follow: { ar: 'متابعة', en: 'Follow' },
  following: { ar: 'تتابعها', en: 'Following' },
  create_community: { ar: 'إنشاء روم', en: 'Create room' },
  create_channel: { ar: 'إنشاء قناة', en: 'Create channel' },
  no_chats: { ar: 'لا توجد دردشات', en: 'No chats yet' },
  no_chats_hint: { ar: 'أضف أصدقاءك وابدأ الدردشة الآن.', en: 'Add friends and start chatting.' },
  members: { ar: 'الأعضاء', en: 'Members' },
  member: { ar: 'عضو', en: 'member' },
  owner: { ar: 'المالك', en: 'Owner' },
  add_members: { ar: 'إضافة أعضاء', en: 'Add members' },
  remove: { ar: 'إزالة', en: 'Remove' },
  reply: { ar: 'رد', en: 'Reply' },
  copy: { ar: 'نسخ', en: 'Copy' },
  edit: { ar: 'تعديل', en: 'Edit' },
  delete_me: { ar: 'حذف لدي', en: 'Delete for me' },
  delete_all: { ar: 'حذف للجميع', en: 'Delete for everyone' },
  pin: { ar: 'تثبيت', en: 'Pin' },
  unpin: { ar: 'إلغاء التثبيت', en: 'Unpin' },
  mute: { ar: 'كتم', en: 'Mute' },
  unmute: { ar: 'إلغاء الكتم', en: 'Unmute' },
  archive: { ar: 'أرشفة', en: 'Archive' },
  unarchive: { ar: 'إلغاء الأرشفة', en: 'Unarchive' },
  hide_chat: { ar: 'إخفاء الدردشة', en: 'Hide chat' },
  delete_chat: { ar: 'حذف الدردشة', en: 'Delete chat' },
  favorite: { ar: 'تفضيل', en: 'Favorite' },
  unfavorite: { ar: 'إزالة من المفضلة', en: 'Unfavorite' },
  copied: { ar: 'تم النسخ', en: 'Copied' },
  cancel: { ar: 'إلغاء', en: 'Cancel' },
  save: { ar: 'حفظ', en: 'Save' },
  send: { ar: 'إرسال', en: 'Send' },
  create: { ar: 'إنشاء', en: 'Create' },
  name: { ar: 'الاسم', en: 'Name' },
  description: { ar: 'الوصف', en: 'Description' },
  username_or_id: { ar: 'اسم المستخدم أو معرّف FLUX', en: 'Username or FLUX ID' },
  request_sent: { ar: 'تم إرسال الطلب', en: 'Request sent' },
  friend_requests: { ar: 'طلبات الصداقة', en: 'Friend requests' },
  accept: { ar: 'قبول', en: 'Accept' },
  reject: { ar: 'رفض', en: 'Decline' },
  friends: { ar: 'الأصدقاء', en: 'Friends' },
  no_friends: { ar: 'لا يوجد أصدقاء بعد', en: 'No friends yet' },
  status_text_ph: { ar: 'اكتب حالتك...', en: 'Write your status...' },
  post: { ar: 'نشر', en: 'Post' },
  editing: { ar: 'تعديل الرسالة', en: 'Editing message' },
  chat_info: { ar: 'معلومات الدردشة', en: 'Chat info' },
  new_group_ph: { ar: 'اسم المجموعة', en: 'Group name' },
  pick_members: { ar: 'اختر الأعضاء', en: 'Pick members' },
  photo: { ar: 'صورة', en: 'Photo' },
  video: { ar: 'فيديو', en: 'Video' },
  document: { ar: 'مستند', en: 'Document' },
  audio: { ar: 'ملف صوتي', en: 'Audio' },
  camera: { ar: 'كاميرا', en: 'Camera' },
  location: { ar: 'موقع', en: 'Location' },
  welcome: { ar: 'مرحباً بك في FLUX', en: 'Welcome to FLUX' },
  pick_chat: { ar: 'اختر محادثة من القائمة للبدء', en: 'Pick a chat to get started' },
  last_messages: { ar: 'آخر الرسائل', en: 'Latest messages' },
  done: { ar: 'تم', en: 'Done' },
  acct_profile: { ar: 'الملف الشخصي', en: 'Profile' },
  acct_account: { ar: 'الحساب', en: 'Account' },
  acct_look: { ar: 'المظهر واللغة', en: 'Appearance & language' },
  acct_chats: { ar: 'الدردشات', en: 'Chats' },
  acct_security: { ar: 'الأمان والخروج', en: 'Security & sign out' },
  display_name: { ar: 'الاسم', en: 'Name' },
  username: { ar: 'اسم المستخدم', en: 'Username' },
  bio: { ar: 'نبذة', en: 'Bio' },
  email: { ar: 'البريد الإلكتروني', en: 'Email' },
  flux_id: { ar: 'المعرّف (ID)', en: 'FLUX ID' },
  copy_id: { ar: 'نسخ المعرّف', en: 'Copy ID' },
  member_since: { ar: 'عضو منذ', en: 'Member since' },
  save_changes: { ar: 'حفظ التغييرات', en: 'Save changes' },
  saved: { ar: 'تم حفظ التغييرات', en: 'Changes saved' },
  restore_chats: { ar: 'استعادة الدردشات المخفية والمؤرشفة', en: 'Restore hidden & archived chats' },
  hidden_count: { ar: 'مخفية', en: 'hidden' },
  archived_count: { ar: 'مؤرشفة', en: 'archived' },
  sign_out: { ar: 'تسجيل الخروج', en: 'Sign out' },
  change_photo: { ar: 'تغيير الصورة', en: 'Change photo' },
  back: { ar: 'رجوع', en: 'Back' },
  close: { ar: 'إغلاق', en: 'Close' },
  hide: { ar: 'إخفاء', en: 'Hide' },
}

function read(): Lang {
  try { const v = localStorage.getItem(KEY); if (v === 'ar' || v === 'en') return v } catch { /* ignore */ }
  return 'ar'
}
export function setLang(l: Lang) {
  try { localStorage.setItem(KEY, l) } catch { /* ignore */ }
  if (typeof document !== 'undefined') { document.documentElement.lang = l; document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr' }
  listeners.forEach(f => f())
}
export function getLang(): Lang { return read() }
export function onLangChange(cb: () => void): () => void { listeners.add(cb); return () => { listeners.delete(cb) } }
export function useI18n() {
  const lang = useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb) } }, read, () => 'ar' as Lang)
  const tr = useCallback((k: string) => DICT[k]?.[lang] ?? DICT[k]?.ar ?? k, [lang])
  return { lang, tr, dir: (lang === 'ar' ? 'rtl' : 'ltr') as 'rtl' | 'ltr', setLang }
}
