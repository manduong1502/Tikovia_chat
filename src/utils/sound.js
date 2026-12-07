// Bộ phát âm thanh thông báo, nhạc chuông & quản lý phiên âm thanh cuộc gọi chuẩn Mobile (iOS Safari / Android Chrome) & Desktop.
// Đảm bảo:
// 1. Tách riêng thẻ warmupAudio (mở khóa quyền phát) và chimeAudio (phát tiếng chuông WAV PCM âm lượng 100%) để không bao giờ tự cắt tiếng.
// 2. Không bao giờ chờ treo trên AudioContext.resume() khi chưa có cử chỉ chạm; trả về trạng thái phát thật (true/false) để Service Worker hỗ trợ phát chuông hệ thống khi cần.
// 3. Trên iOS (16.4+):
//    - Khi đổ chuông tin nhắn / cuộc gọi đến: bật tạm thời navigator.audioSession.type = 'playback' để phát to rõ
//      qua loa ngoài đáy máy KỂ CẢ KHI iPhone đang gạt nút Im lặng (Silent Mode), sau đó trả ngay về 'auto'.
//    - Khi bấm Gọi / Nghe máy / Ghi âm: dừng ngay mọi chuông, chuyển sang 'play-and-record' và chờ ngắn cho tiến trình
//      GPUProcess của WebKit đồng bộ xong phần cứng TRƯỚC khi gọi getUserMedia() -> vừa gọi mượt 100% vừa có chuông to!
//    - Khi kết thúc cuộc gọi: làm mới AudioContext & chimeAudioPool để khôi phục loa ngoài (tránh kẹt ở loa thoại nhỏ).

let sharedAudioCtx = null;
let wavDataUri = null;
let silentWavUri = null;
let chimeAudioPool = [];
let poolIndex = 0;
let isUnlockListenerAttached = false;
let isUserAudioUnlocked = false;
let callRingtoneInterval = null;
let isVoiceCallActive = false;
let isVoiceRecordActive = false;
let playbackResetTimer = null;
let lastPlaybackActivatedAt = 0;

function isCaptureActive() {
  return isVoiceCallActive || isVoiceRecordActive;
}

function clearPlaybackResetTimer() {
  if (playbackResetTimer) {
    clearTimeout(playbackResetTimer);
    playbackResetTimer = null;
  }
}

function isIOS() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function applyAudioSessionType(type) {
  try {
    if (typeof navigator !== 'undefined' && 'audioSession' in navigator && navigator.audioSession) {
      if (type === 'playback') {
        lastPlaybackActivatedAt = Date.now();
      }
      if (navigator.audioSession.type !== type) {
        navigator.audioSession.type = type;
      }
    }
  } catch (e) { }
}

/**
 * Bật tạm thời 'playback' trong thời gian ngắn để chuông tin nhắn phát ra loa ngoài iPhone (vượt qua nút gạt Im lặng),
 * rồi tự trả về 'auto' ngay khi tiếng chuông kết thúc.
 */
function pulseLoudspeakerPlayback(durationMs = 800) {
  if (isCaptureActive()) return;
  clearPlaybackResetTimer();
  applyAudioSessionType('playback');
  playbackResetTimer = setTimeout(() => {
    playbackResetTimer = null;
    if (!isCaptureActive() && !callRingtoneInterval) {
      applyAudioSessionType('auto');
    }
  }, durationMs);
}

/**
 * Dừng mọi luồng phát chuông đang chạy để nhường sạch phần cứng âm thanh cho getUserMedia trên iOS GPUProcess
 */
export function pauseAllChimePlayback() {
  clearPlaybackResetTimer();
  try {
    chimeAudioPool.forEach((a) => {
      try {
        if (!a.paused) a.pause();
      } catch (e) { }
    });
  } catch (e) { }
}

function notifyServiceWorkerAudioState(unlocked) {
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: unlocked ? 'CLIENT_AUDIO_UNLOCKED' : 'CLIENT_AUDIO_LOCKED'
      });
    }
  } catch (e) { }
}

export function isAudioUnlocked() {
  return isUserAudioUnlocked;
}

/**
 * Chuẩn bị phần cứng âm thanh iOS TRƯỚC khi gọi getUserMedia (Gọi thoại/Video hoặc Ghi âm):
 * Chuyển sang 'play-and-record' và chờ ngắn (55ms) nếu vừa ở chế độ 'playback' để GPUProcess của iOS kịp áp dụng,
 * triệt tiêu 100% lỗi "AudioSession category is not compatible with audio capture".
 */
export async function prepareIOSAudioForCapture(mode = 'call') {
  if (mode === 'record') {
    isVoiceRecordActive = true;
  } else {
    isVoiceCallActive = true;
  }
  if (callRingtoneInterval) {
    clearInterval(callRingtoneInterval);
    callRingtoneInterval = null;
  }
  pauseAllChimePlayback();

  const hasAudioSession =
    typeof navigator !== 'undefined' && 'audioSession' in navigator && Boolean(navigator.audioSession);
  if (hasAudioSession) {
    const prevType = navigator.audioSession.type;
    applyAudioSessionType('play-and-record');
    const recentlyInPlayback = Date.now() - lastPlaybackActivatedAt < 1500 || prevType === 'playback';
    await new Promise((r) => setTimeout(r, recentlyInPlayback ? 55 : 25));
  }
}

/**
 * Khôi phục loa ngoài chất lượng cao và làm mới bộ phát chuông sau khi kết thúc cuộc gọi / ghi âm trên iOS
 */
function resetPostCaptureAudioEngine() {
  if (isCaptureActive()) return;
  try {
    if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
      sharedAudioCtx.close().catch(() => { });
    }
  } catch (e) { }
  sharedAudioCtx = null;
  chimeAudioPool = [];

  if (isIOS()) {
    isUserAudioUnlocked = false;
    notifyServiceWorkerAudioState(false);
  }

  applyAudioSessionType('playback');
  clearPlaybackResetTimer();
  playbackResetTimer = setTimeout(() => {
    playbackResetTimer = null;
    if (!isCaptureActive() && !callRingtoneInterval) {
      applyAudioSessionType('auto');
    }
  }, 120);
}

export function setVoiceCallAudioMode(active) {
  isVoiceCallActive = Boolean(active);
  if (isVoiceCallActive) {
    pauseAllChimePlayback();
    applyAudioSessionType('play-and-record');
  } else if (!isCaptureActive()) {
    resetPostCaptureAudioEngine();
  }
}

export function setVoiceRecordingAudioMode(active) {
  isVoiceRecordActive = Boolean(active);
  if (isVoiceRecordActive) {
    pauseAllChimePlayback();
    applyAudioSessionType('play-and-record');
  } else if (!isCaptureActive()) {
    resetPostCaptureAudioEngine();
  }
}

/**
 * Tạo chuỗi WAV câm cực ngắn (46 bytes) dùng để mở khóa (unlock) thẻ <audio> ngay trong cử chỉ chạm
 */
export function getSilentWavDataUri() {
  if (silentWavUri) return silentWavUri;
  silentWavUri = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
  return silentWavUri;
}

/**
 * Mở khóa quyền tự động phát (autoplay) cho thẻ <audio>/<video> cuộc gọi ngay trong sự kiện click/tap của người dùng.
 */
export function primeMediaElement(mediaEl) {
  if (!mediaEl) return;
  try {
    if (!mediaEl.srcObject) {
      const prevMuted = mediaEl.muted;
      mediaEl.muted = true;
      mediaEl.src = getSilentWavDataUri();
      const p = mediaEl.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (!mediaEl.srcObject) {
            mediaEl.pause();
            mediaEl.removeAttribute('src');
            mediaEl.load();
          }
          mediaEl.muted = prevMuted;
        }).catch(() => {
          mediaEl.muted = prevMuted;
        });
      } else {
        mediaEl.muted = prevMuted;
      }
    } else {
      mediaEl.play().catch(() => { });
    }
  } catch (e) { }
}

/**
 * Tạo chuỗi Data URI định dạng WAV (16-bit PCM, 44.1kHz) cho tiếng chuông thông báo 2 nốt rõ ràng, vang trong ("Ding-Dong")
 */
function getNotificationWavDataUri() {
  if (wavDataUri) return wavDataUri;

  const sampleRate = 44100;
  const durationSeconds = 0.62;
  const numSamples = Math.floor(sampleRate * durationSeconds);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // WAV Header
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  // Tổng hợp âm thanh chuông đôi độ vang rõ (Note 1: 783.99Hz G5 -> Note 2: 1174.66Hz D6)
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;

    if (t < 0.17) {
      const env = Math.sin((Math.min(t, 0.01) / 0.01) * (Math.PI / 2)) * Math.exp(-t * 7.5);
      sample =
        (Math.sin(2 * Math.PI * 783.99 * t) * 0.74 +
          Math.sin(2 * Math.PI * 1567.98 * t) * 0.2 +
          Math.sin(2 * Math.PI * 2351.97 * t) * 0.06) *
        env;
    } else {
      const t2 = t - 0.17;
      const env2 = Math.sin((Math.min(t2, 0.01) / 0.01) * (Math.PI / 2)) * Math.exp(-t2 * 5.8);
      sample =
        (Math.sin(2 * Math.PI * 1174.66 * t2) * 0.76 +
          Math.sin(2 * Math.PI * 2349.32 * t2) * 0.18 +
          Math.sin(2 * Math.PI * 3523.98 * t2) * 0.06) *
        env2;
    }

    const clamped = Math.max(-1, Math.min(1, sample * 0.98));
    view.setInt16(44 + i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  wavDataUri = 'data:audio/wav;base64,' + window.btoa(binary);
  return wavDataUri;
}

function ensureChimePool() {
  if (typeof window === 'undefined') return [];
  if (chimeAudioPool.length === 0) {
    try {
      const silentUri = getSilentWavDataUri();
      const chimeUri = getNotificationWavDataUri();
      const ios = isIOS();
      for (let i = 0; i < 2; i++) {
        // Trên iOS WebKit: khởi tạo bằng WAV câm 0-sample để mở khoá ở chế độ KHÔNG TẮT TIẾNG (muted = false),
        // vì phát khi muted = true trên WebKit không mở khoá được quyền phát âm thanh thực sự!
        const a = new Audio(ios ? silentUri : chimeUri);
        a.preload = 'auto';
        a.playsInline = true;
        a.muted = false;
        a.volume = ios ? 0.01 : 1.0;
        a._hasRealSrc = !ios;
        chimeAudioPool.push(a);
      }
    } catch (e) { }
  }
  return chimeAudioPool;
}

function getOrCreateAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

/**
 * Mở khóa AudioContext & HTMLAudioElement bằng các sự kiện kích hoạt hợp lệ của trình duyệt
 * (touchend / pointerup / click / keydown — KHÔNG dùng touchstart vì Chrome chưa cấp userActivation lúc mới chạm tay).
 */
export function initAudioUnlock() {
  if (typeof window === 'undefined' || isUnlockListenerAttached) return;
  isUnlockListenerAttached = true;

  ensureChimePool();

  const validActivationEvents = ['touchend', 'pointerup', 'click', 'keydown'];

  function markUnlocked() {
    if (!isUserAudioUnlocked) {
      isUserAudioUnlocked = true;
      notifyServiceWorkerAudioState(true);
    }
  }

  function unlockAndResume() {
    try {
      if (isCaptureActive()) return;

      const ctx = getOrCreateAudioContext();
      if (ctx) {
        if (ctx.state === 'running') {
          markUnlocked();
        } else {
          ctx
            .resume()
            .then(() => {
              if (ctx.state === 'running') {
                const buffer = ctx.createBuffer(1, 1, 22050);
                const source = ctx.createBufferSource();
                source.buffer = buffer;
                source.connect(ctx.destination);
                source.start(0);
                markUnlocked();
              }
            })
            .catch(() => { });
        }
      }

      // Trên iOS WebKit: bắt buộc mở khoá từng phần tử HTMLAudioElement với muted = false (dùng WAV câm 46-byte không phát tiếng động),
      // sau khi play() thành công thì gán nguồn chuông WAV thật vào chính thẻ đó -> giữ trọn quyền phát 100% âm lượng!
      const pool = ensureChimePool();
      const realChimeUri = getNotificationWavDataUri();
      pool.forEach((a) => {
        if (a._unlocked || !a.paused) return;
        try {
          if (!a._hasRealSrc) {
            a.muted = false;
            a.volume = 0.01;
          } else {
            a.muted = true;
          }
          const p = a.play();
          if (p && typeof p.then === 'function') {
            p.then(() => {
              a.pause();
              if (!a._hasRealSrc) {
                a.src = realChimeUri;
                a._hasRealSrc = true;
                a.load();
              } else {
                try {
                  a.currentTime = 0;
                } catch (e) { }
              }
              a.muted = false;
              a.volume = 1.0;
              a._unlocked = true;
              markUnlocked();
            }).catch(() => {
              a.muted = false;
              a.volume = 1.0;
            });
          } else {
            a.muted = false;
            a.volume = 1.0;
          }
        } catch (e) {
          a.muted = false;
          a.volume = 1.0;
        }
      });
    } catch (e) { }
  }

  validActivationEvents.forEach((evt) =>
    window.addEventListener(evt, unlockAndResume, { capture: true, passive: true })
  );

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (!isCaptureActive() && !callRingtoneInterval) {
        applyAudioSessionType('auto');
      }
      const ctx = getOrCreateAudioContext();
      if (ctx && (ctx.state === 'suspended' || ctx.state === 'interrupted')) {
        ctx.resume().catch(() => { });
      }
      if (isUserAudioUnlocked) {
        notifyServiceWorkerAudioState(true);
      }
    }
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (isUserAudioUnlocked) {
        setTimeout(() => notifyServiceWorkerAudioState(true), 200);
      }
    });
  }
}

function playWebAudioNotes(ctx) {
  const now = ctx.currentTime;

  // Nốt 1 (G5 - 783.99Hz)
  const osc1 = ctx.createOscillator();
  const gain1 = ctx.createGain();
  osc1.type = 'triangle';
  osc1.frequency.setValueAtTime(783.99, now);
  gain1.gain.setValueAtTime(0.001, now);
  gain1.gain.linearRampToValueAtTime(0.65, now + 0.012);
  gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
  osc1.connect(gain1);
  gain1.connect(ctx.destination);
  osc1.start(now);
  osc1.stop(now + 0.2);

  // Nốt 2 (D6 - 1174.66Hz)
  const osc2 = ctx.createOscillator();
  const gain2 = ctx.createGain();
  osc2.type = 'sine';
  osc2.frequency.setValueAtTime(1174.66, now + 0.15);
  gain2.gain.setValueAtTime(0.001, now + 0.15);
  gain2.gain.linearRampToValueAtTime(0.75, now + 0.17);
  gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
  osc2.connect(gain2);
  gain2.connect(ctx.destination);
  osc2.start(now + 0.15);
  osc2.stop(now + 0.6);
}

async function tryPlayHtmlChime() {
  const realUri = getNotificationWavDataUri();
  try {
    const pool = ensureChimePool();
    const audio = pool.length > 0 ? pool[poolIndex++ % pool.length] : new Audio(realUri);
    if (!audio._hasRealSrc) {
      audio.src = realUri;
      audio._hasRealSrc = true;
    }
    audio.muted = false;
    audio.volume = 1.0;
    try {
      audio.currentTime = 0;
    } catch (e) { }
    await audio.play();
    audio._unlocked = true;
    return true;
  } catch (err) {
    try {
      const freshAudio = new Audio(realUri);
      freshAudio.playsInline = true;
      freshAudio.muted = false;
      freshAudio.volume = 1.0;
      await freshAudio.play();
      return true;
    } catch (e2) {
      return false;
    }
  }
}

/**
 * Phát âm thanh thông báo rõ ràng + rung nhẹ trên điện thoại khi có tin nhắn / công việc / nhắc hẹn mới.
 * Trả về Promise<boolean> (true = đã phát thành công trong trang, false = bị trình duyệt chặn do chưa chạm màn hình).
 */
export async function playNotificationChime() {
  if (typeof window === 'undefined') return false;
  if (isCaptureActive()) return false;

  // Bật loa ngoài 'playback' trong 800ms để phát chuông rõ trên iPhone kể cả khi nút gạt bên hông đang để Im lặng
  pulseLoudspeakerPlayback(800);

  try {
    if ('vibrate' in navigator && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) {
      navigator.vibrate([200, 100, 200]);
    }
  } catch (e) { }

  // 1. Ưu tiên phát WAV PCM qua HTMLAudioElement đã mở khoá trực tiếp
  const htmlPlayed = await tryPlayHtmlChime();
  if (htmlPlayed) {
    if (!isUserAudioUnlocked) {
      isUserAudioUnlocked = true;
      notifyServiceWorkerAudioState(true);
    }
    return true;
  }

  // 2. Dự phòng qua Web Audio API nếu AudioContext đang ở trạng thái 'running'
  try {
    const ctx = getOrCreateAudioContext();
    if (ctx) {
      if (ctx.state === 'running') {
        playWebAudioNotes(ctx);
        return true;
      }
      // Chờ tối đa 120ms (chống treo vô hạn khi chưa có cử chỉ chạm của người dùng)
      const resumed = await Promise.race([
        ctx.resume().then(() => ctx.state === 'running').catch(() => false),
        new Promise((r) => setTimeout(() => r(false), 120))
      ]);
      if (resumed && ctx.state === 'running') {
        playWebAudioNotes(ctx);
        return true;
      }
    }
  } catch (e) { }

  return false;
}

/**
 * Phát nhạc chuông lặp lại khi có cuộc gọi đến (isIncoming = true) hoặc âm chờ khi đang gọi đi (isIncoming = false)
 */
export function startCallRingtone(isIncoming = true, onAudioBlocked = null) {
  stopCallRingtone();
  if (typeof window === 'undefined') return;

  if (isIncoming && !isCaptureActive()) {
    clearPlaybackResetTimer();
    applyAudioSessionType('playback');
  }

  let reportedBlocked = false;

  const playPulse = async () => {
    if (isIncoming) {
      try {
        if ('vibrate' in navigator && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) {
          navigator.vibrate([500, 250, 500, 250, 500]);
        }
      } catch (e) { }
    }

    let playedWebAudio = false;
    try {
      const ctx = getOrCreateAudioContext();
      if (ctx && (ctx.state === 'suspended' || ctx.state === 'interrupted')) {
        await Promise.race([
          ctx.resume().catch(() => { }),
          new Promise((r) => setTimeout(r, 90))
        ]);
      }
      if (ctx && ctx.state === 'running') {
        const now = ctx.currentTime;
        if (isIncoming) {
          const notes = [783.99, 987.77, 1174.66];
          notes.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            const start = now + idx * 0.18;
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, start);
            gain.gain.setValueAtTime(0.001, start);
            gain.gain.linearRampToValueAtTime(0.55, start + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(start);
            osc.stop(start + 0.25);
          });
        } else {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(425, now);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.18, now + 0.03);
          gain.gain.setValueAtTime(0.18, now + 0.7);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.8);
        }
        playedWebAudio = true;
      }
    } catch (e) { }

    let playedHtml = false;
    if (isIncoming && (!playedWebAudio || isIOS())) {
      playedHtml = await tryPlayHtmlChime();
    }

    if (isIncoming && !playedWebAudio && !playedHtml && !reportedBlocked) {
      reportedBlocked = true;
      if (typeof onAudioBlocked === 'function') {
        onAudioBlocked();
      }
    }
  };

  playPulse();
  callRingtoneInterval = setInterval(playPulse, isIncoming ? 1900 : 3000);
}

export function stopCallRingtone() {
  if (callRingtoneInterval) {
    clearInterval(callRingtoneInterval);
    callRingtoneInterval = null;
  }
  clearPlaybackResetTimer();
  if (!isCaptureActive()) {
    applyAudioSessionType('auto');
  }
  try {
    if (
      typeof navigator !== 'undefined' &&
      'vibrate' in navigator &&
      (!navigator.userActivation || navigator.userActivation.hasBeenActive)
    ) {
      navigator.vibrate(0);
    }
  } catch (e) { }
}
