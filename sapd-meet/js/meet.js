/**
 * SAPD Meet - Main Controller
 * Menggabungkan Signaling + WebRTC + UI
 */

import SignalingClient from './signaling.js';
import WebRTCManager from './webrtc.js';

// ============================================
// State
// ============================================
let signaling = null;
let webrtc = null;
let myPeerId = null;
let myName = '';
let currentParticipants = [];
let activeSharer = null;
let isFullscreen = false;
let fullscreenPeerId = null;

// ============================================
// DOM Elements
// ============================================
const els = {};

// Landing page
els.joinForm = document.getElementById('join-form');
els.usernameInput = document.getElementById('username');
els.joinBtn = document.getElementById('join-btn');
els.joinBtnText = document.querySelector('#join-btn .btn-text');
els.joinBtnLoader = document.querySelector('#join-btn .btn-loader');

// Meeting page
els.myTile = document.getElementById('my-tile');
els.myVideo = document.getElementById('my-video');
els.myCanvas = document.getElementById('my-canvas');
els.myName = document.getElementById('my-name');
els.myStatus = document.getElementById('my-status');
els.videoGrid = document.getElementById('video-grid');
els.emptyState = document.getElementById('empty-state');

els.startShareBtn = document.getElementById('start-share-btn');
els.stopShareBtn = document.getElementById('stop-share-btn');
els.stopShareBtnBottom = document.getElementById('stop-share-btn-bottom');
els.stopShareBtnTile = document.getElementById('stop-share-btn');

els.connectionStatus = document.getElementById('connection-status');
els.statusDot = document.querySelector('.status-dot');
els.statusText = document.querySelector('.status-text');

els.participantCount = document.getElementById('participant-count');
els.participantCountBottom = document.getElementById('participant-count-bottom');
els.sidebarCount = document.getElementById('sidebar-count');
els.participantList = document.getElementById('participant-list');

els.fullscreenOverlay = document.getElementById('fullscreen-overlay');
els.fsVideo = document.getElementById('fs-video');
els.fsCanvas = document.getElementById('fs-canvas');
els.fsName = document.getElementById('fs-name');
els.fsCloseBtn = document.getElementById('fs-close-btn');

els.toastContainer = document.getElementById('toast-container');

els.userMenuBtn = document.getElementById('user-menu-btn');
els.userDropdown = document.getElementById('user-dropdown');
els.myAvatarInitial = document.getElementById('my-avatar-initial');
els.myNameDisplay = document.getElementById('my-name-display');
els.myIdDisplay = document.getElementById('my-id-display');

els.toggleParticipants = document.getElementById('toggle-participants');
els.participantsSidebar = document.getElementById('participants-sidebar');
els.closeSidebar = document.getElementById('close-sidebar');

els.backLink = document.querySelector('.back-link');

// ============================================
// Utility Functions
// ============================================
function showToast(message, type = 'info', duration = 4000) {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  els.toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('fade-out');
    toast.addEventListener('animationend', () => toast.remove());
  }, duration);
}

function getInitials(name) {
  return name.trim().split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 2);
}

function setConnectionStatus(status, text) {
  els.statusDot.className = 'status-dot ' + status;
  els.statusText.textContent = text;
}

function updateParticipantCount(count) {
  els.participantCount.textContent = count;
  els.participantCountBottom.textContent = count;
  els.sidebarCount.textContent = count;
}

function renderParticipantList(participants) {
  els.participantList.innerHTML = '';
  participants.forEach(p => {
    const li = document.createElement('li');
    li.className = 'participant-item';
    li.innerHTML = `
      <div class="participant-avatar">${getInitials(p.name)}</div>
      <div class="participant-info">
        <div class="participant-name">${p.name}${p.isMe ? ' (Anda)' : ''}</div>
        <div class="participant-meta">
          ${p.isSharing ? '<span class="participant-badge sharing">Sharing</span>' : ''}
          ${p.isMe ? '<span class="participant-badge you">Anda</span>' : ''}
        </div>
      </div>
    `;
    els.participantList.appendChild(li);
  });
}

function renderVideoGrid(participants) {
  // Clear existing remote tiles (keep my-tile)
  const remoteTiles = els.videoGrid.querySelectorAll('.video-tile:not(.local-tile)');
  remoteTiles.forEach(t => t.remove());

  // Check if anyone is sharing
  const sharers = participants.filter(p => p.isSharing && p.peerId !== myPeerId);

  if (sharers.length === 0 && !webrtc?.getIsSharing()) {
    els.emptyState.classList.remove('hidden');
    els.myTile.classList.add('hidden');
  } else {
    els.emptyState.classList.add('hidden');

    // Show my tile if I'm sharing
    if (webrtc?.getIsSharing()) {
      els.myTile.classList.remove('hidden');
    }

    // Add remote sharer tiles
    sharers.forEach(p => {
      addRemoteTile(p);
    });
  }
}

function addRemoteTile(participant) {
  // Check if tile already exists
  let tile = document.querySelector(`.video-tile[data-user-id="${participant.peerId}"]`);
  if (tile) return;

  tile = document.createElement('div');
  tile.className = 'video-tile';
  tile.dataset.userId = participant.peerId;

  const { video, canvas } = webrtc.getVideoElement(participant.peerId);
  const stream = webrtc.getRemoteStream(participant.peerId);

  tile.innerHTML = `
    <div class="video-wrapper">
      <!-- video/canvas injected here -->
    </div>
    <div class="tile-overlay">
      <div class="tile-info">
        <span class="tile-name">${participant.name}</span>
        <span class="tile-status viewing">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/></svg>
          <span>Viewing</span>
        </span>
      </div>
    </div>
  `;

  const wrapper = tile.querySelector('.video-wrapper');
  wrapper.appendChild(video);
  wrapper.appendChild(canvas);

  // Click to fullscreen
  tile.addEventListener('click', () => openFullscreen(participant.peerId, participant.name));

  // Insert before empty state
  els.videoGrid.insertBefore(tile, els.emptyState);

  // Attach stream if available
  if (stream) {
    webrtc.attachStream(participant.peerId, stream);
  }
}

function removeRemoteTile(peerId) {
  const tile = document.querySelector(`.video-tile[data-user-id="${peerId}"]`);
  if (tile) {
    webrtc.detachStream(peerId);
    tile.remove();
  }
  checkEmptyState();
}

function checkEmptyState() {
  const remoteTiles = els.videoGrid.querySelectorAll('.video-tile:not(.local-tile)');
  const hasRemoteSharer = remoteTiles.length > 0;
  const imSharing = webrtc?.getIsSharing();

  if (!hasRemoteSharer && !imSharing) {
    els.emptyState.classList.remove('hidden');
    els.myTile.classList.add('hidden');
  }
}

function openFullscreen(peerId, name) {
  if (isFullscreen) return;

  const stream = webrtc.getRemoteStream(peerId) || webrtc.getLocalStream();
  if (!stream) return;

  fullscreenPeerId = peerId;
  isFullscreen = true;
  els.fsName.textContent = name;
  els.fsVideo.srcObject = stream;
  els.fsVideo.play().catch(() => {});
  els.fullscreenOverlay.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeFullscreen() {
  if (!isFullscreen) return;
  isFullscreen = false;
  fullscreenPeerId = null;
  els.fsVideo.srcObject = null;
  els.fullscreenOverlay.classList.add('hidden');
  document.body.style.overflow = '';
}

// ============================================
// Event Handlers
// ============================================
async function handleJoinSubmit(e) {
  e.preventDefault();
  const name = els.usernameInput.value.trim();
  if (!name) return;

  // Disable form
  els.joinBtn.disabled = true;
  els.joinBtnText.classList.add('hidden');
  els.joinBtnLoader.classList.remove('hidden');
  els.usernameInput.disabled = true;

  try {
    await initializeMeeting(name);
    // Redirect to meet.html with name in sessionStorage
    sessionStorage.setItem('sapd_meet_name', name);
    window.location.href = 'meet.html';
  } catch (error) {
    showToast('Gagal bergabung: ' + error.message, 'error');
    // Re-enable form
    els.joinBtn.disabled = false;
    els.joinBtnText.classList.remove('hidden');
    els.joinBtnLoader.classList.add('hidden');
    els.usernameInput.disabled = false;
  }
}

async function initializeMeeting(name) {
  myName = name;

  // Initialize signaling
  signaling = new SignalingClient();
  await signaling.init(name);
  myPeerId = signaling.getPeerId();

  // Initialize WebRTC
  webrtc = new WebRTCManager(signaling, myPeerId);

  // Setup WebRTC event listeners
  setupWebRTCListeners();

  // Update UI with my info
  els.myName.textContent = `${name} (Saya)`;
  els.myAvatarInitial.textContent = getInitials(name);
  els.myNameDisplay.textContent = name;
  els.myIdDisplay.textContent = `ID: ${myPeerId.slice(0, 8)}...`;
}

function setupWebRTCListeners() {
  // Local share started
  webrtc.on('local-share-started', ({ stream }) => {
    els.myTile.classList.remove('hidden');
    els.emptyState.classList.add('hidden');
    els.startShareBtn.hidden = true;
    els.stopShareBtn.hidden = false;
    els.stopShareBtnBottom.hidden = false;
    els.stopShareBtnTile.hidden = false;
    webrtc.attachStream('local', stream);
    showToast('Screen share dimulai', 'success');
  });

  // Local share stopped
  webrtc.on('local-share-stopped', () => {
    els.myTile.classList.add('hidden');
    els.startShareBtn.hidden = false;
    els.stopShareBtn.hidden = true;
    els.stopShareBtnBottom.hidden = true;
    els.stopShareBtnTile.hidden = true;
    checkEmptyState();
    showToast('Screen share dihentikan', 'info');
  });

  // Remote stream received
  webrtc.on('remote-stream', ({ peerId, stream }) => {
    const participant = currentParticipants.find(p => p.peerId === peerId);
    if (participant) {
      addRemoteTile(participant);
      webrtc.attachStream(peerId, stream);
    }
  });

  // Participants update
  webrtc.on('participants-update', ({ participants }) => {
    currentParticipants = participants;
    webrtc.setCurrentParticipants(participants);
    updateParticipantCount(participants.length);
    renderParticipantList(participants);
    renderVideoGrid(participants);
  });

  // Peer joined
  webrtc.on('peer-joined', ({ peerId }) => {
    const p = currentParticipants.find(p => p.peerId === peerId);
    if (p) showToast(`${p.name} bergabung`, 'info');
  });

  // Peer left
  webrtc.on('peer-left', ({ peerId }) => {
    removeRemoteTile(peerId);
    const p = currentParticipants.find(p => p.peerId === peerId);
    if (p) showToast(`${p.name} keluar`, 'warning');
  });

  // Screen share state change (someone else started/stopped)
  webrtc.on('screen-share-state', ({ activeSharer }) => {
    if (activeSharer && activeSharer !== myPeerId) {
      const p = currentParticipants.find(p => p.peerId === activeSharer);
      if (p) showToast(`${p.name} mulai share screen`, 'success');
    } else if (!activeSharer && this.activeSharer) {
      const p = currentParticipants.find(p => p.peerId === this.activeSharer);
      if (p) showToast(`${p.name} berhenti share screen`, 'info');
    }
    this.activeSharer = activeSharer;
  });

  // Connection state
  webrtc.on('connected', () => {
    setConnectionStatus('connected', 'Terhubung');
  });

  webrtc.on('disconnected', () => {
    setConnectionStatus('disconnected', 'Terputus');
  });

  webrtc.on('connection-state-change', ({ peerId, state }) => {
    if (state === 'connected') {
      setConnectionStatus('connected', 'Terhubung');
    } else if (state === 'connecting') {
      setConnectionStatus('connecting', 'Menghubungkan...');
    } else if (state === 'failed' || state === 'disconnected') {
      setConnectionStatus('disconnected', 'Koneksi bermasalah');
    }
  });

  webrtc.on('error', ({ message }) => {
    showToast(message, 'error');
  });
}

// ============================================
// UI Event Bindings
// ============================================
function bindUIEvents() {
  // Landing page
  if (els.joinForm) {
    els.joinForm.addEventListener('submit', handleJoinSubmit);
  }

  // Meeting page - only bind if elements exist
  if (els.startShareBtn) {
    els.startShareBtn.addEventListener('click', () => webrtc?.startScreenShare());
  }
  if (els.stopShareBtn) {
    els.stopShareBtn.addEventListener('click', () => webrtc?.stopScreenShare());
  }
  if (els.stopShareBtnBottom) {
    els.stopShareBtnBottom.addEventListener('click', () => webrtc?.stopScreenShare());
  }
  if (els.stopShareBtnTile) {
    els.stopShareBtnTile.addEventListener('click', () => webrtc?.stopScreenShare());
  }

  // Fullscreen
  if (els.fsCloseBtn) {
    els.fsCloseBtn.addEventListener('click', closeFullscreen);
  }
  if (els.fullscreenOverlay) {
    els.fullscreenOverlay.addEventListener('click', (e) => {
      if (e.target === els.fullscreenOverlay) closeFullscreen();
    });
  }

  // User menu
  if (els.userMenuBtn) {
    els.userMenuBtn.addEventListener('click', () => {
      els.userDropdown.classList.toggle('hidden');
    });
  }
  document.addEventListener('click', (e) => {
    if (els.userDropdown && !els.userMenuBtn.contains(e.target) && !els.userDropdown.contains(e.target)) {
      els.userDropdown.classList.add('hidden');
    }
  });

  // Sidebar
  if (els.toggleParticipants) {
    els.toggleParticipants.addEventListener('click', () => {
      els.participantsSidebar.classList.toggle('open');
    });
  }
  if (els.closeSidebar) {
    els.closeSidebar.addEventListener('click', () => {
      els.participantsSidebar.classList.remove('open');
    });
  }

  // Back link - confirm before leaving
  if (els.backLink) {
    els.backLink.addEventListener('click', (e) => {
      if (webrtc?.getIsSharing()) {
        e.preventDefault();
        if (confirm('Anda sedang share screen. Yakin ingin keluar?')) {
          leaveMeeting();
        }
      } else {
        leaveMeeting();
      }
    });
  }

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeFullscreen();
    if (e.key === 'F11') { e.preventDefault(); } // Prevent browser fullscreen
  });

  // Before unload
  window.addEventListener('beforeunload', () => {
    if (webrtc?.getIsSharing()) {
      webrtc.stopScreenShare();
    }
    signaling?.disconnect();
  });
}

async function leaveMeeting() {
  if (webrtc) {
    await webrtc.destroy();
  }
  if (signaling) {
    await signaling.disconnect();
  }
  sessionStorage.removeItem('sapd_meet_name');
  window.location.href = 'index.html';
}

// ============================================
// Auto-initialize on meet.html
// ============================================
function autoInitialize() {
  // Check if we're on meet.html (has meeting elements)
  if (!document.getElementById('video-grid')) return;

  const savedName = sessionStorage.getItem('sapd_meet_name');
  if (!savedName) {
    window.location.href = 'index.html';
    return;
  }

  // Initialize meeting
  initializeMeeting(savedName).catch(error => {
    console.error('Auto init error:', error);
    showToast('Gagal memuat meeting: ' + error.message, 'error');
    setTimeout(() => window.location.href = 'index.html', 2000);
  });
}

// ============================================
// Start
// ============================================
bindUIEvents();
autoInitialize();

// Export for debugging
window.__SAPD_MEET__ = {
  signaling: () => signaling,
  webrtc: () => webrtc,
  leave: leaveMeeting
};