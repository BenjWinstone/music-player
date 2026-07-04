import { FFmpeg } from "./vendor/ffmpeg/ffmpeg/index.js";
import { fetchFile } from "./vendor/ffmpeg/util/index.js";

const audio = document.getElementById("audio");
const title = document.getElementById("title");
const artist = document.getElementById("artist");
const cover = document.querySelector(".cover");

const playBtn = document.getElementById("play");
const playIcon = document.getElementById("play-icon");
const prevBtn = document.getElementById("prev");
const nextBtn = document.getElementById("next");

const playlistPlayTopBtn = document.getElementById("playlist-play-top");
const playlistPlayTopIcon = document.getElementById("playlist-play-top-icon");

const progress = document.getElementById("progress");
const currentTimeEl = document.getElementById("current-time");
const durationEl = document.getElementById("duration");

const volumeMain = document.getElementById("volume");
const volumePlaylist = document.getElementById("volume-playlist");
const allVolumeSliders = [volumeMain, volumePlaylist];

const volIconMain = document.getElementById("vol-icon-main");
const volIconPlaylist = document.getElementById("vol-icon-playlist");

const popoverMain = document.getElementById("volume-popover-main");
const popoverPlaylist = document.getElementById("volume-popover-playlist");

const fileInput = document.getElementById("file-input");
const playlistEl = document.getElementById("playlist");

const playerMainContainer = document.querySelector(".player");
const openPlaylistBtn = document.getElementById("open-playlist");
const closePlaylistBtn = document.getElementById("close-playlist");
const playlistPanel = document.getElementById("playlist-panel");

const playlistTitle = document.getElementById("playlist-title");
const playlistProgress = document.getElementById("playlist-progress");
const playlistCurrentTimeEl = document.getElementById("playlist-current-time");
const playlistDurationEl = document.getElementById("playlist-duration");
const statusMessageEl = document.getElementById("status-message");

const ICON_UNMUTED = "images/Speaker_Icon.png"; 
const ICON_MUTED_IMG = "images/Speaker_Icon_Silence.png"; 

// ============================================================
// FORMATOS DE AUDIO: categorización real, no "todo es lo mismo"
// ============================================================
// Categoría 1: señales de audio codificadas. El navegador puede
// fallar en decodificarlas nativamente según el SO (ej. .ogg sin
// GStreamer en Linux), así que aquí SÍ vale la pena el fallback
// de transcodificación con ffmpeg.wasm.
const TRANSCODABLE_EXTENSIONS = [
  "mp3", "wav", "ogg", "oga", "opus", "flac", "webm", "weba", "m4a"
];

// Categoría 2 y 3: no son "audio codificado" reproducible por un
// <audio>, o son formatos legacy sin soporte real en ningún motor
// de renderizado moderno. Ni siquiera lo intentamos: fallaría de
// todos modos y solo confundiría al usuario con un error genérico.
const UNSUPPORTED_EXTENSIONS = ["mid", "midi", "aiff", "aif", "wma", "au"];

function getExtension(filename) {
  return filename.split(".").pop().toLowerCase();
}

function showStatus(message, isError = false) {
  statusMessageEl.textContent = message;
  statusMessageEl.style.color = isError ? "#ff8080" : "#ffe27a";
}

function clearStatus() {
  statusMessageEl.textContent = "";
}

// --- ffmpeg.wasm: instancia única, cargada solo cuando hace falta ---
// (el core pesa ~25MB; no tiene sentido descargarlo si el navegador
// ya sabe reproducir el archivo de entrada sin ayuda)
let ffmpeg = null;
let ffmpegLoadingPromise = null;

async function getFFmpeg() {
  if (ffmpeg) return ffmpeg;
  if (ffmpegLoadingPromise) return ffmpegLoadingPromise;

  ffmpegLoadingPromise = (async () => {
    const instance = new FFmpeg();
    const baseURL = "./vendor/ffmpeg/core";
    await instance.load({
      coreURL: `${baseURL}/ffmpeg-core.js`,
      wasmURL: `${baseURL}/ffmpeg-core.wasm`,
    });
    ffmpeg = instance;
    return instance;
  })();

  return ffmpegLoadingPromise;
}

// Transcodifica un Blob/File de audio a WAV (formato que todos los
// WebViews soportan sin excepción). Devuelve una blob URL reproducible.
async function transcodeToWav(fileBlob, originalExt) {
  const instance = await getFFmpeg();
  const inputName = `input.${originalExt}`;
  const outputName = "output.wav";

  await instance.writeFile(inputName, await fetchFile(fileBlob));
  await instance.exec(["-i", inputName, outputName]);
  const data = await instance.readFile(outputName);

  // Limpieza del filesystem virtual interno de ffmpeg (si no se
  // borra, se va acumulando en memoria con cada importación)
  await instance.deleteFile(inputName);
  await instance.deleteFile(outputName);

  const wavBlob = new Blob([data.buffer], { type: "audio/wav" });
  return URL.createObjectURL(wavBlob);
}

const songs = [];
let songIndex = 0;
let isPlaying = false;
let lastVolume = 1;

function formatTime(seconds) {
  if (isNaN(seconds) || seconds === Infinity) return "0:00";
  const minutes = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${secs}`;
}

function loadSong(index) {
  const song = songs[index];
  clearStatus();
  title.textContent = song.name;
  artist.textContent = song.artist;
  playlistTitle.textContent = song.name;
  audio.src = song.src;
  cover.src = song.cover;
  progress.value = 0;
  playlistProgress.value = 0;
  currentTimeEl.textContent = "0:00";
  durationEl.textContent = "0:00";
  playlistCurrentTimeEl.textContent = "0:00";
  playlistDurationEl.textContent = "0:00";
  renderPlaylist();
}

function renderPlaylist() {
  playlistEl.innerHTML = "";
  songs.forEach((song, i) => {
    const li = document.createElement("li");

    const leftContainer = document.createElement("div");
    leftContainer.className = "playlist-left";

    const info = document.createElement("span");
    info.textContent = `${song.name} — ${song.artist}`;
    leftContainer.appendChild(info);

    const rightContainer = document.createElement("div");
    rightContainer.className = "playlist-right";
    
    const dur = document.createElement("span");
    dur.textContent = song.duration || "";
    rightContainer.appendChild(dur);

    li.appendChild(leftContainer);
    li.appendChild(rightContainer);

    if (i === songIndex) li.classList.add("active");
    li.addEventListener("click", () => {
      songIndex = i;
      loadSong(songIndex);
      playSong();
    });
    playlistEl.appendChild(li);
  });
}

fileInput.addEventListener("change", async (e) => {
  const files = Array.from(e.target.files);
  const importedSongs = [];

  for (const file of files) {
    const ext = getExtension(file.name);

    if (UNSUPPORTED_EXTENSIONS.includes(ext)) {
      showStatus(
        `"${file.name}" usa un formato (.${ext}) que ningún reproductor web puede leer directamente. Conviértelo antes a mp3/wav.`,
        true
      );
      continue; // no lo agregamos a la playlist, ni lo intentamos
    }

    const name = file.name.replace(/\.[^/.]+$/, "");
    const fileKey = `song_file_${Date.now()}_${name}`;
    await localforage.setItem(fileKey, file);
    const blobUrl = URL.createObjectURL(file);

    const song = {
      name: name,
      artist: "Importado",
      src: blobUrl,
      fileKey: fileKey,
      originalExt: ext,
      transcoded: false, // evita reintentar transcodificar en bucle si falla también el WAV
      cover: "images/cover.jpg"
    };

    songs.push(song);
    importedSongs.push(song);
  }

  const songsToSave = songs.map(s => ({ ...s, src: "" }));
  await localforage.setItem("playlist_structure", songsToSave);

  renderPlaylist();

  if (importedSongs.length > 0 && songs.length === importedSongs.length) {
    songIndex = 0;
    loadSong(songIndex);
  }
  fileInput.value = "";
});

function playSong() {
  audio.play();
  isPlaying = true;
  playIcon.src = "images/PauseMain.png";
  playIcon.alt = "Pausar";
  playlistPlayTopIcon.src = "images/PauseMini.png";
  playlistPlayTopIcon.alt = "Pausar";
  renderPlaylist(); 
}

function pauseSong() {
  audio.pause();
  isPlaying = false;
  playIcon.src = "images/PlayMain.png";
  playIcon.alt = "Reproducir";
  playlistPlayTopIcon.src = "images/PlayMini.png";
  playlistPlayTopIcon.alt = "Reproducir";
  renderPlaylist();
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

playBtn.addEventListener("click", () => {
  isPlaying ? pauseSong() : playSong();
});
playlistPlayTopBtn.addEventListener("click", () => {
  isPlaying ? pauseSong() : playSong();
});

nextBtn.addEventListener("click", nextSong);
prevBtn.addEventListener("click", prevSong);

audio.addEventListener("timeupdate", () => {
  if (!isNaN(audio.duration)) {
    const pct = (audio.currentTime / audio.duration) * 100;
    progress.value = pct;
    playlistProgress.value = pct;

    const current = formatTime(audio.currentTime);
    const total = formatTime(audio.duration);
    currentTimeEl.textContent = current;
    durationEl.textContent = total;
    playlistCurrentTimeEl.textContent = current;
    playlistDurationEl.textContent = total;
  }
});

[progress, playlistProgress].forEach((el) => {
  el.addEventListener("input", () => {
    if (!isNaN(audio.duration)) {
      audio.currentTime = (el.value / 100) * audio.duration;
    }
  });
});

audio.addEventListener("ended", nextSong);

// ============================================================
// FALLBACK: si el navegador no puede reproducir el archivo tal
// cual (ej. .ogg sin códec en Linux, .webm no soportado en Safari),
// lo transcodificamos a WAV con ffmpeg.wasm y reintentamos UNA vez.
// No transcodificamos todo por adelantado: la mayoría de archivos
// (.mp3, .wav) ya funcionan nativos, y transcodificar es lento y
// pesado — solo pagamos ese costo cuando de verdad hace falta.
// ============================================================
audio.addEventListener("error", async () => {
  const song = songs[songIndex];
  if (!song || !audio.src) return;

  // Ya lo intentamos transcodificar y AÚN así falló: no hay más
  // que hacer, avisamos y nos detenemos (evita bucle infinito).
  if (song.transcoded) {
    showStatus(`No se pudo reproducir "${song.name}" en ningún formato.`, true);
    return;
  }

  // No hay archivo original guardado (no debería pasar en este
  // proyecto, ya que todo import pasa por localforage, pero por
  // seguridad lo verificamos antes de intentar nada).
  if (!song.fileKey) {
    showStatus(`"${song.name}" no se pudo reproducir y no hay archivo original para reintentar.`, true);
    return;
  }

  try {
    showStatus(`Convirtiendo "${song.name}"… puede tardar unos segundos.`);
    playBtn.disabled = true;

    const originalFile = await localforage.getItem(song.fileKey);
    const wavUrl = await transcodeToWav(originalFile, song.originalExt || "bin");

    song.src = wavUrl;
    song.transcoded = true;

    // Solo recargamos el audio si el usuario sigue en esta misma
    // canción (pudo haber cambiado de pista mientras transcodificaba)
    if (songs[songIndex] === song) {
      audio.src = wavUrl;
      clearStatus();
      playSong();
    }
  } catch (err) {
    console.error("Fallo la transcodificación:", err);
    showStatus(`"${song.name}" usa un formato que no se pudo convertir.`, true);
  } finally {
    playBtn.disabled = false;
  }
});

function setVolume(value) {
  audio.volume = value;
  allVolumeSliders.forEach((el) => (el.value = value));
  updateVolIcons();
}

allVolumeSliders.forEach((el) => {
  el.addEventListener("input", () => setVolume(el.value));
});

function updateVolIcons() {
  const muted = audio.volume == 0;
  const imgMain = volIconMain.querySelector("img");
  const imgPlaylist = volIconPlaylist.querySelector("img");
  const rutaImagen = muted ? ICON_MUTED_IMG : ICON_UNMUTED;
  
  if (imgMain) imgMain.src = rutaImagen;
  if (imgPlaylist) imgPlaylist.src = rutaImagen;
}

function togglePopover(popover, otherPopover) {
  const willShow = !popover.classList.contains("show");
  otherPopover.classList.remove("show");
  popover.classList.toggle("show", willShow);
}

volIconMain.addEventListener("click", (e) => {
  e.stopPropagation();
  togglePopover(popoverMain, popoverPlaylist);
});

volIconPlaylist.addEventListener("click", (e) => {
  e.stopPropagation();
  togglePopover(popoverPlaylist, popoverMain);
});

document.addEventListener("click", (e) => {
  if (!popoverMain.contains(e.target) && e.target !== volIconMain && !volIconMain.contains(e.target)) {
    popoverMain.classList.remove("show");
  }
  if (!popoverPlaylist.contains(e.target) && e.target !== volIconPlaylist && !volIconPlaylist.contains(e.target)) {
    popoverPlaylist.classList.remove("show");
  }
});

[popoverMain, popoverPlaylist].forEach((p) => {
  p.addEventListener("click", (e) => e.stopPropagation());
});

openPlaylistBtn.addEventListener("click", () => {
  playlistPanel.classList.add("open");
  playerMainContainer.classList.add("hidden-bg");
});

closePlaylistBtn.addEventListener("click", () => {
  playlistPanel.classList.remove("open");
  playerMainContainer.classList.remove("hidden-bg");
  popoverPlaylist.classList.remove("show");
});

async function cargarCancionesGuardadas() {
  const estructuraGuardada = await localforage.getItem("playlist_structure");
  
  if (estructuraGuardada && estructuraGuardada.length > 0) {
    for (const song of estructuraGuardada) {
      const fileBlob = await localforage.getItem(song.fileKey);
      if (fileBlob) {
        song.src = URL.createObjectURL(fileBlob);
        songs.push(song);
      }
    }
    renderPlaylist();
    loadSong(0);
  }
}

cargarCancionesGuardadas();
updateVolIcons();