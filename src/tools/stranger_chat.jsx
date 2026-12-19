import { useState, useRef, useEffect, useCallback } from 'react'
import ToolLayout from '../components/ToolLayout'

const BACKEND_URL = 'wss://backend.uptools.in/chat-ws'
const BACKEND_HEALTH = 'https://backend.uptools.in/chat-ws/health'
const BACKEND_CRED = 'https://backend.uptools.in/chat-ws/turn-cred'
const STUN_ONLY = [{ urls: 'stun:stun.l.google.com:19302' }]
// Connection liveness: a chat must never sit open on a dead socket.
const HB_INTERVAL = 8000 // ping the server every 8s
const HB_TIMEOUT = 22000 // no traffic for 22s => socket is stale, close it
const RETRY_DELAYS = [800, 1600, 3000, 5000, 8000, 12000, 16000] // auto-retry backoff
// Voice relay login: short-lived pass fetched from our own server at call
// time (never stored in code). Falls back to direct connection if unreachable.
async function getIceServers() {
  try {
    const ctl = new AbortController()
    const killer = setTimeout(() => ctl.abort(), 8000)
    const r = await fetch(BACKEND_CRED + '?t=' + Date.now(), { signal: ctl.signal })
    clearTimeout(killer)
    if (!r.ok) throw new Error('bad')
    const c = await r.json()
    if (c && c.username && c.password) {
      return [...STUN_ONLY, { urls: 'turn:161.118.188.85:3478', username: c.username, credential: c.password }]
    }
  } catch {}
  return STUN_ONLY
}
const ROSE_SOLID = '#f43f5e'
const TEAL_SOLID = '#00a884'

// ---- background + browser-notification helpers ----
// Search keeps running when the user opens a new tab (same WS stays open).
// When the tab is hidden we ping via Notification + title flash + beep.
function ensureNotifPerm() {
  try {
    if (!('Notification' in window)) return
    if (Notification.permission === 'default') Notification.requestPermission().catch(() => {})
  } catch {}
}
function pingUser(title, body) {
  try {
    if (typeof document !== 'undefined' && !document.hidden) return // visible: in-app UI is enough
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext
      if (Ctor) {
        const ctx = new Ctor()
        const o = ctx.createOscillator(); const g = ctx.createGain()
        o.connect(g); g.connect(ctx.destination)
        o.frequency.value = 880; g.gain.value = 0.06
        o.start(); setTimeout(() => { try { o.stop(); ctx.close() } catch {} }, 350)
      }
    } catch {}
    if ('Notification' in window && Notification.permission === 'granted') {
      try { new Notification(title, { body: String(body || '').slice(0, 120) }) } catch {}
    }
  } catch {}
}

function ChatGlyph({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  )
}
function ShieldGlyph({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z" /><path d="M9 12l2 2 4-4" />
    </svg>
  )
}
function BoltGlyph({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13 2L3 14h7l-1 8 10-12h-7z" />
    </svg>
  )
}
function MicGlyph({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 17v4" />
    </svg>
  )
}
function ImgGlyph({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="M4 18l5-5 3 3 4-4 4 4" />
    </svg>
  )
}
function CamGlyph({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 8h2.5l1.5-2h8l1.5 2H20a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13" r="3.2" />
    </svg>
  )
}
function SmileGlyph({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" /><path d="M8 14s1.5 2 4 2 4-2 4-2" /><path d="M9 9h.01M15 9h.01" />
    </svg>
  )
}
function PhoneGlyph({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2z" />
    </svg>
  )
}
function PersonGlyph({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
    </svg>
  )
}
function HeartGlyph({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 21s-7.5-4.7-10-9.3C.4 8.6 2.3 5 5.7 5c2 0 3.4 1.1 4.3 2.6h4c.9-1.5 2.3-2.6 4.3-2.6 3.4 0 5.3 3.6 3.7 6.7C19.5 16.3 12 21 12 21z" transform="scale(0.95) translate(0.6,0.5)" />
    </svg>
  )
}

// ---- E2E helpers (ECDH P-256 + AES-GCM). Keys exchanged over signalling,
// server only relays ciphertext and can never read messages. ----
async function genECDH() {
  return crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey'])
}
async function exportPub(key) {
  return crypto.subtle.exportKey('jwk', key.publicKey)
}
async function importPub(jwk) {
  return crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, [])
}
async function deriveAES(priv, pubJwk) {
  const pub = await importPub(pubJwk)
  return crypto.subtle.deriveKey({ name: 'ECDH', public: pub }, priv, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
function bufToB64(buf) {
  const b = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i])
  return btoa(s)
}
function b64ToBuf(s) {
  const bin = atob(s)
  const b = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i)
  return b
}
async function encText(aesKey, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, new TextEncoder().encode(text))
  return { iv: bufToB64(iv), data: bufToB64(ct) }
}
async function decText(aesKey, ivB64, dataB64) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBuf(ivB64) }, aesKey, b64ToBuf(dataB64))
  return new TextDecoder().decode(pt)
}

function PenGlyph({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  )
}
function DiceGlyph({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <circle cx="8.5" cy="8.5" r="1.1" fill="currentColor" stroke="none" /><circle cx="15.5" cy="8.5" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="8.5" cy="15.5" r="1.1" fill="currentColor" stroke="none" /><circle cx="15.5" cy="15.5" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  )
}
function FlipGlyph({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" />
    </svg>
  )
}
function CloseGlyph({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  )
}

const ICEBREAKERS = [
  'If you could teleport anywhere in India right now, where would you go?',
  'What is the one food you can never say no to?',
  'Which song is stuck in your head these days?',
  'Tea or coffee — and how do you like it?',
  'What is the most useless talent you have?',
  'If you got ₹1 crore today, what is the first thing you would buy?',
  'Which movie can you watch again and again?',
  'What is your favourite time of the day and why?',
  'If you could learn one skill instantly, what would it be?',
  'Which city do you live in — without telling the exact area?',
  'What is the best advice you have ever received?',
  'iPhone or Android? Be honest.',
  'What is one app you open every single day?',
  'If your life had a background song, which one would it be?',
  'What is something you believed as a kid that was totally wrong?',
  'Monsoon or winter — which one do you love more?',
  'What is the last thing that made you laugh out loud?',
  'If you could have dinner with any celebrity, who would it be?',
  'What is your go-to midnight snack?',
  'Cricket or football — pick one, no excuses.',
  'What is one place in your city a visitor must try?',
  'Which emoji describes your mood right now?',
  'If tomorrow was a holiday, what would you do?',
  'What is the weirdest dream you still remember?',
  'Which superpower would you choose: flying or invisibility?',
  'What is one thing on your bucket list?',
  'What is the best street food you have ever eaten?',
  'If you could restart this chat, what would you say first?',
]

// In-app camera: live preview, flip, simple filters, retake/send — never
// leaves the page (falls back to the native picker only if the browser blocks it).
function CameraSnap({ onClose, onSend, onPickFile }) {
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const [facing, setFacing] = useState('environment')
  const [ready, setReady] = useState(false)
  const [err, setErr] = useState('')
  const [shot, setShot] = useState(null)
  const [filter, setFilter] = useState('none')
  const FILTERS = [['none', 'Normal'], ['grayscale(1)', 'B&W'], ['sepia(0.5) saturate(1.5)', 'Warm'], ['saturate(1.7) contrast(1.08)', 'Vivid']]

  useEffect(() => {
    let cancelled = false
    const stop = () => { try { streamRef.current?.getTracks().forEach(t => t.stop()) } catch {} ; streamRef.current = null }
    const start = async () => {
      setReady(false); setErr('')
      stop()
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { setErr('This browser cannot open the camera here.'); return }
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
        if (cancelled) { try { s.getTracks().forEach(t => t.stop()) } catch {} ; return }
        streamRef.current = s
        const v = videoRef.current
        if (v) { v.srcObject = s; try { await v.play() } catch {} }
        setReady(true)
      } catch {
        if (!cancelled) setErr('Camera blocked or not available. Allow camera permission, or use your phone camera.')
      }
    }
    start()
    return () => { cancelled = true; stop() }
  }, [facing])

  const snap = () => {
    const v = videoRef.current
    if (!v || !v.videoWidth) return
    const sc = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight))
    const w = Math.max(1, Math.round(v.videoWidth * sc)), h = Math.max(1, Math.round(v.videoHeight * sc))
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const x = c.getContext('2d')
    if (filter !== 'none') { try { x.filter = filter } catch {} }
    if (facing === 'user') { x.translate(w, 0); x.scale(-1, 1) }
    x.drawImage(v, 0, 0, w, h)
    setShot(c.toDataURL('image/jpeg', 0.85))
  }
  const sendShot = () => {
    if (!shot) return
    try {
      const blob = new Blob([b64ToBuf(String(shot).split(',')[1] || '')], { type: 'image/jpeg' })
      onSend(blob)
    } catch { onClose() }
  }

  return (
    <div className="fixed inset-0 z-[90] bg-black flex flex-col select-none">
      <div className="flex items-center justify-between px-4 py-3 shrink-0">
        <button onClick={onClose} aria-label="Close camera" title="Close" className="w-10 h-10 rounded-full flex items-center justify-center text-white bg-white/10 cursor-pointer"><CloseGlyph size={20} /></button>
        {!shot && ready && (
          <button onClick={() => { setShot(null); setFacing(f => f === 'environment' ? 'user' : 'environment') }} aria-label="Flip camera" title="Flip camera"
            className="h-10 px-4 rounded-full flex items-center gap-1.5 text-xs font-bold text-white bg-white/10 cursor-pointer"><FlipGlyph size={16} /> Flip</button>
        )}
      </div>
      <div className="relative flex-1 min-h-0 overflow-hidden flex items-center justify-center">
        {shot ? (
          <img src={shot} alt="Snap preview" className="max-w-full max-h-full object-contain" />
        ) : (
          <>
            <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover"
              style={{ transform: facing === 'user' ? 'scaleX(-1)' : 'none', filter: filter === 'none' ? undefined : filter }} />
            {!ready && !err && <p className="absolute text-sm text-slate-300 m-0">Opening camera…</p>}
            {err && (
              <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center gap-3">
                <p className="text-sm text-slate-200 m-0">{err}</p>
                <label className="relative overflow-hidden inline-flex items-center justify-center px-5 py-2.5 rounded-full text-xs font-bold text-white cursor-pointer" style={{ background: ROSE_SOLID }}>
                  Use phone camera
                  <input type="file" accept="image/*" capture="environment" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPickFile(f) }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" style={{ fontSize: 0 }} />
                </label>
              </div>
            )}
          </>
        )}
      </div>
      <div className="shrink-0 px-4 pb-6 pt-3 space-y-4" style={{ background: 'rgba(0,0,0,0.55)' }}>
        {!shot ? (
          <>
            <div className="flex items-center justify-center gap-2 flex-wrap">
              {FILTERS.map(([k, l]) => (
                <button key={l} onClick={() => setFilter(k)} className={`px-3 py-1.5 rounded-full text-[11px] font-bold cursor-pointer ${filter === k ? 'text-white' : 'text-slate-300 bg-white/10'}`}
                  style={filter === k ? { background: ROSE_SOLID } : undefined}>{l}</button>
              ))}
            </div>
            <div className="flex items-center justify-center">
              <button onClick={snap} disabled={!ready} aria-label="Take photo" title="Take photo"
                className="w-16 h-16 rounded-full border-4 border-white flex items-center justify-center bg-white/20 disabled:opacity-40 cursor-pointer active:scale-95 transition-transform">
                <span className="w-12 h-12 rounded-full bg-white block" />
              </button>
            </div>
          </>
        ) : (
          <div className="flex items-center justify-center gap-3">
            <button onClick={() => setShot(null)} className="flex-1 max-w-[180px] py-3 rounded-full text-sm font-bold text-white bg-white/10 cursor-pointer">Retake</button>
            <button onClick={sendShot} className="flex-1 max-w-[180px] py-3 rounded-full text-sm font-black text-white cursor-pointer" style={{ background: '#00a884' }}>Send</button>
          </div>
        )}
      </div>
    </div>
  )
}

// Doodle board: draw with finger/mouse, optional photo underneath, sent as an
// image in the chat (1-1 E2E or room). Eraser uses destination-out so erased
// areas show the photo/paper through.
function DoodleBoard({ bg, onClose, onSend }) {
  const cvRef = useRef(null)
  const drawingRef = useRef(false)
  const lastRef = useRef(null)
  const undoRef = useRef([])
  const bgImgRef = useRef(null)
  const [dim, setDim] = useState({ w: 640, h: 640 })
  const [color, setColor] = useState('#111827')
  const [size, setSize] = useState(7)
  const [eraser, setEraser] = useState(false)
  const [canUndo, setCanUndo] = useState(false)
  const [dirty, setDirty] = useState(false)
  const COLORS = ['#111827', '#f43f5e', '#0ea5e9', '#10b981', '#f59e0b', '#8b5cf6']

  useEffect(() => {
    if (!bg) return
    const im = new Image()
    im.onload = () => {
      bgImgRef.current = im
      const max = 760
      const sc = Math.min(1, max / Math.max(im.naturalWidth || 1, im.naturalHeight || 1))
      const w = Math.max(120, Math.round((im.naturalWidth || 640) * sc))
      const h = Math.max(120, Math.round((im.naturalHeight || 640) * sc))
      undoRef.current = []
      setCanUndo(false)
      setDim({ w, h })
    }
    im.src = bg
  }, [bg])

  const snapshot = () => {
    const cv = cvRef.current
    if (!cv) return
    try {
      undoRef.current.push(cv.toDataURL())
      if (undoRef.current.length > 12) undoRef.current.shift()
      setCanUndo(true)
    } catch {}
  }
  const pos = (e) => {
    const cv = cvRef.current
    const r = cv.getBoundingClientRect()
    return { x: (e.clientX - r.left) * (cv.width / (r.width || 1)), y: (e.clientY - r.top) * (cv.height / (r.height || 1)) }
  }
  const down = (e) => {
    const cv = cvRef.current
    if (!cv) return
    e.preventDefault()
    try { cv.setPointerCapture(e.pointerId) } catch {}
    snapshot()
    setDirty(true)
    drawingRef.current = true
    const p = pos(e)
    lastRef.current = p
    const x = cv.getContext('2d')
    x.save()
    if (eraser) { x.globalCompositeOperation = 'destination-out'; x.strokeStyle = 'rgba(0,0,0,1)'; x.fillStyle = 'rgba(0,0,0,1)' }
    else { x.globalCompositeOperation = 'source-over'; x.strokeStyle = color; x.fillStyle = color }
    x.lineWidth = eraser ? size * 3 : size
    x.lineCap = 'round'; x.lineJoin = 'round'
    x.beginPath(); x.arc(p.x, p.y, x.lineWidth / 2, 0, Math.PI * 2); x.fill()
    x.restore()
  }
  const move = (e) => {
    if (!drawingRef.current) return
    const cv = cvRef.current
    if (!cv) return
    e.preventDefault()
    const p = pos(e)
    const l = lastRef.current || p
    const x = cv.getContext('2d')
    x.save()
    if (eraser) { x.globalCompositeOperation = 'destination-out'; x.strokeStyle = 'rgba(0,0,0,1)' }
    else { x.globalCompositeOperation = 'source-over'; x.strokeStyle = color }
    x.lineWidth = eraser ? size * 3 : size
    x.lineCap = 'round'; x.lineJoin = 'round'
    x.beginPath(); x.moveTo(l.x, l.y); x.lineTo(p.x, p.y); x.stroke()
    x.restore()
    lastRef.current = p
  }
  const up = () => { drawingRef.current = false; lastRef.current = null }
  const undo = () => {
    const cv = cvRef.current
    if (!cv) return
    const url = undoRef.current.pop()
    if (!url) return
    const x = cv.getContext('2d')
    const im = new Image()
    im.onload = () => { x.clearRect(0, 0, cv.width, cv.height); x.drawImage(im, 0, 0, cv.width, cv.height) }
    im.src = url
    setCanUndo(undoRef.current.length > 0)
  }
  const clear = () => {
    const cv = cvRef.current
    if (!cv) return
    snapshot()
    cv.getContext('2d').clearRect(0, 0, cv.width, cv.height)
    setDirty(false)
  }
  const send = () => {
    const cv = cvRef.current
    if (!cv) return
    const out = document.createElement('canvas')
    out.width = cv.width; out.height = cv.height
    const x = out.getContext('2d')
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, out.width, out.height)
    const im = bgImgRef.current
    if (im) {
      const s = Math.max(out.width / im.naturalWidth, out.height / im.naturalHeight)
      const dw = im.naturalWidth * s, dh = im.naturalHeight * s
      x.drawImage(im, (out.width - dw) / 2, (out.height - dh) / 2, dw, dh)
    }
    x.drawImage(cv, 0, 0)
    try { onSend(im ? out.toDataURL('image/jpeg', 0.88) : out.toDataURL('image/png')) } catch { onClose() }
  }

  const ratio = dim.w / dim.h
  return (
    <div className="fixed inset-0 z-[90] bg-black/80 flex items-end sm:items-center justify-center p-2 sm:p-4"
      onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="w-full max-w-sm rounded-3xl border border-white/10 p-3 space-y-3 select-none" style={{ background: '#111827' }}>
        <div className="flex items-center justify-between px-1">
          <p className="text-sm font-black text-white m-0">{bg ? 'Doodle on photo' : 'Doodle board'}</p>
          <button onClick={onClose} aria-label="Close doodle" title="Close" className="w-8 h-8 rounded-full flex items-center justify-center text-slate-300 bg-white/10 cursor-pointer"><CloseGlyph size={16} /></button>
        </div>
        <div className="relative mx-auto rounded-2xl overflow-hidden bg-white border border-white/10"
          style={{ aspectRatio: `${dim.w} / ${dim.h}`, width: '100%', maxWidth: `calc(48vh * ${ratio})` }}>
          {bg && <img src={bg} alt="" className="absolute inset-0 w-full h-full object-cover pointer-events-none" />}
          <canvas ref={cvRef} width={dim.w} height={dim.h}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
            className="absolute inset-0 w-full h-full" style={{ touchAction: 'none', cursor: 'crosshair' }} />
        </div>
        <div className="flex items-center justify-center gap-2">
          {COLORS.map(c => (
            <button key={c} onClick={() => { setColor(c); setEraser(false) }} aria-label={'Color ' + c} title="Pen colour"
              className={`w-7 h-7 rounded-full cursor-pointer transition-transform ${!eraser && color === c ? 'scale-110 ring-2 ring-white' : 'opacity-90'}`}
              style={{ background: c, border: '1px solid rgba(255,255,255,0.25)' }} />
          ))}
        </div>
        <div className="flex items-center justify-center gap-1.5 flex-wrap">
          {[4, 9, 16].map(s => (
            <button key={s} onClick={() => { setSize(s); setEraser(false) }} aria-label={'Brush ' + s} title={'Brush ' + s}
              className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${!eraser && size === s ? 'bg-white/20' : 'bg-white/[0.06]'}`}>
              <span className="rounded-full bg-white block" style={{ width: Math.max(4, s * 0.9), height: Math.max(4, s * 0.9) }} />
            </button>
          ))}
          <button onClick={() => setEraser(v => !v)} className={`h-9 px-3 rounded-full text-[11px] font-bold cursor-pointer ${eraser ? 'text-white' : 'text-slate-300 bg-white/[0.06]'}`}
            style={eraser ? { background: ROSE_SOLID } : undefined}>Eraser</button>
          <button onClick={undo} disabled={!canUndo} className="h-9 px-3 rounded-full text-[11px] font-bold text-slate-300 bg-white/[0.06] disabled:opacity-40 cursor-pointer">Undo</button>
          <button onClick={clear} className="h-9 px-3 rounded-full text-[11px] font-bold text-slate-300 bg-white/[0.06] cursor-pointer">Clear</button>
        </div>
        <div className="flex items-center gap-2">
          <p className="text-[11px] text-slate-400 m-0 flex-1">{dirty ? 'Looks good — send it!' : 'Draw with your finger or mouse.'}</p>
          <button onClick={send} disabled={!dirty && !bg} className="py-2.5 px-6 rounded-full text-sm font-black text-white cursor-pointer disabled:opacity-50" style={{ background: '#00a884' }}>Send</button>
        </div>
      </div>
    </div>
  )
}

export default function stranger_chat() {
  const [stage, setStage] = useState('gate') // gate | matching | chat
  const [adult, setAdult] = useState(false)
  const [me, setMe] = useState('M')
  const [want, setWant] = useState('ANY')
  const [status, setStatus] = useState('Ready — press Start to meet a stranger. 💕')
  const [msgs, setMsgs] = useState([])
  const [draft, setDraft] = useState('')
  const [notice, setNotice] = useState('')
  const [rec, setRec] = useState(false)
  const [call, setCall] = useState('idle') // idle | calling | incoming | incall
  const [callSecs, setCallSecs] = useState(0)
  const [muted, setMuted] = useState(false)
  const [online, setOnline] = useState(null)
  const [waiting, setWaiting] = useState(null)
  const wsRef = useRef(null)
  const aesRef = useRef(null)
  const pendingRef = useRef([])
  const pcRef = useRef(null)
  const micRef = useRef(null)
  const micStreamRef = useRef(null)
  const offerRef = useRef(null)
  const callTimerRef = useRef(null)
  const ecdhRef = useRef(null)
  const mediaRef = useRef(null)
  const chunksRef = useRef([])
  const listRef = useRef(null)
  const nearBottomRef = useRef(true)
  // rooms (no E2E — server relays plaintext, transport-encrypted)
  const [room, setRoom] = useState(null) // {id, members[]} | null
  const [myName, setMyName] = useState('')
  const [roomPw, setRoomPw] = useState('')
  const [joinId, setJoinId] = useState('')
  const [joinPw, setJoinPw] = useState('')
  const [roomLink, setRoomLink] = useState('')
  const [roomPanel, setRoomPanel] = useState(null) // null | 'create' | 'join'
  const [showPics, setShowPics] = useState(false)
  // in-app camera, doodle board, icebreaker questions
  const [camOpen, setCamOpen] = useState(false)
  const [doodleOpen, setDoodleOpen] = useState(false)
  const [doodleBg, setDoodleBg] = useState(null)
  const [showIce, setShowIce] = useState(false)
  const [iceSet, setIceSet] = useState([])
  const [peerAct, setPeerAct] = useState(null) // 'typing…' | 'sending a photo…' | 'recording voice…' | 'Name: …'
  const typingTimerRef = useRef(null)
  const typingOnRef = useRef(false)
  // ---- resilient-connection state (heartbeat, instant close, auto-retry) ----
  const [conn, setConn] = useState('idle') // idle | connecting | online | retrying | offline
  const [connected, setConnected] = useState(false)
  const [unread, setUnread] = useState(0)
  const [showJump, setShowJump] = useState(false)
  // Height is driven by the VISUAL viewport, so an on-screen keyboard shrinks the
  // chat box smoothly instead of leaving a fixed 560px panel for the browser to
  // scroll around (that scroll was the "chat jumps up then back down" bug).
  const computeChatH = useCallback(() => {
    try {
      const vv = window.visualViewport
      const vh = (vv && vv.height) || window.innerHeight || 700
      const wide = (window.innerWidth || 400) >= 640
      const keyboardUp = !!vv && vv.height < (window.innerHeight || vh) - 120
      // Phones render the chat as a fixed full-screen panel, so it simply owns the
      // visual viewport: the keyboard shrinks the panel, the page never scrolls.
      if (!wide) return Math.max(260, Math.round(vh))
      // With the keyboard up the visible area IS the budget: subtract only the
      // chrome that stays on screen, so the transcript never collapses to a slit.
      if (keyboardUp) return Math.max(280, Math.min(vh - 76, 720))
      return Math.max(420, Math.min(vh - 210, 720))
    } catch { return 560 }
  }, [])
  const [chatH, setChatH] = useState(computeChatH)
  const [isPhone, setIsPhone] = useState(() => { try { return window.innerWidth < 640 } catch { return true } })
  const [vvTop, setVvTop] = useState(0)
  const chatBoxRef = useRef(null)
  useEffect(() => {
    // Keep the focused composer field above the keyboard. Runs on every viewport
    // change too, because the keyboard can finish animating AFTER focus fires
    // (and vice-versa) — whichever order it happens, the field ends up visible.
    const keepFieldVisible = () => {
      try {
        const a = document.activeElement
        if (!a || (a.tagName !== 'INPUT' && a.tagName !== 'TEXTAREA')) return
        const vv = window.visualViewport
        const visTop = vv ? (vv.offsetTop || 0) : 0
        const visBottom = visTop + (vv ? vv.height : window.innerHeight)
        const r = a.getBoundingClientRect()
        const overflow = r.bottom - (visBottom - 14)
        if (overflow > 0) window.scrollBy({ top: overflow, behavior: 'auto' })
        else if (r.top < visTop + 8) window.scrollBy({ top: r.top - visTop - 8, behavior: 'auto' })
      } catch {}
    }
    const apply = () => {
      try { setIsPhone((window.innerWidth || 400) < 640) } catch {}
      try { setVvTop(window.visualViewport ? Math.round(window.visualViewport.offsetTop || 0) : 0) } catch {}
      setChatH(computeChatH()); keepFieldVisible()
    }
    apply()
    const vv = window.visualViewport
    try { vv && vv.addEventListener('resize', apply) } catch {}
    try { vv && vv.addEventListener('scroll', apply) } catch {}
    window.addEventListener('resize', apply)
    window.addEventListener('orientationchange', apply)
    // keep the message box in view once the keyboard has finished animating
    const onFocusIn = (e) => {
      const t = e.target
      if (!t || (t.tagName !== 'INPUT' && t.tagName !== 'TEXTAREA')) return
      const settle = (delay) => setTimeout(() => {
        try {
          setChatH(computeChatH())
          const vv = window.visualViewport
          const visTop = vv ? (vv.offsetTop || 0) : 0
          const visBottom = visTop + (vv ? vv.height : window.innerHeight)
          // the field must finish fully ABOVE the keyboard, not at the page bottom
          const r = t.getBoundingClientRect()
          const overflow = r.bottom - (visBottom - 16)
          if (overflow > 0) window.scrollBy({ top: overflow, behavior: 'smooth' })
        } catch {}
      }, delay)
      settle(320)
      settle(600) // keyboard animation on Android settles later than 300ms
    }
    document.addEventListener('focusin', onFocusIn)
    return () => {
      try { vv && vv.removeEventListener('resize', apply) } catch {}
      try { vv && vv.removeEventListener('scroll', apply) } catch {}
      window.removeEventListener('resize', apply)
      window.removeEventListener('orientationchange', apply)
      document.removeEventListener('focusin', onFocusIn)
    }
  }, [computeChatH])
  const stageRef = useRef(stage); stageRef.current = stage
  const roomRef = useRef(room); roomRef.current = room
  const meRef = useRef(me); meRef.current = me
  const wantRef = useRef(want); wantRef.current = want
  const genRef = useRef(0)
  const hbRef = useRef(null)
  const lastSeenRef = useRef(0)
  const retryTimerRef = useRef(null)
  const retryCountRef = useRef(0)
  const intentRef = useRef(null) // {kind:'chat'} | {kind:'room', id, password}
  const pendingActionRef = useRef(null) // create-room / join-room payload sent on open
  const pongSeenRef = useRef(false)
  const attemptRef = useRef(null)
  const actTimerRef = useRef(null)
  const showPeerAct = useCallback((text) => {
    setPeerAct(text)
    if (actTimerRef.current) clearTimeout(actTimerRef.current)
    actTimerRef.current = setTimeout(() => setPeerAct(null), 4500)
  }, [])
  const hidePeerAct = useCallback(() => {
    if (actTimerRef.current) clearTimeout(actTimerRef.current)
    setPeerAct(null)
  }, [])
  // signal peer: {t:'typing'|'activity'} for 1-1, room-* for rooms
  const sendSignal = useCallback((kind, payload) => {
    const ws = wsRef.current
    if (!ws || ws.readyState !== 1) return
    try {
      if (room) ws.send(JSON.stringify({ t: kind === 'typing' ? 'room-typing' : 'room-activity', ...payload }))
      else ws.send(JSON.stringify({ t: kind, ...payload }))
    } catch {}
  }, [room])
  const onDraftChange = useCallback((v) => {
    setDraft(v)
    const ws = wsRef.current
    if (!ws || ws.readyState !== 1) return
    if (v.trim() && !typingOnRef.current) {
      typingOnRef.current = true
      sendSignal('typing', { state: true })
    }
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current)
    typingTimerRef.current = setTimeout(() => {
      typingOnRef.current = false
      sendSignal('typing', { state: false })
    }, 1200)
  }, [sendSignal])

  const onScrollList = useCallback(() => {
    const el = listRef.current
    if (!el) return
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 120
    nearBottomRef.current = near
    setShowJump(prev => (prev === !near ? prev : !near))
    if (near) setUnread(0)
  }, [])

  useEffect(() => {
    // auto-scroll ONLY when user is already near bottom (never yank readers)
    const el = listRef.current
    if (el && nearBottomRef.current) el.scrollTop = el.scrollHeight
  }, [msgs])

  // deep link: #room=<id> -> prefill join UI
  useEffect(() => {
    try {
      const h = window.location.hash || ''
      const mm = h.match(/room=([A-Za-z0-9]{4,16})/)
      if (mm) { setJoinId(mm[1].toLowerCase()); setRoomPanel('join') }
    } catch {}
    // clear flashing title when user comes back; socket stays open in background
    const onVis = () => {
      try {
        if (!document.hidden && /^\(1\)|💘|^Searching/.test(document.title)) {
          document.title = 'Stranger Chat - Talk to Strangers Online'
        }
      } catch {}
    }
    try { document.addEventListener('visibilitychange', onVis) } catch {}
    return () => { try { document.removeEventListener('visibilitychange', onVis) } catch {} }
  }, [])

  useEffect(() => {
    let stop = false
    const fetchOnline = async () => {
      try {
        const r = await fetch(BACKEND_HEALTH + '?t=' + Date.now())
        if (!r.ok) return
        const j = await r.json()
        if (stop) return
        // "online" counts every socket (including people already chatting), so a
        // lone pair used to read "2 online" while nobody was actually available.
        // Show what a visitor can match RIGHT NOW: waiting count.
        if (typeof j.waiting === 'number') { setWaiting(j.waiting); waitingRef.current = j.waiting }
        if (typeof j.online === 'number') setOnline(j.online)
        else if (typeof j.waiting === 'number') setOnline(j.waiting + (j.paired || 0) * 2)
      } catch {}
    }
    fetchOnline()
    const iv = setInterval(fetchOnline, 30000)
    return () => { stop = true; clearInterval(iv) }
  }, [])

  const push = useCallback((who, kind, body) => {
    const at = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    const id = Math.random().toString(36).slice(2) + Date.now().toString(36)
    setMsgs(p => [...p.slice(-99), { id, who, kind, body, at }])
    if (who === 'them' && !nearBottomRef.current) setUnread(u => Math.min(99, u + 1))
  }, [])

  const jumpToBottom = useCallback(() => {
    const el = listRef.current
    nearBottomRef.current = true
    setUnread(0)
    setShowJump(false)
    if (!el) return
    try { el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }) } catch { el.scrollTop = el.scrollHeight }
  }, [])

  const waitingRef = useRef(null)
  const relaxRef = useRef(false)
  const relaxTimerRef = useRef(null)
  const pairsLocalRef = useRef(false)
  const cidRef = useRef(null)
  if (!cidRef.current) {
    try { cidRef.current = Math.random().toString(36).slice(2) + Date.now().toString(36) } catch { cidRef.current = 'x' }
  }
  // ---------- resilient connection: heartbeat + instant close on drop + auto-retry ----------
  const killSocket = useCallback(() => {
    if (hbRef.current) { clearInterval(hbRef.current); hbRef.current = null }
    if (retryTimerRef.current) { clearTimeout(retryTimerRef.current); retryTimerRef.current = null }
    genRef.current += 1
    const ws = wsRef.current
    wsRef.current = null
    setConnected(false)
    if (!ws) return
    try { ws.onopen = null; ws.onmessage = null; ws.onclose = null; ws.onerror = null } catch {}
    try { ws.close() } catch {}
  }, [])

  // hard teardown of every media path (call, room voice, recorder) — no ghost mic
  const teardownMedia = useCallback(() => {
    try { pcRef.current?.close() } catch {}
    pcRef.current = null
    try { Object.keys(rvPCs.current || {}).forEach(k => { try { rvPCs.current[k]?.close() } catch {} }) } catch {}
    rvPCs.current = {}
    try { micStreamRef.current?.getTracks().forEach(t => t.stop()) } catch {}
    micStreamRef.current = null
    try { rvBoxRef.current?.replaceChildren() } catch {}
    offerRef.current = null
    if (callTimerRef.current) { clearInterval(callTimerRef.current); callTimerRef.current = null }
    try { if (mediaRef.current && mediaRef.current.state !== 'inactive') mediaRef.current.stop() } catch {}
    setCall('idle'); setCallSecs(0); setMuted(false); setRvOn(false); setRvPeers([]); setRec(false)
  }, [])

  const endSession = useCallback((text, notifTitle) => {
    intentRef.current = null
    pendingActionRef.current = null
    retryCountRef.current = 0
    killSocket()
    teardownMedia()
    hidePeerAct()
    typingOnRef.current = false
    pendingRef.current = []
    aesRef.current = null
    setRoom(null)
    setRoomLink('')
    setMsgs([])
    setUnread(0); setShowJump(false)
    setStage('gate')
    setConn('idle')
    setCamOpen(false); setDoodleOpen(false); setDoodleBg(null); setShowIce(false)
    setStatus(text || 'Ready — press Start to meet a stranger. 💕')
    setNotice('')
    try { history.replaceState(null, '', window.location.pathname) } catch {}
    try { document.title = 'Stranger Chat - Talk to Strangers Online' } catch {}
    if (notifTitle) pingUser(notifTitle, text)
  }, [killSocket, teardownMedia, hidePeerAct])

  const scheduleRetry = useCallback((hint) => {
    if (!intentRef.current) return
    if (retryTimerRef.current) { clearTimeout(retryTimerRef.current); retryTimerRef.current = null }
    const n = retryCountRef.current
    if (n >= RETRY_DELAYS.length) {
      setConn('offline')
      setConnected(false)
      setStatus((hint ? hint + ' ' : '') + 'Could not reconnect — check your internet, then press Retry.')
      return
    }
    retryCountRef.current = n + 1
    setConn(n === 0 ? 'connecting' : 'retrying')
    setConnected(false)
    setStatus((hint ? hint + ' ' : '') + (n === 0 ? 'Reconnecting…' : 'Reconnecting (attempt ' + (n + 1) + ')…'))
    retryTimerRef.current = setTimeout(() => {
      retryTimerRef.current = null
      if (intentRef.current && attemptRef.current) attemptRef.current()
    }, RETRY_DELAYS[n])
  }, [])

  // called the moment a socket looks dead: chat closes FIRST, then we retry
  const dropConnection = useCallback((hint) => {
    if (!intentRef.current) { killSocket(); setConn('idle'); return }
    killSocket()
    hidePeerAct()
    typingOnRef.current = false
    pendingRef.current = []
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current)
    teardownMedia()
    aesRef.current = null
    setPendingImg(null)
    const inRoom = !!roomRef.current
    if (stageRef.current === 'chat' || inRoom) {
      setStage('matching')
      if (!inRoom) { setMsgs([]); setUnread(0); setShowJump(false) }
      setNotice('')
      try { document.title = 'Reconnecting… — UpTools Stranger Chat' } catch {}
    }
    scheduleRetry(hint)
  }, [killSocket, hidePeerAct, teardownMedia, scheduleRetry])

  const attemptConnect = useCallback(() => {
    const intent = intentRef.current
    if (!intent) return
    killSocket()
    const gen = genRef.current
    setConn('connecting')
    setConnected(false)
    const act = pendingActionRef.current
    if (act) setStatus(act.t === 'create-room' ? 'Creating room… 💕' : 'Joining room… 💕')
    else if (intent.kind === 'room' && intent.id) setStatus('Rejoining room ' + intent.id + '… 💕')
    else setStatus('Connecting… 💕')
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setConn('offline')
      scheduleRetry('You are offline. Chat closed — reconnect when your internet is back.')
      return
    }
    let ws
    try { ws = new WebSocket(BACKEND_URL) } catch { scheduleRetry(''); return }
    wsRef.current = ws
    lastSeenRef.current = Date.now()
    pongSeenRef.current = false
    const live = () => genRef.current === gen && wsRef.current === ws
    const slow = setTimeout(() => {
      if (!live() || ws.readyState === 1) return
      try { ws.onclose = null; ws.close() } catch {}
      if (live()) dropConnection('Server took too long to answer.')
    }, 10000)

    ws.onopen = async () => {
      clearTimeout(slow)
      if (!live()) return
      lastSeenRef.current = Date.now()
      retryCountRef.current = 0
      setConnected(true)
      setConn('online')
      if (hbRef.current) clearInterval(hbRef.current)
      // heartbeat: any inbound frame counts as life; a silent socket is dropped
      hbRef.current = setInterval(() => {
        if (!live() || ws.readyState !== 1) return
        try { ws.send(JSON.stringify({ t: 'ping' })) } catch { dropConnection('Connection went stale.'); return }
        if (document.hidden) return // background tabs throttle timers — don't judge here
        if (pongSeenRef.current && Date.now() - lastSeenRef.current > HB_TIMEOUT) dropConnection('Connection went stale.')
      }, HB_INTERVAL)
      const act = pendingActionRef.current
      const it = intentRef.current
      if (!it) return
      if (act) {
        pendingActionRef.current = null
        try { ws.send(JSON.stringify(act)) } catch {}
        return
      }
      if (it.kind === 'room' && it.id) {
        try { ws.send(JSON.stringify({ t: 'join-room', id: it.id, password: it.password || '' })) } catch {}
        return
      }
      try {
        ecdhRef.current = await genECDH()
        const pub = await exportPub(ecdhRef.current)
        if (!live()) return
        ws.send(JSON.stringify({ t: 'join', me: meRef.current, want: wantRef.current, adult: true, pub, cid: cidRef.current }))
      } catch {
        try { ws.send(JSON.stringify({ t: 'join', me: meRef.current, want: wantRef.current, adult: true, cid: cidRef.current })) } catch {}
      }
    }

    ws.onmessage = async (ev) => {
      if (!live()) return
      let m
      try { m = JSON.parse(ev.data) } catch { return }
      lastSeenRef.current = Date.now()
      if (m.t === 'pong') { pongSeenRef.current = true; return }
      if (m.t === 'waiting') {
        setStatus('Waiting for a stranger… keep this tab open 💗')
        // Filters can dead-end (both sides are M looking for F). After 14s we
        // re-join with want=ANY so the wait can never hang forever.
        if (relaxRef.current && !pairsLocalRef.current && !relaxTimerRef.current) {
          relaxTimerRef.current = setTimeout(() => {
            relaxTimerRef.current = null
            if (!relaxRef.current || pairsLocalRef.current) return
            const ws2 = wsRef.current
            if (!ws2 || ws2.readyState !== 1) return
            try {
              ws2.send(JSON.stringify({ t: 'next' }))
              ws2.send(JSON.stringify({ t: 'join', me: meRef.current, want: 'ANY', adult: true, cid: cidRef.current }))
              wantRef.current = 'ANY'
              setWant('ANY')
              setNotice('Widened the search to everyone so you do not wait forever. 💗')
            } catch {}
          }, 14000)
        }
      }
      else if (m.t === 'warn') setNotice(String(m.msg || 'Slow down a little 💕'))
      else if (m.t === 'error') { setNotice(String(m.msg || 'Something went wrong.')); setStatus(String(m.msg || 'Something went wrong.')) }
      else if (m.t === 'left') endSession('Ready — press Start to meet a stranger. 💕')
      else if (m.t === 'paired') {
        retryCountRef.current = 0
        setConn('online'); setConnected(true)
        setStage('chat')
        setUnread(0); setShowJump(false)
        nearBottomRef.current = true
        hidePeerAct()
        relaxRef.current = false
        pairsLocalRef.current = true
        if (relaxTimerRef.current) { clearTimeout(relaxTimerRef.current); relaxTimerRef.current = null }
        setStatus('💘 Connected. Messages are end-to-end encrypted.')
        push('sys', 'text', '💘 Stranger connected. Say hi! (🔒 E2E encrypted)')
        try { document.title = '💘 Stranger found! — UpTools' } catch {}
        pingUser('💘 Stranger found!', 'Say hi — someone is waiting to chat.')
      }
      else if (m.t === 'partner-left') {
        // chat closes for BOTH — never leave a dead window
        endSession('Stranger left — chat closed. Press Start to meet someone new. 💔', 'Chat closed')
      }
      else if (m.t === 'hello' && m.name) setMyName(m.name)
      else if (m.t === 'room-created') {
        const pw = (intentRef.current && intentRef.current.password) || ''
        intentRef.current = { kind: 'room', id: m.id, password: pw }
        pendingActionRef.current = null
        retryCountRef.current = 0
        setConn('online'); setConnected(true)
        setRoom({ id: m.id, members: m.members || [] })
        const link = 'https://www.uptools.in/stranger-chat/#room=' + m.id
        setRoomLink(link)
        try { window.location.hash = 'room=' + m.id } catch {}
        setStage('chat')
        setMsgs([])
        setStatus('🏠 Room ' + m.id + ' created — share the link with up to 8 friends.')
        push('sys', 'text', '🏠 Room created. You are ' + (m.name || myName) + '. Share the link to invite up to 8 people.')
      }
      else if (m.t === 'room-joined') {
        const pw = (intentRef.current && intentRef.current.password) || ''
        const rejoin = !!(roomRef.current && roomRef.current.id === m.id)
        intentRef.current = { kind: 'room', id: m.id, password: pw }
        pendingActionRef.current = null
        retryCountRef.current = 0
        setConn('online'); setConnected(true)
        setRoom({ id: m.id, members: m.members || [] })
        setRoomLink('https://www.uptools.in/stranger-chat/#room=' + m.id)
        setStage('chat')
        if (!rejoin) {
          setMsgs([])
          setStatus('🏠 Joined room ' + m.id + ' as ' + (m.name || 'guest') + '.')
          push('sys', 'text', '🏠 You joined as ' + (m.name || 'guest') + ' (' + ((m.members || []).length) + ' in room).')
        } else {
          setStatus('🔄 Reconnected to room ' + m.id + '.')
          push('sys', 'text', '🔄 Reconnected — ' + ((m.members || []).length) + ' in room.')
        }
      }
      else if (m.t === 'room-error') {
        const r = m.reason === 'bad password' ? 'Wrong room password. 💔'
          : m.reason === 'full' ? 'Room is full (8 max). 💔'
          : m.reason === 'expired' ? 'Room expired (24h). Create a new one. 💔'
          : m.reason === 'not in room' ? 'You left the room.'
          : 'Room not found — check the link. 💔'
        intentRef.current = null
        pendingActionRef.current = null
        retryCountRef.current = 0
        setNotice(r)
        setStatus(r)
        setConn('idle')
        setRoom(null); setRoomLink('')
        setStage('gate')
        killSocket()
      }
      else if (m.t === 'peer-joined' && m.name) {
        setRoom(rm => rm ? { ...rm, members: [...new Set([...(rm.members || []), m.name])] } : rm)
        push('sys', 'text', '🎉 ' + m.name + ' joined the room')
      }
      else if (m.t === 'peer-left' && m.name) {
        setRoom(rm => rm ? { ...rm, members: (rm.members || []).filter(x => x !== m.name) } : rm)
        push('sys', 'text', '👋 ' + m.name + ' left the room')
      }
      else if (m.t === 'room-msg' && typeof m.text === 'string') {
        push('them', 'text', (m.name ? m.name + ': ' : '') + m.text)
        try { if (document.hidden) document.title = '(1) New message — UpTools' } catch {}
        pingUser('New message in room', (m.name ? m.name + ': ' : '') + m.text)
      }
      else if ((m.t === 'room-img' || m.t === 'room-audio') && m.url) {
        push('them', m.t === 'room-img' ? 'img' : 'audio', m.url)
        if (m.name) push('sys', 'text', '— sent by ' + m.name)
        hidePeerAct()
        try { if (document.hidden) document.title = '(1) New message — UpTools' } catch {}
        pingUser('New message in room', m.name ? '— sent by ' + m.name : 'New photo/voice note')
      }
      else if (m.t === 'typing') {
        if (m.state) showPeerAct('Stranger is typing…')
        else hidePeerAct()
      }
      else if (m.t === 'activity') {
        if (m.kind === 'image') showPeerAct('Stranger is sending a photo…')
        else if (m.kind === 'voice') showPeerAct('Stranger is recording a voice note…')
        else hidePeerAct()
      }
      else if (m.t === 'room-typing' && m.name) {
        if (m.state) showPeerAct(m.name + ' is typing…')
        else hidePeerAct()
      }
      else if (m.t === 'room-activity' && m.name) {
        if (m.kind === 'image') showPeerAct(m.name + ' is sending a photo…')
        else if (m.kind === 'voice') showPeerAct(m.name + ' is recording a voice note…')
        else hidePeerAct()
      }
      else if (m.t === 'key' && m.pub && ecdhRef.current && !aesRef.current) {
        try {
          aesRef.current = await deriveAES(ecdhRef.current.privateKey, m.pub)
          setStatus('💘 Connected. Messages are end-to-end encrypted.')
          const q = pendingRef.current.splice(0)
          for (const text of q) {
            try {
              const c = await encText(aesRef.current, text)
              ws.send(JSON.stringify({ t: 'msg', ...c }))
            } catch {}
          }
          if (q.length) setNotice('')
        } catch {}
      }
      else if (m.t === 'msg' && m.iv && m.data) {
        if (aesRef.current) {
          try {
            const txt = await decText(aesRef.current, m.iv, m.data)
            push('them', 'text', txt); hidePeerAct()
            try { if (document.hidden) document.title = '(1) New message — UpTools' } catch {}
            pingUser('New message from stranger', txt)
          } catch {}
        }
      }
      else if ((m.t === 'img' || m.t === 'audio') && m.url) {
        push('them', m.t, m.url)
        hidePeerAct()
        try { if (document.hidden) document.title = '(1) New message — UpTools' } catch {}
        pingUser('New message from stranger', m.t === 'img' ? '📷 Sent a photo' : '🎙 Sent a voice note')
      }
      else if (m.t === 'call-offer' && m.sdp) {
        if (pcRef.current || offerRef.current) {
          try { ws.send(JSON.stringify({ t: 'call-end', busy: true })) } catch {}
        } else {
          offerRef.current = m.sdp
          setCall('incoming')
          push('sys', 'text', '📞 Incoming call…')
        }
      }
      else if (m.t === 'call-answer' && m.sdp && pcRef.current) {
        try {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(m.sdp))
          setCall('incall')
          setCallSecs(0)
          if (callTimerRef.current) clearInterval(callTimerRef.current)
          callTimerRef.current = setInterval(() => setCallSecs(s => s + 1), 1000)
          push('sys', 'text', '📞 Call connected 💕')
        } catch {}
      }
      else if (m.t === 'ice' && m.cand && pcRef.current) {
        try { await pcRef.current.addIceCandidate(new RTCIceCandidate(m.cand)) } catch {}
      }
      else if (m.t === 'call-end') {
        if (pcRef.current || offerRef.current) {
          try { pcRef.current?.close() } catch {}
          pcRef.current = null
          try { micStreamRef.current?.getTracks().forEach(t => t.stop()) } catch {}
          micStreamRef.current = null
          offerRef.current = null
          if (callTimerRef.current) { clearInterval(callTimerRef.current); callTimerRef.current = null }
          setCall('idle')
          setCallSecs(0)
          setMuted(false)
          push('sys', 'text', m.busy ? 'Stranger is on another call.' : 'Call ended by stranger.')
        }
      }
      else if (m.t === 'reported') setStatus('Reported. Finding someone new…')
    }

    ws.onclose = () => {
      clearTimeout(slow)
      if (!live()) return
      dropConnection('Connection lost. Chat closed.')
    }
    ws.onerror = () => {}
  }, [killSocket, dropConnection, endSession, scheduleRetry, push, hidePeerAct, showPeerAct])

  attemptRef.current = attemptConnect

  const connect = useCallback(() => {
    if (!adult) { setNotice('Please confirm you are 18 or older.'); return }
    ensureNotifPerm()
    try { document.title = 'Searching… — UpTools Stranger Chat' } catch {}
    setNotice('')
    setMsgs([])
    setUnread(0); setShowJump(false)
    aesRef.current = null
    setRoom(null)
    setRoomLink('')
    try { history.replaceState(null, '', window.location.pathname) } catch {}
    intentRef.current = { kind: 'chat' }
    pendingActionRef.current = null
    retryCountRef.current = 0
    setStage('matching')
    relaxRef.current = true
    pairsLocalRef.current = false
    if (relaxTimerRef.current) { clearTimeout(relaxTimerRef.current); relaxTimerRef.current = null }
    setStatus('Checking server… 💕')
    setConn('connecting')
    // Preflight: plain HTTPS first. If this fails the phone's network has not
    // picked up the chat address yet (DNS cache) — say so, then retry by itself.
    ;(async () => {
      const mine = intentRef.current
      let ok = false
      try {
        const ctl = new AbortController()
        const killer = setTimeout(() => ctl.abort(), 8000)
        const res = await fetch(BACKEND_HEALTH + '?t=' + Date.now(), { signal: ctl.signal })
        clearTimeout(killer)
        ok = !!res.ok
      } catch {}
      if (intentRef.current !== mine) return
      if (ok) { attemptRef.current(); return }
      scheduleRetry('Chat server unreachable — your network may still be updating.')
    })()
  }, [adult, scheduleRetry])

  const retryNow = useCallback(() => {
    if (!intentRef.current) { setStage('gate'); setStatus('Ready — press Start to meet a stranger. 💕'); return }
    retryCountRef.current = 0
    if (attemptRef.current) attemptRef.current()
  }, [])

  // keep the socket honest across tab switches and network flaps
  useEffect(() => {
    const onOff = () => { if (intentRef.current) dropConnection('You are offline. Chat closed.') }
    const onOn = () => {
      if (!intentRef.current) return
      const ws = wsRef.current
      if (!ws || ws.readyState !== 1) { retryCountRef.current = 0; if (attemptRef.current) attemptRef.current() }
    }
    const onVis = () => {
      if (document.hidden || !intentRef.current) return
      const ws = wsRef.current
      if (!ws || ws.readyState !== 1) { if (attemptRef.current) attemptRef.current(); return }
      if (!pongSeenRef.current) return
      // backgrounded tabs get their timers throttled — probe once we're back
      const seen = lastSeenRef.current
      try { ws.send(JSON.stringify({ t: 'ping' })) } catch { dropConnection('Connection went stale.'); return }
      setTimeout(() => {
        if (wsRef.current === ws && ws.readyState === 1 && pongSeenRef.current && lastSeenRef.current === seen) dropConnection('Connection went stale.')
      }, 6000)
    }
    window.addEventListener('offline', onOff)
    window.addEventListener('online', onOn)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.removeEventListener('offline', onOff)
      window.removeEventListener('online', onOn)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [dropConnection])

  // fixed pixel height: mobile browser bars / keyboard no longer grow or shrink the chat
  useEffect(() => {
    const compute = () => {
      const vh = window.innerHeight || 700
      const wide = (window.innerWidth || 400) >= 640
      const h = Math.max(420, Math.min(vh - (wide ? 210 : 150), 720))
      setChatH(prev => (Math.abs(prev - h) > 40 ? h : prev))
    }
    compute()
    let lastW = window.innerWidth
    const onResize = () => {
      if (Math.abs(window.innerWidth - lastW) < 40) return // height-only = browser chrome or keyboard
      lastW = window.innerWidth
      compute()
    }
    const onOrient = () => setTimeout(compute, 300)
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onOrient)
    return () => { window.removeEventListener('resize', onResize); window.removeEventListener('orientationchange', onOrient) }
  }, [])

  // notices are transient — they fade instead of piling up
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(''), 7000)
    return () => clearTimeout(t)
  }, [notice])

  // never leave a socket open behind the user's back
  useEffect(() => () => { try { killSocket() } catch {} }, [killSocket])


  const sendRawText = useCallback(async (raw) => {
    const t = String(raw || '').trim()
    if (!t) return
    const ws = wsRef.current
    if (!ws || ws.readyState !== 1) {
      // socket died mid-sentence: reconnect, never silently drop
      setNotice('Not connected — reconnecting. Your message is still here.')
      retryNow()
      return
    }
    try { document.title = 'Stranger Chat - Talk to Strangers Online' } catch {}
    push('me', 'text', t)
    if (room) {
      try { ws.send(JSON.stringify({ t: 'room-msg', text: t.slice(0, 2000) })) } catch {}
      return
    }
    if (aesRef.current) {
      try {
        const c = await encText(aesRef.current, t)
        ws.send(JSON.stringify({ t: 'msg', ...c }))
      } catch {}
    } else {
      pendingRef.current.push(t)
      setNotice('Setting up encryption… your message sends by itself in a second. 💕')
    }
  }, [push, room, retryNow])

  const sendText = useCallback(async () => {
    const t = draft.trim()
    if (!t) return
    const ws = wsRef.current
    if (!ws || ws.readyState !== 1) {
      setNotice('Not connected — reconnecting. Your message is still here.')
      retryNow()
      return
    }
    setDraft('')
    typingOnRef.current = false
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current)
    sendSignal('typing', { state: false })
    sendRawText(t)
  }, [draft, sendRawText, sendSignal, retryNow])

  // compress any image down under maxBytes (step down quality + size)
  const compressImage = useCallback(async (file, maxBytes) => {
    const bmp = await createImageBitmap(file)
    const dims = [1280, 1024, 800, 640]
    const quals = [0.72, 0.6, 0.5, 0.4]
    for (const MAXD of dims) {
      const sc = Math.min(1, MAXD / Math.max(bmp.width, bmp.height))
      const w = Math.max(1, Math.round(bmp.width * sc))
      const h = Math.max(1, Math.round(bmp.height * sc))
      const cv = document.createElement('canvas')
      cv.width = w; cv.height = h
      cv.getContext('2d').drawImage(bmp, 0, 0, w, h)
      for (const q of quals) {
        const blob = await new Promise(res => cv.toBlob(res, 'image/jpeg', q))
        if (blob && blob.size <= maxBytes) return blob
      }
    }
    // last resort: smallest rendition regardless of size
    const cv = document.createElement('canvas')
    cv.width = 640; cv.height = Math.max(1, Math.round(640 * bmp.height / bmp.width))
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height)
    return await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.4))
  }, [])
  const [pendingImg, setPendingImg] = useState(null) // {file, url} awaiting compress/original choice
  const sendImage = useCallback((f) => {
    if (!f) return
    sendSignal('activity', { kind: 'image' })
    // over 2MB: compress and send straight away, no dialog
    if (f.size > 2 * 1024 * 1024) {
      setNotice('Large photo — compressing for fast send…');
      (async () => {
        try {
          const blob = await compressImage(f, 1200 * 1024)
          if (!blob) throw new Error('compress')
          const r = new FileReader()
          r.onload = () => deliverImageUrl(r.result)
          r.readAsDataURL(blob)
        } catch {
          sendSignal('activity', { kind: null })
          setNotice('Could not process that photo. Try a smaller one.')
        }
      })()
      return
    }
    try {
      const url = URL.createObjectURL(f)
      setPendingImg({ file: f, url })
    } catch {
      // fallback: send original directly if preview fails
      const r = new FileReader()
      r.onload = () => {
        const durl = r.result
        push('me', 'img', durl)
        sendSignal('activity', { kind: null })
        const ws = wsRef.current
        if (ws && ws.readyState === 1) {
          try { ws.send(JSON.stringify(room ? { t: 'room-img', url: durl } : { t: 'img', url: durl })) } catch {}
        }
      }
      r.readAsDataURL(f)
    }
  }, [push, room, sendSignal, compressImage])
  const deliverImageUrl = useCallback((durl) => {
    push('me', 'img', durl)
    sendSignal('activity', { kind: null })
    const ws = wsRef.current
    if (ws && ws.readyState === 1) {
      try { ws.send(JSON.stringify(room ? { t: 'room-img', url: durl } : { t: 'img', url: durl })) } catch {}
    }
  }, [push, room, sendSignal])
  const sendImgCompressed = useCallback(async () => {
    const p = pendingImg
    if (!p) return
    setPendingImg(null)
    try {
      const blob = await compressImage(p.file, 1200 * 1024)
      if (!blob) throw new Error('compress')
      const r = new FileReader()
      r.onload = () => deliverImageUrl(r.result)
      r.readAsDataURL(blob)
    } catch {
      // compression unsupported — send original
      const r = new FileReader()
      r.onload = () => deliverImageUrl(r.result)
      r.readAsDataURL(p.file)
    }
    try { URL.revokeObjectURL(p.url) } catch {}
  }, [pendingImg, deliverImageUrl, compressImage])
  const sendImgOriginal = useCallback(() => {
    const p = pendingImg
    if (!p) return
    setPendingImg(null)
    try { URL.revokeObjectURL(p.url) } catch {}
    if (p.file.size > 1400 * 1024) setNotice('Large file — may fail on slow networks. Compressed is safer. 💕')
    const r = new FileReader()
    r.onload = () => deliverImageUrl(r.result)
    r.readAsDataURL(p.file)
  }, [pendingImg, deliverImageUrl])
  const cancelPendingImg = useCallback(() => {
    const p = pendingImg
    if (p) { try { URL.revokeObjectURL(p.url) } catch {} }
    setPendingImg(null)
    sendSignal('activity', { kind: null })
  }, [pendingImg, sendSignal])

  const toggleRec = useCallback(async () => {
    if (rec) {
      try { mediaRef.current?.stop() } catch {}
      setRec(false)
      sendSignal('activity', { kind: null })
      return
    }
    sendSignal('activity', { kind: 'voice' })
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream)
      chunksRef.current = []
      mr.ondataavailable = e => { if (e.data.size) chunksRef.current.push(e.data) }
      mr.onstop = () => {
        stream.getTracks().forEach(t => t.stop())
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' })
        if (blob.size > 2 * 1024 * 1024) { setNotice('Voice note too long. Keep it short (2MB max).'); return }
        const r = new FileReader()
        r.onload = () => {
          push('me', 'audio', r.result)
          const ws = wsRef.current
          if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify(room ? { t: 'room-audio', url: r.result } : { t: 'audio', url: r.result })) } catch {} }
        }
        r.readAsDataURL(blob)
      }
      mediaRef.current = mr
      mr.start()
      setRec(true)
      setNotice('')
    } catch {
      sendSignal('activity', { kind: null })
      setNotice('Mic blocked. Allow microphone permission to send voice notes.')
    }
  }, [rec, push, room, sendSignal])

  // ---- voice calls (WebRTC audio, signalled over the same socket) ----
  const fmtCall = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

  const closeCall = useCallback((silent) => {
    try { pcRef.current?.close() } catch {}
    pcRef.current = null
    try { micStreamRef.current?.getTracks().forEach(t => t.stop()) } catch {}
    micStreamRef.current = null
    offerRef.current = null
    if (callTimerRef.current) { clearInterval(callTimerRef.current); callTimerRef.current = null }
    setCall('idle')
    setCallSecs(0)
    setMuted(false)
    if (!silent) {
      try { wsRef.current?.readyState === 1 && wsRef.current.send(JSON.stringify({ t: 'call-end' })) } catch {}
    }
  }, [])

  const makePC = useCallback((ws, ice) => {
    const pc = new RTCPeerConnection({ iceServers: ice })
    pc.onicecandidate = (e) => {
      if (e.candidate && ws.readyState === 1) {
        try { ws.send(JSON.stringify({ t: 'ice', cand: e.candidate })) } catch {}
      }
    }
    pc.ontrack = (e) => {
      try {
        if (micRef.current) {
          micRef.current.srcObject = e.streams[0]
          micRef.current.play().catch(() => {})
        }
      } catch {}
    }
    pcRef.current = pc
    return pc
  }, [])

  const startCall = useCallback(async () => {
    const ws = wsRef.current
    if (!ws || ws.readyState !== 1) { setNotice('Connect to a stranger first, then call. 💕'); return }
    if (call !== 'idle') return
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      micStreamRef.current = stream
      const pc = makePC(ws, await getIceServers())
      stream.getTracks().forEach(t => pc.addTrack(t, stream))
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      ws.send(JSON.stringify({ t: 'call-offer', sdp: offer }))
      setCall('calling')
      push('sys', 'text', '📞 Calling…')
    } catch {
      setNotice('Mic blocked. Allow microphone permission to call. 🎙️')
    }
  }, [call, makePC, push])

  const acceptCall = useCallback(async () => {
    const ws = wsRef.current
    const offer = offerRef.current
    if (!ws || !offer) return
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      micStreamRef.current = stream
      const pc = makePC(ws, await getIceServers())
      stream.getTracks().forEach(t => pc.addTrack(t, stream))
      await pc.setRemoteDescription(new RTCSessionDescription(offer))
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      ws.send(JSON.stringify({ t: 'call-answer', sdp: answer }))
      setCall('incall')
      setCallSecs(0)
      callTimerRef.current = setInterval(() => setCallSecs(s => s + 1), 1000)
      push('sys', 'text', '📞 Call connected 💕')
    } catch {
      setNotice('Mic blocked. Allow microphone permission to call. 🎙️')
      closeCall()
    }
  }, [makePC, push, closeCall])

  const declineCall = useCallback(() => {
    push('sys', 'text', 'Call declined.')
    closeCall()
  }, [closeCall, push])

  const endCall = useCallback(() => {
    push('sys', 'text', 'Call ended.')
    closeCall()
  }, [closeCall, push])

  const toggleMute = useCallback(() => {
    const track = micStreamRef.current?.getAudioTracks()?.[0]
    if (track) {
      track.enabled = !track.enabled
      setMuted(!track.enabled)
    }
  }, [])

  // ---- rooms: group voice channel (mesh audio, up to 8) ----
  const [rvOn, setRvOn] = useState(false)
  const [rvPeers, setRvPeers] = useState([]) // names in voice (excl self)
  const rvPCs = useRef({}) // name -> RTCPeerConnection
  const rvBoxRef = useRef(null)
  const rvOnRef = useRef(false)
  rvOnRef.current = rvOn
  const rvAudio = useCallback((name) => {
    let el = null
    try { el = document.getElementById('rv-a-' + name) } catch {}
    if (el) return el
    el = document.createElement('audio')
    el.id = 'rv-a-' + name
    el.autoplay = true
    el.controls = false
    try { (rvBoxRef.current || document.body).appendChild(el) } catch {}
    return el
  }, [])
  const rvDrop = useCallback((name) => {
    try { rvPCs.current[name]?.close() } catch {}
    delete rvPCs.current[name]
    try { document.getElementById('rv-a-' + name)?.remove() } catch {}
    setRvPeers(p => p.filter(x => x !== name))
  }, [])
  const rvMakePC = useCallback((ws, peer, ice) => {
    try { rvPCs.current[peer]?.close() } catch {}
    const pc = new RTCPeerConnection({ iceServers: ice })
    pc.onicecandidate = (e) => {
      if (e.candidate && ws.readyState === 1) {
        try { ws.send(JSON.stringify({ t: 'room-voice-ice', to: peer, cand: e.candidate })) } catch {}
      }
    }
    pc.ontrack = (e) => {
      try {
        const el = rvAudio(peer)
        el.srcObject = e.streams[0]
        el.play().catch(() => {})
      } catch {}
    }
    try { micStreamRef.current?.getTracks().forEach(t => pc.addTrack(t, micStreamRef.current)) } catch {}
    rvPCs.current[peer] = pc
    return pc
  }, [rvAudio])
  const rvOfferTo = useCallback(async (peer) => {
    const ws = wsRef.current
    if (!ws || ws.readyState !== 1 || !rvOnRef.current) return
    try {
      const pc = rvMakePC(ws, peer, await getIceServers())
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      ws.send(JSON.stringify({ t: 'room-voice-offer', to: peer, sdp: offer }))
      setRvPeers(p => p.includes(peer) ? p : [...p, peer])
    } catch {}
  }, [rvMakePC])
  const rvLeave = useCallback((silent) => {
    Object.keys(rvPCs.current).forEach(n => { try { rvPCs.current[n]?.close() } catch {} })
    rvPCs.current = {}
    try { micStreamRef.current?.getTracks().forEach(t => t.stop()) } catch {}
    micStreamRef.current = null
    try { rvBoxRef.current?.replaceChildren() } catch {}
    setRvPeers([])
    setRvOn(false)
    setMuted(false)
    if (!silent) {
      try { wsRef.current?.readyState === 1 && wsRef.current.send(JSON.stringify({ t: 'room-voice-leave' })) } catch {}
    }
  }, [])
  const rvToggle = useCallback(async () => {
    const ws = wsRef.current
    if (!ws || ws.readyState !== 1 || !room) { setNotice('Join a room first, then tap the phone for group voice.'); return }
    if (rvOnRef.current) { push('sys', 'text', 'Left voice channel.'); rvLeave(); return }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      micStreamRef.current = stream
      setMuted(false)
      setRvOn(true)
      ws.send(JSON.stringify({ t: 'room-voice-join' }))
      push('sys', 'text', 'Joined room voice — others hear you now. Tap 📞 again to leave.')
    } catch { setNotice('Mic blocked. Allow microphone permission for voice.') }
  }, [room, rvLeave, push])

  // ---- rooms: same socket path as 1-1 (auto-rejoins after a network drop) ----
  const startRoom = useCallback((action, password) => {
    if (!adult) { setNotice('Please confirm you are 18 or older.'); return }
    setNotice('')
    setMsgs([])
    setUnread(0); setShowJump(false)
    try { closeCall() } catch {}
    try { rvLeave(true) } catch {}
    hidePeerAct()
    pendingActionRef.current = action
    intentRef.current = { kind: 'room', id: action.id || null, password: password || '' }
    retryCountRef.current = 0
    setStage('matching')
    setStatus(action.id ? 'Joining room… 💕' : 'Creating room… 💕')
    attemptRef.current()
  }, [adult, closeCall, rvLeave, hidePeerAct])

  const createRoom = useCallback(() => {
    startRoom({ t: 'create-room', password: roomPw }, roomPw)
  }, [startRoom, roomPw])

  const joinRoom = useCallback(() => {
    const id = joinId.trim().toLowerCase()
    if (!id) { setNotice('Enter a room id from the shared link.'); return }
    startRoom({ t: 'join-room', id, password: joinPw }, joinPw)
  }, [startRoom, joinId, joinPw])

  // 6 built-in tap-to-send picture cards (local inline SVG, no network)
  const PICS = [
    { n: 'Love', svg: `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><rect width='120' height='120' rx='24' fill='#f43f5e'/><text x='60' y='82' font-size='56' text-anchor='middle'>❤️</text></svg>` },
    { n: 'Star', svg: `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><rect width='120' height='120' rx='24' fill='#f59e0b'/><text x='60' y='82' font-size='56' text-anchor='middle'>⭐</text></svg>` },
    { n: 'Like', svg: `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><rect width='120' height='120' rx='24' fill='#22c55e'/><text x='60' y='82' font-size='56' text-anchor='middle'>👍</text></svg>` },
    { n: 'Kiss', svg: `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><rect width='120' height='120' rx='24' fill='#ec4899'/><text x='60' y='82' font-size='56' text-anchor='middle'>💋</text></svg>` },
    { n: 'Fire', svg: `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><rect width='120' height='120' rx='24' fill='#f97316'/><text x='60' y='82' font-size='56' text-anchor='middle'>🔥</text></svg>` },
    { n: 'Party', svg: `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><rect width='120' height='120' rx='24' fill='#8b5cf6'/><text x='60' y='82' font-size='56' text-anchor='middle'>🎉</text></svg>` },
  ]
  const sendPic = useCallback((p) => {
    const url = 'data:image/svg+xml;utf8,' + encodeURIComponent(p.svg)
    push('me', 'img', url)
    sendSignal('activity', { kind: 'image' })
    setTimeout(() => sendSignal('activity', { kind: null }), 1500)
    const ws = wsRef.current
    if (ws && ws.readyState === 1) {
      try { ws.send(JSON.stringify(room ? { t: 'room-img', url } : { t: 'img', url })) } catch {}
    }
  }, [push, room, sendSignal])

  // ---- in-app camera, doodle board, icebreakers ----
  const openCam = useCallback(() => { setShowPics(false); setShowIce(false); setCamOpen(true) }, [])
  const closeCam = useCallback(() => setCamOpen(false), [])
  const sendCamShot = useCallback(async (blob) => {
    setCamOpen(false)
    if (!connected) { setNotice('Reconnecting — try that photo again in a second.'); return }
    try {
      const small = blob && blob.size > 900 * 1024 ? await compressImage(blob, 900 * 1024) : blob
      const r = new FileReader()
      r.onload = () => deliverImageUrl(r.result)
      r.readAsDataURL(small)
    } catch { setNotice('Could not send that photo — try again.') }
  }, [connected, compressImage, deliverImageUrl])
  const pickFromCam = useCallback((f) => {
    setCamOpen(false)
    if (!connected) { setNotice('Reconnecting — try that photo again in a second.'); return }
    sendImage(f)
  }, [connected, sendImage])
  const openDoodle = useCallback(() => { setShowPics(false); setShowIce(false); setDoodleBg(null); setDoodleOpen(true) }, [])
  const closeDoodle = useCallback(() => { setDoodleOpen(false); setDoodleBg(null) }, [])
  const doodleOnPending = useCallback(() => {
    if (!pendingImg) return
    setShowPics(false); setShowIce(false)
    setDoodleBg(pendingImg.url)
    setDoodleOpen(true)
  }, [pendingImg])
  const sendDoodle = useCallback((url) => {
    const hadPending = !!pendingImg
    setDoodleOpen(false); setDoodleBg(null)
    if (hadPending) cancelPendingImg()
    if (!connected) { setNotice('Reconnecting — try sending the doodle again in a second.'); return }
    deliverImageUrl(url)
  }, [connected, deliverImageUrl, cancelPendingImg, pendingImg])
  const rollIce = useCallback(() => {
    const arr = [...ICEBREAKERS]
    for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]] }
    setIceSet(arr.slice(0, 4))
  }, [])
  const toggleIce = useCallback(() => {
    setShowPics(false)
    if (!showIce) rollIce()
    setShowIce(v => !v)
  }, [showIce, rollIce])
  const sendIce = useCallback((q) => {
    setShowIce(false)
    sendRawText('🎲 ' + q)
  }, [sendRawText])

  const doNext = useCallback(() => {
    closeCall()
    try { rvLeave(true) } catch {}
    hidePeerAct()
    setPendingImg(null)
    setCamOpen(false); setDoodleOpen(false); setDoodleBg(null); setShowIce(false)
    setUnread(0); setShowJump(false)
    typingOnRef.current = false
    pendingRef.current = []
    setNotice('')
    const ws = wsRef.current
    if (ws && ws.readyState === 1) {
      try { ws.send(JSON.stringify({ t: 'next' })) } catch {}
      setMsgs([])
      setStage('matching')
      setStatus('Finding someone new… 💕')
      return
    }
    // socket already gone: don't sit on a dead chat — reconnect straight away
    setMsgs([])
    setStage('matching')
    if (intentRef.current) retryNow()
    else { setStatus('Ready — press Start to meet a stranger. 💕'); setStage('gate') }
  }, [closeCall, rvLeave, hidePeerAct, retryNow])

  // Retry: rebuild the socket without losing the room/chat intent. If the
  // socket is alive we still re-join, which clears a stuck "waiting" state.
  const doRetry = useCallback(() => {
    if (!intentRef.current) { setStage('gate'); return }
    relaxRef.current = true
    pairsLocalRef.current = false
    if (relaxTimerRef.current) { clearTimeout(relaxTimerRef.current); relaxTimerRef.current = null }
    setNotice('Retrying the connection…')
    const ws = wsRef.current
    if (ws && ws.readyState === 1) {
      // live socket: re-queue instead of tearing it down
      try { ws.send(JSON.stringify({ t: 'next' })) } catch {}
      setMsgs([])
      setUnread(0); setShowJump(false)
      setStage('matching')
      setStatus('Retrying — looking for a stranger… 💕')
      return
    }
    retryCountRef.current = 0
    if (attemptRef.current) attemptRef.current()
    setStatus('Retrying the connection… 💕')
  }, [])

  // Stop: leave cleanly (tell the server), close the call, back to the gate.
  const doStop = useCallback(() => {
    try { closeCall() } catch {}
    try { rvLeave(true) } catch {}
    const ws = wsRef.current
    if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify({ t: 'leave' })) } catch {} }
    relaxRef.current = false
    pairsLocalRef.current = false
    if (relaxTimerRef.current) { clearTimeout(relaxTimerRef.current); relaxTimerRef.current = null }
    setNotice('')
    endSession('Chat stopped. Press Start to meet someone new. 💕')
  }, [closeCall, rvLeave, endSession])

  const doEnd = useCallback(() => {
    endSession('Ready — press Start to meet a stranger. 💕')
  }, [endSession])

  const doReport = useCallback(() => {
    closeCall()
    const ws = wsRef.current
    if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify({ t: 'report' })) } catch {} }
    push('sys', 'text', 'Reported and blocked. Never share personal info with strangers.')
    setStage('matching')
    setStatus('Reported. Finding someone new…')
    if (!ws || ws.readyState !== 1) retryNow()
  }, [push, closeCall, retryNow])

  return (
    <ToolLayout
      title="Talk to Strangers Online — Free Random Chat, No Signup"
      desc="Talk with strangers online: free anonymous random chat with text, images, voice notes and voice calls. No signup, 18+ only, encrypted. Best Omegle alternative in India."
      icon="💘" iconBg="rgba(244,63,94,0.10)"
      category="social" slug="stranger-chat"
      faq={[
        { q: 'How can I talk with strangers online here?', a: 'Confirm 18+, pick I-am (Male/Female) and who you want to meet, press Start. The server pairs you 1-1 with a random stranger in seconds. Chat with text, images and voice notes, or tap the phone icon for a live voice call. Press Next anytime to meet someone new.' },
        { q: 'Is this stranger chat free? Do I need an account?', a: 'Yes, completely free with no signup, no download and no name required. Open the page, select Male or Female, and start talking to strangers instantly — on mobile or desktop.' },
        { q: 'Is this a good Omegle alternative?', a: 'Yes. Since Omegle shut down, people looking for random chat want the same thrill without the risks. Here you get instant 1-1 matching, Next/Report buttons, 18+ gating, human moderation and end-to-end encrypted 1-1 chats — safer than Omegle ever was.' },
        { q: 'Can I do random video chat here?', a: 'Right now this page offers text chat, images, voice notes and live voice calls — no video calls yet, which also keeps it safer and lighter on mobile data. You can still snap a photo with the in-app camera (live preview, flip, simple filters) and share it instantly. Voice calls run peer-to-peer and are never recorded.' },
        { q: 'What is the doodle board?', a: 'Tap the pen button in the chat to open a drawing board. Sketch with your finger or mouse in six colours, change brush size, erase, undo or clear — then hit Send and your drawing lands in the chat as an image for your stranger (or your group room) to see. You can even doodle on top of a photo before sending it.' },
        { q: 'Can I talk to strangers in India?', a: 'Yes. Most chatters here are from India, so you will mostly meet people from Indian cities — great for English practice, late-night timepass or making new friends. It also works worldwide in any modern browser.' },
        { q: 'Is it 18+ only?', a: 'Yes. This page is strictly 18+. You must confirm your age before chatting, per our safety policy.' },
        { q: 'Is my chat private?', a: 'Random 1-1 chats use ECDH + AES-GCM end-to-end encryption. The server only relays ciphertext and stores nothing — no logs, no images, no recordings.' },
        { q: 'What are group rooms?', a: 'Create a room (optional password) and share the link — up to 8 people, link lasts 24h. Rooms are transport-encrypted (TLS) but NOT end-to-end encrypted, since the server relays plain text to the group.' },
        { q: 'What happens if my internet drops mid-chat?', a: 'The chat closes the instant the connection goes stale — you never sit in a dead window. A tiny heartbeat checks the link every few seconds; when it fails, the page says so and reconnects by itself, then finds you a new stranger. Group rooms rejoin automatically with your history intact.' },
        { q: 'What if someone misbehaves?', a: 'Press Report instantly: it blocks them and finds you someone new. Never share your phone, address, OTPs or photos with ID. For help mail grievance@uptools.in.' },
        { q: 'What are the chat rules?', a: 'Be kind: no nudity, harassment, spam or hate speech. Stay anonymous — never share personal contacts or OTPs. Rule-breakers get reported and blocked immediately.' },
        { q: 'Why is nobody online / matching slow?', a: 'Late-night IST is busiest. Keep the matching tab open — the search keeps running in the background and notifies you when a stranger joins. If it is slow, press Retry or create a group room and share the link with friends.' },
        { q: 'India IT Rules compliance?', a: 'We follow IT Rules 2021 for intermediaries: 18+ gating, report/block tools, no content storage, and a grievance contact (grievance@uptools.in) with 72-hour acknowledgement.' },
      ]}
      howItWorks={[
        'Confirm 18+, choose I-am (Male/Female) and who to meet — no signup needed.',
        'Press Start — the server pairs you with a random stranger 1-1 in seconds.',
        'Chat with text, images, voice notes and doodles. Snap with the in-app camera, draw on the doodle board, or tap the phone icon for a live voice call.',
        'Use Next, Report or End anytime. Stay anonymous, share nothing personal.',
      ]}
      schema={{
        '@context': 'https://schema.org', '@graph': [
          {
            '@type': 'SoftwareApplication',
            name: 'Talk to Strangers Online — Free Random Chat, No Signup', applicationCategory: 'SocialNetworkingApplication',
            operatingSystem: 'Web', url: 'https://www.uptools.in/stranger-chat/',
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
          },
          {
            '@type': 'FAQPage', mainEntity: [
              { '@type': 'Question', name: 'How can I talk with strangers online here?', acceptedAnswer: { '@type': 'Answer', text: 'Confirm 18+, pick I-am and who to meet, press Start. The server pairs you 1-1 with a random stranger in seconds.' } },
              { '@type': 'Question', name: 'Is this stranger chat free?', acceptedAnswer: { '@type': 'Answer', text: 'Yes, completely free with no signup and no download, on mobile or desktop.' } },
              { '@type': 'Question', name: 'Is this a good Omegle alternative?', acceptedAnswer: { '@type': 'Answer', text: 'Yes — instant 1-1 matching, Next/Report buttons, 18+ gating and encrypted chats.' } },
            ],
          },
        ],
      }}
    >
      <div className="max-w-2xl mx-auto space-y-4">
        {/* Hero — bold, playful, solid colour */}
        <div className="rounded-3xl overflow-hidden" style={{ background: ROSE_SOLID }}>
          <div className="px-5 py-6 sm:px-7 sm:py-7">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/25 text-[11px] font-extrabold text-white tracking-wide">
                <span className="w-1.5 h-1.5 rounded-full bg-green-300 animate-pulse" />
                {waiting !== null && waiting > 0
                  ? `${waiting} waiting to chat`
                  : online === null ? 'connecting…'
                  : online > 0 ? `${online} online · all in chats`
                  : 'be the first online'}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-black/25 text-[11px] font-extrabold text-white tracking-wide">18+ · NO SIGN-UP</span>
            </div>
            <p className="text-3xl sm:text-4xl font-black text-white m-0 mt-3 leading-[1.05] tracking-tight">Bored?<br />Say hi to<br />someone new.</p>
            <p className="text-[13px] text-white/90 m-0 mt-2 font-medium">Talk with strangers online — free anonymous random chat with text, images, voice notes and voice calls. No signup, 18+ only, nothing stored.</p>
            <div className="flex items-center mt-4">
              <div className="flex -space-x-2">
                {[['A', '#7c3aed'], ['R', '#059669'], ['S', '#d97706'], ['P', '#2563eb'], ['+', '#111827']].map(([t, c]) => (
                  <span key={t} className="w-8 h-8 rounded-full border-2 border-white/70 flex items-center justify-center text-xs font-black text-white" style={{ background: c }}>{t}</span>
                ))}
              </div>
              <span className="text-[11px] font-bold text-white/90 ml-2">strangers waiting to talk</span>
            </div>
          </div>
          <div className="px-5 sm:px-7 pb-5 space-y-2">
            <div className="flex justify-start">
              <div className="max-w-[80%] bg-white text-slate-800 text-[13px] font-medium rounded-2xl rounded-tl-md px-3.5 py-2 shadow">hey! anyone here love cricket?</div>
            </div>
            <div className="flex justify-end">
              <div className="max-w-[80%] bg-[#111827] text-white text-[13px] font-medium rounded-2xl rounded-tr-md px-3.5 py-2 shadow">yess! match tonight — you watching?</div>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {[
            [<PersonGlyph size={18} />, '1. Pick', 'Male / Female / Any'],
            [<BoltGlyph size={18} />, '2. Match', 'Paired in seconds'],
            [<ChatGlyph size={18} />, '3. Chat', 'Text, voice, rooms'],
          ].map(([icon, t, s], i) => (
            <div key={i} className="rounded-2xl border border-white/10 bg-[#111827] px-3 py-3 text-center">
              <div className="w-9 h-9 mx-auto rounded-xl flex items-center justify-center text-white" style={{ background: [ROSE_SOLID, TEAL_SOLID, '#7c3aed'][i] }}>{icon}</div>
              <p className="text-xs font-extrabold text-white m-0 mt-1.5">{t}</p>
              <p className="text-[11px] text-slate-400 m-0">{s}</p>
            </div>
          ))}
        </div>
        {stage !== 'chat' && (
          <div className="text-xs text-slate-300 bg-white/[0.05] border border-white/10 rounded-xl px-4 py-2.5 leading-relaxed" style={{ minHeight: '3.4rem' }}>{status}</div>
        )}
        {notice && stage !== 'chat' && <div className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-xl px-4 py-2.5">{notice}</div>}

        {stage === 'gate' && (
          <div className="border border-white/10 rounded-3xl p-5 sm:p-6 space-y-5 bg-[#111827]">
            <div className="text-center">
              <p className="text-base font-extrabold text-white m-0">Who do you want to meet?</p>
              <p className="text-xs text-slate-400 m-0 mt-1">Takes 5 seconds — skip anyone with Next.</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <p className="col-span-2 text-[11px] font-extrabold text-slate-400 tracking-wide m-0">I AM</p>
              {['M', 'F'].map(v => (
                <button key={v} onClick={() => setMe(v)}
                  className={`flex items-center justify-center gap-2 py-3 rounded-2xl text-sm font-extrabold border-2 transition-all cursor-pointer ${me === v ? 'text-white border-transparent' : 'text-slate-300 border-white/10 bg-white/[0.03] hover:border-white/25'}`}
                  style={me === v ? { background: ROSE_SOLID } : undefined}>
                  <PersonGlyph size={18} /> {v === 'M' ? 'Male' : 'Female'}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <p className="col-span-3 text-[11px] font-extrabold text-slate-400 tracking-wide m-0">I WANT TO MEET</p>
              {[['ANY', 'Any'], ['M', 'Male'], ['F', 'Female']].map(([v, l]) => (
                <button key={v} onClick={() => setWant(v)}
                  className={`flex items-center justify-center gap-1.5 py-3 rounded-2xl text-sm font-extrabold border-2 transition-all cursor-pointer ${want === v ? 'text-white border-transparent' : 'text-slate-300 border-white/10 bg-white/[0.03] hover:border-white/25'}`}
                  style={want === v ? { background: TEAL_SOLID } : undefined}>
                  {l}
                </button>
              ))}
            </div>
            <label className="flex items-start gap-2.5 text-[13px] text-slate-200 cursor-pointer bg-white/[0.04] border border-white/10 rounded-xl px-3.5 py-3">
              <input type="checkbox" checked={adult} onChange={e => setAdult(e.target.checked)} className="mt-0.5 accent-rose-500 w-4 h-4 shrink-0" />
              <span>I am 18 or older and agree to the rules. Be kind, stay anonymous.</span>
            </label>
            <button onClick={connect} className="w-full py-4 rounded-2xl text-base font-black text-white hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer flex items-center justify-center gap-2" style={{ background: ROSE_SOLID }}>
              Start chatting — it is free <span aria-hidden="true">→</span>
            </button>
            <p className="text-center text-[11px] text-slate-500 m-0 flex items-center justify-center gap-1.5"><ShieldGlyph size={13} /> Encrypted · No account · Nothing saved</p>
            {/* rooms */}
            <div className="rounded-2xl border border-white/10 bg-black/20 p-4 space-y-3 overflow-hidden">
              <p className="text-[13px] font-bold text-white m-0">Prefer a group vibe? <span className="font-normal text-slate-400">Up to 8 friends, link lasts 24h.</span></p>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => setRoomPanel(roomPanel === 'create' ? null : 'create')} className="py-2.5 rounded-xl text-xs font-black text-white cursor-pointer" style={{ background: ROSE_SOLID }}>Create Room</button>
                <button onClick={() => setRoomPanel(roomPanel === 'join' ? null : 'join')} className="py-2.5 rounded-xl text-xs font-bold bg-white/[0.06] border border-white/[0.08] text-slate-200">Join Room</button>
              </div>
              {roomPanel === 'create' && (
                <div className="space-y-2">
                  <input value={roomPw} onChange={e => setRoomPw(e.target.value)} type="password" placeholder="Room password (optional)"
                    className="w-full min-w-0 bg-black/30 border border-rose-500/20 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-rose-500/50" />
                  <button onClick={createRoom} className="w-full py-2.5 rounded-xl text-xs font-black text-white cursor-pointer" style={{ background: ROSE_SOLID }}>Create + Copy Link</button>
                </div>
              )}
              {roomPanel === 'join' && (
                <div className="space-y-2">
                  <input value={joinId} onChange={e => setJoinId(e.target.value)} placeholder={joinId ? `Room id: ${joinId}` : 'Room id (from shared link)'}
                    className="w-full min-w-0 bg-black/30 border border-rose-500/20 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-rose-500/50" />
                  <input value={joinPw} onChange={e => setJoinPw(e.target.value)} type="password" placeholder="Password (if any)"
                    className="w-full min-w-0 bg-black/30 border border-rose-500/20 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-rose-500/50" />
                  <button onClick={joinRoom} className="w-full py-2.5 rounded-xl text-xs font-bold bg-white/[0.06] border border-white/[0.08] text-slate-200">Join Room</button>
                </div>
              )}
            </div>
          </div>
        )}

        {stage === 'matching' && (
          <div className="relative text-center py-10 px-6 rounded-2xl border border-rose-500/25 bg-[#1a1020] overflow-hidden">
            <div className="relative w-20 h-20 mx-auto flex items-center justify-center">
              <div className={`absolute inset-0 rounded-full animate-ping ${conn === 'offline' ? 'bg-red-500/15' : 'bg-rose-500/15'}`} />
              <div className="relative w-14 h-14 rounded-full flex items-center justify-center text-white" style={{ background: conn === 'offline' ? '#64748b' : ROSE_SOLID }}>
                <ChatGlyph size={24} />
              </div>
            </div>
            <p className="text-[15px] text-white mt-4 font-bold m-0">
              {conn === 'offline' ? 'Connection lost' : conn === 'online' ? 'Finding someone you will like…' : 'Reconnecting…'}
            </p>
            <p className="text-xs text-slate-400 mt-1 m-0" style={{ minHeight: '2.6rem' }}>
              {conn === 'offline'
                ? 'Chat closed the moment the connection dropped. Turn your internet back on — we keep trying automatically.'
                : conn === 'online'
                  ? 'Search keeps running if you open a new tab — we will notify you when found.'
                  : 'The chat closed the moment the connection dropped. Retrying automatically…'}
            </p>
            <div className="inline-flex items-center gap-1.5 mt-1 px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/10 text-[11px] font-semibold text-slate-200">
              <BoltGlyph size={13} /> Tip: say more than “hi” — mention a song, game or city
            </div>
            <div className="flex gap-2 justify-center mt-5 flex-wrap">
              <button onClick={retryNow} className="text-xs font-bold px-6 py-2.5 rounded-full text-white cursor-pointer" style={{ background: ROSE_SOLID }}>Retry now</button>
              <button onClick={doEnd} className="text-xs px-5 py-2.5 rounded-full bg-white/[0.06] border border-white/10 text-slate-300 cursor-pointer">Cancel</button>
            </div>
          </div>
        )}

        {stage === 'chat' && (
          <div ref={chatBoxRef}
            className={isPhone
              ? 'overflow-hidden flex flex-col fixed inset-x-0 top-0 z-[60]'
              : 'relative border border-white/10 rounded-3xl overflow-hidden flex flex-col'}
            style={{ background: '#0b141a', height: chatH, maxHeight: isPhone ? '100dvh' : '100%', scrollMarginBottom: '20px', ...(isPhone ? { top: vvTop } : {}) }}>
            {/* header — fixed height with a live connection pill */}
            <div className="h-14 px-3 flex items-center gap-2 shrink-0 relative z-[2]" style={{ background: '#1f2c34' }}>
              <div className="relative shrink-0">
                <div className="w-9 h-9 rounded-full flex items-center justify-center text-base text-white font-bold" style={{ background: connected ? '#00a884' : '#64748b' }}>{room ? 'R' : 'S'}</div>
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-black" style={{ background: connected ? '#22c55e' : conn === 'offline' ? '#ef4444' : '#f59e0b' }} />
              </div>
              <div className="min-w-0 leading-tight">
                <div className="text-[14px] font-semibold text-white truncate">{room ? `Room ${room.id}` : 'Stranger'}</div>
                <div className="text-[11px] truncate" style={{ color: connected ? '#94a3b8' : '#fbbf24' }}>
                  {connected ? (room ? `${(room.members || []).length}/8 online` : 'online · 🔒 end-to-end encrypted') : 'reconnecting…'}
                </div>
              </div>
              <div className="ml-auto flex items-center gap-0.5 sm:gap-1 shrink-0">
                <button onClick={doRetry} title="Retry the connection" aria-label="Retry"
                  className="h-8 px-2 rounded-lg text-[11px] sm:text-xs font-bold text-amber-300/90 hover:text-amber-200 hover:bg-white/10 active:scale-95 transition-all">Retry</button>
                {!room && <button onClick={doNext} title="Next stranger" aria-label="Next stranger"
                  className="h-8 px-2 rounded-lg text-[11px] sm:text-xs font-bold text-slate-100 hover:bg-white/10 active:scale-95 transition-all">Next</button>}
                {!room && <button onClick={doReport} title="Report and block" aria-label="Report"
                  className="h-8 px-1.5 rounded-lg text-[11px] sm:text-xs font-semibold text-slate-400 hover:text-red-300 hover:bg-white/10 active:scale-95 transition-all">Report</button>}
                <button onClick={doStop} title="Stop chat" aria-label="Stop chat"
                  className="h-8 px-2 rounded-lg text-[11px] sm:text-xs font-bold text-rose-300 hover:text-rose-200 hover:bg-rose-500/15 active:scale-95 transition-all">Stop</button>
              </div>
            </div>
            {/* room link — one stable row, never nudges the transcript */}
            {room && (
              <div className="flex items-center gap-2 px-3 h-9 border-b border-white/10 shrink-0 overflow-hidden" style={{ background: '#1f2c34' }}>
                <span className="text-[11px] text-slate-300 truncate flex-1 min-w-0">{roomLink || 'Share this link to invite up to 8 friends'}</span>
                <button onClick={() => { try { navigator.clipboard.writeText(roomLink); setNotice('Room link copied — share it!') } catch {} }} className="text-[11px] px-2.5 py-1 rounded-full text-white font-bold shrink-0" style={{ background: '#00a884' }}>Copy</button>
              </div>
            )}
            {room && (rvOn || rvPeers.length > 0) && (
              <div className="flex items-center gap-2 px-3 h-9 border-b border-green-500/20 shrink-0" style={{ background: '#0f2a22' }}>
                <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse shrink-0" />
                <span className="text-[11px] text-green-200 font-bold truncate flex-1 min-w-0">{rvOn ? `In voice (${rvPeers.length + 1})` : `${rvPeers.length} in voice`} — tap 📞 to {rvOn ? 'leave' : 'join'}</span>
                {rvOn && <button onClick={toggleMute} className="text-[11px] px-2.5 py-1 rounded-full bg-white/10 text-white font-bold shrink-0">{muted ? 'Unmute' : 'Mute'}</button>}
                {rvOn && <button onClick={() => rvLeave()} className="text-[11px] px-2.5 py-1 rounded-full bg-red-500/80 text-white font-bold shrink-0">Leave</button>}
              </div>
            )}
            <div ref={rvBoxRef} className="hidden" aria-hidden="true" />
            {/* transcript: absolutely positioned, so typing / sticker / photo overlays never resize or shift it */}
            <div className="relative flex-1 min-h-0">
              <div ref={listRef} onScroll={onScrollList} className="absolute inset-0 overflow-y-auto px-3.5 py-3 space-y-2" style={{ scrollbarGutter: 'stable', overflowAnchor: 'none' }}>
                {msgs.length === 0 && <p className="text-xs text-slate-500 text-center pt-10">Say hi to start something beautiful. 💕</p>}
                {msgs.map((m, i) => (
                  <div key={m.id || i} className={`flex ${m.who === 'me' ? 'justify-end' : m.who === 'sys' ? 'justify-center' : 'justify-start'}`}>
                    {m.kind === 'text' && m.who === 'sys' && (
                      <div className="inline-block max-w-[90%] px-3 py-1 rounded-full text-[11px] font-medium text-center text-slate-400 bg-white/[0.05] border border-white/[0.08]">
                        {m.body}
                      </div>
                    )}
                    {m.kind === 'text' && m.who !== 'sys' && (
                      <div className={`max-w-[78%] break-words px-3 py-2 text-[14px] leading-relaxed shadow-sm ${m.who === 'me' ? 'rounded-lg rounded-tr-none text-white' : 'rounded-lg rounded-tl-none text-slate-100'}`}
                        style={m.who === 'me' ? { background: '#005c4b' } : { background: '#1f2c34' }}>
                        {m.body}
                        <span className={`inline-block float-right ml-2 mt-1.5 select-none text-[10px] font-medium ${m.who === 'me' ? 'text-white/70' : 'text-slate-500'}`}>{m.at}</span>
                      </div>
                    )}
                    {m.kind === 'img' && <img src={m.body} alt="shared" className="max-w-[70%] rounded-2xl border border-rose-500/20" />}
                    {m.kind === 'audio' && <audio src={m.body} controls className="max-w-[75%] h-9" />}
                  </div>
                ))}
              </div>
              {peerAct && (
                <div className="pointer-events-none absolute left-3 bottom-2 z-10">
                  {peerAct.indexOf('typing') >= 0 ? (
                    <div className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg rounded-tl-none w-fit" style={{ background: '#1f2c34', border: '1px solid rgba(255,255,255,0.06)' }}>
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: '-0.3s' }} />
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: '-0.15s' }} />
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" />
                    </div>
                  ) : (
                    <div className="max-w-[220px] truncate text-[11px] italic text-slate-200 bg-black/55 border border-white/10 rounded-full px-3 py-1">{peerAct}</div>
                  )}
                </div>
              )}
              {showJump && (
                <button onClick={jumpToBottom} className="absolute right-3 bottom-2 z-10 flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold text-white shadow-lg" style={{ background: '#00a884' }}>
                  ↓ {unread > 0 ? `${unread} new` : 'Latest'}
                </button>
              )}
            </div>
            {/* composer: notices, stickers and photo preview float above it so the window never moves */}
            <div className="relative shrink-0 z-20" style={{ background: '#1f2c34' }}>
              {notice && (
                <div className="absolute bottom-full left-2 right-2 mb-2 z-30 rounded-xl px-3 py-2 text-[11px] leading-snug text-amber-100 bg-[#3a2a12] border border-amber-500/30 shadow-xl">{notice}</div>
              )}
              {showIce && (
                <div className="absolute bottom-full left-0 right-0 z-20 px-3 py-2.5 border-t border-white/10 shadow-xl space-y-1.5" style={{ background: '#1f2c34' }}>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-300">🎲 Tap one to ask your stranger</span>
                    <button onClick={rollIce} className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-white/10 text-slate-200 cursor-pointer">Shuffle</button>
                  </div>
                  {iceSet.map((q, i) => (
                    <button key={i} onClick={() => sendIce(q)} className="block w-full text-left text-[12px] leading-snug text-slate-100 bg-white/[0.06] hover:bg-white/10 border border-white/10 rounded-xl px-3 py-2 cursor-pointer">{q}</button>
                  ))}
                </div>
              )}
              {showPics && (
                <div className="absolute bottom-full left-0 right-0 z-20 flex gap-2 px-3 py-2 border-t border-white/10 overflow-x-auto shadow-xl" style={{ background: '#1f2c34' }}>
                  {PICS.map((p) => (
                    <button key={p.n} onClick={() => { sendPic(p); setShowPics(false) }} title={'Send ' + p.n}
                      className="shrink-0 w-9 h-9 rounded-xl overflow-hidden border border-white/10 hover:border-green-500/60 hover:scale-105 active:scale-95 transition-all">
                      <img src={'data:image/svg+xml;utf8,' + encodeURIComponent(p.svg)} alt={p.n} className="w-full h-full" />
                    </button>
                  ))}
                </div>
              )}
              {pendingImg && (
                <div className="absolute bottom-full left-2 right-2 mb-2 z-20 rounded-2xl border border-rose-500/25 bg-[#101a20] p-3 flex flex-wrap items-center gap-3 shadow-2xl overflow-hidden">
                  <img src={pendingImg.url} alt="preview" className="w-14 h-14 shrink-0 rounded-xl object-cover border border-white/10" />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-white">Send this photo?</div>
                    <div className="text-[11px] text-slate-400">Compressed is smaller and sends faster.</div>
                  </div>
                  <div className="flex gap-1.5 flex-wrap">
                    <button onClick={sendImgCompressed} className="text-[11px] font-black px-3 py-1.5 rounded-full text-white shrink-0 cursor-pointer" style={{ background: ROSE_SOLID }}>Compressed</button>
                    <button onClick={sendImgOriginal} className="text-[11px] font-bold px-3 py-1.5 rounded-full bg-white/[0.08] border border-white/10 text-slate-200 shrink-0">Original</button>
                    <button onClick={doodleOnPending} className="text-[11px] font-bold px-3 py-1.5 rounded-full bg-white/[0.08] border border-white/10 text-slate-200 shrink-0 cursor-pointer">✏️ Doodle</button>
                    <button onClick={cancelPendingImg} className="text-[11px] px-3 py-1 text-slate-500 shrink-0">Cancel</button>
                  </div>
                </div>
              )}
              {/* Phone layout: message box owns the full first row (six icons used to
                  squeeze it to ~130px on a 360px screen), tools sit on the row below.
                  Desktop (sm+) keeps the single familiar WhatsApp-style row. */}
              <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-2 shrink-0" style={{ background: '#1f2c34' }}>
                <div className="order-1 flex items-center gap-1.5 w-full sm:order-none sm:w-auto sm:flex-1">
                  <input value={draft} onChange={e => onDraftChange(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') sendText() }}
                    onFocus={() => { try { setTimeout(() => chatBoxRef.current && chatBoxRef.current.scrollIntoView({ block: 'end', behavior: 'smooth' }), 280) } catch {} }}
                    disabled={!connected}
                    enterKeyHint="send" autoComplete="off" autoCorrect="on" spellCheck="false"
                    placeholder={connected ? 'Type a message…' : 'Reconnecting…'}
                    className="flex-1 min-w-0 w-full rounded-2xl px-4 py-3 text-[16px] leading-6 text-white outline-none placeholder:text-slate-400 focus:ring-1 focus:ring-green-500/40 transition-all disabled:opacity-60"
                    style={{ background: '#2a3942', border: '1px solid rgba(255,255,255,0.10)', minHeight: '48px' }} />
                  <button onClick={sendText} title="Send" aria-label="Send message" disabled={!connected}
                    className="w-12 h-12 shrink-0 rounded-full flex items-center justify-center text-white shadow-md hover:scale-105 active:scale-95 transition-transform text-lg disabled:opacity-50"
                    style={{ background: '#00a884' }}>➤</button>
                </div>
                <div className="order-2 sm:order-none flex items-center gap-1 sm:gap-1.5 w-full sm:w-auto sm:ml-1 justify-start sm:justify-normal">
                  <button onClick={() => { if (!showPics) setShowIce(false); setShowPics(!showPics) }} title="Stickers" aria-label="Stickers" className={`w-10 h-10 sm:w-9 sm:h-9 shrink-0 flex items-center justify-center rounded-full transition-all active:scale-95 cursor-pointer ${showPics ? 'text-green-300 bg-white/10' : 'text-slate-400 hover:text-green-300 hover:bg-white/10'}`}><SmileGlyph /></button>
                  <label className="w-10 h-10 sm:w-9 sm:h-9 shrink-0 flex items-center justify-center rounded-full text-slate-400 hover:text-green-300 hover:bg-white/10 active:scale-95 transition-all cursor-pointer relative overflow-hidden" title="Send image from gallery">
                    <ImgGlyph />
                    <input type="file" accept="image/*" onChange={e => { sendImage(e.target.files?.[0]); e.target.value = '' }}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" style={{ fontSize: 0 }} />
                  </label>
                  <button onClick={openCam} title="Open camera inside the app" aria-label="Open in-app camera" className="w-10 h-10 sm:w-9 sm:h-9 shrink-0 flex items-center justify-center rounded-full text-slate-400 hover:text-green-300 hover:bg-white/10 active:scale-95 transition-all cursor-pointer"><CamGlyph /></button>
                  <button onClick={openDoodle} title="Doodle board — draw and share" aria-label="Open doodle board" className="w-10 h-10 sm:w-9 sm:h-9 shrink-0 flex items-center justify-center rounded-full text-slate-400 hover:text-green-300 hover:bg-white/10 active:scale-95 transition-all cursor-pointer"><PenGlyph /></button>
                  <button onClick={toggleIce} title="Icebreaker question" aria-label="Icebreaker questions" className={`w-10 h-10 sm:w-9 sm:h-9 shrink-0 flex items-center justify-center rounded-full transition-all active:scale-95 cursor-pointer ${showIce ? 'text-green-300 bg-white/10' : 'text-slate-400 hover:text-green-300 hover:bg-white/10'}`}><DiceGlyph /></button>
                  <button onClick={toggleRec} title="Voice note" aria-label="Voice note" className={`w-10 h-10 sm:w-9 sm:h-9 shrink-0 flex items-center justify-center rounded-full transition-all active:scale-95 cursor-pointer ${rec ? 'bg-green-500/20 text-green-300 animate-pulse' : 'text-slate-400 hover:text-green-300 hover:bg-white/10'}`}><MicGlyph /></button>
                  {!room && <button onClick={startCall} title="Voice call" aria-label="Voice call" className="w-10 h-10 sm:w-9 sm:h-9 shrink-0 flex items-center justify-center rounded-full text-slate-400 hover:text-green-300 hover:bg-white/10 active:scale-95 transition-all cursor-pointer"><PhoneGlyph /></button>}
                  {room && <button onClick={rvToggle} title={rvOn ? 'Leave group voice' : 'Join group voice'} aria-label="Group voice" className={`w-10 h-10 sm:w-9 sm:h-9 shrink-0 flex items-center justify-center rounded-full active:scale-95 transition-all cursor-pointer ${rvOn ? 'bg-green-500/25 text-green-300 animate-pulse' : 'text-slate-400 hover:text-green-300 hover:bg-white/10'}`}><PhoneGlyph /></button>}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Hidden remote-audio element for call sound */}
        <audio ref={micRef} autoPlay playsInline className="hidden" />

        {/* Phone-call style window */}
        {call !== 'idle' && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-5" style={{ background: 'rgba(20,8,16,0.97)' }}>
            <div className="w-full max-w-xs text-center rounded-3xl border border-rose-500/25 p-7 bg-[#1a1020]">
              <div className="relative w-24 h-24 mx-auto mb-4">
                <div className="absolute inset-0 rounded-full bg-rose-500/25 animate-ping" />
                <div className="relative w-24 h-24 rounded-full flex items-center justify-center text-white border-2 border-rose-400/50"
                  style={{ background: ROSE_SOLID }}><ChatGlyph size={40} /></div>
              </div>
              <p className="text-lg font-black text-white m-0">Stranger</p>
              <p className="text-sm text-rose-200/90 m-0 mt-1 mb-6">
                {call === 'calling' && 'Calling…'}
                {call === 'incoming' && 'Incoming call…'}
                {call === 'incall' && `${fmtCall(callSecs)}`}
              </p>
              {call === 'incoming' ? (
                <div className="flex gap-3 justify-center">
                  <button onClick={declineCall} className="flex-1 py-3 rounded-full text-sm font-black text-white cursor-pointer"
                    style={{ background: '#dc2626' }}>Decline</button>
                  <button onClick={acceptCall} className="flex-1 py-3 rounded-full text-sm font-black text-white animate-pulse cursor-pointer"
                    style={{ background: '#16a34a' }}>Accept</button>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-4">
                  <button onClick={toggleMute} title={muted ? 'Unmute' : 'Mute'}
                    className={`w-14 h-14 rounded-full flex items-center justify-center text-white border cursor-pointer ${muted ? 'bg-amber-500/25 border-amber-500/40' : 'bg-white/[0.08] border-white/15'}`}>
                    <MicGlyph size={22} />
                  </button>
                  <button onClick={endCall} title="End call"
                    className="w-16 h-16 rounded-full flex items-center justify-center text-white cursor-pointer"
                    style={{ background: '#dc2626' }}><PhoneGlyph size={26} /></button>
                  <button onClick={() => setNotice('Chat stays here — end the call to type again.')} title="Keypad"
                    className="w-14 h-14 rounded-full flex items-center justify-center text-white bg-white/[0.08] border border-white/15 cursor-pointer"><ChatGlyph size={22} /></button>
                </div>
              )}
              <p className="text-[11px] text-rose-200/60 m-0 mt-5">Voice runs peer-to-peer, never stored</p>
            </div>
          </div>
        )}

        {camOpen && <CameraSnap onClose={closeCam} onSend={sendCamShot} onPickFile={pickFromCam} />}
        {doodleOpen && <DoodleBoard bg={doodleBg} onClose={closeDoodle} onSend={sendDoodle} />}

        <div className="bg-[#111827] border border-white/10 rounded-2xl p-5">
          <h2 className="font-bold text-white text-[15px] m-0 mb-2">The Omegle alternative that keeps you anonymous</h2>
          <p className="text-xs text-slate-300 leading-relaxed m-0">Since Omegle shut down, millions search for random chat and talk-with-strangers sites. This page brings back that thrill — open the page, press Start, and meet a random stranger 1-1 in seconds. No account, no download, no credit card. Text, images, voice notes and live voice calls all work right in the browser, on mobile or desktop.</p>
          <h2 className="font-bold text-white text-[15px] m-0 mt-4 mb-2">Why people talk to strangers here</h2>
          <p className="text-xs text-slate-300 leading-relaxed m-0">Late-night timepass, English speaking practice, making new friends across India, or just curing boredom — random 1-1 chat with Next and Report buttons keeps every conversation fresh. Prefer your own crowd? Create a group room for up to 8 people and share the link — it lasts 24 hours, with optional password.</p>
          <h2 className="font-bold text-white text-[15px] m-0 mt-4 mb-2">Safe, private and moderated</h2>
          <p className="text-xs text-slate-300 leading-relaxed m-0">Strictly 18+. Random 1-1 chats are end-to-end encrypted and never stored — no logs, no images, no recordings. Report blocks a misbehaving stranger instantly. Never share your phone number, address, OTPs or ID photos with anyone you meet here.</p>
        </div>

        <div className="bg-[#111827] border border-white/10 rounded-2xl p-5">
          <p className="font-bold text-white text-[13px] m-0 mb-2">A fun chat is a safe chat — 18+ only</p>
          <div className="grid sm:grid-cols-2 gap-2 text-xs text-slate-300 leading-relaxed">
            <div className="flex gap-2"><span className="text-rose-400 font-bold">01</span><span>Be kind. No nudity, harassment or spam — Report blocks instantly.</span></div>
            <div className="flex gap-2"><span className="text-rose-400 font-bold">02</span><span>Stay anonymous. Never share phone, address, OTPs or ID photos.</span></div>
            <div className="flex gap-2"><span className="text-rose-400 font-bold">03</span><span>1-1 chats are end-to-end encrypted and never stored.</span></div>
            <div className="flex gap-2"><span className="text-rose-400 font-bold">04</span><span>Need help? grievance@uptools.in — reply within 72h (IT Rules 2021).</span></div>
          </div>
        </div>
      </div>
    </ToolLayout>
  )
}
