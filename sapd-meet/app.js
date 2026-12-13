import { joinRoom } from './trystero.js'

// ===== PENGATURAN =====
// Semua pengunjung dengan APP_ID + ROOM_ID yang sama masuk ke ruang yang sama.
const APP_ID = 'global-meet-1d0b8f83aa6d'
const ROOM_ID = 'ruang-utama'
const CONFIG = {
  appId: APP_ID,
  identity: 'none',
  // Kalau ada teman yang tidak bisa tersambung (jaringan kantor/seluler tertentu),
  // isi server TURN di sini, contoh:
  // turnConfig: [{ urls: 'turn:alamat-server:3478', username: 'x', credential: 'y' }],
}

const $ = id => document.getElementById(id)
const peers = new Map() // peerId -> { name, sharing, streams }
let room, state, myName = '', myStream = null, focused = null

const cleanName = v => String(v ?? '').trim().slice(0, 30)
const myState = () => ({ name: myName, sharing: myStream?.id ?? null })

try { $('username').value = localStorage.getItem('gm-name') || '' } catch {}

$('join-form').addEventListener('submit', event => {
  event.preventDefault()
  myName = cleanName($('username').value)
  if (!myName) return
  try { localStorage.setItem('gm-name', myName) } catch {}
  join()
})

function join() {
  if (!window.isSecureContext) return alert('Buka lewat HTTPS (GitHub Pages) atau localhost, bukan dengan klik dua kali file.')
  $('lobby').hidden = true
  $('meet').hidden = false
  room = joinRoom(CONFIG, ROOM_ID)
  state = room.makeAction('state') // nama + status berbagi layar

  state.onMessage((data, { peerId }) => {
    const peer = getPeer(peerId)
    const isNew = !peer.name
    peer.name = cleanName(data?.name) || 'Tamu'
    peer.sharing = typeof data?.sharing === 'string' ? data.sharing : null
    for (const id of peer.streams.keys()) if (id !== peer.sharing) peer.streams.delete(id)
    if (isNew) toast(`${peer.name} bergabung`)
    render()
  })

  room.onPeerJoin(({ peerId }) => {
    getPeer(peerId)
    state.send(myState(), { target: peerId })
    if (myStream) room.addStream(myStream, { target: peerId, metadata: { id: myStream.id } })
    render()
  })

  room.onPeerLeave(({ peerId }) => {
    const name = peers.get(peerId)?.name
    peers.delete(peerId)
    if (name) toast(`${name} keluar`)
    render()
  })

  room.onPeerStream((stream, { peerId, metadata }) => {
    getPeer(peerId).streams.set(metadata?.id ?? stream.id, stream)
    render()
  })

  room.onError(() => toast('Gagal tersambung ke salah satu peserta atau server penghubung. Coba muat ulang atau ganti jaringan.'))

  render()
}

function getPeer(id) {
  if (!peers.has(id)) peers.set(id, { name: '', sharing: null, streams: new Map() })
  return peers.get(id)
}

async function startShare() {
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30 } }, audio: true })
    myStream = stream
    stream.getVideoTracks()[0].addEventListener('ended', () => stopShare(stream))
    state.send(myState())
    room.addStream(stream, { metadata: { id: stream.id } })
    render()
  } catch (error) {
    if (error.name !== 'NotAllowedError') toast('Layar tidak bisa dibagikan di browser ini.')
  }
}

function stopShare(stream = myStream) {
  if (!stream || stream !== myStream) return
  room.removeStream(stream)
  stream.getTracks().forEach(track => track.stop())
  myStream = null
  state.send(myState())
  render()
}

function render() {
  if (!room) return
  const all = [
    { id: 'self', name: myName, self: true, stream: myStream },
    ...[...peers].filter(([, p]) => p.name).map(([id, p]) =>
      ({ id, name: p.name, sharing: !!p.sharing, stream: p.streams.get(p.sharing) ?? null })),
  ]
  const grid = $('grid')
  const ids = new Set(all.map(p => p.id))
  for (const tile of [...grid.children]) if (!ids.has(tile.dataset.id)) tile.remove()

  if (!all.some(p => p.id === focused && p.stream)) focused = null
  for (const person of all) updateTile(person)

  grid.classList.toggle('focused', !!focused && all.length > 1)
  const cols = Math.ceil(Math.sqrt(all.length))
  grid.style.setProperty('--cols', innerWidth < 700 && all.length < 5 ? 1 : cols)

  $('count').textContent = all.length
  $('people').replaceChildren(...all.map(p => {
    const li = document.createElement('li')
    li.textContent = p.self ? `${p.name} (Kamu)` : p.name
    if (p.self ? myStream : p.sharing) li.append(Object.assign(document.createElement('small'), { textContent: 'Sedang berbagi layar' }))
    return li
  }))

  $('share').classList.toggle('active', !!myStream)
  $('share').querySelector('span').textContent = myStream ? 'Berhenti berbagi' : 'Bagikan layar'
}

function updateTile({ id, name, self, stream }) {
  let tile = [...$('grid').children].find(t => t.dataset.id === id)
  if (!tile) {
    tile = document.createElement('div')
    tile.className = 'tile'
    tile.dataset.id = id
    tile.innerHTML = '<div class="avatar"></div><div class="name"></div>'
    $('grid').append(tile)
  }
  // textContent: nama dari orang lain tidak pernah dibaca sebagai HTML
  const avatar = tile.querySelector('.avatar')
  avatar.textContent = Array.from(name)[0]
  avatar.style.background = `hsl(${[...name].reduce((n, c) => n + c.codePointAt(0) * 47, 0) % 360} 45% 45%)`
  tile.querySelector('.name').textContent = self ? `${name} (Kamu)` : name
  tile.classList.toggle('focus', focused === id)

  let video = tile.querySelector('video')
  if (!stream) {
    video?.remove()
    tile.querySelector('.tile-actions')?.remove()
    return
  }
  if (!video) {
    video = document.createElement('video')
    video.autoplay = true
    video.playsInline = true
    video.onclick = () => { focused = focused === id ? null : id; render() }
    tile.prepend(video)
    const actions = document.createElement('div')
    actions.className = 'tile-actions'
    const full = Object.assign(document.createElement('button'), { textContent: 'Layar penuh' })
    full.onclick = () => video.requestFullscreen?.() ?? video.webkitEnterFullscreen?.()
    actions.append(full)
    tile.append(actions)
  }
  if (video.srcObject !== stream) {
    video.srcObject = stream
    video.muted = !!self // cegah gema dari layar sendiri
    video.play().catch(() => {
      // Browser memblokir suara otomatis: putar tanpa suara dan beri tombol
      video.muted = true
      video.play().catch(() => {})
      const unmute = Object.assign(document.createElement('button'), { textContent: 'Aktifkan suara' })
      unmute.onclick = () => { video.muted = false; video.play(); unmute.remove() }
      tile.querySelector('.tile-actions')?.prepend(unmute)
    })
  }
}

let toastTimer
function toast(message) {
  $('toast').textContent = message
  $('toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { $('toast').hidden = true }, 4000)
}

if (!navigator.mediaDevices?.getDisplayMedia) {
  $('share').disabled = true
  $('share').title = 'Perangkat ini tidak mendukung berbagi layar (biasanya HP/tablet). Kamu tetap bisa menonton.'
}
$('share').onclick = () => (myStream ? stopShare() : startShare())
$('leave').onclick = () => { room?.leave(); myStream?.getTracks().forEach(t => t.stop()); location.reload() }
$('toggle-panel').onclick = () => {
  $('panel').hidden = !$('panel').hidden
  $('toggle-panel').setAttribute('aria-expanded', !$('panel').hidden)
}
addEventListener('resize', render)
const tick = () => { $('clock').textContent = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) }
tick(); setInterval(tick, 10000)
