import { useCallback, useEffect, useRef, useState } from 'react'
import { Mic, MicOff, Minimize2, Moon, Phone, PhoneOff, Video, VideoOff, Volume1, Volume2 } from 'lucide-react'
import { supabase } from '@/integrations/supabase/client'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { Avatar } from './primitives'
import { toast } from 'sonner'
import { getIceServers } from '@/lib/flux/turn.functions'
import { notifyCall } from '@/lib/flux/push.functions'

export type CallKind = 'audio' | 'video'
type Phase = 'idle' | 'outgoing' | 'incoming' | 'active'
type Signal =
  | { t: 'ring'; callId: string; from: string; fromName: string; kind: CallKind }
  | { t: 'accept'; callId: string }
  | { t: 'reject'; callId: string }
  | { t: 'end'; callId: string }
  | { t: 'sdp'; callId: string; sdp: RTCSessionDescriptionInit }
  | { t: 'ice'; callId: string; ice: RTCIceCandidateInit }

// المكالمات (رن وبدء) مسموحة بس بين أصدقاء قبلوا بعض
async function areFriends(me: string, other: string): Promise<boolean> {
  const r = await supabase.from('friendships').select('id').eq('status', 'accepted')
    .or(`and(requester_id.eq.${me},addressee_id.eq.${other}),and(requester_id.eq.${other},addressee_id.eq.${me})`).limit(1)
  return !r.error && (r.data?.length ?? 0) > 0
}
const env = import.meta.env as unknown as Record<string, string | undefined>
const BASE_ICE: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }]
const turnUrl = env['VITE_TURN_URL']
if (turnUrl) BASE_ICE.push({ urls: turnUrl.split(',').map(u => u.trim()), username: env['VITE_TURN_USERNAME'] ?? '', credential: env['VITE_TURN_CREDENTIAL'] ?? '' })

// TURN servers fetched at run time from the server (Metered). If it fails, calls keep working with STUN as before.
let extraIce: RTCIceServer[] = []
let iceAt = 0
async function refreshIce(force = false) {
  if (!force && extraIce.length && Date.now() - iceAt < 15 * 60 * 1000) return
  try {
    const r = await getIceServers()
    if (r.iceServers.length) { extraIce = r.iceServers as RTCIceServer[]; iceAt = Date.now() }
  } catch { /* keep the previous servers */ }
}
const rtcConfig = (): RTCConfiguration => ({ iceServers: [...BASE_ICE, ...extraIce] })

export type CallState = {
  phase: Phase
  kind: CallKind
  peerName: string
  peerAvatar?: string | undefined
  seconds: number
  muted: boolean
  cameraOff: boolean
  speaker: boolean
  canSpeaker: boolean
  dimMode: 'off' | 'manual' | 'near'
  start: (peerId: string, peerName: string, kind: CallKind, peerAvatar?: string) => void
  accept: () => void
  reject: () => void
  hangup: () => void
  toggleMute: () => void
  toggleCamera: () => void
  toggleSpeaker: () => void
  toggleDim: () => void
  localRef: React.RefObject<HTMLVideoElement | null>
  remoteRef: React.RefObject<HTMLVideoElement | null>
}

export function useFluxCall(userId: string | null, myName: string): CallState {
  const [phase, setPhase] = useState<Phase>('idle')
  const [kind, setKind] = useState<CallKind>('audio')
  const [peerName, setPeerName] = useState('')
  const [peerAvatar, setPeerAvatar] = useState<string | undefined>(undefined)
  const [seconds, setSeconds] = useState(0)
  const [muted, setMuted] = useState(false)
  const [cameraOff, setCameraOff] = useState(false)
  const [speaker, setSpeaker] = useState(true)
  const [canSpeaker, setCanSpeaker] = useState(false)
  const [dimMode, setDimMode] = useState<'off' | 'manual' | 'near'>('off')
  const audioCtx = useRef<AudioContext | null>(null)
  const ringTimer = useRef<number | undefined>(undefined)
  const wakeLock = useRef<{ release: () => Promise<void> } | null>(null)
  const pc = useRef<RTCPeerConnection | null>(null)
  const room = useRef<RealtimeChannel | null>(null)
  const inbox = useRef<RealtimeChannel | null>(null)
  const localStream = useRef<MediaStream | null>(null)
  const pendingIce = useRef<RTCIceCandidateInit[]>([])
  const callId = useRef('')
  const peerId = useRef('')
  const isCaller = useRef(false)
  const secRef = useRef(0)
  const logged = useRef(false)
  const startedAt = useRef(0)
  const answeredAt = useRef(0)
  const timer = useRef<number | undefined>(undefined)
  const localRef = useRef<HTMLVideoElement | null>(null)
  const remoteRef = useRef<HTMLVideoElement | null>(null)

  const ringLoop = useRef<number | undefined>(undefined)
  const ringCh = useRef<RealtimeChannel | null>(null)
  const cleanup = useCallback(() => {
    window.clearInterval(timer.current); secRef.current = 0
    window.clearInterval(ringLoop.current); if (ringCh.current) { void supabase.removeChannel(ringCh.current); ringCh.current = null }
    pc.current?.close(); pc.current = null; pendingIce.current = []
    localStream.current?.getTracks().forEach(t => t.stop()); localStream.current = null
    if (room.current) void supabase.removeChannel(room.current); room.current = null
    if (remoteRef.current) remoteRef.current.srcObject = null
    if (localRef.current) localRef.current.srcObject = null
    setPhase('idle'); setSeconds(0); setMuted(false); setCameraOff(false); setSpeaker(true); setDimMode('off')
  }, [])

const send = useCallback((msg: Signal) => {
    void room.current?.send({ type: 'broadcast', event: 'sig', payload: msg })
  }, [])

  const beginTimer = useCallback(() => {
    window.clearInterval(timer.current)
    secRef.current = 0
    answeredAt.current = Date.now()
    timer.current = window.setInterval(() => { secRef.current += 1; setSeconds(secRef.current) }, 1000)
  }, [])

  const makePeer = useCallback((id: string) => {
    const conn = new RTCPeerConnection(rtcConfig())
    conn.onicecandidate = e => { if (e.candidate) send({ t: 'ice', callId: id, ice: e.candidate.toJSON() }) }
    conn.ontrack = e => { if (remoteRef.current && e.streams[0]) remoteRef.current.srcObject = e.streams[0] }
    pc.current = conn
    return conn
  }, [send])

  const attachLocal = useCallback(async (k: CallKind) => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: k === 'video' })
    localStream.current = stream
    if (localRef.current) { localRef.current.srcObject = stream; localRef.current.muted = true }
    stream.getTracks().forEach(t => pc.current?.addTrack(t, stream))
  }, [])

  const addIce = useCallback(async (ice: RTCIceCandidateInit) => {
    const conn = pc.current
    if (!conn) return
    if (conn.remoteDescription) await conn.addIceCandidate(ice).catch(() => undefined)
    else pendingIce.current.push(ice)
  }, [])

  const flushIce = useCallback(async () => {
    const conn = pc.current
    if (!conn) return
    const list = pendingIce.current; pendingIce.current = []
    for (const ice of list) await conn.addIceCandidate(ice).catch(() => undefined)
  }, [])

  const joinRoom = useCallback((id: string, onSignal: (m: Signal) => void) => {
    if (room.current) void supabase.removeChannel(room.current)
    const ch = supabase.channel(`flux-callroom-${id}`)
    ch.on('broadcast', { event: 'sig' }, ({ payload }) => onSignal(payload as Signal)).subscribe()
    room.current = ch
  }, [])

  // load TURN servers once the user is known (cached for 15 minutes)
  useEffect(() => { if (userId) void refreshIce() }, [userId])


  // Incoming ring inbox
  useEffect(() => {
    if (!userId) return
    const ch = supabase.channel(`flux-call-inbox-${userId}`)
    ch.on('broadcast', { event: 'ring' }, ({ payload }) => {
      const p = payload as { callId: string; from: string; fromName: string; kind: CallKind }
      if (phase !== 'idle') return
      void areFriends(userId, p.from).then(ok => {
        if (!ok) return // مش صديق مقبول: الرنة بتتجاهل
        void refreshIce()
        callId.current = p.callId; peerId.current = p.from; isCaller.current = false
        setKind(p.kind); setPeerName(p.fromName); setPhase('incoming')
        if (document.hidden) void navigator.serviceWorker?.ready.then(r => r.active?.postMessage({ type: 'incoming-call', title: p.kind === 'video' ? 'مكالمة فيديو واردة' : 'مكالمة صوتية واردة', body: p.fromName })).catch(() => undefined)
      })
    }).subscribe()
    inbox.current = ch
    return () => { void supabase.removeChannel(ch); inbox.current = null }
  }, [userId, phase])
 // One log row per call, written by the caller only (missed / completed)
  const logCall = useCallback((outcome?: 'rejected') => {
    if (!userId || !peerId.current || !isCaller.current || logged.current) return
    logged.current = true
    const secs = secRef.current
    const iso = (t: number) => (t ? new Date(t).toISOString() : null)
    // status: completed (talked) / rejected (the other person declined) / missed (nobody answered)
    void supabase.from('call_logs').insert({
      caller_id: userId, recipient_id: peerId.current,
      status: secs > 0 ? 'completed' : outcome ?? 'missed',
      kind, started_at: iso(startedAt.current), answered_at: secs > 0 ? iso(answeredAt.current) : null, ended_at: new Date().toISOString(), duration_seconds: secs,
    })
  }, [userId, kind])

  const startCall = useCallback((to: string, name: string, k: CallKind, avatar?: string) => {
    if (!userId || phase !== 'idle') return
    const id = crypto.randomUUID()
    callId.current = id; peerId.current = to; isCaller.current = true; logged.current = false; startedAt.current = Date.now(); answeredAt.current = 0
    setKind(k); setPeerName(name); setPeerAvatar(avatar); setPhase('outgoing')
void notifyCall({ data: { to, kind: k } }).catch(() => undefined)
    joinRoom(id, async m => {
      if (m.callId !== id) return
      if (m.t === 'accept') {
        window.clearInterval(ringLoop.current)
        await refreshIce()
        const conn = makePeer(id)
        await attachLocal(k)
        const offer = await conn.createOffer()
        await conn.setLocalDescription(offer)
        send({ t: 'sdp', callId: id, sdp: offer })
      } else if (m.t === 'sdp' && pc.current && !pc.current.currentRemoteDescription) {
        await pc.current.setRemoteDescription(m.sdp)
        await flushIce()
        setPhase('active'); beginTimer()
      } else if (m.t === 'ice') {
        await addIce(m.ice)
      } else if (m.t === 'reject' || m.t === 'end') {
        logCall(m.t === 'reject' ? 'rejected' : undefined); cleanup()
      }
    })
// ring the peer's inbox
    // (repeats every 4 s for ~45 s, so someone who opens the app a few seconds late still gets the call)
    const inboxCh = supabase.channel(`flux-call-inbox-${to}`)
    ringCh.current = inboxCh
    const ring = () => void inboxCh.send({ type: 'broadcast', event: 'ring', payload: { callId: id, from: userId, fromName: myName, kind: k } })
    let tries = 0
    inboxCh.subscribe(status => {
      if (status !== 'SUBSCRIBED') return
      ring()
      window.clearInterval(ringLoop.current)
      ringLoop.current = window.setInterval(() => {
        tries += 1
        if (tries > 11 || callId.current !== id) { window.clearInterval(ringLoop.current); void supabase.removeChannel(inboxCh); if (ringCh.current === inboxCh) ringCh.current = null; return }
        ring()
      }, 4000)
    })
  }, [userId, phase, myName, joinRoom, makePeer, attachLocal, send, beginTimer, cleanup, addIce, flushIce, logCall])

  const start = useCallback((to: string, name: string, k: CallKind, avatar?: string) => {
    if (!userId || phase !== 'idle') return
    void areFriends(userId, to).then(ok => {
      if (!ok) { toast.error('لازم يقبل طلب الصداقة الأول عشان تقدر تكلّمه'); return }
      startCall(to, name, k, avatar)
    })
  }, [userId, phase, startCall])

  const accept = useCallback(() => {
    const id = callId.current
    joinRoom(id, async m => {
      if (m.callId !== id) return
      if (m.t === 'sdp' && pc.current && m.sdp.type === 'offer') {
        await pc.current.setRemoteDescription(m.sdp)
        await flushIce()
        const answer = await pc.current.createAnswer()
        await pc.current.setLocalDescription(answer)
        send({ t: 'sdp', callId: id, sdp: answer })
        setPhase('active'); beginTimer()
      } else if (m.t === 'ice') {
        await addIce(m.ice)
      } else if (m.t === 'end') {
        cleanup()
      }
    })
    // wait for channel subscribe, then notify caller
    window.setTimeout(async () => {
      await refreshIce()
      makePeer(id)
      attachLocal(kind)
        .then(() => send({ t: 'accept', callId: id }))
        .catch(() => { send({ t: 'reject', callId: id }); cleanup() })
    }, 600)
  }, [joinRoom, makePeer, attachLocal, send, kind, beginTimer, cleanup, addIce, flushIce])

  const reject = useCallback(() => {
    joinRoom(callId.current, () => undefined)
    window.setTimeout(() => { send({ t: 'reject', callId: callId.current }); window.setTimeout(cleanup, 300) }, 500)
  }, [joinRoom, send, cleanup])

  const hangup = useCallback(() => {
    send({ t: 'end', callId: callId.current })
    logCall()
    window.setTimeout(cleanup, 300)
  }, [send, cleanup, logCall])

  const toggleMute = useCallback(() => {
    localStream.current?.getAudioTracks().forEach(t => { t.enabled = !t.enabled })
    setMuted(m => !m)
  }, [])

  const toggleCamera = useCallback(() => {
    localStream.current?.getVideoTracks().forEach(t => { t.enabled = !t.enabled })
    setCameraOff(c => !c)
  }, [])

  const toggleDim = useCallback(() => setDimMode(m => (m === 'off' ? 'manual' : 'off')), [])

  const toggleSpeaker = useCallback(async () => {
    const el = remoteRef.current as (HTMLVideoElement & { setSinkId?: (id: string) => Promise<void> }) | null
    if (!el?.setSinkId) { toast.info('تبديل السماعة بيتحكم فيه نظام الأندرويد في المتصفح. هيشتغل كامل في تطبيق الأندرويد'); return }
    try {
      const outs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audiooutput')
      const ear = outs.find(d => /ear|handset|receiver|communications|سماعة الأذن/i.test(d.label))
      const loud = outs.find(d => /speaker|loud|مكبر/i.test(d.label)) ?? outs.find(d => d.deviceId === 'default') ?? outs[0]
      const next = !speaker
      const target = next ? loud : ear
      if (!target) return
      await el.setSinkId(target.deviceId)
      setSpeaker(next)
    } catch { /* output switching isn't supported on this device */ }
  }, [speaker])

  useEffect(() => {
    const unlock = () => {
      try {
        if (!audioCtx.current) audioCtx.current = new AudioContext()
        if (audioCtx.current.state === 'suspended') void audioCtx.current.resume()
      } catch { /* audio unavailable */ }
      if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission().catch(() => undefined)
    }
    window.addEventListener('pointerdown', unlock, { once: true })
    window.addEventListener('keydown', unlock, { once: true })
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock) }
  }, [])


  useEffect(() => {
    window.clearInterval(ringTimer.current); ringTimer.current = undefined
    if (phase !== 'incoming' && phase !== 'outgoing') { navigator.vibrate?.(0); if (phase !== 'idle') void navigator.serviceWorker?.ready.then(r => r.active?.postMessage({ type: 'clear-call' })).catch(() => undefined); return }
    // a real phone-like ringtone: bell notes with overtones and a decay, loud, repeated with a pause + long vibration
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!audioCtx.current && AC) audioCtx.current = new AC()
      if (audioCtx.current?.state === 'suspended') void audioCtx.current.resume().catch(() => undefined)
    } catch { /* audio unavailable */ }
    // soft, pleasant tones (a short "marimba" note: quick attack, smooth decay, a faint upper partial), not a harsh bell
    const note = (freq: number, start: number, dur: number, vol: number) => {
      const ctx = audioCtx.current
      if (!ctx || ctx.state !== 'running') return
      const t0 = ctx.currentTime + start
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
      g.connect(ctx.destination)
      ;([[1, 'sine', 1], [2, 'sine', 0.22], [4, 'sine', 0.05]] as const).forEach(([mul, type, amp]) => {
        const o = ctx.createOscillator(); const og = ctx.createGain()
        o.type = type; o.frequency.value = freq * mul; og.gain.value = amp
        o.connect(og); og.connect(g); o.start(t0); o.stop(t0 + dur + 0.05)
      })
    }
    const cycle = () => {
      if (phase === 'incoming') {
        // a friendly rising phrase, played twice, then a pause
        const phrase = [659.25, 783.99, 987.77, 783.99, 659.25, 880, 1174.66]
        phrase.forEach((f, i) => note(f, i * 0.19, 0.5, 0.2))
        phrase.forEach((f, i) => note(f, 1.7 + i * 0.19, 0.5, 0.2))
        navigator.vibrate?.([400, 200, 400, 200, 400])
      } else {
        // calling: two soft notes, like a gentle "ding-dong" while waiting for an answer
        note(523.25, 0, 0.55, 0.12); note(659.25, 0.5, 0.7, 0.12)
      }
    }
    cycle()
    ringTimer.current = window.setInterval(cycle, phase === 'incoming' ? 4200 : 3600)
    return () => { window.clearInterval(ringTimer.current); ringTimer.current = undefined; navigator.vibrate?.(0) }
  }, [phase])

  useEffect(() => {
    if (phase === 'idle') return
    const wl = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock
    void wl?.request('screen').then(l => { wakeLock.current = l }).catch(() => undefined)
    return () => { void wakeLock.current?.release().catch(() => undefined); wakeLock.current = null }
  }, [phase])

  useEffect(() => {
    if (phase !== 'active') return
    const el = remoteRef.current as (HTMLVideoElement & { setSinkId?: unknown }) | null
    if (!el || typeof el.setSinkId !== 'function') return
    void navigator.mediaDevices.enumerateDevices().then(list => setCanSpeaker(list.filter(d => d.kind === 'audiooutput').length > 1)).catch(() => undefined)
  }, [phase])

  useEffect(() => {
    if (phase !== 'active' || kind !== 'audio') return
    type Prox = { near: boolean; start: () => void; stop: () => void; addEventListener: (t: string, f: () => void) => void }
    const Sensor = (window as unknown as { ProximitySensor?: new (o?: { frequency: number }) => Prox }).ProximitySensor
    if (!Sensor) return
    let sensor: Prox | null = null
    try { sensor = new Sensor({ frequency: 5 }); const sn = sensor; sn.addEventListener('reading', () => setDimMode(m => (sn.near ? 'near' : m === 'near' ? 'off' : m))); sn.start() } catch { sensor = null }
    return () => { try { sensor?.stop() } catch { /* ignore */ } }
  }, [phase, kind])

  useEffect(() => cleanup, [cleanup])

  return { phase, kind, peerName, peerAvatar, seconds, muted, cameraOff, speaker, canSpeaker, dimMode, start, accept, reject, hangup, toggleMute, toggleCamera, toggleSpeaker: () => { void toggleSpeaker() }, toggleDim, localRef, remoteRef }
}

const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

const CX_CSS = `
.cx{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;align-items:center;color:var(--foreground,#fff);background:var(--page-bg,#0b0b14);overflow:hidden;animation:cxIn .32s cubic-bezier(.2,.8,.2,1)}
@keyframes cxIn{from{opacity:0;transform:translateY(14px) scale(.985)}to{opacity:1;transform:none}}
.cx-top{position:relative;z-index:2;width:100%;display:flex;align-items:center;justify-content:space-between;padding:calc(env(safe-area-inset-top,0px) + 14px) 16px 0}
.cx-round{width:48px;height:48px;border-radius:50%;border:1px solid var(--glass-brd,rgba(255,255,255,.14));background:var(--glass,rgba(255,255,255,.08));color:inherit;display:grid;place-items:center;backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);transition:transform .15s}
.cx-round:active{transform:scale(.92)}
.cx-round svg{width:22px;height:22px}
.cx-title{position:absolute;inset-inline:72px;top:calc(env(safe-area-inset-top,0px) + 14px);text-align:center;min-height:48px;display:flex;flex-direction:column;justify-content:center}
.cx-title h2{margin:0;font-size:19px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cx-status{font-size:14px;opacity:.72;font-variant-numeric:tabular-nums}
.cx-dots::after{content:'';animation:cxDots 1.4s steps(4,end) infinite}
@keyframes cxDots{0%{content:''}25%{content:'.'}50%{content:'..'}75%,100%{content:'...'}}
.cx-stage{position:relative;z-index:1;flex:1;width:100%;display:grid;place-items:center}
.cx-avatar{position:relative;width:200px;height:200px;display:grid;place-items:center}
.cx-avatar .flux-avatar{width:200px!important;height:200px!important;font-size:80px!important;border-radius:50%;box-shadow:0 0 0 1px var(--glass-brd,rgba(255,255,255,.14)),var(--shadow,0 16px 40px rgba(0,0,0,.4))}
.cx-pulse{position:absolute;inset:0;border-radius:50%;border:2px solid var(--primary,#7c6df2);opacity:0;animation:cxPulse 2.4s ease-out infinite}
.cx-pulse.b{animation-delay:.8s}.cx-pulse.c{animation-delay:1.6s}
@keyframes cxPulse{0%{transform:scale(1);opacity:.55}100%{transform:scale(1.7);opacity:0}}
.cx-panel{position:relative;z-index:2;width:calc(100% - 32px);max-width:440px;margin-bottom:calc(env(safe-area-inset-bottom,0px) + 16px);padding:20px 12px 18px;border-radius:34px;border:1px solid var(--glass-brd,rgba(255,255,255,.14));background:var(--nav-bg,rgba(18,14,46,.78));backdrop-filter:blur(28px) saturate(1.4);-webkit-backdrop-filter:blur(28px) saturate(1.4);box-shadow:var(--shadow,0 16px 40px rgba(0,0,0,.5));display:grid;grid-template-columns:repeat(3,1fr);gap:18px 8px;animation:cxUp .4s .08s cubic-bezier(.2,.8,.2,1) both}
@keyframes cxUp{from{opacity:0;transform:translateY(40px)}to{opacity:1;transform:none}}
.cx-item{display:flex;flex-direction:column;align-items:center;gap:8px;font-size:13px}
.cx-btn{width:66px;height:66px;border-radius:50%;border:1px solid var(--glass-brd,rgba(255,255,255,.12));background:var(--glass,rgba(255,255,255,.08));color:inherit;display:grid;place-items:center;transition:transform .15s,background .25s,color .25s}
.cx-btn:active{transform:scale(.9)}
.cx-btn svg{width:26px;height:26px}
.cx-btn.on{background:var(--prim-bg,var(--primary,#7c6df2));color:var(--prim-fg,#fff);border-color:transparent;box-shadow:var(--prim-shadow,none)}
.cx-btn.off{background:var(--foreground,#fff);color:var(--background,#111)}
.cx-btn.dis{opacity:.4;pointer-events:none}
.cx-btn.end{background:var(--destructive,#ff4d6d);color:#fff;border-color:transparent;box-shadow:0 8px 22px color-mix(in srgb,var(--destructive,#ff4d6d) 50%,transparent)}
.cx-btn.ok{background:var(--online,#22c55e);color:#fff;border-color:transparent;animation:cxShake 1.2s ease-in-out infinite}
@keyframes cxShake{0%,100%{transform:rotate(0)}20%{transform:rotate(-12deg)}40%{transform:rotate(12deg)}60%{transform:rotate(-8deg)}80%{transform:rotate(8deg)}}
.cx-remote{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0}
.cx-audio{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.cx-local{position:absolute;z-index:3;top:calc(env(safe-area-inset-top,0px) + 76px);inset-inline-start:16px;width:104px;height:144px;object-fit:cover;border-radius:18px;border:2px solid var(--glass-brd,rgba(255,255,255,.3));box-shadow:var(--shadow,none)}
.cx.vid::before{content:'';position:absolute;inset:0;z-index:1;background:linear-gradient(#000a,transparent 28%,transparent 55%,#000b)}
.cx.vid .cx-title,.cx.vid .cx-panel{color:#fff}
.cx-incoming .cx-panel{grid-template-columns:1fr 1fr;padding:22px 24px}
.cx-dim{position:absolute;inset:0;z-index:20;display:grid;place-items:center;background:#000;color:#777;font-size:13px}
.cx-mini{position:fixed;z-index:9999;top:calc(env(safe-area-inset-top,0px) + 8px);left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:10px;padding:8px 16px;border-radius:999px;border:1px solid var(--glass-brd,rgba(255,255,255,.14));background:var(--prim-bg,var(--primary,#7c6df2));color:var(--prim-fg,#fff);box-shadow:var(--prim-shadow,none);font-size:14px;font-weight:700;animation:cxIn .25s both}
.cx-mini svg{width:16px;height:16px}
`

export function CallOverlay({ call }: { call: CallState }) {
  const [mini, setMini] = useState(false)
  useEffect(() => { if (call.phase === 'idle' || call.phase === 'incoming') setMini(false) }, [call.phase])
  if (call.phase === 'idle') return null
  const video = call.kind === 'video'

  if (call.phase === 'incoming') {
    return (
      <div className={`cx cx-incoming${''}`} dir="rtl" role="alertdialog" aria-label="مكالمة واردة">
        <style>{CX_CSS}</style>
        <div className="cx-top"><span style={{ width: 48 }} /><div className="cx-title"><h2>{call.peerName}</h2><span className="cx-status">{video ? 'مكالمة فيديو واردة' : 'مكالمة صوتية واردة'}</span></div><span style={{ width: 48 }} /></div>
        <div className="cx-stage"><div className="cx-avatar"><i className="cx-pulse" /><i className="cx-pulse b" /><i className="cx-pulse c" /><Avatar name={call.peerName} src={call.peerAvatar} /></div></div>
        <div className="cx-panel">
          <div className="cx-item"><button className="cx-btn end" onClick={call.reject} aria-label="رفض المكالمة"><PhoneOff /></button><span>رفض</span></div>
          <div className="cx-item"><button className="cx-btn ok" onClick={call.accept} aria-label="قبول المكالمة">{video ? <Video /> : <Phone />}</button><span>رد</span></div>
        </div>
      </div>
    )
  }

  const status = call.phase === 'outgoing' ? <span className="cx-status">جارٍ الرنين<span className="cx-dots" /></span> : <span className="cx-status">{fmt(call.seconds)}</span>
  return (
    <>
      <style>{CX_CSS}</style>
      {mini && (
        <button className="cx-mini" onClick={() => setMini(false)} dir="rtl"><Phone /><span>{call.peerName}</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>{call.phase === 'active' ? fmt(call.seconds) : '…'}</span></button>
      )}
      <div className={`cx${video ? ' vid' : ''}`} dir="rtl" style={mini ? { visibility: 'hidden', pointerEvents: 'none' } : undefined}>
        {call.dimMode !== 'off' && <div className="cx-dim" onClick={() => { if (call.dimMode === 'manual') call.toggleDim() }}>{call.dimMode === 'manual' ? 'المس الشاشة للعودة' : ''}</div>}
        <video ref={call.remoteRef} autoPlay playsInline className={video ? 'cx-remote' : 'cx-audio'} />
        {video && <video ref={call.localRef} autoPlay playsInline muted className="cx-local" />}
        <div className="cx-top">
          <button className="cx-round" onClick={() => setMini(true)} aria-label="تصغير"><Minimize2 /></button>
          <div className="cx-title"><h2>{call.peerName}</h2>{status}</div>
          <span style={{ width: 48 }} />
        </div>
        <div className="cx-stage">
          {!video && <div className="cx-avatar">{call.phase === 'outgoing' && <><i className="cx-pulse" /><i className="cx-pulse b" /><i className="cx-pulse c" /></>}<Avatar name={call.peerName} src={call.peerAvatar} /></div>}
        </div>
        <div className="cx-panel">
          <div className="cx-item"><button className={`cx-btn ${call.speaker ? 'on' : ''}`} onClick={call.toggleSpeaker} aria-label="مكبر الصوت">{call.speaker ? <Volume2 /> : <Volume1 />}</button><span>سماعة</span></div>
          <div className="cx-item"><button className={`cx-btn ${video ? (call.cameraOff ? 'off' : 'on') : 'dis'}`} onClick={call.toggleCamera} aria-label="الكاميرا">{call.cameraOff || !video ? <VideoOff /> : <Video />}</button><span>كاميرا</span></div>
          <div className="cx-item"><button className={`cx-btn ${call.muted ? 'off' : ''}`} onClick={call.toggleMute} aria-label="كتم الصوت">{call.muted ? <MicOff /> : <Mic />}</button><span>{call.muted ? 'مكتوم' : 'كتم'}</span></div>
          <div className="cx-item"><button className={`cx-btn ${call.dimMode !== 'off' ? 'on' : ''} ${call.phase === 'active' && !video ? '' : 'dis'}`} onClick={call.toggleDim} aria-label="شاشة سوداء"><Moon /></button><span>شاشة سوداء</span></div>
          <div className="cx-item" style={{ gridColumn: 'span 2' }}><button className="cx-btn end" style={{ width: 'min(72%,190px)', borderRadius: 40 }} onClick={call.hangup} aria-label="إنهاء المكالمة"><PhoneOff /></button><span>إنهاء</span></div>
        </div>
      </div>
    </>
  )
}
