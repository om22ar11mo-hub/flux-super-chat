import { useCallback, useEffect, useRef, useState } from 'react'
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react'
import { supabase } from '@/integrations/supabase/client'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { Avatar } from './primitives'

export type CallKind = 'audio' | 'video'
type Phase = 'idle' | 'outgoing' | 'incoming' | 'active'
type Signal =
  | { t: 'ring'; callId: string; from: string; fromName: string; kind: CallKind }
  | { t: 'accept'; callId: string }
  | { t: 'reject'; callId: string }
  | { t: 'end'; callId: string }
  | { t: 'sdp'; callId: string; sdp: RTCSessionDescriptionInit }
  | { t: 'ice'; callId: string; ice: RTCIceCandidateInit }

const env = import.meta.env as unknown as Record<string, string | undefined>
const iceServers: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }]
if (env.VITE_TURN_URL) iceServers.push({ urls: env.VITE_TURN_URL.split(',').map(u => u.trim()), username: env.VITE_TURN_USERNAME ?? '', credential: env.VITE_TURN_CREDENTIAL ?? '' })
const RTC_CONFIG: RTCConfiguration = { iceServers }

export type CallState = {
  phase: Phase
  kind: CallKind
  peerName: string
  peerAvatar?: string | undefined
  seconds: number
  muted: boolean
  cameraOff: boolean
  start: (peerId: string, peerName: string, kind: CallKind, peerAvatar?: string) => void
  accept: () => void
  reject: () => void
  hangup: () => void
  toggleMute: () => void
  toggleCamera: () => void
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
  const pc = useRef<RTCPeerConnection | null>(null)
  const room = useRef<RealtimeChannel | null>(null)
  const inbox = useRef<RealtimeChannel | null>(null)
  const localStream = useRef<MediaStream | null>(null)
  const pendingIce = useRef<RTCIceCandidateInit[]>([])
  const callId = useRef('')
  const peerId = useRef('')
  const timer = useRef<number | undefined>(undefined)
  const localRef = useRef<HTMLVideoElement | null>(null)
  const remoteRef = useRef<HTMLVideoElement | null>(null)

  const cleanup = useCallback(() => {
    window.clearInterval(timer.current)
    pc.current?.close(); pc.current = null; pendingIce.current = []
    localStream.current?.getTracks().forEach(t => t.stop()); localStream.current = null
    if (room.current) void supabase.removeChannel(room.current); room.current = null
    if (remoteRef.current) remoteRef.current.srcObject = null
    if (localRef.current) localRef.current.srcObject = null
    setPhase('idle'); setSeconds(0); setMuted(false); setCameraOff(false)
  }, [])

  const send = useCallback((msg: Signal) => {
    void room.current?.send({ type: 'broadcast', event: 'sig', payload: msg })
  }, [])

  const beginTimer = useCallback(() => {
    window.clearInterval(timer.current)
    timer.current = window.setInterval(() => setSeconds(s => s + 1), 1000)
  }, [])

  const makePeer = useCallback((id: string) => {
    const conn = new RTCPeerConnection(RTC_CONFIG)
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

  // Incoming ring inbox
  useEffect(() => {
    if (!userId) return
    const ch = supabase.channel(`flux-call-inbox-${userId}`)
    ch.on('broadcast', { event: 'ring' }, ({ payload }) => {
      const p = payload as { callId: string; from: string; fromName: string; kind: CallKind }
      if (phase !== 'idle') return
      callId.current = p.callId; peerId.current = p.from
      setKind(p.kind); setPeerName(p.fromName); setPhase('incoming')
    }).subscribe()
    inbox.current = ch
    return () => { void supabase.removeChannel(ch); inbox.current = null }
  }, [userId, phase])

  const start = useCallback((to: string, name: string, k: CallKind, avatar?: string) => {
    if (!userId || phase !== 'idle') return
    const id = crypto.randomUUID()
    callId.current = id; peerId.current = to
    setKind(k); setPeerName(name); setPeerAvatar(avatar); setPhase('outgoing')
    joinRoom(id, async m => {
      if (m.callId !== id) return
      if (m.t === 'accept') {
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
        cleanup()
      }
    })
    // ring the peer's inbox
    const inboxCh = supabase.channel(`flux-call-inbox-${to}`)
    inboxCh.subscribe(status => {
      if (status === 'SUBSCRIBED') {
        void inboxCh.send({ type: 'broadcast', event: 'ring', payload: { callId: id, from: userId, fromName: myName, kind: k } })
          .then(() => supabase.removeChannel(inboxCh))
      }
    })
    void supabase.from('call_logs').insert({ caller_id: userId, recipient_id: to, status: 'ringing' })
  }, [userId, phase, myName, joinRoom, makePeer, attachLocal, send, beginTimer, cleanup, addIce, flushIce])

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
    window.setTimeout(() => {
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
    if (userId && peerId.current) void supabase.from('call_logs').insert({ caller_id: userId, recipient_id: peerId.current, status: seconds > 0 ? 'answered' : 'missed' })
    window.setTimeout(cleanup, 300)
  }, [send, cleanup, userId, seconds])

  const toggleMute = useCallback(() => {
    localStream.current?.getAudioTracks().forEach(t => { t.enabled = !t.enabled })
    setMuted(m => !m)
  }, [])

  const toggleCamera = useCallback(() => {
    localStream.current?.getVideoTracks().forEach(t => { t.enabled = !t.enabled })
    setCameraOff(c => !c)
  }, [])

  useEffect(() => cleanup, [cleanup])

  return { phase, kind, peerName, peerAvatar, seconds, muted, cameraOff, start, accept, reject, hangup, toggleMute, toggleCamera, localRef, remoteRef }
}

const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

export function CallOverlay({ call }: { call: CallState }) {
  if (call.phase === 'idle') return null
  return (
    <div className="call-overlay" dir="rtl">
      {call.kind === 'video' && <video ref={call.remoteRef} autoPlay playsInline className="call-remote" />}
      {call.kind === 'audio' && <video ref={call.remoteRef} autoPlay playsInline className="call-remote-audio" />}
      {call.kind === 'video' && <video ref={call.localRef} autoPlay playsInline muted className="call-local" />}
      <div className="call-info">
        <Avatar name={call.peerName} src={call.peerAvatar} />
        <h2>{call.peerName}</h2>
        <p className="call-status">
          {call.phase === 'outgoing' ? 'جارٍ الاتصال…' : call.phase === 'incoming' ? (call.kind === 'video' ? 'مكالمة فيديو واردة' : 'مكالمة صوتية واردة') : fmt(call.seconds)}
        </p>
      </div>
      <div className="call-controls">
        {call.phase === 'incoming' ? (
          <>
            <button className="call-btn call-accept" onClick={call.accept} aria-label="قبول المكالمة"><Phone /></button>
            <button className="call-btn call-decline" onClick={call.reject} aria-label="رفض المكالمة"><PhoneOff /></button>
          </>
        ) : (
          <>
            <button className={`call-btn ${call.muted ? 'call-btn-off' : ''}`} onClick={call.toggleMute} aria-label="كتم الصوت">{call.muted ? <MicOff /> : <Mic />}</button>
            {call.kind === 'video' && <button className={`call-btn ${call.cameraOff ? 'call-btn-off' : ''}`} onClick={call.toggleCamera} aria-label="إيقاف الكاميرا">{call.cameraOff ? <VideoOff /> : <Video />}</button>}
            <button className="call-btn call-decline" onClick={call.hangup} aria-label="إنهاء المكالمة"><PhoneOff /></button>
          </>
        )}
      </div>
    </div>
  )
}
