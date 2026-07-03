const audio = document.getElementById("audio");
const title = document.getElementById("title");
const artist = document.getElementById("artist");
const cover = document.querySelector(".cover");

const playBtn = document.getElementById("play");
const prevBtn = document.getElementById("prev");
const nextBtn = document.getElementById("next");

const progress = document.getElementById("progress");
const currentTimeEl = document.getElementById("current-time");
const durationEl = document.getElementById("duration");

const volume = document.getElementById("volume");
const volIcon = document.getElementById("vol-icon");

// --- Playlist ---
// Reemplaza src y cover con tus propios archivos en /songs y /images
const songs = [
  { name: "Song Title 1", artist: "Artist 1", src: "songs/song1.mp3", cover: "images/cover.jpg" },
  { name: "Song Title 2", artist: "Artist 2", src: "songs/song2.mp3", cover: "images/cover.jpg" }
];

let songIndex = 0;
let isPlaying = false;
let lastVolume = 1; // para restaurar el volumen al des-mutear

// --- Utilidad: segundos -> "m:ss" ---
// Esto faltaba por completo en el diagrama original.
function formatTime(seconds) {
  if (isNaN(seconds) || seconds === Infinity) return "0:00";
  const minutes = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${secs}`;
}

function loadSong(index) {
  const song = songs[index];
  title.textContent = song.name;
  artist.textContent = song.artist;
  audio.src = song.src;
  cover.src = song.cover;
  progress.value = 0;
  currentTimeEl.textContent = "0:00";
  durationEl.textContent = "0:00";
}

function playSong() {
  audio.play();
  isPlaying = true;
  playBtn.textContent = "⏸";
}

function pauseSong() {
  audio.pause();
  isPlaying = false;
  playBtn.textContent = "▶";
}

function nextSong() {
  songIndex = (songIndex + 1) % songs.length;
  loadSong(songIndex);
  if (isPlaying) playSong();
}

function prevSong() {
  songIndex = (songIndex - 1 + songs.length) % songs.length;
  loadSong(songIndex);
  if (isPlaying) playSong();
}

// --- Listeners de botones ---
playBtn.addEventListener("click", () => {
  isPlaying ? pauseSong() : playSong();
});
nextBtn.addEventListener("click", nextSong);
prevBtn.addEventListener("click", prevSong);

// --- Progreso: se actualiza mientras suena ---
audio.addEventListener("timeupdate", () => {
  if (!isNaN(audio.duration)) {
    progress.value = (audio.currentTime / audio.duration) * 100;
    currentTimeEl.textContent = formatTime(audio.currentTime);
    durationEl.textContent = formatTime(audio.duration);
  }
});

// --- Seek manual con el slider ---
progress.addEventListener("input", () => {
  if (!isNaN(audio.duration)) {
    audio.currentTime = (progress.value / 100) * audio.duration;
  }
});

// Cuando termina una canción, pasa a la siguiente automáticamente
audio.addEventListener("ended", nextSong);

// --- Volumen ---
volume.addEventListener("input", () => {
  audio.volume = volume.value;
  updateVolIcon();
});

// --- Mute al hacer clic en el ícono (esto no existía en el diagrama) ---
volIcon.addEventListener("click", () => {
  if (audio.volume > 0) {
    lastVolume = audio.volume;
    audio.volume = 0;
    volume.value = 0;
  } else {
    audio.volume = lastVolume;
    volume.value = lastVolume;
  }
  updateVolIcon();
});

function updateVolIcon() {
  volIcon.textContent = audio.volume == 0 ? "🔇" : "🔊";
}

// --- Inicializar ---
loadSong(songIndex);
