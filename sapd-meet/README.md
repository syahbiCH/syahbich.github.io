# SAPD Meet - Screen Sharing App

Aplikasi screen sharing sederhana mirip Google Meet, dibangun dengan WebRTC + Firebase Realtime Database untuk signaling. Dirancang untuk di-deploy di **GitHub Pages** (static hosting gratis).

## ✨ Fitur

- 🚫 **Tanpa login/register** - cukup masukkan nama
- 🌐 **Ruang global** - semua user otomatis di channel yang sama
- 🖥️ **Screen Share** - berbagi layar penuh/aplikasi/tab
- 👁️ **Klik untuk perbesar** - klik tile screen share untuk fullscreen
- 👥 **Daftar peserta** - lihat siapa yang online & siapa yang sharing
- 📱 **Responsive** - works di desktop & mobile
- 🆓 **Gratis** - hosting di GitHub Pages + Firebase Spark plan

## 🚀 Quick Start (Deploy ke GitHub Pages)

### 1. Fork/Clone Repository ini
```bash
git clone https://github.com/USERNAME/sapd-meet.git
cd sapd-meet
```

### 2. Setup Firebase (Signaling Server)

1. Buka [Firebase Console](https://console.firebase.google.com/)
2. Klik **"Add project"** → beri nama (contoh: `sapd-meet`)
3. **Disable Google Analytics** (optional, biar lebih cepat)
4. Tunggu project siap → klik **Continue**

#### Enable Realtime Database:
1. Di sidebar kiri: **Build** → **Realtime Database**
2. Klik **Create Database**
3. Pilih lokasi (asia-southeast1 untuk Indonesia)
4. **Start in test mode** (penting! untuk development)
   ```json
   {
     "rules": {
       ".read": true,
       ".write": true
     }
   }
   ```
5. Klik **Enable**

#### Get Config:
1. Project Settings (⚙️ icon) → **General** tab
2. Scroll ke **Your apps** → klik icon Web (`</>`)
3. App nickname: `sapd-meet-web` → **Register app**
4. Copy **firebaseConfig** object

### 3. Update Konfigurasi

Edit `js/firebase-config.js`:
```javascript
export const firebaseConfig = {
  apiKey: "YOUR_ACTUAL_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  databaseURL: "https://YOUR_PROJECT_ID-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};
```

> **Penting**: `databaseURL` harus pakai region yang dipilih (contoh: `asia-southeast1.firebasedatabase.app`)

### 4. Deploy ke GitHub Pages

1. Push ke GitHub:
   ```bash
   git add .
   git commit -m "Initial commit"
   git push origin main
   ```

2. Di GitHub repo: **Settings** → **Pages**
   - Source: **Deploy from a branch**
   - Branch: `main` / `root`
   - Save

3. Tunggu 1-2 menit → buka `https://USERNAME.github.io/sapd-meet/`

## 🔧 Development Local

Butuh HTTPS untuk `getDisplayMedia` (screen share). Gunakan:

```bash
# Option 1: VS Code Live Server (auto HTTPS via mkcert)
# Option 2: npx serve dengan HTTPS
npx serve -s . -l 3000 --ssl-cert localhost.pem --ssl-key localhost-key.pem

# Generate cert (macOS/Linux):
mkcert -install
mkcert localhost 127.0.0.1 ::1

# Windows:
# Install mkcert via Chocolatey: choco install mkcert
# Lalu jalankan command di atas
```

## 📁 Struktur Project

```
sapd-meet/
├── index.html          # Landing page (input username)
├── meet.html           # Meeting page utama
├── css/
│   └── style.css       # Semua styling
├── js/
│   ├── firebase-config.js   # Config Firebase (EDIT INI!)
│   ├── signaling.js         # Firebase signaling logic
│   ├── webrtc.js            # WebRTC screen share logic
│   └── meet.js              # Main controller
└── README.md
```

## 🏗️ Arsitektur

```
┌─────────────┐     WebRTC (P2P)      ┌─────────────┐
│  User A     │ ◄──────────────────►  │  User B     │
│  (Sharer)   │   Video Stream Only   │  (Viewer)   │
└──────┬──────┘                       └──────┬──────┘
       │                                     │
       │ Signaling (Firebase Realtime DB)    │
       ▼                                     ▼
┌─────────────────────────────────────────────────┐
│           Firebase Realtime Database            │
│  /rooms/global/                                 │
│  ├── participants/  (presence)                  │
│  ├── signals/       (offer/answer/ice)          │
│  └── screenShare/   (active sharer state)       │
└─────────────────────────────────────────────────┘
```

- **Signaling**: Firebase Realtime Database (offer/answer/ICE candidates)
- **Media**: WebRTC P2P (mesh - setiap viewer konek ke sharer)
- **STUN**: Google STUN servers (gratis)
- **No TURN**: Hanya STUN, mungkin gagal di symmetric NAT/corporate firewall

## ⚠️ Known Limitations

| Limitation | Solusi (Future) |
|------------|-----------------|
| Hanya STUN (no TURN) | Deploy coturn di VPS / pakai Twilio TURN / Cloudflare TURN |
| Mesh topology (N-1 koneksi per viewer) | SFU (MediaSoup/Janus) untuk skala >10 user |
| No authentication | Tambah Firebase Auth anonymous |
| No chat | Tambah Firebase Realtime DB chat node |
| No recording | Integrasi MediaRecorder + Firebase Storage |

## 🔒 Security Rules (Production)

Ganti rules Realtime Database dari test mode ke:

```json
{
  "rules": {
    "rooms": {
      "$roomId": {
        "participants": {
          "$uid": {
            ".read": true,
            ".write": "$uid === auth.uid || !data.exists()",
            ".validate": "newData.hasChildren(['name', 'joinedAt'])"
          }
        },
        "signals": {
          "$signalId": {
            ".read": "data.child('to').val() === auth.uid || data.child('to').val() === 'all'",
            ".write": "auth !== null && newData.child('from').val() === auth.uid",
            ".validate": "newData.hasChildren(['from', 'to', 'type', 'payload'])"
          }
        },
        "screenShare": {
          ".read": true,
          ".write": "auth !== null"
        }
      }
    }
  }
}
```

> Butuh Firebase Auth (Anonymous) untuk `auth.uid`. Update `signaling.js` untuk signInAnonymously().

## 🐛 Troubleshooting

### "Gagal memulai screen share: NotAllowedError"
- Browser memblokir screen share → izinkan di address bar
- Butuh **HTTPS** (localhost dengan cert valid, atau GitHub Pages)

### "Gagal terhubung ke server signaling"
- Cek `firebase-config.js` sudah diisi benar
- Cek Realtime Database sudah **enabled** & **test mode**
- Cek console browser untuk error detail

### User lain tidak bisa lihat screen share
- Buka DevTools → Console → cek error ICE/connection
- Coba refresh halaman kedua user
- Jaringan symmetric NAT butuh TURN server

### "Firebase: Error (auth/network-request-failed)"
- Cek koneksi internet
- Cek `databaseURL` region benar (asia-southeast1 vs us-central1)

## 📝 License

MIT License - feel free to use & modify.

## 🙏 Credits

- WebRTC API
- Firebase Realtime Database
- Google STUN servers
- Inspired by Google Meet UI