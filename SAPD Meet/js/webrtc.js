/**
 * WebRTC Screen Sharing Module
 * Menangani getDisplayMedia, peer connections, dan video rendering
 */

// STUN servers (Google - gratis)
const STUN_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' }
  ],
  iceCandidatePoolSize: 10
};

class WebRTCManager {
  constructor(signaling, myPeerId) {
    this.signaling = signaling;
    this.myPeerId = myPeerId;

    // Peer connections: peerId -> RTCPeerConnection
    this.peerConnections = new Map();

    // Local screen stream
    this.localStream = null;
    this.isSharing = false;

    // Remote streams: peerId -> MediaStream
    this.remoteStreams = new Map();

    // Video elements cache
    this.videoElements = new Map(); // peerId -> {video, canvas}

    // Event listeners
    this.listeners = new Map();

    // Bind signaling events
    this.setupSignalingListeners();
  }

  setupSignalingListeners() {
    // Incoming WebRTC signal
    this.signaling.on('signal', (data) => this.handleSignal(data));

    // Participant joined/left
    this.signaling.on('participants-update', (data) => {
      this.handleParticipantsUpdate(data.participants);
    });

    // Screen share state change
    this.signaling.on('screen-share-state', (data) => {
      this.emit('screen-share-state', data);
    });

    // Connection status
    this.signaling.on('connected', () => this.emit('connected'));
    this.signaling.on('disconnected', () => this.emit('disconnected'));
    this.signaling.on('error', (e) => this.emit('error', e));
  }

  /**
   * Mulai screen sharing
   */
  async startScreenShare() {
    if (this.isSharing) return true;

    try {
      // Request screen capture
      this.localStream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          cursor: 'always',
          frameRate: { ideal: 30, max: 60 },
          width: { ideal: 1920, max: 3840 },
          height: { ideal: 1080, max: 2160 }
        },
        audio: false // No audio untuk MVP screen-share only
      });

      // Handle user stop sharing via browser UI
      this.localStream.getVideoTracks()[0].addEventListener('ended', () => {
        this.stopScreenShare();
      });

      this.isSharing = true;

      // Notify signaling server
      await this.signaling.setScreenSharer(this.myPeerId);
      await this.signaling.setMySharingStatus(true);

      // Create offer for all existing peers
      await this.createOffersForAllPeers();

      this.emit('local-share-started', { stream: this.localStream });
      return true;
    } catch (error) {
      console.error('Start screen share error:', error);
      this.emit('error', { message: 'Gagal memulai screen share: ' + error.message, error });
      return false;
    }
  }

  /**
   * Berhenti screen sharing
   */
  async stopScreenShare() {
    if (!this.isSharing) return;

    // Stop local stream tracks
    if (this.localStream) {
      this.localStream.getTracks().forEach(track => track.stop());
      this.localStream = null;
    }

    this.isSharing = false;

    // Notify signaling server
    await this.signaling.setScreenSharer(null);
    await this.signaling.setMySharingStatus(false);

    // Close all peer connections (we're no longer sending)
    this.closeAllPeerConnections();

    this.emit('local-share-stopped');
  }

  /**
   * Buat offer untuk semua peer yang connected
   */
  async createOffersForAllPeers() {
    const participants = this.getCurrentParticipants();
    for (const participant of participants) {
      if (participant.peerId !== this.myPeerId) {
        await this.createOrGetPeerConnection(participant.peerId);
        await this.createAndSendOffer(participant.peerId);
      }
    }
  }

  /**
   * Handle participant join/leave
   */
  handleParticipantsUpdate(participants) {
    const currentPeers = new Set(this.peerConnections.keys());
    const newPeers = new Set(participants.filter(p => p.peerId !== this.myPeerId).map(p => p.peerId));

    // Peer yang baru join
    for (const peerId of newPeers) {
      if (!currentPeers.has(peerId)) {
        this.handlePeerJoined(peerId);
      }
    }

    // Peer yang left
    for (const peerId of currentPeers) {
      if (!newPeers.has(peerId)) {
        this.handlePeerLeft(peerId);
      }
    }

    this.emit('participants-update', { participants });
  }

  /**
   * Peer baru join - buat koneksi jika kita sedang share
   */
  async handlePeerJoined(peerId) {
    console.log('Peer joined:', peerId);

    if (this.isSharing) {
      await this.createOrGetPeerConnection(peerId);
      await this.createAndSendOffer(peerId);
    }

    this.emit('peer-joined', { peerId });
  }

  /**
   * Peer left - cleanup connection
   */
  handlePeerLeft(peerId) {
    console.log('Peer left:', peerId);
    this.closePeerConnection(peerId);
    this.remoteStreams.delete(peerId);
    this.emit('peer-left', { peerId });
  }

  /**
   * Buat atau dapatkan RTCPeerConnection untuk peer
   */
  async createOrGetPeerConnection(peerId) {
    if (this.peerConnections.has(peerId)) {
      return this.peerConnections.get(peerId);
    }

    const pc = new RTCPeerConnection(STUN_SERVERS);
    this.peerConnections.set(peerId, pc);

    // Add local tracks if sharing
    if (this.localStream) {
      this.localStream.getTracks().forEach(track => {
        pc.addTrack(track, this.localStream);
      });
    }

    // Handle incoming tracks
    pc.ontrack = (event) => {
      console.log('Received track from', peerId);
      const stream = event.streams[0];
      this.remoteStreams.set(peerId, stream);
      this.emit('remote-stream', { peerId, stream });
    };

    // ICE candidate
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.signaling.sendSignal(peerId, 'ice-candidate', event.candidate.toJSON());
      }
    };

    // Connection state
    pc.onconnectionstatechange = () => {
      console.log(`Connection state with ${peerId}:`, pc.connectionState);
      this.emit('connection-state-change', { peerId, state: pc.connectionState });

      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        // Coba restart ICE
        setTimeout(() => this.restartIce(peerId), 2000);
      }
    };

    // ICE gathering state
    pc.onicegatheringstatechange = () => {
      console.log(`ICE gathering ${peerId}:`, pc.iceGatheringState);
    };

    return pc;
  }

  /**
   * Buat dan kirim offer
   */
  async createAndSendOffer(peerId) {
    const pc = this.peerConnections.get(peerId);
    if (!pc) return;

    try {
      const offer = await pc.createOffer({
        offerToReceiveVideo: true,
        offerToReceiveAudio: false
      });
      await pc.setLocalDescription(offer);
      await this.signaling.sendSignal(peerId, 'offer', offer);
    } catch (error) {
      console.error('Create offer error:', error);
      this.emit('error', { message: 'Gagal membuat offer', error });
    }
  }

  /**
   * Handle incoming signal (offer/answer/ice-candidate)
   */
  async handleSignal({ from, type, payload }) {
    console.log(`Received ${type} from ${from}`);

    switch (type) {
      case 'offer':
        await this.handleOffer(from, payload);
        break;
      case 'answer':
        await this.handleAnswer(from, payload);
        break;
      case 'ice-candidate':
        await this.handleIceCandidate(from, payload);
        break;
    }
  }

  /**
   * Handle offer - buat answer dan kirim balik
   */
  async handleOffer(from, offer) {
    let pc = this.peerConnections.get(from);
    if (!pc) {
      pc = await this.createOrGetPeerConnection(from);
    }

    try {
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await this.signaling.sendSignal(from, 'answer', answer);
    } catch (error) {
      console.error('Handle offer error:', error);
    }
  }

  /**
   * Handle answer - set remote description
   */
  async handleAnswer(from, answer) {
    const pc = this.peerConnections.get(from);
    if (!pc) {
      console.warn('No peer connection for answer from', from);
      return;
    }

    try {
      await pc.setRemoteDescription(new RTCSessionDescription(answer));
    } catch (error) {
      console.error('Handle answer error:', error);
    }
  }

  /**
   * Handle ICE candidate
   */
  async handleIceCandidate(from, candidate) {
    const pc = this.peerConnections.get(from);
    if (!pc) {
      console.warn('No peer connection for ICE from', from);
      return;
    }

    try {
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch (error) {
      console.error('Handle ICE candidate error:', error);
    }
  }

  /**
   * Restart ICE connection
   */
  async restartIce(peerId) {
    const pc = this.peerConnections.get(peerId);
    if (!pc || pc.connectionState === 'closed') return;

    try {
      console.log('Restarting ICE for', peerId);
      const offer = await pc.createOffer({ iceRestart: true });
      await pc.setLocalDescription(offer);
      await this.signaling.sendSignal(peerId, 'offer', offer);
    } catch (error) {
      console.error('ICE restart error:', error);
    }
  }

  /**
   * Close specific peer connection
   */
  closePeerConnection(peerId) {
    const pc = this.peerConnections.get(peerId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
      this.peerConnections.delete(peerId);
    }
  }

  /**
   * Close all peer connections
   */
  closeAllPeerConnections() {
    for (const peerId of this.peerConnections.keys()) {
      this.closePeerConnection(peerId);
    }
  }

  /**
   * Get video element untuk peer (create if needed)
   */
  getVideoElement(peerId) {
    if (this.videoElements.has(peerId)) {
      return this.videoElements.get(peerId);
    }

    const video = document.createElement('video');
    video.playsInline = true;
    video.muted = peerId === 'local';
    video.style.width = '100%';
    video.style.height = '100%';
    video.style.objectFit = 'contain';
    video.style.background = '#000';

    const canvas = document.createElement('canvas');
    canvas.style.display = 'none';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.objectFit = 'contain';

    const entry = { video, canvas };
    this.videoElements.set(peerId, entry);
    return entry;
  }

  /**
   * Attach stream ke video element
   */
  attachStream(peerId, stream) {
    const { video } = this.getVideoElement(peerId);
    if (video.srcObject !== stream) {
      video.srcObject = stream;
      video.play().catch(e => console.warn('Autoplay failed:', e));
    }
  }

  /**
   * Detach stream
   */
  detachStream(peerId) {
    const entry = this.videoElements.get(peerId);
    if (entry) {
      entry.video.srcObject = null;
    }
  }

  /**
   * Get current participants from signaling (cache)
   */
  getCurrentParticipants() {
    // This will be populated by the main controller
    return window.__CURRENT_PARTICIPANTS__ || [];
  }

  setCurrentParticipants(participants) {
    window.__CURRENT_PARTICIPANTS__ = participants;
  }

  /**
   * Event emitter
   */
  on(event, callback) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(callback);
    return () => this.off(event, callback);
  }

  off(event, callback) {
    if (this.listeners.has(event)) this.listeners.get(event).delete(callback);
  }

  emit(event, data) {
    if (this.listeners.has(event)) {
      this.listeners.get(event).forEach(cb => {
        try { cb(data); } catch (e) { console.error(`Listener error for ${event}:`, e); }
      });
    }
  }

  /**
   * Cleanup
   */
  async destroy() {
    await this.stopScreenShare();
    this.closeAllPeerConnections();
    this.listeners.clear();
    this.signaling.off('signal', this.handleSignal);
  }

  getIsSharing() { return this.isSharing; }
  getLocalStream() { return this.localStream; }
  getRemoteStream(peerId) { return this.remoteStreams.get(peerId); }
}

export default WebRTCManager;