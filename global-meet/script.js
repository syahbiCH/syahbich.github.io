/**
 * Global Meet — Prototipe sederhana untuk GitHub Pages
 * Fitur: halaman username, satu channel gabungan, share layar (screen sharing)
 * Catatan: Karena GitHub Pages hanya statis, fitur ini menggunakan simulasi peserta
 * dan capture layar milik pengguna sendiri (getDisplayMedia). Untuk layar sharing
 * antar pengguna secara real-time diperlukan backend signaling (WebSocket/WebRTC).
 */

const LOGIN_KEY = "globalmeet_username";
const CHANNEL_NAME = "Satu gabungan";

// Elemen DOM
const loginScreen = document.getElementById("login-screen");
const meetScreen = document.getElementById("meet-screen");
const usernameInput = document.getElementById("username");
const joinBtn = document.getElementById("join-btn");
const screenShareBtn = document.getElementById("screen-share-btn");
const leaveBtn = document.getElementById("leave-btn");
const participantList = document.getElementById("participant-list");
const participantCount = document.getElementById("participant-count");
const statusText = document.getElementById("status-text");
const userBadge = document.getElementById("user-badge");
const videoGrid = document.getElementById("video-grid");
const emptyState = videoGrid.querySelector(".empty-state");

// State
let currentUser = null;
let myStream = null;
let myVideoElement = null;
let isSharing = false;
let participants = new Map(); // id -> { name, isMe }

// Inisialisasi
document.addEventListener("DOMContentLoaded", () => {
  const saved = localStorage.getItem(LOGIN_KEY);
  if (saved) {
    usernameInput.value = saved;
    toggleJoinBtn();
  }

  usernameInput.addEventListener("input", toggleJoinBtn);
  joinBtn.addEventListener("click", handleJoin);
  screenShareBtn.addEventListener("click", toggleScreenShare);
  leaveBtn.addEventListener("click", handleLeave);
});

function toggleJoinBtn() {
  joinBtn.disabled = usernameInput.value.trim().length === 0;
}

async function handleJoin() {
  const name = usernameInput.value.trim();
  if (!name) return;

  currentUser = name;
  localStorage.setItem(LOGIN_KEY, name);

  // Tambah diri sendiri ke daftar peserta
  const meId = "me";
  participants.set(meId, { id: meId, name, isMe: true });

  updateParticipantList();
  updateUserBadge(name);

  loginScreen.classList.add("hidden");
  meetScreen.classList.remove("hidden");

  statusText.textContent = "Siap untuk share layar";
}

function updateUserBadge(name) {
  const initial = name.charAt(0).toUpperCase();
  userBadge.textContent = `${initial} · ${name}`;
}

function updateParticipantList() {
  participantList.innerHTML = "";

  participants.forEach((p) => {
    const li = document.createElement("li");
    li.className = "participant-item";
    li.innerHTML = `
      <div class="participant-avatar">${getInitial(p.name)}</div>
      <div class="participant-name">${escapeHtml(p.name)}${p.isMe ? ' <span class="participant-me">Anda</span>' : ''}</div>
    `;
    participantList.appendChild(li);
  });

  participantCount.textContent = participants.size;
}

function getInitial(name) {
  return name ? name.charAt(0).toUpperCase() : "?";
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

// Tambah peserta simulasi (untuk ilustrasi satu channel gabungan)
function addSimulatedParticipants() {
  const dummyNames = ["Budi", "Siti", "Andi", "Rina"];
  dummyNames.forEach((name, i) => {
    const id = `user-${i}`;
    participants.set(id, { id, name, isMe: false });
  });
  updateParticipantList();
}

// ------------------- Screen Share -------------------
async function toggleScreenShare() {
  if (isSharing) {
    stopScreenShare();
    return;
  }

  try {
    statusText.textContent = "Meminta izin layar...";
    screenShareBtn.disabled = true;

    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: false,
    });

    myStream = stream;
    isSharing = true;

    // Tambah video elemen untuk layar sendiri
    addMyVideo(stream);

    // Ubah tombol menjadi aktif (sedang sharing)
    screenShareBtn.classList.add("active");
    screenShareBtn.querySelector(".label").textContent = "Berbagi layar";
    statusText.textContent = "Sedang membagikan layar Anda";

    // Saat stream berakhir (user berhenti dari browser UI)
    stream.getVideoTracks()[0].addEventListener("ended", () => {
      stopScreenShare();
    });

    // Tambah peserta simulasi setelah mulai share
    if (participants.size === 1) {
      addSimulatedParticipants();
    }
  } catch (err) {
    console.error("Gagal membuka layar:", err);
    statusText.textContent = "Gagal membuka layar. Coba lagi.";
    screenShareBtn.disabled = false;
  } finally {
    if (!isSharing) {
      screenShareBtn.disabled = false;
    }
  }
}

function addMyVideo(stream) {
  // Hapus empty state jika ada
  if (emptyState) {
    emptyState.remove();
  }

  const container = document.createElement("div");
  container.className = "video-item";
  container.id = "my-video";

  const video = document.createElement("video");
  video.srcObject = stream;
  video.autoplay = true;
  video.playsInline = true;
  video.muted = true; // layar sendiri tidak perlu suara

  const nameTag = document.createElement("div");
  nameTag.className = "video-name";
  nameTag.textContent = currentUser + " (Anda)";

  container.appendChild(video);
  container.appendChild(nameTag);
  videoGrid.appendChild(container);

  myVideoElement = container;
  myStream = stream;
}

function stopScreenShare() {
  if (myStream) {
    myStream.getTracks().forEach((track) => track.stop());
    myStream = null;
  }

  if (myVideoElement) {
    myVideoElement.remove();
    myVideoElement = null;
  }

  isSharing = false;

  // Kembalikan empty state
  if (!videoGrid.querySelector(".video-item")) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.innerHTML = `
      <p>Belum ada layar yang dibagikan</p>
      <p class="empty-sub">Mulai share layar Anda untuk dilihat oleh semua peserta</p>
    `;
    videoGrid.appendChild(empty);
  }

  screenShareBtn.classList.remove("active");
  screenShareBtn.querySelector(".label").textContent = "Share Layar";
  screenShareBtn.disabled = false;
  statusText.textContent = "Siap";
}

// ------------------- Keluar -------------------
function handleLeave() {
  stopScreenShare();
  participants.clear();
  currentUser = null;

  meetScreen.classList.add("hidden");
  loginScreen.classList.remove("hidden");

  // Kembalikan empty state di video grid
  videoGrid.innerHTML = `
    <div class="empty-state">
      <p>Belum ada layar yang dibagikan</p>
      <p class="empty-sub">Mulai share layar Anda untuk dilihat oleh semua peserta</p>
    </div>
  `;

  statusText.textContent = "Siap";
}