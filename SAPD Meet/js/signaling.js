/**
 * Firebase Signaling Module
 * Menangani signaling WebRTC melalui Firebase Realtime Database
 */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getDatabase,
  ref,
  set,
  push,
  onValue,
  off,
  remove,
  update,
  query,
  limitToLast,
  orderByChild,
  equalTo,
  serverTimestamp,
  onDisconnect
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';

import { firebaseConfig, ROOM_ID } from './firebase-config.js';

class SignalingClient {
  constructor() {
    this.app = null;
    this.db = null;
    this.myPeerId = this.generatePeerId();
    this.myName = '';
    this.listeners = new Map(); // event -> Set<callback>
    this.signalUnsubscribes = new Map(); // signalKey -> unsubscribe fn
    this.participantsUnsubscribe = null;
    this.screenShareUnsubscribe = null;
    this.connected = false;
    this.cleanupInterval = null;
  }

  generatePeerId() {
    // UUID v4 sederhana
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  /**
   * Inisialisasi Firebase & koneksi ke room global
   */
  async init(name) {
    this.myName = name;

    try {
      this.app = initializeApp(firebaseConfig);
      this.db = getDatabase(this.app);

      // Setup presence & participant list
      await this.joinRoom();

      // Listen for incoming signals
      this.listenForSignals();

      // Listen for screen share state
      this.listenForScreenShare();

      // Listen for participants
      this.listenForParticipants();

      // Periodic cleanup old signals
      this.startCleanupInterval();

      this.connected = true;
      this.emit('connected', { peerId: this.myPeerId });

      return { peerId: this.myPeerId, name: this.myName };
    } catch (error) {
      console.error('Signaling init error:', error);
      this.connected = false;
      this.emit('error', { message: 'Gagal terhubung ke server signaling', error });
      throw error;
    }
  }

  /**
   * Bergabung ke room global - daftarkan diri sebagai participant
   */
  async joinRoom() {
    const participantRef = ref(this.db, `rooms/${ROOM_ID}/participants/${this.myPeerId}`);

    await set(participantRef, {
      name: this.myName,
      joinedAt: serverTimestamp(),
      isSharing: false,
      updatedAt: serverTimestamp()
    });

    // Auto-remove saat disconnect (tab ditutup, koneksi putus)
    onDisconnect(participantRef).remove();

    // Update heartbeat setiap 30 detik
    setInterval(() => {
      if (this.connected) {
        update(participantRef, { updatedAt: serverTimestamp() });
      }
    }, 30000);
  }

  /**
   * Listen untuk sinyal WebRTC yang dikirim ke peer ini
   */
  listenForSignals() {
    const signalsRef = ref(this.db, `rooms/${ROOM_ID}/signals`);

    // Query sinyal untuk peer ini (termasuk broadcast "all")
    // Kita pakai onValue di root signals, filter di client
    // (Firebase Realtime DB tidak support query OR)
    this.signalsUnsubscribe = onValue(signalsRef, (snapshot) => {
      const signals = snapshot.val();
      if (!signals) return;

      Object.entries(signals).forEach(([signalKey, signal]) => {
        // Hanya proses sinyal yang untuk kita atau broadcast
        if (signal.to === this.myPeerId || signal.to === 'all') {
          // Hindari memproses sinyal sendiri
          if (signal.from !== this.myPeerId) {
            this.handleIncomingSignal(signalKey, signal);
          }
        }
      });
    }, (error) => {
      console.error('Signals listener error:', error);
      this.emit('error', { message: 'Error listening for signals', error });
    });
  }

  /**
   * Handle sinyal masuk - hapus dari DB setelah diproses
   */
  async handleIncomingSignal(signalKey, signal) {
    try {
      // Hapus sinyal setelah dibaca (once-only delivery)
      await remove(ref(this.db, `rooms/${ROOM_ID}/signals/${signalKey}`));

      // Emit ke WebRTC handler
      this.emit('signal', {
        from: signal.from,
        type: signal.type,
        payload: signal.payload
      });
    } catch (error) {
      console.error('Error handling signal:', error);
    }
  }

  /**
   * Kirim sinyal WebRTC ke peer target (atau broadcast ke semua)
   */
  async sendSignal(targetPeerId, type, payload) {
    if (!this.connected) return false;

    try {
      const signalsRef = ref(this.db, `rooms/${ROOM_ID}/signals`);
      const newSignalRef = push(signalsRef);

      await set(newSignalRef, {
        from: this.myPeerId,
        to: targetPeerId,
        type,
        payload,
        timestamp: serverTimestamp()
      });

      return true;
    } catch (error) {
      console.error('Send signal error:', error);
      this.emit('error', { message: 'Gagal mengirim sinyal', error });
      return false;
    }
  }

  /**
   * Broadcast sinyal ke semua peer di room
   */
  async broadcastSignal(type, payload) {
    return this.sendSignal('all', type, payload);
  }

  /**
   * Listen untuk daftar peserta
   */
  listenForParticipants() {
    const participantsRef = ref(this.db, `rooms/${ROOM_ID}/participants`);

    this.participantsUnsubscribe = onValue(participantsRef, (snapshot) => {
      const participants = snapshot.val() || {};
      const list = Object.entries(participants).map(([peerId, data]) => ({
        peerId,
        name: data.name || 'Unknown',
        isSharing: data.isSharing || false,
        joinedAt: data.joinedAt,
        isMe: peerId === this.myPeerId
      }));

      // Sort: me first, then sharing, then by join time
      list.sort((a, b) => {
        if (a.isMe) return -1;
        if (b.isMe) return 1;
        if (a.isSharing !== b.isSharing) return b.isSharing - a.isSharing;
        return (a.joinedAt || 0) - (b.joinedAt || 0);
      });

      this.emit('participants-update', { participants: list });
    }, (error) => {
      console.error('Participants listener error:', error);
    });
  }

  /**
   * Listen untuk state screen share (siapa yang sedang share)
   */
  listenForScreenShare() {
    const screenShareRef = ref(this.db, `rooms/${ROOM_ID}/screenShare`);

    this.screenShareUnsubscribe = onValue(screenShareRef, (snapshot) => {
      const data = snapshot.val();
      this.emit('screen-share-state', {
        activeSharer: data?.activeSharer || null,
        startedAt: data?.startedAt || null
      });
    }, (error) => {
      console.error('Screen share listener error:', error);
    });
  }

  /**
   * Set siapa yang sedang share screen
   */
  async setScreenSharer(peerId) {
    if (!this.connected) return false;

    try {
      const screenShareRef = ref(this.db, `rooms/${ROOM_ID}/screenShare`);

      if (peerId) {
        await set(screenShareRef, {
          activeSharer: peerId,
          startedAt: serverTimestamp()
        });

        // Update participant isSharing flag
        const participantRef = ref(this.db, `rooms/${ROOM_ID}/participants/${peerId}`);
        await update(participantRef, { isSharing: true, updatedAt: serverTimestamp() });
      } else {
        // Clear screen share - tapi jangan hapus participant flags di sini
        // biarkan participant yang stop share yang update flag-nya sendiri
        await remove(screenShareRef);
      }

      return true;
    } catch (error) {
      console.error('Set screen sharer error:', error);
      return false;
    }
  }

  /**
   * Update status sharing sendiri
   */
  async setMySharingStatus(isSharing) {
    if (!this.connected) return false;

    try {
      const participantRef = ref(this.db, `rooms/${ROOM_ID}/participants/${this.myPeerId}`);
      await update(participantRef, { isSharing, updatedAt: serverTimestamp() });
      return true;
    } catch (error) {
      console.error('Set my sharing status error:', error);
      return false;
    }
  }

  /**
   * Cleanup sinyal lama secara berkala
   */
  startCleanupInterval() {
    this.cleanupInterval = setInterval(async () => {
      if (!this.connected) return;

      try {
        const signalsRef = ref(this.db, `rooms/${ROOM_ID}/signals`);
        const recentSignalsQuery = query(signalsRef, orderByChild('timestamp'), limitToLast(100));

        // Catatan: Firebase Realtime DB tidak support delete by query langsung
        // Di production, gunakan Cloud Function untuk cleanup
        // Di sini kita skip cleanup otomatis, andalkan TTL manual atau Cloud Function
      } catch (error) {
        console.warn('Cleanup error:', error);
      }
    }, 5 * 60 * 1000); // 5 menit
  }

  /**
   * Event emitter sederhana
   */
  on(event, callback) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event).add(callback);
    return () => this.off(event, callback);
  }

  off(event, callback) {
    if (this.listeners.has(event)) {
      this.listeners.get(event).delete(callback);
    }
  }

  emit(event, data) {
    if (this.listeners.has(event)) {
      this.listeners.get(event).forEach(cb => {
        try { cb(data); } catch (e) { console.error(`Listener error for ${event}:`, e); }
      });
    }
  }

  /**
   * Disconnect & cleanup
   */
  async disconnect() {
    this.connected = false;

    // Stop cleanup interval
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }

    // Remove my participant entry
    try {
      const participantRef = ref(this.db, `rooms/${ROOM_ID}/participants/${this.myPeerId}`);
      await remove(participantRef);
    } catch (e) { /* ignore */ }

    // Unsubscribe all listeners
    if (this.signalsUnsubscribe) { this.signalsUnsubscribe(); }
    if (this.participantsUnsubscribe) { this.participantsUnsubscribe(); }
    if (this.screenShareUnsubscribe) { this.screenShareUnsubscribe(); }

    this.listeners.clear();
    this.emit('disconnected', {});
  }

  getPeerId() { return this.myPeerId; }
  getName() { return this.myName; }
  isConnected() { return this.connected; }
}

export default SignalingClient;