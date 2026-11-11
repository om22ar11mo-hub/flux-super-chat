import { useMemo } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

type U = { created_at: string; status: string }
const KIND_AR: Record<string, string> = { text: 'نص', image: 'صور', video: 'فيديو', voice: 'صوت', file: 'ملفات' }
const STATUS_AR: Record<string, string> = { active: 'نشط', banned: 'محظور', frozen: 'مجمّد', suspended: 'موقوف' }
const COLORS = ['var(--primary)', '#f97316', '#10b981', '#ec4899', '#eab308']
const tip = { contentStyle: { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, color: 'var(--foreground)', fontSize: 12 } }

function lastDays(n: number) {
  return Array.from({ length: n }, (_, i) => new Date(Date.now() - (n - 1 - i) * 864e5).toISOString().slice(0, 10))
}
function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="admin-chart-card"><h3>{title}</h3><div className="admin-chart-box">{children}</div></section>
}

export function AdminCharts({ users, messageDays, kinds }: { users: U[]; messageDays: { day: string; count: number }[]; kinds: { kind: string; count: number }[] }) {
  const days = useMemo(() => lastDays(14), [])
  const msgSeries = useMemo(() => days.map(d => ({ d: d.slice(5), n: messageDays.find(x => x.day === d)?.count ?? 0 })), [days, messageDays])
  const userSeries = useMemo(() => days.map(d => ({ d: d.slice(5), n: users.filter(u => String(u.created_at).slice(0, 10) === d).length })), [days, users])
  const status = useMemo(() => Object.entries(users.reduce<Record<string, number>>((a, u) => { a[u.status] = (a[u.status] ?? 0) + 1; return a }, {})).map(([k, v]) => ({ name: STATUS_AR[k] ?? k, value: v })), [users])
  const kindData = kinds.map(k => ({ name: KIND_AR[k.kind] ?? k.kind, value: k.count }))
  const empty = (n: number) => n === 0 ? <p className="subtle">لا توجد بيانات كافية بعد.</p> : null
  return <div className="admin-charts" dir="ltr">
    <Card title="الرسائل خلال آخر 14 يوماً">
      <ResponsiveContainer width="100%" height={220}><AreaChart data={msgSeries}><defs><linearGradient id="gm" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="var(--primary)" stopOpacity={0.5} /><stop offset="95%" stopColor="var(--primary)" stopOpacity={0} /></linearGradient></defs><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="d" tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} /><YAxis allowDecimals={false} width={30} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} /><Tooltip {...tip} /><Area type="monotone" dataKey="n" name="رسائل" stroke="var(--primary)" strokeWidth={2.5} fill="url(#gm)" /></AreaChart></ResponsiveContainer>
    </Card>
    <Card title="تسجيلات جديدة">
      <ResponsiveContainer width="100%" height={220}><BarChart data={userSeries}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="d" tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} /><YAxis allowDecimals={false} width={30} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} /><Tooltip {...tip} /><Bar dataKey="n" name="مستخدمون" fill="#f97316" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer>
    </Card>
    <Card title="حالة الحسابات">
      {empty(status.length) ?? <ResponsiveContainer width="100%" height={220}><PieChart><Pie data={status} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={3} label>{status.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip {...tip} /></PieChart></ResponsiveContainer>}
    </Card>
    <Card title="أنواع الرسائل">
      {empty(kindData.length) ?? <ResponsiveContainer width="100%" height={220}><PieChart><Pie data={kindData} dataKey="value" nameKey="name" outerRadius={80} label>{kindData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip {...tip} /></PieChart></ResponsiveContainer>}
    </Card>
  </div>
}
