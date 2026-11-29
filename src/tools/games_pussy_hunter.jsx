import { useState, useCallback, useEffect, useRef } from 'react'
import ToolLayout from '../components/ToolLayout'
import { PussyArt, DickArt, Splat, Burst, PH_CSS } from '../components/PhArt'

/* ════════════════════════════════════════════════════════════════
   PUSSY HUNTER — 18+ two-player "battleship" with a filthy twist.
   Each player hides 3 things (sizes 1, 2 and 3 cells) in their hair
   field. Your partner hunts them cell by cell. Fully peer-relayed:
   the server only forwards moves and never sees a board.
   ════════════════════════════════════════════════════════════════ */

const BACKEND_URL = 'wss://backend.uptools.in/chat-ws'
const N = 7 // 7 x 7 hair field
const HB_INTERVAL = 8000
const HB_TIMEOUT = 22000
const RECONNECT_DELAYS = [800, 1600, 3000, 5000, 8000, 12000]

const PIECES = [
  { id: 0, size: 1, label: 'Tiny' },
  { id: 1, size: 2, label: 'Twin' },
  { id: 2, size: 3, label: 'Long' },
]
const SIZE_LABEL = { 1: '1 cell', 2: '2 cells', 3: '3 cells' }

const ROLE = {
  pussy: { key: 'pussy', emoji: '🐱', name: 'Pussy', plural: 'pussies', color: '#f43f5e', soft: 'rgba(244,63,94,0.14)' },
  dick: { key: 'dick', emoji: '🍌', name: 'Dick', plural: 'dicks', color: '#f59e0b', soft: 'rgba(245,158,11,0.14)' },
}
const other = (r) => (r === 'pussy' ? 'dick' : 'pussy')

/* ─── cheeky lines: 12 pools for every reveal, plus the finish lines ─── */
const FINDER_LINES = {
  // you hide a pussy, you hunt dicks -> "you make him cum"
  pussy: [
    '💦 You make him cum!',
    '🍌💦 Found it — and he burst on the spot.',
    '💦 You pulled that banana out of the hair and it popped.',
    '💦 Direct hit. He came, you win the round.',
    '💦 Squirt! That dick could not hide from you.',
    '💦 Milk everywhere. One dick down.',
    '💦 You stroked it out of the bushes.',
    '💦 He nutted the second you found him.',
    '💦 Sticky hair, happy you.',
    '💦 Bang. That banana is finished.',
    '💦 You found the dick and made him lose control.',
    '💦 Splash — you made him cum in his own hair.',
  ],
  // you hide a dick, you hunt pussies -> "your pussy was destroyed" to them
  dick: [
    '💥 You wrecked her pussy.',
    '💥 Found it — that pussy is destroyed.',
    '💥 Direct hit. She is dripping in defeat.',
    '💥 Her bush betrayed her.',
    '💥 One pussy flattened, keep going.',
    '💥 You sniffed it out and smashed it.',
    '💥 That cat never stood a chance.',
    '💥 Found it, wrecked it, next.',
    '💥 Hair down, pussy destroyed.',
    '💥 She is a sticky mess now. Nice shot.',
    '💥 You split that pussy wide open.',
    '💥 Bullseye — her pussy is gone.',
  ],
}

const DEFENDER_LINES = {
  // your pussy got found by the dick owner
  pussy: [
    '💀 Your pussy was destroyed.',
    '💀 Your pussy got caught in the hair.',
    '💀 He found your pussy. It is wrecked.',
    '💀 Your bush failed you. Your pussy is destroyed.',
    '💀 Caught, smashed — your pussy is gone.',
    '💀 He sniffed out your pussy.',
    '💀 Your pussy just got flattened.',
    '💀 He wrecked your pussy. Stay deeper in the hair next time.',
    '💀 Your pussy was destroyed. Ouch.',
    '💀 Out of the bushes and out of luck — your pussy is destroyed.',
    '💀 Gone. Your pussy was destroyed.',
    '💀 Your pussy was destroyed and he is not even sorry.',
  ],
  // your dick got found by the pussy owner
  dick: [
    '💦 Your dick got found — and you came.',
    '💦 Caught 🍌 she made you finish.',
    '💦 Your banana is peeled.',
    '💦 You came all over the hair.',
    '💦 Found and finished.',
    '💦 Your dick got milked.',
    '💦 That banana did not survive.',
    '💦 She found your dick and you burst.',
    '💦 Sticky mess — your dick is out of the bushes.',
    '💦 Your dick is spent.',
    '💦 Caught by the cat — you came.',
    '💦 Your banana is destroyed.',
  ],
}

const HUNT_LINES = [
  '👀 She/he is sniffing around your hair…',
  '👀 That was close. Move.',
  '👀 One cell of you is exposed.',
  '👀 Keep calm, they only got a piece.',
]
const MISS_LINES = ['🫧 Only hair. So much hair.', '🫧 Nothing but fluff.', '🫧 You combed a bald spot.', '🫧 Empty bush, wasted shot.']
const WIN_LINE = '🏆 You win! All three of theirs are wrecked and your hair is still intact.'
const LOSE_LINE = '💀 You lose. Everything you hid is destroyed.'
const DRAW_WAIT = 'Waiting for your partner to hide their things…'

const lastPick = new Map()
// never serve the same line twice in a row for the same pool
function pick(arr) {
  if (!arr || !arr.length) return ''
  if (arr.length === 1) return arr[0]
  const prev = lastPick.get(arr)
  let i = Math.floor(Math.random() * arr.length)
  if (arr[i] === prev) i = (i + 1 + Math.floor(Math.random() * (arr.length - 1))) % arr.length
  lastPick.set(arr, arr[i])
  return arr[i]
}

/* ─── board helpers ─── */
const idx = (r, c) => r * N + c
function cellsFor(start, size, horiz) {
  const r = Math.floor(start / N)
  const c = start % N
  if (horiz) {
    if (c + size > N) return null
    return Array.from({ length: size }, (_, i) => idx(r, c + i))
  }
  if (r + size > N) return null
  return Array.from({ length: size }, (_, i) => idx(r + i, c))
}
function randomPlacement() {
  for (let attempt = 0; attempt < 300; attempt++) {
    const board = Array(N * N).fill(null)
    const placed = []
    let ok = true
    for (const p of PIECES) {
      let done = false
      for (let tries = 0; tries < 120 && !done; tries++) {
        const horiz = Math.random() < 0.5
        const start = Math.floor(Math.random() * N * N)
        const cells = cellsFor(start, p.size, horiz)
        if (!cells || cells.some((x) => board[x] != null)) continue
        cells.forEach((x) => { board[x] = p.id })
        placed.push({ id: p.id, cells })
        done = true
      }
      if (!done) { ok = false; break }
    }
    if (ok) return { board, placed }
  }
  return { board: Array(N * N).fill(null), placed: [] }
}

/* ─── tiny sound kit ─── */
let actx = null
function tone(freq, dur, type = 'sine', vol = 0.05) {
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)()
    if (actx.state === 'suspended') actx.resume()
    const o = actx.createOscillator()
    const g = actx.createGain()
    o.type = type
    o.frequency.value = freq
    g.gain.setValueAtTime(vol, actx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + dur)
    o.connect(g); g.connect(actx.destination)
    o.start(); o.stop(actx.currentTime + dur)
  } catch {}
}
/* wet noise burst — the "splash" that makes a hit feel messy */
function splash(vol = 0.09, dur = 0.4) {
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)()
    if (actx.state === 'suspended') actx.resume()
    const n = Math.floor(actx.sampleRate * dur)
    const buf = actx.createBuffer(1, n, actx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.4)
    const src = actx.createBufferSource()
    src.buffer = buf
    const lp = actx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(2600, actx.currentTime)
    lp.frequency.exponentialRampToValueAtTime(420, actx.currentTime + dur)
    const g = actx.createGain()
    g.gain.value = vol
    src.connect(lp); lp.connect(g); g.connect(actx.destination)
    src.start()
  } catch {}
}
/* short breathy moan-ish sweep (synth, nothing sampled) */
function moan(base = 320) {
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)()
    if (actx.state === 'suspended') actx.resume()
    const o = actx.createOscillator()
    const lfo = actx.createOscillator()
    const lfoGain = actx.createGain()
    const g = actx.createGain()
    o.type = 'sawtooth'
    o.frequency.setValueAtTime(base, actx.currentTime)
    o.frequency.exponentialRampToValueAtTime(base * 0.55, actx.currentTime + 0.55)
    o.frequency.exponentialRampToValueAtTime(base * 0.8, actx.currentTime + 0.9)
    lfo.frequency.value = 5.5
    lfoGain.gain.value = 14
    lfo.connect(lfoGain); lfoGain.connect(o.frequency)
    g.gain.setValueAtTime(0.0001, actx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.05, actx.currentTime + 0.12)
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.95)
    const lp = actx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 900
    o.connect(lp); lp.connect(g); g.connect(actx.destination)
    o.start(); lfo.start(); o.stop(actx.currentTime + 1); lfo.stop(actx.currentTime + 1)
  } catch {}
}

const sfx = {
  miss: () => tone(190, 0.12, 'sine', 0.035),
  hit: () => { splash(0.05, 0.22); tone(520, 0.1, 'square', 0.04) },
  dead: () => { setTimeout(() => moan(360), 60); splash(0.11, 0.55) },
  win: () => { setTimeout(() => moan(420), 80); [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'sine', 0.06), 140 + i * 110)) },
  lose: () => { moan(210); setTimeout(() => tone(150, 0.5, 'sawtooth', 0.04), 260) },
}

/* fresh game store */
const freshState = () => ({
  phase: 'lobby', // lobby | wait | place | battle | over
  conn: 'idle', // idle | connecting | online | retrying | offline
  role: null, // 'pussy' | 'dick'
  host: false,
  code: '',
  peer: false,
  notice: '',
  mine: Array(N * N).fill(null),
  placed: [],
  myReady: false,
  peerReady: false,
  myProbed: Array(N * N).fill(null),
  theirs: Array(N * N).fill(null),
  theirDown: 0,
  myDown: 0,
  turn: 'me',
  pending: null,
  result: null,
  flash: null,
  log: [],
  fx: null, // { cell, n, tone } one-shot splash on the target grid
  shake: 0, // bump to replay the board shake animation
  announce: null, // { text, kind, n } big centred reveal
  deadPieces: [], // [{ cells, id }] opponent pieces we have fully found
  lastShot: null,
})

export default function games_pussy_hunter() {
  const S = useRef(freshState())
  const [g, setG] = useState(S.current)
  const [adult, setAdult] = useState(false)
  const [wantRole, setWantRole] = useState('pussy')
  const [joinCode, setJoinCode] = useState('')
  const [horiz, setHoriz] = useState(true)
  const [copied, setCopied] = useState(false)
  const [online, setOnline] = useState(null)

  const wsRef = useRef(null)
  const genRef = useRef(0)
  const hbRef = useRef(null)
  const seenRef = useRef(0)
  const pongRef = useRef(false)
  const retryRef = useRef(null)
  const attemptsRef = useRef(0)
  const intentRef = useRef(null) // {mode:'create'|'join', code}
  const flashTimer = useRef(null)
  const announceTimer = useRef(null)
  const pidRef = useRef('')
  if (!pidRef.current) {
    try {
      const k = 'ut_ph_pid'
      pidRef.current = sessionStorage.getItem(k) || (Math.random().toString(36).slice(2) + Date.now().toString(36))
      sessionStorage.setItem(k, pidRef.current)
    } catch { pidRef.current = Math.random().toString(36).slice(2) }
  }

  const commit = useCallback(() => setG({ ...S.current }), [])

  const flash = useCallback((text, kind = 'info', ms = 4200) => {
    S.current.flash = { text, kind, n: (S.current.flash?.n || 0) + 1 }
    commit()
    if (flashTimer.current) clearTimeout(flashTimer.current)
    flashTimer.current = setTimeout(() => { S.current.flash = null; commit() }, ms)
  }, [commit])

  const announce = useCallback((text, kind = 'dead') => {
    S.current.announce = { text, kind, n: Date.now() }
    S.current.shake = (S.current.shake || 0) + 1
    commit()
    if (announceTimer.current) clearTimeout(announceTimer.current)
    announceTimer.current = setTimeout(() => { S.current.announce = null; commit() }, 2600)
  }, [commit])

  const logLine = useCallback((text) => {
    S.current.log = [...S.current.log.slice(-6), text]
  }, [])

  /* ─────────── socket: create / join / relay + heartbeat ─────────── */
  const sendData = useCallback((data) => {
    const ws = wsRef.current
    if (ws && ws.readyState === 1) {
      try { ws.send(JSON.stringify({ t: 'party-msg', data })); return true } catch {}
    }
    return false
  }, [])

  const killSocket = useCallback(() => {
    if (hbRef.current) { clearInterval(hbRef.current); hbRef.current = null }
    if (retryRef.current) { clearTimeout(retryRef.current); retryRef.current = null }
    genRef.current += 1
    const ws = wsRef.current
    wsRef.current = null
    S.current.conn = 'idle'
    if (!ws) return
    try { ws.onopen = null; ws.onmessage = null; ws.onclose = null; ws.onerror = null } catch {}
    try { ws.close() } catch {}
  }, [])

  const scheduleRetry = useCallback((hint) => {
    if (!intentRef.current) return
    if (retryRef.current) { clearTimeout(retryRef.current); retryRef.current = null }
    const n = attemptsRef.current
    if (n >= RECONNECT_DELAYS.length) {
      S.current.conn = 'offline'
      S.current.notice = 'Connection lost. Check your internet, then press Reconnect.'
      commit()
      return
    }
    attemptsRef.current = n + 1
    S.current.conn = n === 0 ? 'connecting' : 'retrying'
    if (hint) S.current.notice = hint
    commit()
    retryRef.current = setTimeout(() => { retryRef.current = null; if (intentRef.current) openSocketRef.current() }, RECONNECT_DELAYS[n])
  }, [commit])

  const handleGame = useCallback((d) => {
    if (!d || typeof d !== 'object') return
    const s = S.current
    if (d.k === 'role') {
      // the host owns the role choice; the guest always takes the opposite one
      if (!s.host) s.role = other(d.role)
      s.peer = true
      commit()
      return
    }
    if (d.k === 'ready') {
      s.peerReady = true
      if (s.myReady && s.phase === 'place') startBattle()
      else { logLine('🫦 Partner is ready.'); commit() }
      return
    }
    if (d.k === 'shot' && s.phase === 'battle' && typeof d.c === 'number') {
      onShot(d.c)
      return
    }
    if (d.k === 'res' && s.phase === 'battle') {
      onRes(d)
      return
    }
    if (d.k === 'rematch') {
      s.peerWantsRematch = true
      if (s.wantsRematch) restartGame()
      else { flash('🔁 Partner wants a rematch.', 'info'); commit() }
      return
    }
    if (d.k === 'bye') {
      s.peer = false
      flash('Partner left the game.', 'warn')
      commit()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commit, flash, logLine])

  const startBattle = useCallback(() => {
    const s = S.current
    s.phase = 'battle'
    s.turn = s.host ? 'me' : 'them'
    s.flash = null
    logLine(s.host ? '🎯 Battle starts — you shoot first.' : '🎯 Battle starts — partner shoots first.')
    commit()
  }, [commit, logLine])

  const onShot = useCallback((c) => {
    const s = S.current
    if (s.myProbed[c]) return
    const hit = s.mine[c] != null
    s.myProbed[c] = hit ? 'hit' : 'miss'
    let dead = false
    let cells = null
    let pid = null
    if (hit) {
      pid = s.mine[c]
      const piece = s.placed.find((p) => p.id === pid)
      dead = !!piece && piece.cells.every((x) => s.myProbed[x] === 'hit')
      if (dead) cells = piece.cells
    }
    sendData({ k: 'res', c, hit, pid, dead, cells })
    s.lastShot = c
    if (dead) {
      s.myDown += 1
      s.fx = { cell: c, n: Date.now(), tone: 'cum', side: 'mine' }
      sfx.dead()
      announce(pick(DEFENDER_LINES[s.role] || DEFENDER_LINES.pussy), 'bad')
      logLine('💀 They destroyed one of yours.')
      if (s.myDown >= PIECES.length) {
        s.phase = 'over'
        s.result = 'lose'
        sfx.lose()
        setTimeout(() => announce(LOSE_LINE, 'lose'), 900)
      }
    } else if (hit) {
      s.fx = { cell: c, n: Date.now(), tone: 'wet', side: 'mine' }
      sfx.hit()
      flash(pick(HUNT_LINES), 'warn', 2600)
    } else {
      s.turn = 'me' // they missed: the board is ours
      sfx.miss()
    }
    commit()
  }, [announce, commit, flash, logLine, sendData])

  const onRes = useCallback((d) => {
    const s = S.current
    s.pending = null
    if (typeof d.c !== 'number') return
    s.theirs[d.c] = d.hit ? 'hit' : 'miss'
    s.lastShot = d.c
    if (d.dead && Array.isArray(d.cells)) {
      d.cells.forEach((x) => { s.theirs[x] = 'dead' })
      s.deadPieces = [...(s.deadPieces || []), { id: d.pid, cells: d.cells }]
    }
    if (d.dead) {
      s.theirDown += 1
      s.fx = { cell: d.c, n: Date.now(), tone: 'cum', side: 'theirs' }
      sfx.dead()
      announce(pick(FINDER_LINES[s.role] || FINDER_LINES.pussy), 'good')
      logLine('💥 You destroyed one of theirs.')
      if (s.theirDown >= PIECES.length) {
        s.phase = 'over'
        s.result = 'win'
        sfx.win()
        setTimeout(() => announce(WIN_LINE, 'win'), 900)
      }
    } else if (d.hit) {
      s.fx = { cell: d.c, n: Date.now(), tone: 'wet', side: 'theirs' }
      sfx.hit()
      flash('🎯 Hit! Shove it in again.', 'good', 2600)
    } else {
      sfx.miss()
      s.turn = 'them'
      logLine('🫧 You hit nothing but hair.')
    }
    commit()
  }, [announce, commit, flash, logLine])

  const openSocket = useCallback(() => {
    const intent = intentRef.current
    if (!intent) return
    killSocket()
    const gen = genRef.current
    S.current.conn = 'connecting'
    commit()
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      S.current.conn = 'offline'
      S.current.notice = 'You are offline.'
      commit()
      scheduleRetry()
      return
    }
    let ws
    try { ws = new WebSocket(BACKEND_URL) } catch { scheduleRetry(); return }
    wsRef.current = ws
    seenRef.current = Date.now()
    pongRef.current = false
    const live = () => genRef.current === gen && wsRef.current === ws
    const slow = setTimeout(() => {
      if (!live() || ws.readyState === 1) return
      try { ws.onclose = null; ws.close() } catch {}
      if (live()) { S.current.conn = 'retrying'; commit(); scheduleRetry('Server is slow to answer…') }
    }, 10000)

    ws.onopen = () => {
      clearTimeout(slow)
      if (!live()) return
      seenRef.current = Date.now()
      attemptsRef.current = 0
      S.current.conn = 'online'
      commit()
      if (hbRef.current) clearInterval(hbRef.current)
      hbRef.current = setInterval(() => {
        if (!live() || ws.readyState !== 1) return
        try { ws.send(JSON.stringify({ t: 'ping' })) } catch {}
        if (document.hidden) return
        if (pongRef.current && Date.now() - seenRef.current > HB_TIMEOUT) {
          S.current.conn = 'retrying'
          commit()
          try { ws.onclose = null; ws.close() } catch {}
          scheduleRetry('Connection went stale — reconnecting…')
        }
      }, HB_INTERVAL)
      if (intent.mode === 'create') {
        try { ws.send(JSON.stringify({ t: 'party-create', pid: pidRef.current })) } catch {}
      } else {
        try { ws.send(JSON.stringify({ t: 'party-join', id: intent.code, pid: pidRef.current })) } catch {}
      }
    }

    ws.onmessage = (ev) => {
      if (!live()) return
      let m
      try { m = JSON.parse(ev.data) } catch { return }
      seenRef.current = Date.now()
      const s = S.current
      if (m.t === 'pong') { pongRef.current = true; return }
      if (m.t === 'party-created') {
        s.code = m.id
        s.host = true
        s.role = wantRoleRef.current
        s.phase = 'wait'
        s.notice = ''
        try { history.replaceState(null, '', window.location.pathname + '#g=' + m.id) } catch {}
        commit()
        return
      }
      if (m.t === 'party-joined') {
        s.code = m.id
        s.host = !!m.host
        s.peer = !m.host
        // host keeps the role it picked, guest waits for the host's 'role' message
        s.role = m.host ? (s.role || wantRoleRef.current) : null
        if (s.phase === 'lobby' || s.phase === 'wait') s.phase = 'place'
        s.notice = ''
        if (s.host) {
          // tell the guest which role we hold so both screens agree
          sendData({ k: 'role', role: s.role })
        }
        commit()
        return
      }
      if (m.t === 'party-peer') {
        if (m.joined) {
          s.peer = true
          if (s.phase === 'wait') s.phase = 'place'
          if (s.host && s.role) sendData({ k: 'role', role: s.role })
          flash('🫦 Partner joined — hide your things.', 'good')
        }
        if (m.left) {
          s.peer = false
          if (s.phase === 'battle' || s.phase === 'place') { s.phase = 'wait'; s.myReady = false; s.peerReady = false }
          flash('Partner left the game.', 'warn')
        }
        commit()
        return
      }
      if (m.t === 'party-msg') { handleGame(m.data); return }
      if (m.t === 'party-error') {
        const r = m.reason === 'full' ? 'That game already has two players.'
          : m.reason === 'not found' ? 'Game not found — check the link or code.'
          : m.reason === 'busy' ? 'Too many games running. Try again in a minute.'
          : 'Something went wrong.'
        s.notice = r
        s.phase = 'lobby'
        s.conn = 'idle'
        commit()
      }
    }

    ws.onclose = () => {
      clearTimeout(slow)
      if (!live()) return
      if (!intentRef.current) { S.current.conn = 'idle'; commit(); return }
      S.current.conn = 'retrying'
      if (S.current.phase === 'battle') S.current.notice = 'Connection lost — reconnecting…'
      commit()
      scheduleRetry('Connection lost — reconnecting…')
    }
    ws.onerror = () => {}
  }, [commit, flash, handleGame, killSocket, scheduleRetry, sendData])

  const openSocketRef = useRef(openSocket)
  openSocketRef.current = openSocket
  const wantRoleRef = useRef(wantRole)
  wantRoleRef.current = wantRole

  const createGame = useCallback(() => {
    if (!adult) { S.current.notice = 'Confirm you are 18 or older first.'; commit(); return }
    intentRef.current = { mode: 'create' }
    attemptsRef.current = 0
    S.current.notice = ''
    S.current.phase = 'wait'
    commit()
    openSocketRef.current()
  }, [adult, commit])

  const joinGame = useCallback((codeArg) => {
    if (!adult) { S.current.notice = 'Confirm you are 18 or older first.'; commit(); return }
    const code = String(codeArg || joinCode || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')
    if (code.length < 4) { S.current.notice = 'Enter the 5-character game code from the link.'; commit(); return }
    intentRef.current = { mode: 'join', code }
    attemptsRef.current = 0
    S.current.notice = ''
    S.current.phase = 'place'
    S.current.host = false
    commit()
    openSocketRef.current()
  }, [adult, commit, joinCode])

  const leaveGame = useCallback(() => {
    try { sendData({ k: 'bye' }) } catch {}
    try { wsRef.current?.send(JSON.stringify({ t: 'party-leave' })) } catch {}
    killSocket()
    intentRef.current = null
    S.current = freshState()
    setCopied(false)
    commit()
    try { history.replaceState(null, '', window.location.pathname) } catch {}
  }, [commit, killSocket, sendData])

  /* deep link #g=CODE (also follows hash changes — invite links get pasted a lot) */
  useEffect(() => {
    const readHash = () => {
      try {
        const m = (window.location.hash || '').match(/g=([a-z0-9]{4,12})/i)
        if (m) setJoinCode(m[1].toLowerCase())
      } catch {}
    }
    readHash()
    window.addEventListener('hashchange', readHash)
    const onVis = () => {
      if (document.hidden || !intentRef.current) return
      const ws = wsRef.current
      if (!ws || ws.readyState !== 1) openSocketRef.current()
    }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('online', onVis)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('online', onVis)
      window.removeEventListener('hashchange', readHash)
      killSocket()
    }
  }, [killSocket])

  /* how many people are online right now (social proof, and it is free) */
  useEffect(() => {
    let stop = false
    const run = async () => {
      try {
        const r = await fetch('https://backend.uptools.in/chat-ws/health?t=' + Date.now())
        if (!r.ok) return
        const j = await r.json()
        if (!stop && typeof j.online === 'number') setOnline(j.online)
      } catch {}
    }
    run()
    const iv = setInterval(run, 45000)
    return () => { stop = true; clearInterval(iv) }
  }, [])

  /* ─────────── placement ─────────── */
  const placeAt = useCallback((cell) => {
    const s = S.current
    if (s.phase !== 'place' || s.myReady) return
    const next = PIECES.find((p) => !s.placed.some((pl) => pl.id === p.id))
    if (!next) return
    const cells = cellsFor(cell, next.size, horiz)
    if (!cells) { flash('Not enough hair on that side — rotate it.', 'warn', 2600); return }
    if (cells.some((x) => s.mine[x] != null)) { flash('That hair is taken.', 'warn', 2600); return }
    cells.forEach((x) => { s.mine[x] = next.id })
    s.placed = [...s.placed, { id: next.id, cells }]
    sfx.miss()
    commit()
  }, [commit, flash, horiz])

  const undoPlace = useCallback(() => {
    const s = S.current
    if (s.myReady || !s.placed.length) return
    const last = s.placed[s.placed.length - 1]
    last.cells.forEach((x) => { s.mine[x] = null })
    s.placed = s.placed.slice(0, -1)
    commit()
  }, [commit])

  /* flip a piece already on the board (tap it, or press R before placing) */
  const rotatePiece = useCallback((id) => {
    const s = S.current
    if (s.phase !== 'place' || s.myReady) return
    const piece = s.placed.find((p) => p.id === id)
    if (!piece) return
    const sorted = [...piece.cells].sort((a, b) => a - b)
    const size = sorted.length
    if (size === 1) { flash('A 1-cell piece has nothing to rotate. 😉', 'warn', 2200); return }
    const horiz = sorted[1] === sorted[0] + 1
    const start = sorted[0]
    const cells = cellsFor(start, size, !horiz)
    if (!cells || cells.some((x) => s.mine[x] != null && s.mine[x] !== id)) {
      flash('No room to rotate that one — drag it somewhere roomier.', 'warn', 2600)
      return
    }
    piece.cells.forEach((x) => { s.mine[x] = null })
    cells.forEach((x) => { s.mine[x] = id })
    piece.cells = cells
    sfx.miss()
    commit()
  }, [commit, flash])

  const randomPlace = useCallback(() => {
    const s = S.current
    if (s.myReady) return
    const r = randomPlacement()
    s.mine = r.board
    s.placed = r.placed
    commit()
  }, [commit])

  /* R = rotate the next piece while you are hiding */
  useEffect(() => {
    const onKey = (e) => {
      if (S.current.phase !== 'place' || S.current.myReady) return
      if (e.key === 'r' || e.key === 'R') { setHoriz((h) => !h); e.preventDefault() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const readyUp = useCallback(() => {
    const s = S.current
    if (s.placed.length !== PIECES.length) { flash('Hide all three first.', 'warn', 2600); return }
    s.myReady = true
    s.notice = ''
    sendData({ k: 'ready' })
    if (s.peerReady) startBattle()
    else { logLine('🫦 Ready — waiting for your partner…'); commit() }
  }, [commit, logLine, sendData, startBattle])

  /* ─────────── shooting ─────────── */
  const shoot = useCallback((cell) => {
    const s = S.current
    if (s.phase !== 'battle' || s.turn !== 'me' || s.pending != null) return
    if (s.theirs[cell] != null) return
    s.pending = cell
    commit()
    if (!sendData({ k: 'shot', c: cell })) {
      s.pending = null
      commit()
      flash('Not connected — reconnecting…', 'warn')
    }
    // a stale shot must not lock the board forever
    setTimeout(() => {
      if (S.current.pending === cell) { S.current.pending = null; commit() }
    }, 9000)
  }, [commit, flash, sendData])

  const restartGame = useCallback(() => {
    const s = S.current
    const keep = { host: s.host, role: s.role, code: s.code, peer: s.peer, conn: s.conn }
    S.current = { ...freshState(), ...keep, phase: 'place' }
    commit()
  }, [commit])

  const requestRematch = useCallback(() => {
    const s = S.current
    s.wantsRematch = true
    sendData({ k: 'rematch' })
    if (s.peerWantsRematch) restartGame()
    else flash('Rematch sent — waiting for your partner.', 'info')
    commit()
  }, [commit, flash, restartGame, sendData])

  const copyLink = useCallback(async () => {
    const link = 'https://www.uptools.in/games/pussy-hunter/#g=' + (S.current.code || '')
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch {
      flash(link, 'info', 8000)
    }
  }, [flash])

  /* ─────────── derived render data ─────────── */
  const s = g
  const myRole = s.role || wantRole
  const myMeta = ROLE[myRole] || ROLE.pussy
  const theirMeta = ROLE[other(myRole)] || ROLE.dick
  const link = 'https://www.uptools.in/games/pussy-hunter/#g=' + s.code
  const nextPiece = PIECES.find((p) => !s.placed.some((pl) => pl.id === p.id))
  const myTurn = s.phase === 'battle' && s.turn === 'me'
  const theirTurn = s.phase === 'battle' && s.turn === 'them'
  const live = s.conn === 'online'

  const Cell = ({ cell, mode }) => {
    const v = mode === 'mine' ? s.myProbed[cell] : s.theirs[cell]
    const own = s.mine[cell]
    const hit = v === 'hit' || v === 'dead'
    const miss = v === 'miss'
    const pending = mode === 'theirs' && s.pending === cell
    const canRotate = mode === 'mine' && s.phase === 'place' && !s.myReady && own != null
    const canPlace = mode === 'mine' && s.phase === 'place' && !s.myReady
    const clickable = mode === 'theirs' ? (myTurn && v == null && s.pending == null) : canPlace
    const fxHere = s.fx && s.fx.cell === cell && s.fx.side === mode
    return (
      <button
        type="button"
        onClick={() => {
          if (mode === 'mine') { if (canRotate) rotatePiece(own); else placeAt(cell) }
          else if (clickable) shoot(cell)
        }}
        disabled={!clickable}
        className={`relative aspect-square rounded-[6px] overflow-hidden flex items-center justify-center transition-transform ${clickable ? 'cursor-pointer hover:brightness-125 active:scale-95' : ''}`}
        style={{
          background: miss ? '#0c1013' : hit ? 'rgba(244,63,94,0.10)' : 'linear-gradient(140deg,#1d1510 0%,#231a13 55%,#181110 100%)',
          border: `${hit ? '1px' : '1px'} solid ${hit ? 'rgba(244,63,94,0.45)' : miss ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.07)'}`,
          boxShadow: hit ? 'inset 0 0 10px rgba(255,255,255,0.12)' : 'inset 0 1px 0 rgba(255,255,255,0.04)',
        }}
        aria-label={(mode === 'mine' ? 'your cell ' : 'target cell ') + cell}
      >
        {miss && <span className="text-[12px] text-slate-600 select-none">✕</span>}
        {hit && <span className="absolute inset-0"><Splat tone={v === 'dead' ? 'cum' : 'wet'} /></span>}
        {pending && <span className="w-2 h-2 rounded-full bg-emerald-300 animate-ping" />}
        {fxHere && <Burst key={s.fx.n} />}
      </button>
    )
  }

  /* one piece drawn across its real cells — rotated when it lies vertically */
  const PieceArt = ({ cells, role, dim }) => {
    const sorted = [...cells].sort((a, b) => a - b)
    const size = sorted.length
    const first = sorted[0]
    const r = Math.floor(first / N)
    const c = first % N
    const horiz = size === 1 ? true : sorted[1] === sorted[0] + 1
    return (
      <div className="pointer-events-none" style={{
        gridColumn: horiz ? `${c + 1} / span ${size}` : `${c + 1}`,
        gridRow: horiz ? `${r + 1}` : `${r + 1} / span ${size}`,
        zIndex: 6,
        filter: dim ? 'grayscale(0.35) brightness(0.8)' : 'drop-shadow(0 2px 6px rgba(0,0,0,0.45))',
      }}>
        {role === 'pussy'
          ? <PussyArt size={size} dim={dim} vertical={!horiz} />
          : <DickArt size={size} dim={dim} vertical={!horiz} />}
      </div>
    )
  }

  const Grid = ({ mode }) => (
    <div key={mode + ':' + (s.shake || 0)} className={mode === 'theirs' && s.shake ? 'ph-shake' : ''}>
      <div className="relative">
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: N * N }, (_, i) => <Cell key={i} cell={i} mode={mode} />)}
        </div>
        <div className="absolute inset-0 grid grid-cols-7 gap-1 pointer-events-none">
          {mode === 'mine'
            ? s.placed.map((p) => <PieceArt key={p.id} cells={p.cells} role={myRole} />)
            : (s.deadPieces || []).map((p, i) => <PieceArt key={'d' + i} cells={p.cells} role={other(myRole)} dim />)}
        </div>
      </div>
    </div>
  )

  const statusText =
    s.phase === 'battle' ? (myTurn ? '🎯 Your turn — pick a cell in their hair' : '⏳ Their turn — hold tight')
    : s.phase === 'place' ? (s.myReady ? (s.peerReady ? 'Starting…' : DRAW_WAIT) : nextPiece ? `Hide your ${SIZE_LABEL[nextPiece.size]} piece` : 'Ready when you are')
    : s.phase === 'wait' ? '🫦 Waiting for your partner to open the link…'
    : s.phase === 'over' ? (s.result === 'win' ? 'You won' : 'You lost')
    : 'Pick a role and start a game'

  return (
    <ToolLayout
      title="Pussy Hunter — 18+ Hide & Seek Game for Two"
      desc="A filthy two-player twist on battleship: hide your pussy or dick in the hair, share the link, and hunt each other cell by cell. 3 sizes, cheeky lines, no signup, nothing stored."
      icon="🐱" iconBg="rgba(244,63,94,0.10)"
      category="fun" slug="games-pussy-hunter"
      faq={[
        { q: 'How do you play Pussy Hunter?', a: 'Two players on two devices. Each one hides three things — sizes 1, 2 and 3 cells — somewhere in a 7×7 hair field, then you take turns tapping cells in your partner\'s field. A hit keeps your turn, a miss passes it. Destroy all three of their pieces to win.' },
        { q: 'How do I invite my partner?', a: 'Press Create game, pick whether you hide a pussy or a dick, then copy the link and send it. Your partner opens the link, confirms 18+ and lands straight in your game — no signup, no account.' },
        { q: 'Is this really 18+?', a: 'Yes. It is cheeky adult-party humour between two consenting adults. Nobody under 18 should open it, and the page asks both players to confirm age before a game starts.' },
        { q: 'Does the server see our boards?', a: 'No. The server only forwards moves between the two browsers. Boards, positions and hit results stay in your browser — nothing is stored, logged or saved.' },
        { q: 'What happens if my internet drops?', a: 'The game tells you immediately and reconnects by itself. The shared link still works: reopen it and you drop back into the same game while your partner is still there.' },
        { q: 'Can I play on a phone?', a: 'Yes. The 7×7 grids are touch sized and the layout is built for narrow screens, so two people can play side by side on two phones.' },
      ]}
      howItWorks={[
        'Create a game, choose whether you hide a pussy 🐱 or a dick 🍌, and copy the invite link.',
        'Hide all three pieces (1, 2 and 3 cells) in your 7×7 hair field — tap to place, press Rotate (or R) to flip them, or roll the dice.',
        'When both players are ready the hunt begins: tap cells in their hair. A hit keeps your turn, a miss hands it over.',
        'Destroy all three of theirs to win — and enjoy the commentary every time something gets found.',
      ]}
      schema={{
        '@context': 'https://schema.org', '@graph': [
          {
            '@type': 'SoftwareApplication',
            name: 'Pussy Hunter — 18+ Hide & Seek Game for Two',
            applicationCategory: 'GameApplication', operatingSystem: 'Web',
            url: 'https://www.uptools.in/games/pussy-hunter/',
            contentRating: '18+',
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
          },
          {
            '@type': 'FAQPage', mainEntity: [
              { '@type': 'Question', name: 'How do you play Pussy Hunter?', acceptedAnswer: { '@type': 'Answer', text: 'Two players hide three pieces of 1, 2 and 3 cells in a 7x7 hair field, then take turns tapping cells to find them. Destroy all three to win.' } },
              { '@type': 'Question', name: 'Is Pussy Hunter 18+?', acceptedAnswer: { '@type': 'Answer', text: 'Yes, it is an 18+ cheeky two-player game for consenting adults.' } },
            ],
          },
        ],
      }}
    >
      <style>{PH_CSS}</style>
      <div className="max-w-3xl mx-auto space-y-4">
        {/* big centred reveal — this is what both players see when a piece is destroyed */}
        {s.announce && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center px-6 pointer-events-none">
            <div
              className="ph-announce w-full max-w-sm rounded-[28px] border-2 px-6 py-7 text-center"
              style={{
                background: s.announce.kind === 'good' ? 'linear-gradient(160deg,#059669,#065f46)'
                  : s.announce.kind === 'win' ? 'linear-gradient(160deg,#10b981,#047857)'
                  : s.announce.kind === 'lose' ? 'linear-gradient(160deg,#6d28d9,#4c1d95)'
                  : 'linear-gradient(160deg,#e11d48,#831843)',
                borderColor: 'rgba(255,255,255,0.35)',
                boxShadow: '0 30px 70px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.25)',
              }}
            >
              <div className="mx-auto mb-2 w-16 h-16 rounded-full flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.22)' }}>
                <span className="w-11 h-7">
                  {s.announce.kind === 'good' || s.announce.kind === 'win'
                    ? (myRole === 'pussy' ? <DickArt size={1} /> : <PussyArt size={1} />)
                    : (myRole === 'pussy' ? <PussyArt size={1} /> : <DickArt size={1} />)}
                </span>
              </div>
              <p className="text-white text-[19px] leading-snug font-black m-0">{s.announce.text}</p>
              <p className="text-white/70 text-[11px] font-bold m-0 mt-2 tracking-wide">
                {s.announce.kind === 'good' ? 'ONE OF THEIRS DESTROYED' : s.announce.kind === 'win' ? 'YOU WON' : s.announce.kind === 'lose' ? 'GAME OVER' : 'ONE OF YOURS DESTROYED'}
              </p>
            </div>
          </div>
        )}

        {/* hero */}
        <div className="rounded-3xl overflow-hidden" style={{ background: '#1a1020' }}>
          <div className="px-5 py-6 sm:px-7">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold text-white" style={{ background: ROLE.pussy.color }}>18+ ONLY</span>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold text-white" style={{ background: 'rgba(0,0,0,0.3)' }}>2 PLAYERS · SHARE A LINK</span>
              {online != null && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold text-white" style={{ background: 'rgba(0,0,0,0.3)' }}>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />{online} playing around
                </span>
              )}
            </div>
            <p className="text-3xl sm:text-4xl font-black text-white m-0 mt-3 leading-tight tracking-tight">Hide it.<br />Let them hunt it.</p>
            <p className="text-[13px] text-white/80 m-0 mt-2 max-w-lg">
              The filthy version of the ship game. You hide a pussy 🐱 or a dick 🍌 in the hair — three sizes — and your partner pokes around until they find it. Everything said when something is found is… descriptive.
            </p>
          </div>
        </div>

        {/* 18+ gate */}
        {!adult && (
          <label className="flex items-start gap-2.5 text-[13px] text-slate-200 cursor-pointer bg-white/[0.04] border border-rose-500/25 rounded-2xl px-4 py-3">
            <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} className="mt-0.5 accent-rose-500 w-4 h-4 shrink-0" />
            <span>I am 18 or older and both players are consenting adults. Be cheeky, not nasty — no photos, no personal details.</span>
          </label>
        )}

        {/* status strip (fixed height, never moves the board) */}
        <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2.5" style={{ minHeight: '3rem' }}>
          <span className="w-2 h-2 rounded-full shrink-0" style={{ background: live ? '#22c55e' : s.conn === 'offline' ? '#ef4444' : '#f59e0b' }} />
          <span className="text-xs text-slate-200 font-semibold truncate flex-1">{statusText}</span>
          {s.code && <span className="text-[11px] font-black text-slate-300 shrink-0">#{s.code}</span>}
        </div>
        {s.notice && <div className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-xl px-4 py-2.5">{s.notice}</div>}

        {/* ── LOBBY ── */}
        {(s.phase === 'lobby' || s.phase === 'wait' || s.phase === 'place' || s.phase === 'battle' || s.phase === 'over') && s.code && s.phase !== 'lobby' && (
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 space-y-2">
            <p className="text-[11px] font-extrabold text-slate-400 tracking-wide m-0">INVITE LINK</p>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-300 truncate flex-1 min-w-0">{link}</span>
              <button onClick={copyLink} className="text-[11px] font-black px-3 py-1.5 rounded-full text-white shrink-0 cursor-pointer" style={{ background: copied ? '#16a34a' : '#00a884' }}>{copied ? 'Copied ✓' : 'Copy'}</button>
            </div>
          </div>
        )}

        {s.phase === 'lobby' && (
          <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 sm:p-6 space-y-5">
            <div>
              <p className="text-[11px] font-extrabold text-slate-400 tracking-wide m-0 mb-2">I AM HIDING A…</p>
              <div className="grid grid-cols-2 gap-2">
                {['pussy', 'dick'].map((r) => (
                  <button key={r} onClick={() => setWantRole(r)}
                    className={`py-3 rounded-2xl border-2 text-sm font-black transition-all cursor-pointer flex flex-col items-center justify-center gap-1.5 ${wantRole === r ? 'text-white border-transparent' : 'text-slate-300 border-white/10 bg-white/[0.03] hover:border-white/25'}`}
                    style={wantRole === r ? { background: ROLE[r].color } : undefined}>
                    <span className="w-16 h-10 block">
                      {r === 'pussy' ? <PussyArt size={2} /> : <DickArt size={2} />}
                    </span>
                    <span>{ROLE[r].name}</span>
                    <span className={`text-[10px] font-bold ${wantRole === r ? 'text-white/80' : 'text-slate-500'}`}>{r === 'pussy' ? 'they hunt it 🍌 → 🐱' : 'they hunt it 🐱 → 🍌'}</span>
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-500 m-0 mt-2">Your partner automatically hides the other one and hunts yours.</p>
            </div>

            <button onClick={createGame} disabled={!adult}
              className="w-full py-4 rounded-2xl text-base font-black text-white transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:brightness-110 active:scale-[0.99]"
              style={{ background: ROLE[wantRole].color }}>
              Create game + copy link
            </button>

            <div className="border-t border-white/10 pt-4 space-y-2">
              <p className="text-[11px] font-extrabold text-slate-400 tracking-wide m-0">OR JOIN YOUR PARTNER</p>
              <div className="flex gap-2">
                <input value={joinCode} onChange={(e) => setJoinCode(e.target.value)} placeholder="Game code (5 letters)"
                  className="flex-1 min-w-0 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-slate-500"
                  style={{ background: '#111b21', border: '1px solid rgba(255,255,255,0.08)' }} />
                <button onClick={() => joinGame()} disabled={!adult}
                  className="px-5 rounded-xl text-sm font-black text-white shrink-0 disabled:opacity-40 cursor-pointer" style={{ background: '#00a884' }}>Join</button>
              </div>
            </div>
          </div>
        )}

        {/* ── WAITING ── */}
        {s.phase === 'wait' && (
          <div className="relative text-center py-10 px-6 rounded-2xl border border-rose-500/25 bg-[#1a1020] overflow-hidden">
            <div className="relative w-20 h-20 mx-auto flex items-center justify-center">
              <div className="absolute inset-0 rounded-full bg-rose-500/15 animate-ping" />
              <div className="relative w-14 h-14 rounded-full flex items-center justify-center text-2xl" style={{ background: ROLE[s.role || wantRole].color }}>{ROLE[s.role || wantRole].emoji}</div>
            </div>
            <p className="text-[15px] text-white mt-4 font-bold m-0">
              {s.conn === 'offline' ? 'Connection lost' : 'Waiting for your partner…'}
            </p>
            <p className="text-xs text-slate-400 mt-1 m-0" style={{ minHeight: '2.4rem' }}>
              {s.conn === 'offline' ? 'Check your internet — the game reconnects by itself.' : 'Send them the link above. The moment they open it, both boards appear here.'}
            </p>
            <div className="flex gap-2 justify-center mt-4 flex-wrap">
              {s.conn === 'offline' && <button onClick={() => { attemptsRef.current = 0; openSocketRef.current() }} className="text-xs font-bold px-5 py-2.5 rounded-full text-white cursor-pointer" style={{ background: ROLE.pussy.color }}>Reconnect</button>}
              <button onClick={copyLink} className="text-xs font-bold px-5 py-2.5 rounded-full text-white cursor-pointer" style={{ background: '#00a884' }}>{copied ? 'Link copied ✓' : 'Copy invite link'}</button>
              <button onClick={leaveGame} className="text-xs px-5 py-2.5 rounded-full bg-white/[0.06] border border-white/10 text-slate-300 cursor-pointer">Cancel</button>
            </div>
          </div>
        )}

        {/* ── PLACE + BATTLE + OVER share the board area ── */}
        {(s.phase === 'place' || s.phase === 'battle' || s.phase === 'over') && (
          <div className="relative rounded-3xl border border-white/10 p-4 sm:p-5 space-y-4" style={{ background: '#0d1319' }}>
            {/* cheeky line toast — absolutely positioned so boards never move */}
            {s.flash && (
              <div className="absolute left-3 right-3 -top-3 z-30 rounded-xl px-3.5 py-2 text-[12px] font-bold shadow-2xl"
                style={{
                  background: s.flash.kind === 'bad' ? 'rgba(190,18,60,0.96)' : s.flash.kind === 'good' ? 'rgba(5,150,105,0.96)' : s.flash.kind === 'warn' ? 'rgba(180,83,9,0.96)' : 'rgba(30,41,59,0.96)',
                  color: '#fff',
                }}>
                {s.flash.text}
              </div>
            )}

            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-black px-2.5 py-1 rounded-full text-white" style={{ background: myMeta.color }}>{myMeta.emoji} YOU: {myMeta.name.toUpperCase()}</span>
              <span className="text-[11px] font-black px-2.5 py-1 rounded-full text-white" style={{ background: theirMeta.color }}>{theirMeta.emoji} THEM: {theirMeta.name.toUpperCase()}</span>
              <span className="ml-auto text-[11px] font-bold text-slate-400">{s.phase === 'battle' ? `downed ${s.theirDown}/3` : s.phase === 'over' ? '' : `${s.placed.length}/3 hidden`}</span>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <p className="text-[11px] font-extrabold tracking-wide m-0 mb-1.5" style={{ color: myMeta.color }}>YOUR HAIR (THEY HUNT HERE)</p>
                <Grid mode="mine" />
              </div>
              <div>
                <p className="text-[11px] font-extrabold tracking-wide m-0 mb-1.5" style={{ color: theirMeta.color }}>THEIR HAIR (YOU HUNT HERE)</p>
                {s.phase === 'place' ? (
                  <div className="aspect-square rounded-xl border border-dashed border-white/10 flex items-center justify-center text-center px-6">
                    <span className="text-xs text-slate-500">Their field opens when both of you are ready.</span>
                  </div>
                ) : (
                  <Grid mode="theirs" />
                )}
              </div>
            </div>

            {/* placement controls */}
            {s.phase === 'place' && !s.myReady && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-bold text-slate-400">Your three:</span>
                  {PIECES.map((p) => {
                    const done = s.placed.some((pl) => pl.id === p.id)
                    const active = nextPiece?.id === p.id
                    return (
                      <span key={p.id}
                        className={`flex items-center gap-1.5 text-[11px] font-black pl-1 pr-2.5 py-1 rounded-full border ${done ? 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10' : active ? 'text-white border-transparent' : 'text-slate-400 border-white/10'}`}
                        style={active ? { background: myMeta.color } : undefined}>
                        <span className="w-6 h-4 shrink-0" style={{ filter: done ? 'none' : 'none' }}>
                          {myRole === 'pussy' ? <PussyArt size={1} /> : <DickArt size={1} />}
                        </span>
                        {done ? '✓ ' : ''}{p.label} · {SIZE_LABEL[p.size]}
                      </span>
                    )
                  })}
                </div>

                {/* rotation — big, obvious and also available by tapping a placed piece or pressing R */}
                <div className="flex items-center gap-2 flex-wrap">
                  <button onClick={() => setHoriz((h) => !h)}
                    className="flex items-center gap-2 text-sm font-black px-4 py-2.5 rounded-xl text-white cursor-pointer transition-transform active:scale-95"
                    style={{ background: myMeta.color }}>
                    <span className="text-base leading-none">⟳</span>
                    Rotate
                    <span className="text-[11px] font-bold opacity-90">{horiz ? 'lying down ↔' : 'standing up ↕'}</span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-black/25">R</span>
                  </button>
                  <button onClick={undoPlace} disabled={!s.placed.length} className="text-xs font-bold px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-slate-200 disabled:opacity-40 cursor-pointer">Undo</button>
                  <button onClick={randomPlace} className="text-xs font-bold px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-slate-200 cursor-pointer">🎲 Random</button>
                  <button onClick={readyUp} disabled={s.placed.length !== PIECES.length} className="text-xs font-black px-4 py-2.5 rounded-xl text-white ml-auto disabled:opacity-40 cursor-pointer" style={{ background: '#00a884' }}>I&apos;m ready</button>
                </div>
                <p className="text-[11px] text-slate-500 m-0">
                  Tap an empty cell to hide the next one · tap a hidden one to flip it · {horiz ? 'lying down' : 'standing up'} right now
                </p>
              </div>
            )}

            {s.phase === 'place' && s.myReady && (
              <div className="text-center text-xs text-slate-400 py-1">{s.peerReady ? 'Starting…' : DRAW_WAIT}</div>
            )}

            {/* battle footer */}
            {s.phase === 'battle' && (
              <div className="flex items-center gap-2">
                <span className={`text-[11px] font-black px-3 py-1.5 rounded-full ${myTurn ? 'text-white' : 'text-slate-300 bg-white/[0.06]'}`} style={myTurn ? { background: '#00a884' } : undefined}>
                  {myTurn ? '🎯 Your turn' : '⏳ Their turn'}
                </span>
                {theirTurn && <span className="text-[11px] text-slate-500">a hit keeps the turn — misses pass it</span>}
                <button onClick={leaveGame} className="ml-auto text-[11px] px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/10 text-slate-400 hover:text-white cursor-pointer">Leave</button>
              </div>
            )}

            {/* game over */}
            {s.phase === 'over' && (
              <div className="rounded-2xl border px-4 py-4 text-center" style={{ borderColor: s.result === 'win' ? 'rgba(16,185,129,0.35)' : 'rgba(244,63,94,0.35)', background: s.result === 'win' ? 'rgba(16,185,129,0.08)' : 'rgba(244,63,94,0.08)' }}>
                <p className="text-base font-black text-white m-0">{s.result === 'win' ? WIN_LINE : LOSE_LINE}</p>
                <div className="flex gap-2 justify-center mt-3 flex-wrap">
                  <button onClick={requestRematch} className="text-xs font-black px-5 py-2.5 rounded-full text-white cursor-pointer" style={{ background: '#00a884' }}>Rematch</button>
                  <button onClick={leaveGame} className="text-xs px-5 py-2.5 rounded-full bg-white/[0.06] border border-white/10 text-slate-300 cursor-pointer">New game</button>
                </div>
              </div>
            )}

            {/* event log — fixed height so the boards never jump */}
            <div className="rounded-xl bg-black/30 border border-white/[0.06] px-3 py-2 overflow-hidden" style={{ minHeight: '3.2rem' }}>
              <p className="text-[11px] text-slate-500 m-0 leading-relaxed">
                {s.log.length ? s.log.slice(-2).join('  ·  ') : 'Nothing found yet. Comb the hair.'}
              </p>
            </div>
          </div>
        )}

        {/* tiny rules */}
        <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-5">
          <h2 className="font-bold text-white text-[15px] m-0 mb-2">How to win (and what it sounds like)</h2>
          <p className="text-xs text-slate-300 leading-relaxed m-0">
            Both players hide three pieces — 1, 2 and 3 cells long — in their own 7×7 hair. Then you hunt: tap a cell in their hair. A hit keeps your turn, a miss hands it over, and a completely found piece is destroyed. Find all three of theirs and the win line is yours.
          </p>
          <p className="text-xs text-slate-300 leading-relaxed m-0 mt-2">
            Every time something is uncovered the screen tells you exactly what happened — 12 different lines per side, so it stays funny instead of repetitive. The server only relays your taps; no board, message or result is ever saved.
          </p>
        </div>

        <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-5">
          <p className="font-bold text-white text-[13px] m-0 mb-2">18+ house rules</p>
          <div className="grid sm:grid-cols-2 gap-2 text-xs text-slate-300 leading-relaxed">
            <div className="flex gap-2"><span className="text-rose-400 font-bold">01</span><span>Adults only, both players. Never involve anyone under 18.</span></div>
            <div className="flex gap-2"><span className="text-rose-400 font-bold">02</span><span>Cheeky words, no photos. Never share nudes or personal details.</span></div>
            <div className="flex gap-2"><span className="text-rose-400 font-bold">03</span><span>Boards stay in the browsers — the server only forwards taps.</span></div>
            <div className="flex gap-2"><span className="text-rose-400 font-bold">04</span><span>Someone being nasty? Close the tab, the link dies with the game.</span></div>
          </div>
        </div>
      </div>
    </ToolLayout>
  )
}
