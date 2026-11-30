import { UserPlus } from 'lucide-react'
import { Avatar } from './primitives'
import type { Conv, Friendship, Person } from './messenger-part-1'

const label = (p?: Person) => (p ? p.display_name || p.username : 'مستخدم')
const WEEK = 7 * 24 * 3600 * 1000

/**
 * A quick strip at the top of the chat list: the people I added (or asked to add) most recently, so I do not have to search for them.
 * - a "+" tile opens add-friend (with a number badge when someone asked me)
 * - an accepted friend I have not talked to yet opens the chat on one tap, so I can message at once
 * - someone who has not answered yet shows "pending" and opens their small profile menu
 * People I already chat with are not repeated here (they are in the list below).
 */
export function NewPeopleStrip({ uid, friendships, people, avatars, convs, incoming, onAdd, onChat, onProfile }: {
  uid: string
  friendships: Friendship[]
  people: Record<string, Person>
  avatars: Record<string, string>
  convs: Conv[]
  incoming: number
  onAdd: () => void
  onChat: (id: string) => void
  onProfile: (id: string) => void
}) {
  const talked = new Set(convs.filter(c => c.kind === 'direct' && c.peer && c.lastAt).map(c => c.peer!.id))
  const rows = friendships
    .filter(f => (f.requester_id === uid || f.addressee_id === uid) && (f.status === 'accepted' || (f.status === 'pending' && f.requester_id === uid)))
    .map(f => ({ id: f.requester_id === uid ? f.addressee_id : f.requester_id, pending: f.status === 'pending', at: f.created_at ? Date.parse(f.created_at) : 0 }))
    .filter(r => people[r.id] && !talked.has(r.id))
    .sort((a, b) => b.at - a.at)
    .slice(0, 14)
  if (!rows.length && !incoming) return null
  const now = Date.now()
  return <div className="fx-np-wrap" dir="rtl">
    <div className="fx-np-row">
      <button type="button" className="fx-np add" onClick={onAdd} aria-label="إضافة صديق">
        <span className="fx-np-ic"><UserPlus size={22} />{incoming > 0 && <i>{incoming}</i>}</span>
        <small>{incoming > 0 ? 'الطلبات' : 'إضافة'}</small>
      </button>
      {rows.map(r => <button type="button" key={r.id} className="fx-np" onClick={() => (r.pending ? onProfile(r.id) : onChat(r.id))}>
        <span className="fx-np-av"><Avatar name={label(people[r.id])} color={r.id.charCodeAt(0)} src={avatars[r.id]} />{!r.pending && r.at > 0 && now - r.at < WEEK && <em className="new">جديد</em>}</span>
        <small>{label(people[r.id])}</small>
        {r.pending && <em className="wait">بانتظار</em>}
      </button>)}
    </div>
  </div>
}
