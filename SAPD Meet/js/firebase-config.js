/**
 * Firebase Configuration
 *
 * PETUNJUK SETUP:
 * 1. Buka https://console.firebase.google.com/
 * 2. Buat project baru (atau gunakan existing)
 * 3. Enable "Realtime Database" (bukan Firestore!)
 *    - Di Realtime Database, set rules ke test mode untuk development:
 *      {
 *        "rules": {
 *          ".read": true,
 *          ".write": true
 *        }
 *      }
 *    - UNTUK PRODUCTION: ganti rules agar hanya user terautentikasi bisa akses
 * 4. Di Project Settings > General > Your apps > Web app (</> icon)
 * 5. Copy config object dan paste di bawah ini
 */

// GANTI DENGAN KONFIGURASI FIREBASE ANDA
// Import the functions you need from the SDKs you need
const firebaseConfig = {
  apiKey: "AIzaSyCTL6yluI8Z-3nfgDXzo9lM_VERQ59tKag",
  authDomain: "sapd-meet.firebaseapp.com",
  databaseURL: "https://sapd-meet-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "sapd-meet",
  storageBucket: "sapd-meet.firebasestorage.app",
  messagingSenderId: "625768564954",
  appId: "1:625768564954:web:424f06a12be1386201fde3"
};

/**
 * Struktur Database (Realtime Database):
 *
 * /rooms/global/
 *   ├── participants/
 *   │    ├── {peerId}/
 *   │    │    ├── name: "Nama User"
 *   │    │    ├── joinedAt: timestamp
 *   │    │    ├── isSharing: boolean
 *   │    │    └── updatedAt: timestamp
 *   │
 *   ├── signals/
 *   │    ├── {signalId}/
 *   │    │    ├── from: peerId
 *   │    │    ├── to: peerId (atau "all" untuk broadcast)
 *   │    │    ├── type: "offer" | "answer" | "ice-candidate"
 *   │    │    ├── payload: { ... }
 *   │    │    └── timestamp: number
 *   │
 *   └── screenShare/
 *        ├── activeSharer: peerId (null jika tidak ada)
 *        └── startedAt: timestamp
 *
 * Catatan: Peer ID di-generate client-side (UUID v4), bukan Firebase Auth UID.
 * Ini memungkinkan join tanpa login.
 */

// Konstanta room global
export const ROOM_ID = 'global';
export const MAX_SIGNALS_PER_PEER = 50; // Cleanup old signals