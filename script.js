/**
 * Professional Web Audio Pitch Shifter implementation
 * Based on Chris Wilson's phase-coherent dual-delay granular resynthesis
 */
function createFadeBuffer(context, activeTime, fadeTime) {
    const length1 = Math.floor(activeTime * context.sampleRate);
    const length2 = Math.floor((activeTime - 2 * fadeTime) * context.sampleRate);
    const length = length1 + length2;
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const p = buffer.getChannelData(0);
    const fadeLength = Math.floor(fadeTime * context.sampleRate);
    const fadeIndex1 = fadeLength;
    const fadeIndex2 = length1 - fadeLength;

    for (let i = 0; i < length1; ++i) {
        let value;
        if (i < fadeIndex1) {
            value = Math.sqrt(i / fadeLength);
        } else if (i >= fadeIndex2) {
            value = Math.sqrt(1 - (i - fadeIndex2) / fadeLength);
        } else {
            value = 1;
        }
        p[i] = value;
    }
    for (let i = length1; i < length; ++i) {
        p[i] = 0;
    }
    return buffer;
}

function createDelayTimeBuffer(context, activeTime, fadeTime, shiftUp) {
    const length1 = Math.floor(activeTime * context.sampleRate);
    const length2 = Math.floor((activeTime - 2 * fadeTime) * context.sampleRate);
    const length = length1 + length2;
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const p = buffer.getChannelData(0);

    for (let i = 0; i < length1; ++i) {
        if (shiftUp) {
            p[i] = (length1 - i) / length;
        } else {
            p[i] = i / length1;
        }
    }
    for (let i = length1; i < length; ++i) {
        p[i] = 0;
    }
    return buffer;
}

class Jungle {
    constructor(context) {
        this.context = context;
        this.input = context.createGain();
        this.output = context.createGain();

        this.bufferTime = 0.100;
        this.fadeTime = 0.050;
        this.delayTime = 0.100;

        const shiftDownBuffer = createDelayTimeBuffer(context, this.bufferTime, this.fadeTime, false);
        const shiftUpBuffer = createDelayTimeBuffer(context, this.bufferTime, this.fadeTime, true);

        this.mod1 = context.createBufferSource();
        this.mod2 = context.createBufferSource();
        this.mod3 = context.createBufferSource();
        this.mod4 = context.createBufferSource();

        this.mod1.buffer = shiftDownBuffer;
        this.mod2.buffer = shiftDownBuffer;
        this.mod3.buffer = shiftUpBuffer;
        this.mod4.buffer = shiftUpBuffer;

        this.mod1.loop = true;
        this.mod2.loop = true;
        this.mod3.loop = true;
        this.mod4.loop = true;

        this.mod1Gain = context.createGain();
        this.mod2Gain = context.createGain();
        this.mod3Gain = context.createGain();
        this.mod4Gain = context.createGain();
        this.mod3Gain.gain.value = 0;
        this.mod4Gain.gain.value = 0;

        this.mod1.connect(this.mod1Gain);
        this.mod2.connect(this.mod2Gain);
        this.mod3.connect(this.mod3Gain);
        this.mod4.connect(this.mod4Gain);

        this.modGain1 = context.createGain();
        this.modGain2 = context.createGain();

        this.delay1 = context.createDelay();
        this.delay2 = context.createDelay();

        this.mod1Gain.connect(this.modGain1);
        this.mod2Gain.connect(this.modGain2);
        this.mod3Gain.connect(this.modGain1);
        this.mod4Gain.connect(this.modGain2);

        this.modGain1.connect(this.delay1.delayTime);
        this.modGain2.connect(this.delay2.delayTime);

        const fadeBuffer = createFadeBuffer(context, this.bufferTime, this.fadeTime);
        this.fade1 = context.createBufferSource();
        this.fade2 = context.createBufferSource();
        this.fade1.buffer = fadeBuffer;
        this.fade2.buffer = fadeBuffer;
        this.fade1.loop = true;
        this.fade2.loop = true;

        this.mix1 = context.createGain();
        this.mix2 = context.createGain();
        this.mix1.gain.value = 0;
        this.mix2.gain.value = 0;

        this.fade1.connect(this.mix1.gain);
        this.fade2.connect(this.mix2.gain);

        this.input.connect(this.delay1);
        this.input.connect(this.delay2);
        this.delay1.connect(this.mix1);
        this.delay2.connect(this.mix2);
        this.mix1.connect(this.output);
        this.mix2.connect(this.output);

        const t = context.currentTime + 0.050;
        const t2 = t + this.bufferTime - this.fadeTime;
        this.mod1.start(t);
        this.mod2.start(t2);
        this.mod3.start(t);
        this.mod4.start(t2);
        this.fade1.start(t);
        this.fade2.start(t2);

        this.setPitchOffset(0);
    }

    setDelay(d) {
        this.modGain1.gain.setTargetAtTime(0.5 * d, this.context.currentTime, 0.010);
        this.modGain2.gain.setTargetAtTime(0.5 * d, this.context.currentTime, 0.010);
    }

    setPitchOffset(mult) {
        if (mult > 0) {
            this.mod1Gain.gain.value = 0;
            this.mod2Gain.gain.value = 0;
            this.mod3Gain.gain.value = 1;
            this.mod4Gain.gain.value = 1;
        } else {
            this.mod1Gain.gain.value = 1;
            this.mod2Gain.gain.value = 1;
            this.mod3Gain.gain.value = 0;
            this.mod4Gain.gain.value = 0;
        }
        this.setDelay(this.delayTime * Math.abs(mult));
    }
}

const player = document.getElementById('player');
const searchInput = document.getElementById('search-input');
const searchBtn = document.getElementById('search-btn');
const resultsSection = document.getElementById('results-section');
const resultsGrid = document.getElementById('results-grid');
const loader = document.getElementById('search-loader');
const playlistItems = document.getElementById('playlist-items');
const nowPlayingTitle = document.getElementById('now-playing-title');
const karaokeKnob = document.getElementById('karaoke-knob');
const labelGuide = document.getElementById('label-guide');
const labelSinging = document.getElementById('label-singing');

const exportBtn = document.getElementById('export-playlist-btn');
const importBtn = document.getElementById('import-playlist-btn');
const mascot = document.getElementById('floating-mascot');

const skipBtn = document.getElementById('skip-btn');
const volumeSlider = document.getElementById('volume-slider');
const clearPlaylistBtn = document.getElementById('clear-playlist-btn');

// Key change controls
const keyDownBtn = document.getElementById('key-down-btn');
const keyUpBtn = document.getElementById('key-up-btn');
const keyResetBtn = document.getElementById('key-reset-btn');
const keyDisplay = document.getElementById('key-display');

// New UI Elements
const tabBtns = document.querySelectorAll('.tab-btn');
const tabPanes = document.querySelectorAll('.tab-pane');
const nextSongText = document.getElementById('next-song-text');
const favoritesItems = document.getElementById('favorites-items');
const historyItems = document.getElementById('history-items');
const loadMoreContainer = document.getElementById('load-more-container');
const qrcodeImg = document.getElementById('qrcode-img');
const mobileUrlText = document.getElementById('mobile-url');
const mobileFab = document.getElementById('mobile-fab');
const mobilePopup = document.getElementById('mobile-access-popup');
const closeMobilePopup = document.getElementById('close-mobile-popup');
const mobileUrlLink = document.getElementById('mobile-url-link');
const copyMobileBtn = document.getElementById('copy-mobile-link');
const loadMoreBtn = document.getElementById('load-more-btn');

let playlist = [];
let favorites = JSON.parse(localStorage.getItem('karaoke_favorites') || '[]');
let history = JSON.parse(localStorage.getItem('karaoke_history') || '[]');
let currentIndex = -1;
let playRequestId = 0;
let lastSearchQuery = '';
let searchResultsOffset = 0;
let playbackMode = 'loop'; // 'loop', 'repeat', 'shuffle'

// Dragging state for FAB and Mascot
function makeDraggable(el) {
    let pos1 = 0, pos2 = 0, pos3 = 0, pos4 = 0;
    let startX = 0, startY = 0;
    let isPointerDown = false;
    let hasMoved = false;
    let activePointerId = null;

    el.addEventListener('pointerdown', dragPointerDown);
    el.addEventListener('click', (e) => {
        if (hasMoved) {
            e.preventDefault();
            e.stopPropagation();
            hasMoved = false;
        }
    }, true);

    function dragPointerDown(e) {
        // Don't drag if clicking buttons inside popups
        if (e.target.closest('button') || e.target.closest('a')) return;

        isPointerDown = true;
        hasMoved = false;
        activePointerId = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;
        pos3 = e.clientX;
        pos4 = e.clientY;

        document.addEventListener('pointerup', closeDragElement);
        document.addEventListener('pointercancel', closeDragElement);
        document.addEventListener('pointermove', elementDrag);
    }

    function elementDrag(e) {
        if (!isPointerDown) return;

        if (!hasMoved) {
            if (Math.hypot(e.clientX - startX, e.clientY - startY) <= 4) return;
            hasMoved = true;
            el.classList.add('dragging-mascot');
            el.style.transition = 'none';
            try {
                if (activePointerId !== null) el.setPointerCapture(activePointerId);
            } catch (_) {}
        }

        e.preventDefault();
        pos1 = pos3 - e.clientX;
        pos2 = pos4 - e.clientY;
        pos3 = e.clientX;
        pos4 = e.clientY;

        const newTop = el.offsetTop - pos2;
        const newLeft = el.offsetLeft - pos1;

        // Boundaries
        const margin = 10;
        const boundedTop = Math.max(margin, Math.min(window.innerHeight - el.offsetHeight - margin, newTop));
        const boundedLeft = Math.max(margin, Math.min(window.innerWidth - el.offsetWidth - margin, newLeft));

        el.style.top = boundedTop + "px";
        el.style.left = boundedLeft + "px";
        el.style.bottom = 'auto';
        el.style.right = 'auto';
    }

    function closeDragElement() {
        isPointerDown = false;
        el.classList.remove('dragging-mascot');
        try {
            if (activePointerId !== null && el.hasPointerCapture(activePointerId)) {
                el.releasePointerCapture(activePointerId);
            }
        } catch (_) {}
        activePointerId = null;
        document.removeEventListener('pointerup', closeDragElement);
        document.removeEventListener('pointercancel', closeDragElement);
        document.removeEventListener('pointermove', elementDrag);
        el.style.transition = '';
        if (hasMoved) {
            setTimeout(() => { hasMoved = false; }, 0);
        }
    }
}

const mobileWidget = document.getElementById('mobile-remote-widget');
if (mobileWidget) makeDraggable(mobileWidget);
if (mascot) makeDraggable(mascot);

// Tab Switching Logic
tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        const targetTab = btn.getAttribute('data-tab');

        tabBtns.forEach(b => b.classList.remove('active'));
        tabPanes.forEach(p => p.classList.remove('active'));

        btn.classList.add('active');
        document.getElementById(targetTab).classList.add('active');

        if (targetTab === 'favorites-tab') renderFavorites();
        if (targetTab === 'history-tab') renderHistory();
    });
});

// --- 雙播放引擎統一控制 (HTML5 Video + YouTube IFrame 備援) ---
let activePlayerMode = 'video'; // 'video' | 'iframe'
let ytPlayer = null;
let ytApiReady = false;
let ytApiLoading = false;
let currentPlayingVideoId = null;
let currentVocalMode = 'guide';

function loadYouTubeIframeAPI() {
    if (ytApiReady || ytApiLoading) return;
    ytApiLoading = true;
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
}

window.onYouTubeIframeAPIReady = function () {
    ytApiReady = true;
    if (activePlayerMode === 'iframe' && currentPlayingVideoId) {
        startIframeFallback(currentPlayingVideoId);
    }
};

function updateAudioFxVisibility(visible) {
    const group = document.getElementById('audio-fx-group');
    if (group) {
        group.style.display = visible ? 'flex' : 'none';
    }
    const topGroup = document.getElementById('top-audio-fx-actions');
    if (topGroup) {
        topGroup.style.display = visible ? 'inline-flex' : 'none';
    }
}

function startIframeFallback(videoId) {
    activePlayerMode = 'iframe';
    currentPlayingVideoId = videoId;
    updateAudioFxVisibility(false);
    player.pause();
    player.removeAttribute('src');
    player.style.display = 'none';
    const ytContainer = document.getElementById('yt-iframe-container');
    if (ytContainer) ytContainer.style.display = 'block';

    if (!window.YT || !window.YT.Player) {
        loadYouTubeIframeAPI();
        return;
    }

    const vol = Math.round((volumeSlider ? parseFloat(volumeSlider.value) : 1) * 100);
    if (ytPlayer && typeof ytPlayer.loadVideoById === 'function') {
        ytPlayer.setVolume(vol);
        ytPlayer.loadVideoById(videoId);
    } else {
        ytPlayer = new YT.Player('yt-player', {
            width: '100%',
            height: '100%',
            videoId: videoId,
            playerVars: {
                autoplay: 1,
                controls: 1,
                fs: 0,
                rel: 0,
                playsinline: 1,
            },
            events: {
                onReady: (e) => {
                    e.target.setVolume(vol);
                    e.target.playVideo();
                },
                onStateChange: (e) => {
                    if (e.data === YT.PlayerState.ENDED) {
                        playNext();
                    }
                    broadcastP2PState();
                },
            },
        });
    }
    broadcastP2PState();
}

function stopAllPlayers() {
    player.pause();
    player.removeAttribute('src');
    player.load();
    player.style.display = 'block';
    const ytContainer = document.getElementById('yt-iframe-container');
    if (ytContainer) ytContainer.style.display = 'none';
    updateAudioFxVisibility(false);
    if (ytPlayer && typeof ytPlayer.stopVideo === 'function') {
        try { ytPlayer.stopVideo(); } catch (e) {}
    }
    if (playlist.length === 0 && typeof showIntroStage === 'function') {
        showIntroStage(false);
    }
}

function togglePlayPauseAll() {
    if (activePlayerMode === 'iframe' && ytPlayer && typeof ytPlayer.getPlayerState === 'function') {
        const state = ytPlayer.getPlayerState();
        if (state === YT.PlayerState.PLAYING) ytPlayer.pauseVideo();
        else ytPlayer.playVideo();
    } else {
        if (player.paused) player.play().catch(() => {});
        else player.pause();
    }
    broadcastP2PState();
}

function setVolumeAll(level) {
    const num = Math.max(0, Math.min(1, parseFloat(level) || 0));
    player.volume = num;
    if (ytPlayer && typeof ytPlayer.setVolume === 'function') {
        try { ytPlayer.setVolume(Math.round(num * 100)); } catch (e) {}
    }
    if (volumeSlider) volumeSlider.value = num;
}

function seekByAll(delta) {
    if (activePlayerMode === 'iframe' && ytPlayer && typeof ytPlayer.getCurrentTime === 'function') {
        const target = Math.max(0, ytPlayer.getCurrentTime() + delta);
        ytPlayer.seekTo(target, true);
    } else {
        player.currentTime = Math.max(0, player.currentTime + delta);
    }
}

function seekToAll(time) {
    const t = Math.max(0, parseFloat(time) || 0);
    if (activePlayerMode === 'iframe' && ytPlayer && typeof ytPlayer.seekTo === 'function') {
        ytPlayer.seekTo(t, true);
    } else {
        player.currentTime = t;
    }
}

function getStatusObject() {
    let curTime = player.currentTime || 0;
    let dur = player.duration || 0;
    let isPlaying = !player.paused;
    if (activePlayerMode === 'iframe' && ytPlayer && typeof ytPlayer.getCurrentTime === 'function') {
        try {
            curTime = ytPlayer.getCurrentTime() || 0;
            dur = ytPlayer.getDuration() || 0;
            isPlaying = ytPlayer.getPlayerState() === YT.PlayerState.PLAYING;
        } catch (e) {}
    }
    return {
        currentTime: curTime,
        duration: dur,
        volume: player.volume,
        isPlaying: isPlaying,
        title: (currentIndex >= 0 && playlist[currentIndex]) ? playlist[currentIndex].title : '尚未播放歌曲',
        thumbnail: (currentIndex >= 0 && playlist[currentIndex]) ? playlist[currentIndex].thumbnail : '',
        playbackMode: playbackMode,
        pitchShift: typeof currentPitchShift !== 'undefined' ? currentPitchShift : 0,
        vocalMode: currentVocalMode,
        playerMode: activePlayerMode,
        supportsAudioFx: activePlayerMode === 'video',
        echoEnabled: isEchoEnabled,
        autoplayIdle: isAutoplayIdle,
    };
}

// --- 遠端遙控動作實作 (供 P2P 遙控器呼叫) ---
function js_add_to_playlist(item) {
    addToPlaylist(item, { skipDuplicateConfirm: true });
    switchTab('playlist-tab');
    broadcastP2PState();
}

function js_insert_next(index) {
    insertNextSong(index);
    broadcastP2PState();
}

function js_add_song_next(item) {
    addToPlaylist(item, { insertNext: true, skipDuplicateConfirm: true });
    switchTab('playlist-tab');
    broadcastP2PState();
}

function js_get_playlist() {
    return {
        playlist: playlist,
        currentIndex: currentIndex,
    };
}

function js_play_index(index) {
    playSong(index);
    broadcastP2PState();
}

function js_reorder_playlist(fromIdx, toIdx) {
    if (fromIdx === toIdx) return;
    const item = playlist.splice(fromIdx, 1)[0];
    playlist.splice(toIdx, 0, item);

    if (currentIndex === fromIdx) {
        currentIndex = toIdx;
    } else if (currentIndex > fromIdx && currentIndex <= toIdx) {
        currentIndex--;
    } else if (currentIndex < fromIdx && currentIndex >= toIdx) {
        currentIndex++;
    }

    renderPlaylist();
    updateNextSongPrompt();
    saveAppCache();
    broadcastP2PState();
}

function js_delete_from_playlist(index) {
    removeFromPlaylist(index);
    broadcastP2PState();
}

function js_toggle_play_pause() {
    togglePlayPauseAll();
}

function js_skip_song() {
    playNext();
    broadcastP2PState();
}

function js_update_pitch(delta) {
    updatePitchShift(delta);
    broadcastP2PState();
}

function js_reset_pitch() {
    currentPitchShift = 0;
    applyPitchShift();
    saveSongKeyPreference();
    broadcastP2PState();
}

function js_set_vocal_mode(mode) {
    currentVocalMode = mode;
    try { initAudio(); } catch (e) { }
    const isSinging = (mode === 'singing');
    updateModeUI(isSinging);

    if (!audioCtx) return;

    if (isSinging) {
        dryGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.1);
        wetGain.gain.setTargetAtTime(1, audioCtx.currentTime, 0.1);
    } else {
        dryGain.gain.setTargetAtTime(1, audioCtx.currentTime, 0.1);
        wetGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.1);
    }
    broadcastP2PState();
}

function js_set_volume(level) {
    setVolumeAll(level);
    broadcastP2PState();
}

function js_toggle_fullscreen() {
    const wrapper = document.getElementById('video-wrapper');
    if (!wrapper) return;

    const isPseudoNow = wrapper.classList.toggle('pseudo-fullscreen');
    document.body.classList.toggle('is-fullscreen-mode', isPseudoNow);
    const mascotEl = document.getElementById('floating-mascot');
    const fsBtn = document.getElementById('fullscreen-btn');
    const exitFsFab = document.getElementById('exit-fullscreen-fab');

    // 全螢幕時保留右下角掃碼點歌按鈕 (#mobile-remote-widget)，僅隱藏吉祥物
    if (isPseudoNow) {
        if (mascotEl) mascotEl.style.display = 'none';
        if (fsBtn) fsBtn.innerHTML = '<i class="fas fa-compress"></i> <span>退出全螢幕</span>';
        if (exitFsFab) exitFsFab.style.display = 'flex';
    } else {
        if (mascotEl) mascotEl.style.display = 'block';
        if (fsBtn) fsBtn.innerHTML = '<i class="fas fa-expand"></i> <span>全螢幕</span>';
        if (exitFsFab) exitFsFab.style.display = 'none';
    }

    try {
        if (isPseudoNow && !document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(() => {});
        } else if (!isPseudoNow && document.fullscreenElement) {
            document.exitFullscreen().catch(() => {});
        }
    } catch (e) {
        console.warn("Fullscreen API interaction failed:", e);
    }
}

document.addEventListener('fullscreenchange', () => {
    const wrapper = document.getElementById('video-wrapper');
    const mascotEl = document.getElementById('floating-mascot');
    const fsBtn = document.getElementById('fullscreen-btn');
    const exitFsFab = document.getElementById('exit-fullscreen-fab');
    if (!document.fullscreenElement && wrapper && wrapper.classList.contains('pseudo-fullscreen')) {
        wrapper.classList.remove('pseudo-fullscreen');
        document.body.classList.remove('is-fullscreen-mode');
        if (mascotEl) mascotEl.style.display = 'block';
        if (fsBtn) fsBtn.innerHTML = '<i class="fas fa-expand"></i> <span>全螢幕</span>';
        if (exitFsFab) exitFsFab.style.display = 'none';
    }
});

const fullscreenBtn = document.getElementById('fullscreen-btn');
if (fullscreenBtn) {
    fullscreenBtn.addEventListener('click', js_toggle_fullscreen);
}
const exitFullscreenFab = document.getElementById('exit-fullscreen-fab');
if (exitFullscreenFab) {
    exitFullscreenFab.addEventListener('click', js_toggle_fullscreen);
}

let neonFxRafId = null;
let neonFxActive = false;
let fxAnalyser = null;
let fxDataArray = null;
let smoothedEnergy = 0.25;

function updateNeonFxFrame(timestamp) {
    if (!neonFxActive) return;
    const wrapper = document.getElementById('video-wrapper');
    if (!wrapper) return;

    let rawEnergy = 0;
    const status = getStatusObject();
    const vol = Math.max(0.05, status.volume || 0);

    if (activePlayerMode === 'video' && fxAnalyser && fxDataArray && status.isPlaying) {
        fxAnalyser.getByteFrequencyData(fxDataArray);
        // 偏重低頻重拍前 8 個 bin，讓波動更有節奏感
        let sum = 0;
        const bins = Math.min(10, fxDataArray.length);
        for (let i = 0; i < bins; i++) {
            sum += fxDataArray[i];
        }
        rawEnergy = Math.min(1, (sum / (bins * 255)) * 1.45 * (0.4 + vol * 0.6));
    } else if (status.isPlaying) {
        // 相容模式或無音訊分析器時，依音量與多頻律動模擬重拍波動
        const t = timestamp * 0.004;
        const beat = Math.pow((Math.sin(t * 2.2) + 1) * 0.5, 2) * 0.55
            + ((Math.sin(t * 5.1) + 1) * 0.5) * 0.3
            + ((Math.cos(t * 1.3) + 1) * 0.5) * 0.15;
        rawEnergy = Math.min(1, beat * (0.25 + vol * 0.75));
    } else {
        // 暫停時柔和低能量呼吸
        rawEnergy = 0.12 + ((Math.sin(timestamp * 0.002) + 1) * 0.5) * 0.1;
    }

    // 快速上升、平滑衰減，呈現打擊樂鼓點感
    if (rawEnergy > smoothedEnergy) {
        smoothedEnergy = smoothedEnergy * 0.45 + rawEnergy * 0.55;
    } else {
        smoothedEnergy = smoothedEnergy * 0.86 + rawEnergy * 0.14;
    }

    // 全光譜彩虹色相隨時間與音量能量連續流動 (0° ~ 360°)
    const hueShift = (timestamp * 0.06 + smoothedEnergy * 120) % 360;
    wrapper.style.setProperty('--fx-energy', smoothedEnergy.toFixed(3));
    wrapper.style.setProperty('--fx-hue', hueShift.toFixed(1));

    neonFxRafId = requestAnimationFrame(updateNeonFxFrame);
}

function js_toggle_performance_fx() {
    const wrapper = document.getElementById('video-wrapper');
    if (wrapper) {
        const isOn = wrapper.classList.toggle('performance-fx');
        neonFxActive = isOn;
        const topFxBtn = document.getElementById('top-fx-btn');
        if (topFxBtn) topFxBtn.classList.toggle('active-feature', isOn);

        if (isOn) {
            if (neonFxRafId) cancelAnimationFrame(neonFxRafId);
            neonFxRafId = requestAnimationFrame(updateNeonFxFrame);
        } else {
            if (neonFxRafId) cancelAnimationFrame(neonFxRafId);
            neonFxRafId = null;
        }
    }
}

function js_get_status() {
    return getStatusObject();
}

function js_seek(delta) {
    seekByAll(delta);
}

function js_seek_to(time) {
    seekToAll(time);
}

function js_toggle_qr() {
    if (mobilePopup) {
        mobilePopup.classList.toggle('active');
        mobilePopup.classList.remove('minimized');
    }
}

// --- P2P WebRTC 主機端 (PeerJS，支援跨網域/跨網路遠端點歌與遙控) ---
let hostPeer = null;
let p2pRoomCode = '';
const p2pConnections = new Set();

function generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
}

function updateP2PStatusUI(html, color = '#03dac6') {
    const badge = document.getElementById('p2p-status-badge');
    if (badge) {
        badge.innerHTML = html;
        badge.style.color = color;
    }
}

function updateRoomUI(baseOrigin) {
    const codeEl = document.getElementById('p2p-room-code');
    if (codeEl) codeEl.innerText = p2pRoomCode;

    let origin = baseOrigin || location.origin;
    let basePath = location.pathname.replace(/[^/]*$/, '');
    if (location.protocol === 'file:') {
        origin = '';
    }
    const mobileUrl = origin
        ? `${origin}${basePath}mobile.html?room=${p2pRoomCode}`
        : `mobile.html?room=${p2pRoomCode}`;

    if (mobileUrlLink) {
        mobileUrlLink.innerText = mobileUrl;
        mobileUrlLink.href = mobileUrl;
    }
    if (qrcodeImg && origin) {
        qrcodeImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(mobileUrl)}`;
    }
}

function broadcastP2PState() {
    if (p2pConnections.size === 0) return;
    const payload = {
        type: 'state_sync',
        playlist: playlist,
        currentIndex: currentIndex,
        status: getStatusObject(),
    };
    p2pConnections.forEach((conn) => {
        if (conn.open) {
            try { conn.send(payload); } catch (e) {}
        }
    });
}

async function handleP2PMessage(conn, msg) {
    if (!msg || !msg.type) return;

    switch (msg.type) {
        case 'auth': {
            const savedPass = localStorage.getItem('karaoke_admin_pass') || '';
            const ok = (savedPass === '' || msg.pwd === savedPass);
            if (ok) conn._isAdmin = true;
            conn.send({
                type: 'auth_result',
                ok: ok,
                needPassword: savedPass !== '',
            });
            break;
        }
        case 'get_state':
        case 'get_playlist':
        case 'get_status': {
            conn.send({
                type: 'state_sync',
                playlist: playlist,
                currentIndex: currentIndex,
                status: getStatusObject(),
            });
            break;
        }
        case 'search': {
            try {
                const query = (msg.query || '').trim();
                let results = [];
                if (YouTubeClient.extractYouTubeId(query)) {
                    const info = await YouTubeClient.getVideoInfo(query);
                    if (info) results = [info];
                } else {
                    results = await YouTubeClient.searchYouTube(query, msg.count || 20);
                }
                conn.send({ type: 'search_result', reqId: msg.reqId, results });
            } catch (e) {
                conn.send({ type: 'search_result', reqId: msg.reqId, results: [], error: e.message });
            }
            break;
        }
        case 'add_song': {
            if (msg.item) js_add_to_playlist(msg.item);
            break;
        }
        case 'add_song_next': {
            if (msg.item) js_add_song_next(msg.item);
            break;
        }
        case 'insert_next': {
            if (typeof msg.index === 'number') js_insert_next(msg.index);
            break;
        }
        case 'danmaku': {
            spawnDanmaku(msg.text || '', msg.icon || 'fas fa-bolt', msg.color || '#bb86fc');
            break;
        }
        case 'toggle_echo': {
            toggleEchoMode();
            break;
        }
        case 'toggle_autoplay_idle': {
            toggleAutoplayIdle();
            break;
        }
        case 'play_index': {
            if (typeof msg.index === 'number') js_play_index(msg.index);
            break;
        }
        case 'reorder': {
            if (typeof msg.from === 'number' && typeof msg.to === 'number') {
                js_reorder_playlist(msg.from, msg.to);
            }
            break;
        }
        case 'delete': {
            if (typeof msg.index === 'number') js_delete_from_playlist(msg.index);
            break;
        }
        case 'play_pause':
            js_toggle_play_pause();
            break;
        case 'skip':
            js_skip_song();
            break;
        case 'update_pitch':
            js_update_pitch(Number(msg.delta) || 0);
            break;
        case 'reset_pitch':
            js_reset_pitch();
            break;
        case 'set_vocal_mode':
            if (msg.mode === 'guide' || msg.mode === 'singing') js_set_vocal_mode(msg.mode);
            break;
        case 'set_volume':
            js_set_volume(msg.level);
            break;
        case 'toggle_fullscreen':
            js_toggle_fullscreen();
            break;
        case 'toggle_fx':
            js_toggle_performance_fx();
            break;
        case 'toggle_qr':
            js_toggle_qr();
            break;
        case 'set_playback_mode':
            if (msg.mode) js_set_playback_mode(msg.mode);
            break;
        case 'seek':
            js_seek(Number(msg.delta) || 0);
            break;
        case 'seek_to':
            js_seek_to(Number(msg.time) || 0);
            break;
    }
}

async function initP2PHost(forceNewRoom = false) {
    if (typeof Peer === 'undefined') {
        updateP2PStatusUI('遠端服務未載入', '#cf6679');
        return;
    }

    const storedRoom = isCacheEnabled()
        ? localStorage.getItem('karaoke_room_code')
        : sessionStorage.getItem('karaoke_room_code');

    if (forceNewRoom || !storedRoom) {
        p2pRoomCode = generateRoomCode();
        if (isCacheEnabled()) localStorage.setItem('karaoke_room_code', p2pRoomCode);
        sessionStorage.setItem('karaoke_room_code', p2pRoomCode);
    } else {
        p2pRoomCode = storedRoom;
    }

    let baseOrigin = location.origin;
    // 若在本機 localhost 且有後端，嘗試取得區網 IP 方便手機掃碼
    if ((location.hostname === 'localhost' || location.hostname === '127.0.0.1') && await YouTubeClient.checkBackend()) {
        try {
            const res = await fetch('/api/local_ip');
            if (res.ok) {
                const data = await res.json();
                if (data.ip && data.ip !== '127.0.0.1') {
                    baseOrigin = `${location.protocol}//${data.ip}${location.port ? ':' + location.port : ''}`;
                }
            }
        } catch (e) {}
    }

    updateRoomUI(baseOrigin);
    updateP2PStatusUI('連線中...', '#ffb74d');

    if (hostPeer) {
        try { hostPeer.destroy(); } catch (e) {}
        p2pConnections.clear();
    }

    const peerId = `karaoke-shen-room-${p2pRoomCode}`;
    hostPeer = new Peer(peerId, {
        debug: 1,
        config: {
            iceServers: [
                { urls: 'stun:stun.l.google.com:19302' },
                { urls: 'stun:stun1.l.google.com:19302' },
            ],
        },
    });

    hostPeer.on('open', () => {
        updateP2PStatusUI('<i class="fas fa-link"></i> (0 臺)', '#03dac6');
    });

    hostPeer.on('connection', (conn) => {
        p2pConnections.add(conn);
        updateP2PStatusUI(`<i class="fas fa-link"></i> (${p2pConnections.size} 臺)`, '#03dac6');

        conn.on('open', () => {
            conn.send({
                type: 'state_sync',
                playlist: playlist,
                currentIndex: currentIndex,
                status: getStatusObject(),
            });
        });

        conn.on('data', (data) => handleP2PMessage(conn, data));

        conn.on('close', () => {
            p2pConnections.delete(conn);
            updateP2PStatusUI(
                `<i class="fas fa-link"></i> (${p2pConnections.size} 臺)`,
                '#03dac6'
            );
        });
    });

    hostPeer.on('error', (err) => {
        console.warn('P2P Host error:', err);
        if (err && err.type === 'unavailable-id') {
            initP2PHost(true);
        } else {
            updateP2PStatusUI('連線重試中', '#cf6679');
        }
    });

    hostPeer.on('disconnected', () => {
        if (hostPeer && !hostPeer.destroyed) {
            try { hostPeer.reconnect(); } catch (e) {}
        }
    });
}

// 有手機連線時每 1.5 秒推播播放進度
setInterval(() => {
    if (p2pConnections.size > 0) broadcastP2PState();
}, 1500);

const refreshRoomBtn = document.getElementById('refresh-room-btn');
if (refreshRoomBtn) {
    refreshRoomBtn.addEventListener('click', () => initP2PHost(true));
}

initP2PHost();

// Mobile Widget Logic
if (mobileFab) {
    mobileFab.addEventListener('click', () => {
        // If already active and NOT minimized, we can either minimize or close.
        // The user specifically asked to "收" (close/collapse) by clicking the ball.
        if (mobilePopup.classList.contains('active')) {
            mobilePopup.classList.remove('active');
        } else {
            mobilePopup.classList.add('active');
            mobilePopup.classList.remove('minimized');
        }
    });
}

if (closeMobilePopup) {
    closeMobilePopup.addEventListener('click', (e) => {
        e.stopPropagation();
        mobilePopup.classList.remove('active');
    });
}

if (copyMobileBtn) {
    copyMobileBtn.addEventListener('click', () => {
        const url = mobileUrlLink.innerText;
        navigator.clipboard.writeText(url).then(() => {
            const originalIcon = copyMobileBtn.innerHTML;
            copyMobileBtn.innerHTML = '<i class="fas fa-check" style="color: var(--secondary-color)"></i>';
            setTimeout(() => {
                copyMobileBtn.innerHTML = originalIcon;
            }, 2000);
        });
    });
}

function switchTab(tabId) {
    const btn = document.querySelector(`.tab-btn[data-tab="${tabId}"]`);
    if (btn) btn.click();
}

function saveFavorites() {
    localStorage.setItem('karaoke_favorites', JSON.stringify(favorites));
}

function saveHistory() {
    localStorage.setItem('karaoke_history', JSON.stringify(history));
}

function addToHistory(item) {
    // Remove if already exists (to move to top)
    history = history.filter(i => i.id !== item.id);
    history.unshift(item);
    if (history.length > 100) history.pop(); // Keep last 100
    saveHistory();
}

function toggleFavorite(item, e) {
    if (e) e.stopPropagation();
    const index = favorites.findIndex(f => f.id === item.id);
    if (index === -1) {
        favorites.push(item);
    } else {
        favorites.splice(index, 1);
    }
    saveFavorites();
    renderPlaylist();
    renderFavorites();
    // Update any icons in search results too if they are visible
    updateFavoriteIcons();
}

function updateFavoriteIcons() {
    const allFavBtns = document.querySelectorAll('.fav-btn');
    allFavBtns.forEach(btn => {
        const id = btn.getAttribute('data-id');
        const isFav = favorites.some(f => f.id === id);
        if (isFav) {
            btn.classList.add('active');
            btn.innerHTML = '<i class="fas fa-heart"></i>';
        } else {
            btn.classList.remove('active');
            btn.innerHTML = '<i class="far fa-heart"></i>';
        }
    });
}

function logDebug(msg) {
    // Only console log now that the debug UI is removed
    console.log(`[DEBUG] ${msg}`);
}

// Web Audio API Context
let audioCtx;
let source;
let pitchShifter;
let directGain;
let pitchGain;
let audioBus;
let currentPitchShift = 0;
let splitter;
let merger;
let leftGain;
let rightGain;
let inverter;
let dryGain; // Original audio gain
let wetGain; // Processed audio gain
let echoDryGain;
let echoWetGain;
let reverbConvolver;
let isEchoEnabled = false;
let isAutoplayIdle = false;

function createReverbBuffer(context, duration = 1.6, decay = 2.6) {
    const sampleRate = context.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const impulse = context.createBuffer(2, length, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
        const channelData = impulse.getChannelData(ch);
        for (let i = 0; i < length; i++) {
            channelData[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
        }
    }
    return impulse;
}

function playDingDong() {
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        const ctx = audioCtx || new Ctx();
        if (ctx.state === 'suspended') return;
        const now = ctx.currentTime;
        const freqs = [1046.5, 783.99]; // C6 -> G5
        freqs.forEach((f, idx) => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(f, now + idx * 0.14);
            g.gain.setValueAtTime(0.001, now + idx * 0.14);
            g.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.14 + 0.02);
            g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.35);
            osc.connect(g);
            g.connect(ctx.destination);
            osc.start(now + idx * 0.14);
            osc.stop(now + idx * 0.14 + 0.38);
        });
    } catch (e) {}
}

function toggleEchoMode() {
    isEchoEnabled = !isEchoEnabled;
    const btn = document.getElementById('echo-toggle-btn');
    if (btn) btn.classList.toggle('active-feature', isEchoEnabled);
    try { initAudio(); } catch (e) {}
    if (audioCtx && echoWetGain) {
        echoWetGain.gain.setTargetAtTime(isEchoEnabled ? 0.42 : 0, audioCtx.currentTime, 0.08);
    }
    broadcastP2PState();
}

function toggleAutoplayIdle() {
    isAutoplayIdle = !isAutoplayIdle;
    const btn = document.getElementById('autoplay-idle-btn');
    if (btn) btn.classList.toggle('active-feature', isAutoplayIdle);
    const topAutoBtn = document.getElementById('top-autoplay-btn');
    if (topAutoBtn) topAutoBtn.classList.toggle('active-feature', isAutoplayIdle);
    saveAppCache();
    broadcastP2PState();
}

function saveSongKeyPreference() {
    if (!currentPlayingVideoId) return;
    try {
        const map = JSON.parse(localStorage.getItem('karaoke_song_keys') || '{}');
        map[currentPlayingVideoId] = currentPitchShift;
        localStorage.setItem('karaoke_song_keys', JSON.stringify(map));
    } catch (e) {}
}

function restoreSongKeyPreference(videoId) {
    try {
        const map = JSON.parse(localStorage.getItem('karaoke_song_keys') || '{}');
        const saved = typeof map[videoId] === 'number' ? map[videoId] : 0;
        currentPitchShift = saved;
        applyPitchShift();
    } catch (e) {
        currentPitchShift = 0;
        applyPitchShift();
    }
}

function spawnDanmaku(text, iconClass = 'fas fa-bolt', color = '#bb86fc') {
    const layer = document.getElementById('danmaku-layer');
    if (!layer) return;
    const el = document.createElement('div');
    el.className = 'danmaku-item';
    const topPct = 10 + Math.floor(Math.random() * 68);
    el.style.top = `${topPct}%`;
    el.style.color = color || '#ffffff';

    const icon = document.createElement('i');
    icon.className = iconClass || 'fas fa-bolt';
    el.appendChild(icon);

    if (text) {
        const span = document.createElement('span');
        span.innerText = text;
        el.appendChild(span);
    }

    layer.appendChild(el);
    setTimeout(() => {
        el.remove();
    }, 6200);
}

const echoToggleBtn = document.getElementById('echo-toggle-btn');
if (echoToggleBtn) echoToggleBtn.addEventListener('click', toggleEchoMode);

const autoplayIdleBtn = document.getElementById('autoplay-idle-btn');
if (autoplayIdleBtn) autoplayIdleBtn.addEventListener('click', toggleAutoplayIdle);

document.querySelectorAll('#pc-search-tags .search-tag-btn').forEach((tagBtn) => {
    tagBtn.addEventListener('click', () => {
        const tag = tagBtn.getAttribute('data-tag');
        if (!tag) return;
        const cur = searchInput.value.trim();
        if (!cur.includes(tag)) {
            searchInput.value = cur ? `${cur} ${tag}` : tag;
        }
        if (cur) searchBtn.click();
        else searchInput.focus();
    });
});

const copyRoomCodeBtn = document.getElementById('copy-room-code-btn');
if (copyRoomCodeBtn) {
    copyRoomCodeBtn.addEventListener('click', () => {
        if (!p2pRoomCode) return;
        navigator.clipboard.writeText(p2pRoomCode).then(() => {
            showToast({ title: `房號 ${p2pRoomCode} 已複製` }, '複製成功');
        }).catch(() => {});
    });
}

const shareMobileLinkBtn = document.getElementById('share-mobile-link');
if (shareMobileLinkBtn) {
    shareMobileLinkBtn.addEventListener('click', async () => {
        const url = mobileUrlLink ? mobileUrlLink.href : location.href;
        if (navigator.share) {
            try {
                await navigator.share({
                    title: '卡拉OK神歡唱系統 - 手機點歌',
                    text: `快來一起點歌！房間代碼：${p2pRoomCode}`,
                    url: url,
                });
                return;
            } catch (e) {}
        }
        if (navigator.clipboard) {
            navigator.clipboard.writeText(url).then(() => {
                showToast({ title: '邀請連結已複製，快傳給朋友吧！' }, '複製成功');
            }).catch(() => {});
        }
    });
}

async function initAudio() {
    if (audioCtx) {
        if (audioCtx.state === 'suspended') {
            await audioCtx.resume();
            console.log("AudioContext resumed");
        }
        return;
    }

    console.log("Initializing audio system...");
    try {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        source = audioCtx.createMediaElementSource(player);

        if (typeof Jungle === 'undefined') {
            console.error("Jungle class is not defined!");
            return;
        }

        pitchShifter = new Jungle(audioCtx);

        directGain = audioCtx.createGain();
        pitchGain = audioCtx.createGain();
        audioBus = audioCtx.createGain();

        dryGain = audioCtx.createGain();
        wetGain = audioCtx.createGain();

        dryGain.gain.value = 1;
        wetGain.gain.value = 0;

        // Bypass routing (for original pitch: 100% pristine studio sound, 0 distortion)
        source.connect(directGain);
        directGain.connect(audioBus);

        // Pitch shift routing (active when pitch != 0)
        source.connect(pitchShifter.input);
        pitchShifter.output.connect(pitchGain);
        pitchGain.connect(audioBus);

        // Guide Mode: normal stereo output -> Echo bus
        const postVocalBus = audioCtx.createGain();
        echoDryGain = audioCtx.createGain();
        echoWetGain = audioCtx.createGain();
        echoDryGain.gain.value = 1;
        echoWetGain.gain.value = isEchoEnabled ? 0.42 : 0;

        reverbConvolver = audioCtx.createConvolver();
        reverbConvolver.buffer = createReverbBuffer(audioCtx);

        fxAnalyser = audioCtx.createAnalyser();
        fxAnalyser.fftSize = 64;
        fxDataArray = new Uint8Array(fxAnalyser.frequencyBinCount);
        postVocalBus.connect(fxAnalyser);

        postVocalBus.connect(echoDryGain);
        echoDryGain.connect(audioCtx.destination);
        postVocalBus.connect(reverbConvolver);
        reverbConvolver.connect(echoWetGain);
        echoWetGain.connect(audioCtx.destination);

        audioBus.connect(dryGain);
        dryGain.connect(postVocalBus);

        // Singing Mode: center channel vocal cancellation
        splitter = audioCtx.createChannelSplitter(2);
        merger = audioCtx.createChannelMerger(2);
        inverter = audioCtx.createGain();
        inverter.gain.value = -1;

        audioBus.connect(splitter);
        splitter.connect(merger, 0, 0);
        splitter.connect(inverter, 1);
        inverter.connect(merger, 0, 0);
        splitter.connect(merger, 0, 1);
        inverter.connect(merger, 0, 1);

        const boost = audioCtx.createGain();
        boost.gain.value = 1.5;
        merger.connect(boost);
        boost.connect(wetGain);
        wetGain.connect(postVocalBus);

        // Apply pitch shift gain states
        applyPitchShift();

        if (audioCtx.state === 'suspended') await audioCtx.resume();
        console.log("Audio system initialized successfully");
    } catch (err) {
        console.error("Audio init error:", err);
    }
}

searchBtn.addEventListener('click', async () => {
    const query = searchInput.value.trim();
    if (!query) return;

    lastSearchQuery = query;
    searchResultsOffset = 0;
    loader.style.display = 'block';
    searchBtn.disabled = true;

    try {
        if (YouTubeClient.extractYouTubeId(query)) {
            // Direct URL or Video ID
            const videoInfo = await YouTubeClient.getVideoInfo(query);
            if (videoInfo) {
                addToPlaylist(videoInfo);
                searchInput.value = '';
                switchTab('playlist-tab');
                broadcastP2PState();
            } else {
                alert('無法獲取影片資訊，請檢查網址是否正確。');
            }
        } else {
            // Search keyword
            const results = await YouTubeClient.searchYouTube(query, 20);
            if (results && results.length > 0) {
                displayResults(results);
                switchTab('search-tab');
            } else {
                alert('找不到相關結果（若公開搜尋節點忙碌，可直接貼上 YouTube 網址點歌）。');
            }
        }
    } catch (err) {
        console.error('Search error:', err);
        alert('搜尋發生系統錯誤：' + err.message);
    } finally {
        loader.style.display = 'none';
        searchBtn.disabled = false;
    }
});

loadMoreBtn.addEventListener('click', async () => {
    if (!lastSearchQuery) return;

    searchResultsOffset += 20;
    loader.style.display = 'block';
    loadMoreBtn.disabled = true;

    try {
        const results = await YouTubeClient.searchYouTube(lastSearchQuery, searchResultsOffset + 20);
        if (results && results.length > searchResultsOffset) {
            displayResults(results, true); // true means append
        } else {
            alert('沒有更多結果了。');
            loadMoreContainer.style.display = 'none';
        }
    } catch (err) {
        console.error('Load more error:', err);
    } finally {
        loader.style.display = 'none';
        loadMoreBtn.disabled = false;
    }
});

function displayResults(results, append = false) {
    if (!append) resultsGrid.innerHTML = '';

    results.forEach(item => {
        const isFav = favorites.some(f => f.id === item.id);
        const card = document.createElement('div');
        card.className = 'result-card fade-in';
        card.innerHTML = `
            <img src="${item.thumbnail}" alt="${item.title}">
            <div class="info">
                <div class="title">${item.title}</div>
            </div>
            <div class="fav-btn ${isFav ? 'active' : ''}" data-id="${item.id}">
                <i class="${isFav ? 'fas' : 'far'} fa-heart"></i>
            </div>
        `;

        card.onclick = (e) => {
            if (e.target.closest('.fav-btn')) return;
            addToPlaylist(item);
        };

        card.querySelector('.fav-btn').onclick = (e) => {
            toggleFavorite(item, e);
        };

        resultsGrid.appendChild(card);
    });

    // Show load more if needed
    if (results.length >= 20) {
        loadMoreContainer.style.display = 'block';
    } else {
        loadMoreContainer.style.display = 'none';
    }
}

// Volume control
volumeSlider.addEventListener('input', (e) => {
    setVolumeAll(e.target.value);
    saveAppCache();
});

// Skip button
skipBtn.addEventListener('click', () => {
    playNext();
});

// Key change controls
keyDownBtn.addEventListener('click', () => {
    updatePitchShift(-1);
});

keyUpBtn.addEventListener('click', () => {
    updatePitchShift(1);
});

keyResetBtn.addEventListener('click', () => {
    currentPitchShift = 0;
    applyPitchShift();
    saveSongKeyPreference();
    broadcastP2PState();
});

function updatePitchShift(delta) {
    try { initAudio(); } catch (e) { }
    currentPitchShift = Math.max(-12, Math.min(12, currentPitchShift + delta));
    applyPitchShift();
    saveSongKeyPreference();
    broadcastP2PState();
}

function applyPitchShift() {
    if (audioCtx && directGain && pitchGain) {
        if (currentPitchShift === 0) {
            // Pure original bypass: 100% studio quality, 0 distortion
            directGain.gain.setValueAtTime(1, audioCtx.currentTime);
            pitchGain.gain.setValueAtTime(0, audioCtx.currentTime);
        } else {
            // Pitch shift mode
            directGain.gain.setValueAtTime(0, audioCtx.currentTime);
            pitchGain.gain.setValueAtTime(1, audioCtx.currentTime);
            if (pitchShifter) {
                pitchShifter.setPitchOffset(currentPitchShift / 12);
            }
        }
    } else if (pitchShifter) {
        pitchShifter.setPitchOffset(currentPitchShift / 12);
    }

    // Update text display
    if (currentPitchShift === 0) {
        keyDisplay.innerText = '原調';
        keyDisplay.style.color = '#fff';
        keyDisplay.style.textShadow = '0 0 10px rgba(187, 134, 252, 0.8)';
    } else if (currentPitchShift > 0) {
        keyDisplay.innerText = `♯ ${currentPitchShift}`;
        keyDisplay.style.color = '#fff';
        keyDisplay.style.textShadow = '0 0 10px rgba(187, 134, 252, 0.8)';
    } else {
        keyDisplay.innerText = `♭ ${Math.abs(currentPitchShift)}`;
        keyDisplay.style.color = '#fff';
        keyDisplay.style.textShadow = '0 0 10px rgba(187, 134, 252, 0.8)';
    }

    const topKeyResetBtn = document.getElementById('top-key-reset-btn');
    if (topKeyResetBtn) {
        if (currentPitchShift === 0) {
            topKeyResetBtn.innerText = '原調';
            topKeyResetBtn.classList.remove('active-feature');
        } else if (currentPitchShift > 0) {
            topKeyResetBtn.innerText = `♯${currentPitchShift}`;
            topKeyResetBtn.classList.add('active-feature');
        } else {
            topKeyResetBtn.innerText = `♭${Math.abs(currentPitchShift)}`;
            topKeyResetBtn.classList.add('active-feature');
        }
    }

    // Update visual scale (assuming 11 dots, index 5 is center)
    const dots = document.querySelectorAll('.scale-dot');
    dots.forEach((dot, idx) => {
        dot.classList.remove('active');
        // If currentPitchShift > 0 (升), visual should move to the side of the 升 button (Left in our new layout)
        // If currentPitchShift < 0 (降), visual should move to the side of the 降 button (Right in our new layout)
        // Our layout is: [升] [Display] [降]
        // So 升 is Left (idx < 5), 降 is Right (idx > 5)
        // Offset: -currentPitchShift because 升 (positive) is Left (negative index offset from center)
        const visualOffset = Math.max(-5, Math.min(5, -currentPitchShift));
        if (idx === 5 + visualOffset) {
            dot.classList.add('active');
        }
    });
}

// Clear playlist
clearPlaylistBtn.addEventListener('click', () => {
    if (confirm('確定要清空待播清單嗎？')) {
        playlist = [];
        currentIndex = -1;
        stopAllPlayers();
        nowPlayingTitle.innerText = '尚未播放歌曲';
        renderPlaylist();
        saveAppCache();
        broadcastP2PState();
    }
});

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
    // Prevent shortcuts when typing in search input
    if (document.activeElement === searchInput) return;

    switch (e.code) {
        case 'Space':
            e.preventDefault();
            togglePlayPauseAll();
            break;
        case 'ArrowRight':
            seekByAll(5);
            break;
        case 'ArrowLeft':
            seekByAll(-5);
            break;
        case 'KeyN':
            if (e.ctrlKey) playNext();
            break;
    }
});

function insertNextSong(index) {
    if (index < 0 || index >= playlist.length) return;
    if (index === currentIndex || index === currentIndex + 1) return;
    const item = playlist.splice(index, 1)[0];
    let targetIdx = currentIndex === -1 ? 0 : (index < currentIndex ? currentIndex : currentIndex + 1);
    if (index < currentIndex) currentIndex--;
    playlist.splice(targetIdx, 0, item);
    renderPlaylist();
    updateNextSongPrompt();
    saveAppCache();
    showToast(item, '已插播至下一首');
    broadcastP2PState();
}

function addToPlaylist(item, options = {}) {
    const { insertNext = false, skipDuplicateConfirm = false } = options;
    if (!skipDuplicateConfirm && playlist.some(s => s.id === item.id)) {
        if (!confirm(`「${item.title}」已在待播清單中，確定要重複加入嗎？`)) return;
    }

    if (insertNext && currentIndex !== -1) {
        playlist.splice(currentIndex + 1, 0, { ...item });
    } else {
        playlist.push({ ...item });
    }

    renderPlaylist();
    updateNextSongPrompt();
    saveAppCache();
    showToast(item, insertNext ? '已插播至下一首' : '已加入待播清單');
    playDingDong();
    if (currentIndex === -1) {
        playSong(0);
    }
    broadcastP2PState();
}

function showToast(item, statusText = '已加入待播清單') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const thumbHtml = item.thumbnail
        ? `<img src="${item.thumbnail}" class="thumb">`
        : `<div class="thumb" style="display:flex;align-items:center;justify-content:center;background:rgba(187,134,252,0.16);color:#bb86fc;"><i class="fas fa-link"></i></div>`;

    const toast = document.createElement('div');
    toast.className = 'toast-notification';
    toast.innerHTML = `
        ${thumbHtml}
        <div class="content">
            <div class="status">${statusText}</div>
            <div class="song-title">${item.title}</div>
        </div>
        <div class="icon">
            <i class="fas fa-check-circle"></i>
        </div>
    `;

    container.appendChild(toast);

    // Auto remove after 4 seconds
    setTimeout(() => {
        toast.classList.add('hide');
        setTimeout(() => toast.remove(), 500);
    }, 4000);
}

function updateNextSongPrompt() {
    if (currentIndex + 1 < playlist.length) {
        nextSongText.innerText = `下一首：${playlist[currentIndex + 1].title}`;
    } else {
        nextSongText.innerText = '下一首：尚未預約';
    }
}

function renderPlaylist() {
    const countBadge = document.getElementById('playlist-count-badge');
    if (countBadge) countBadge.innerText = `(${playlist.length})`;
    saveAppCache();

    if (playlist.length === 0) {
        playlistItems.innerHTML = '<p style="text-align: center; color: rgba(255,255,255,0.3); padding-top: 20px;">目前沒有待播歌曲</p>';
        updateNextSongPrompt();
        return;
    }

    playlistItems.innerHTML = '';
    playlist.forEach((item, index) => {
        const isFav = favorites.some(f => f.id === item.id);
        const div = document.createElement('div');
        div.className = `playlist-item ${index === currentIndex ? 'active' : ''}`;
        div.id = `playlist-item-${index}`;
        div.setAttribute('draggable', 'true');
        div.setAttribute('data-index', index);

        div.innerHTML = `
            <img src="${item.thumbnail}" alt="${item.title}" draggable="false">
            <div class="info">
                <div class="title">${item.title}</div>
            </div>
            <div class="insert-btn" title="插播（排到下一首）" style="display:${index === currentIndex || index === currentIndex + 1 ? 'none' : 'flex'}">
                <i class="fas fa-level-up-alt"></i>
            </div>
            <div class="fav-btn ${isFav ? 'active' : ''}" data-id="${item.id}" title="收藏">
                <i class="${isFav ? 'fas' : 'far'} fa-heart"></i>
            </div>
            <div class="delete-btn" title="從清單移除">
                <i class="fas fa-times"></i>
            </div>
        `;

        // Click to play
        div.addEventListener('click', (e) => {
            if (e.target.closest('.delete-btn') || e.target.closest('.fav-btn') || e.target.closest('.insert-btn')) return;
            playSong(index);
        });

        const insertBtn = div.querySelector('.insert-btn');
        if (insertBtn) {
            insertBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                insertNextSong(index);
            });
        }

        // Individual deletion
        const deleteBtn = div.querySelector('.delete-btn');
        deleteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            removeFromPlaylist(index);
        });

        const favBtn = div.querySelector('.fav-btn');
        favBtn.addEventListener('click', (e) => {
            toggleFavorite(item, e);
        });

        // Drag events
        div.addEventListener('dragstart', handleDragStart);
        div.addEventListener('dragover', handleDragOver);
        div.addEventListener('drop', handleDrop);
        div.addEventListener('dragend', handleDragEnd);

        playlistItems.appendChild(div);
    });

    // Auto scroll to active item
    if (currentIndex !== -1) {
        const activeItem = document.getElementById(`playlist-item-${currentIndex}`);
        if (activeItem) {
            activeItem.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }
}

let draggedItemIndex = null;

function handleDragStart(e) {
    draggedItemIndex = parseInt(this.getAttribute('data-index'));
    this.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
}

function handleDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
}

function handleDrop(e) {
    e.preventDefault();
    const targetIndex = parseInt(this.getAttribute('data-index'));
    if (draggedItemIndex === null || draggedItemIndex === targetIndex) return;

    // Move item in array
    const item = playlist.splice(draggedItemIndex, 1)[0];
    playlist.splice(targetIndex, 0, item);

    // Update currentIndex if it was moved
    if (currentIndex === draggedItemIndex) {
        currentIndex = targetIndex;
    } else if (currentIndex > draggedItemIndex && currentIndex <= targetIndex) {
        currentIndex--;
    } else if (currentIndex < draggedItemIndex && currentIndex >= targetIndex) {
        currentIndex++;
    }

    renderPlaylist();
}

function handleDragEnd() {
    this.classList.remove('dragging');
    draggedItemIndex = null;
}

function removeFromPlaylist(index) {
    const isPlaying = (index === currentIndex);
    playlist.splice(index, 1);

    if (playlist.length === 0) {
        currentIndex = -1;
        stopAllPlayers();
        nowPlayingTitle.innerText = '尚未播放歌曲';
    } else {
        if (isPlaying) {
            // If we deleted the playing song, play the same index (now next song)
            playSong(Math.min(index, playlist.length - 1));
        } else if (index < currentIndex) {
            // If we deleted a song before current, shift index
            currentIndex--;
        }
    }
    renderPlaylist();
    updateNextSongPrompt();
    saveAppCache();
}

async function playSong(index) {
    if (index < 0 || index >= playlist.length) return;
    if (typeof hideIntroStage === 'function') hideIntroStage();

    const thisRequestId = ++playRequestId;
    currentIndex = index;
    const item = playlist[index];
    nowPlayingTitle.innerText = `正在播放：${item.title}`;
    renderPlaylist();
    updateNextSongPrompt();
    saveAppCache();
    addToHistory(item);

    // Reset player state completely
    stopAllPlayers();
    currentPlayingVideoId = item.id;
    activePlayerMode = 'video';
    restoreSongKeyPreference(item.id);
    playDingDong();

    logDebug(`正在解析歌曲: ${item.title}`);

    try {
        if (item.isLocalFile && item.localUrl) {
            updateAudioFxVisibility(true);
            player.src = item.localUrl;
            if (audioCtx && audioCtx.state === 'suspended') {
                audioCtx.resume();
            }
            await player.play().catch(() => {});
            broadcastP2PState();
            return;
        }

        const stream = await YouTubeClient.resolveStream(item.id);
        if (thisRequestId !== playRequestId) return; // Ignore if another song was requested while resolving

        if (stream.mode === 'iframe') {
            logDebug(`相容播放模式：使用 YouTube 內嵌播放器`);
            startIframeFallback(item.id);
            return;
        }

        updateAudioFxVisibility(true);
        const streamUrl = stream.url;
        logDebug(`取得串流網址: ${streamUrl.substring(0, 50)}...`);

        player.src = streamUrl;

        if (audioCtx && audioCtx.state === 'suspended') {
            audioCtx.resume();
        }

        await player.play().catch(e => {
            if (e.name === 'AbortError') {
                logDebug(`播放被中止 (AbortError) - 可能有新的載入請求，忽略此錯誤。`);
                return;
            }
            logDebug(`Video 播放啟動失敗，切換至 YouTube IFrame 備援: ${e.name}`);
            startIframeFallback(item.id);
        });

        broadcastP2PState();
        logDebug(`開始成功播放`);

    } catch (err) {
        logDebug(`解析失敗，切換至 YouTube IFrame 備援: ${err.message}`);
        console.warn('Playback Context Fallback:', err);
        startIframeFallback(item.id);
    }
}

function playNext() {
    if (playlist.length === 0) return;

    if (playbackMode === 'repeat') {
        playSong(currentIndex);
    } else if (playbackMode === 'shuffle') {
        const nextIdx = Math.floor(Math.random() * playlist.length);
        playSong(nextIdx);
    } else {
        // Default loop behavior
        if (currentIndex + 1 < playlist.length) {
            playSong(currentIndex + 1);
        } else if (isAutoplayIdle) {
            // 公播模式：從最愛或播放記錄隨機挑選一首自動續播
            const pool = favorites.length > 0 ? favorites : playHistory;
            const existingIds = new Set(playlist.map(s => s.id));
            const candidates = pool.filter(s => !existingIds.has(s.id));
            const pickPool = candidates.length > 0 ? candidates : pool;
            if (pickPool.length > 0) {
                const picked = pickPool[Math.floor(Math.random() * pickPool.length)];
                playlist.push({ ...picked });
                renderPlaylist();
                updateNextSongPrompt();
                playSong(playlist.length - 1);
                broadcastP2PState();
                return;
            }
            playSong(0);
        } else {
            // Loop back to start
            playSong(0);
        }
    }
}

function syncTopModeIcon() {
    const topModeBtn = document.getElementById('top-mode-btn');
    if (!topModeBtn) return;
    const icon = topModeBtn.querySelector('i');
    if (!icon) return;
    if (playbackMode === 'loop') icon.className = 'fas fa-repeat';
    else if (playbackMode === 'repeat') icon.className = 'fas fa-redo-alt';
    else icon.className = 'fas fa-random';
}

function togglePlaybackMode() {
    const btn = document.getElementById('mode-toggle-btn');
    const icon = btn.querySelector('i');
    const text = document.getElementById('mode-text');

    if (playbackMode === 'loop') {
        playbackMode = 'repeat';
        icon.className = 'fas fa-redo-alt';
        text.innerText = '單曲重播';
    } else if (playbackMode === 'repeat') {
        playbackMode = 'shuffle';
        icon.className = 'fas fa-random';
        text.innerText = '隨機播放';
    } else {
        playbackMode = 'loop';
        icon.className = 'fas fa-repeat';
        text.innerText = '全曲循環';
    }
    syncTopModeIcon();
    saveAppCache();
}

const modeBtn = document.getElementById('mode-toggle-btn');
if (modeBtn) {
    modeBtn.addEventListener('click', togglePlaybackMode);
}

function js_set_playback_mode(mode) {
    if (['loop', 'repeat', 'shuffle'].includes(mode)) {
        playbackMode = mode;
        const btn = document.getElementById('mode-toggle-btn');
        if (!btn) return;
        const icon = btn.querySelector('i');
        const text = document.getElementById('mode-text');
        
        if (mode === 'loop') {
            icon.className = 'fas fa-repeat';
            text.innerText = '全曲循環';
        } else if (mode === 'repeat') {
            icon.className = 'fas fa-redo-alt';
            text.innerText = '單曲重播';
        } else if (mode === 'shuffle') {
            icon.className = 'fas fa-random';
            text.innerText = '隨機播放';
        }
    }
}

player.onended = () => {
    playNext();
};

player.onplay = () => {
    try {
        initAudio();
    } catch (e) {
        console.warn("Web Audio Init failed (possibly CORS):", e);
    }

    // Resume context on every play due to browser policies
    if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().then(() => console.log("AudioContext resumed"));
    }
};

player.onerror = () => {
    if (!player.getAttribute('src') && !player.src) return;
    if (activePlayerMode === 'video' && currentPlayingVideoId) {
        logDebug('Video 串流載入失敗，自動切換為 YouTube IFrame 備援播放');
        startIframeFallback(currentPlayingVideoId);
    }
};

const updateModeUI = (isSinging) => {
    if (isSinging) {
        karaokeKnob.classList.add('active');
        labelSinging.classList.add('active');
        labelGuide.classList.remove('active');
    } else {
        karaokeKnob.classList.remove('active');
        labelSinging.classList.remove('active');
        labelGuide.classList.add('active');
    }
    const topVocalBtn = document.getElementById('top-vocal-btn');
    if (topVocalBtn) {
        topVocalBtn.classList.toggle('active-feature', isSinging);
        const span = topVocalBtn.querySelector('span');
        if (span) span.innerText = isSinging ? '歡唱' : '導唱';
    }
};

karaokeKnob.addEventListener('click', () => {
    try { initAudio(); } catch (e) { }
    const isSinging = !karaokeKnob.classList.contains('active');
    updateModeUI(isSinging);

    if (!audioCtx) return;

    if (isSinging) {
        // Crossfade to wet (Singing Mode - No vocals)
        dryGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.1);
        wetGain.gain.setTargetAtTime(1, audioCtx.currentTime, 0.1);
    } else {
        // Crossfade back to dry (Guide Mode - With vocals)
        dryGain.gain.setTargetAtTime(1, audioCtx.currentTime, 0.1);
        wetGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.1);
    }
});

function renderFavorites() {
    if (favorites.length === 0) {
        favoritesItems.innerHTML = '<p style="text-align: center; color: rgba(255,255,255,0.3); padding-top: 20px;">尚無收藏歌曲</p>';
        return;
    }
    favoritesItems.innerHTML = '';
    favorites.forEach(item => {
        const div = document.createElement('div');
        div.className = 'playlist-item';
        div.innerHTML = `
            <img src="${item.thumbnail}" alt="${item.title}">
            <div class="info">
                <div class="title">${item.title}</div>
            </div>
            <div class="fav-btn active" data-id="${item.id}">
                <i class="fas fa-heart"></i>
            </div>
        `;
        div.onclick = (e) => {
            if (e.target.closest('.fav-btn')) return;
            addToPlaylist(item);
        };
        div.querySelector('.fav-btn').onclick = (e) => {
            toggleFavorite(item, e);
        };
        favoritesItems.appendChild(div);
    });
}

function renderHistory() {
    if (history.length === 0) {
        historyItems.innerHTML = '<p style="text-align: center; color: rgba(255,255,255,0.3); padding-top: 20px;">尚無播放記錄</p>';
        return;
    }
    historyItems.innerHTML = '';
    history.forEach(item => {
        const isFav = favorites.some(f => f.id === item.id);
        const div = document.createElement('div');
        div.className = 'playlist-item';
        div.innerHTML = `
            <img src="${item.thumbnail}" alt="${item.title}">
            <div class="info">
                <div class="title">${item.title}</div>
            </div>
            <div class="fav-btn ${isFav ? 'active' : ''}" data-id="${item.id}">
                <i class="${isFav ? 'fas' : 'far'} fa-heart"></i>
            </div>
        `;
        div.onclick = (e) => {
            if (e.target.closest('.fav-btn')) return;
            addToPlaylist(item);
        };
        div.querySelector('.fav-btn').onclick = (e) => {
            toggleFavorite(item, e);
        };
        historyItems.appendChild(div);
    });
}

// Export/Import Playlist
const formatDateTime = () => {
    const now = new Date();
    const Y = now.getFullYear();
    const M = String(now.getMonth() + 1).padStart(2, '0');
    const D = String(now.getDate()).padStart(2, '0');
    const h = String(now.getHours()).padStart(2, '0');
    const m = String(now.getMinutes()).padStart(2, '0');
    const s = String(now.getSeconds()).padStart(2, '0');
    return `${Y}${M}${D}_${h}${m}${s}`;
};

exportBtn.addEventListener('click', () => {
    if (playlist.length === 0) return alert('目前沒有待播歌曲可以匯出。');
    const data = JSON.stringify(playlist, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `karaoke-shen_playlist_${formatDateTime()}.json`;
    a.click();
    URL.revokeObjectURL(url);
});

importBtn.addEventListener('click', () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => {
            const raw = e.target.result;
            console.log("Raw import content:", raw);
            try {
                const imported = JSON.parse(raw.trim());
                console.log("Imported data:", imported);
                if (Array.isArray(imported)) {
                    playlist = [...playlist, ...imported];
                    renderPlaylist();
                    if (currentIndex === -1 && playlist.length > 0) {
                        playSong(0);
                    }
                    alert('匯入成功！已加入 ' + imported.length + ' 首歌曲。');
                } else {
                    throw new Error("匯入內容不是有效的清單格式（必須是陣列）");
                }
            } catch (err) {
                console.error("Import error details:", err);
                alert('匯入失敗：\n' + err.message + '\n\n這可能是檔案內容毀損或格式不相容。');
            }
        };
        // Explicitly use UTF-8 just in case
        reader.readAsText(file, 'UTF-8');
    };
    input.click();
});

// Mascot Drag Logic
let isDraggingMascot = false;
let mascotOffsetX = 0;
let mascotOffsetY = 0;

mascot.addEventListener('mousedown', (e) => {
    // Add the class first to kill any animations/transforms
    mascot.classList.add('dragging-mascot');
    isDraggingMascot = true;

    // Now get the rect when it's settled (no transform)
    const rect = mascot.getBoundingClientRect();
    mascotOffsetX = e.clientX - rect.left;
    mascotOffsetY = e.clientY - rect.top;

    // Support for higher precision
    e.preventDefault();
});

document.addEventListener('mousemove', (e) => {
    if (!isDraggingMascot) return;

    let x = e.clientX - mascotOffsetX;
    let y = e.clientY - mascotOffsetY;

    // Bounds check within viewport
    x = Math.max(0, Math.min(x, window.innerWidth - mascot.offsetWidth));
    y = Math.max(0, Math.min(y, window.innerHeight - mascot.offsetHeight));

    // Update position
    mascot.style.left = x + 'px';
    mascot.style.top = y + 'px';
    mascot.style.bottom = 'auto';
    mascot.style.right = 'auto';
});

document.addEventListener('mouseup', () => {
    if (isDraggingMascot) {
        isDraggingMascot = false;
        mascot.classList.remove('dragging-mascot');
    }
});

// Allow enter key to search
searchInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        searchBtn.click();
    }
});

// --- Settings UI ---
const settingsBtn = document.getElementById('settings-btn');
const settingsModal = document.getElementById('settings-modal');
const closeSettings = document.getElementById('close-settings');
const saveSettingsBtn = document.getElementById('save-settings-btn');
const pcAdminPass = document.getElementById('pc-admin-pass');
const cacheEnabledToggle = document.getElementById('cache-enabled-toggle');
const clearAllCacheBtn = document.getElementById('clear-all-cache-btn');

function isCacheEnabled() {
    return localStorage.getItem('karaoke_cache_enabled') !== 'false';
}

function saveAppCache() {
    if (!isCacheEnabled()) return;
    try {
        const persistablePlaylist = playlist.filter(item => !item.isLocalFile);
        localStorage.setItem('karaoke_playlist', JSON.stringify(persistablePlaylist));
        localStorage.setItem('karaoke_current_index', String(currentIndex));
        localStorage.setItem('karaoke_playback_mode', playbackMode);
        localStorage.setItem('karaoke_volume', String(player.volume));
        localStorage.setItem('karaoke_autoplay_idle', isAutoplayIdle ? 'true' : 'false');
    } catch (e) {}
}

function loadAppCache() {
    if (!isCacheEnabled()) return;
    try {
        const savedPl = JSON.parse(localStorage.getItem('karaoke_playlist') || '[]');
        if (Array.isArray(savedPl) && savedPl.length > 0) {
            playlist = savedPl;
            const savedIdx = parseInt(localStorage.getItem('karaoke_current_index') || '-1', 10);
            if (!isNaN(savedIdx) && savedIdx >= 0 && savedIdx < playlist.length) {
                currentIndex = savedIdx;
                nowPlayingTitle.innerText = `已恢復：${playlist[currentIndex].title}（點擊清單歌曲即可續播）`;
            }
            renderPlaylist();
            updateNextSongPrompt();
        }
        const savedVol = parseFloat(localStorage.getItem('karaoke_volume'));
        if (!isNaN(savedVol) && savedVol >= 0 && savedVol <= 1) {
            setVolumeAll(savedVol);
        }
        const savedMode = localStorage.getItem('karaoke_playback_mode');
        if (savedMode && ['loop', 'repeat', 'shuffle'].includes(savedMode)) {
            js_set_playback_mode(savedMode);
        }
        const savedAutoIdle = localStorage.getItem('karaoke_autoplay_idle') === 'true';
        if (savedAutoIdle !== isAutoplayIdle) {
            toggleAutoplayIdle();
        }
    } catch (e) {}
}

function clearAllAppCache() {
    if (!confirm('確定要一鍵清除所有網頁暫存嗎？\n（包含：待播清單、我的最愛、播放記錄、房號與密碼設定）')) {
        return;
    }
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('karaoke_')) keysToRemove.push(k);
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
    sessionStorage.removeItem('karaoke_room_code');

    playlist = [];
    favorites = [];
    history = [];
    currentIndex = -1;
    isAutoplayIdle = false;
    const autoBtn = document.getElementById('autoplay-idle-btn');
    if (autoBtn) autoBtn.classList.remove('active-feature');
    stopAllPlayers();
    nowPlayingTitle.innerText = '尚未播放歌曲';
    if (pcAdminPass) pcAdminPass.value = '';
    renderPlaylist();
    renderFavorites();
    renderHistory();
    updateNextSongPrompt();
    initP2PHost(true);
    broadcastP2PState();
    alert('已清除所有網頁暫存！');
    if (settingsModal) settingsModal.style.display = 'none';
}

if (settingsBtn) {
    settingsBtn.addEventListener('click', () => {
        if (pcAdminPass) pcAdminPass.value = localStorage.getItem('karaoke_admin_pass') || '';
        if (cacheEnabledToggle) cacheEnabledToggle.checked = isCacheEnabled();
        if (settingsModal) settingsModal.style.display = 'block';
    });
}

if (cacheEnabledToggle) {
    cacheEnabledToggle.addEventListener('change', () => {
        localStorage.setItem('karaoke_cache_enabled', cacheEnabledToggle.checked ? 'true' : 'false');
        if (cacheEnabledToggle.checked) {
            saveAppCache();
            if (p2pRoomCode) localStorage.setItem('karaoke_room_code', p2pRoomCode);
        } else {
            localStorage.removeItem('karaoke_playlist');
            localStorage.removeItem('karaoke_current_index');
            localStorage.removeItem('karaoke_room_code');
        }
    });
}

if (clearAllCacheBtn) {
    clearAllCacheBtn.addEventListener('click', clearAllAppCache);
}

if (closeSettings) {
    closeSettings.addEventListener('click', () => {
        if (settingsModal) settingsModal.style.display = 'none';
    });
}

if (saveSettingsBtn) {
    saveSettingsBtn.addEventListener('click', () => {
        if (pcAdminPass) {
            localStorage.setItem('karaoke_admin_pass', pcAdminPass.value);
        }
        alert('系統設定已儲存！');
        if (settingsModal) settingsModal.style.display = 'none';
    });
}

loadAppCache();

// --- 頂部「下一首」列右側管理員快捷按鈕 ---
const topPlayPauseBtn = document.getElementById('top-play-pause-btn');
if (topPlayPauseBtn) topPlayPauseBtn.addEventListener('click', js_toggle_play_pause);

const topSkipBtn = document.getElementById('top-skip-btn');
if (topSkipBtn) topSkipBtn.addEventListener('click', js_skip_song);

const topRewindBtn = document.getElementById('top-rewind-btn');
if (topRewindBtn) topRewindBtn.addEventListener('click', () => js_seek(-10));

const topForwardBtn = document.getElementById('top-forward-btn');
if (topForwardBtn) topForwardBtn.addEventListener('click', () => js_seek(10));

const topFxBtn = document.getElementById('top-fx-btn');
if (topFxBtn) topFxBtn.addEventListener('click', js_toggle_performance_fx);

const topModeBtn = document.getElementById('top-mode-btn');
if (topModeBtn) topModeBtn.addEventListener('click', togglePlaybackMode);

const topAutoplayBtn = document.getElementById('top-autoplay-btn');
if (topAutoplayBtn) topAutoplayBtn.addEventListener('click', toggleAutoplayIdle);

const topVocalBtn = document.getElementById('top-vocal-btn');
if (topVocalBtn && karaokeKnob) topVocalBtn.addEventListener('click', () => karaokeKnob.click());

const topKeyUpBtn = document.getElementById('top-key-up-btn');
if (topKeyUpBtn) topKeyUpBtn.addEventListener('click', () => updatePitchShift(1));

const topKeyDownBtn = document.getElementById('top-key-down-btn');
if (topKeyDownBtn) topKeyDownBtn.addEventListener('click', () => updatePitchShift(-1));

const topKeyResetBtn = document.getElementById('top-key-reset-btn');
if (topKeyResetBtn && keyResetBtn) topKeyResetBtn.addEventListener('click', () => keyResetBtn.click());

syncTopModeIcon();

// --- 本機影片/音檔匯入（免伺服器 100% 支援升降 Key、去人聲與迴音）---
const DEFAULT_AUDIO_THUMB = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='90' viewBox='0 0 120 90'><rect width='120' height='90' fill='%231e1e26'/><circle cx='60' cy='45' r='22' fill='%23bb86fc' fill-opacity='0.2'/><path d='M65 28v26.5a7.5 7.5 0 1 1-4-6.6V33h14v-5H65z' fill='%2303dac6'/></svg>";

function captureLocalVideoThumbnail(videoUrl, onCaptured) {
    const tempVideo = document.createElement('video');
    tempVideo.muted = true;
    tempVideo.playsInline = true;
    tempVideo.preload = 'auto';
    tempVideo.src = videoUrl;

    let done = false;
    const cleanup = () => {
        if (done) return;
        done = true;
        tempVideo.removeAttribute('src');
        tempVideo.load();
    };

    const drawCurrentFrame = () => {
        try {
            const canvas = document.createElement('canvas');
            canvas.width = 160;
            canvas.height = 90;
            const ctx = canvas.getContext('2d');
            if (ctx && tempVideo.videoWidth > 0 && tempVideo.videoHeight > 0) {
                ctx.drawImage(tempVideo, 0, 0, canvas.width, canvas.height);
                const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
                if (dataUrl && dataUrl.length > 100) onCaptured(dataUrl);
            }
        } catch (err) {
            // 無法擷取時保留預設音訊縮圖
        } finally {
            cleanup();
        }
    };

    tempVideo.addEventListener('loadeddata', () => {
        const targetTime = isFinite(tempVideo.duration) && tempVideo.duration > 1 ? 1 : 0;
        if (targetTime === 0) {
            drawCurrentFrame();
        } else {
            tempVideo.currentTime = targetTime;
        }
    }, { once: true });

    tempVideo.addEventListener('seeked', drawCurrentFrame, { once: true });
    tempVideo.addEventListener('error', cleanup, { once: true });
}

const localFileBtn = document.getElementById('local-file-btn');
const localFileInput = document.getElementById('local-file-input');
if (localFileBtn && localFileInput) {
    localFileBtn.addEventListener('click', () => localFileInput.click());
    localFileInput.addEventListener('change', (e) => {
        const files = Array.from(e.target.files || []);
        files.forEach((file) => {
            const localUrl = URL.createObjectURL(file);
            const item = {
                id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                title: file.name.replace(/\.[^/.]+$/, ''),
                thumbnail: DEFAULT_AUDIO_THUMB,
                isLocalFile: true,
                localUrl: localUrl,
            };
            addToPlaylist(item, { skipDuplicateConfirm: true });
            const isVideoFile = (file.type && file.type.startsWith('video/')) ||
                /\.(mp4|webm|mkv|mov|avi|m4v|ogv|ts|flv|wmv)$/i.test(file.name);
            if (isVideoFile) {
                captureLocalVideoThumbnail(localUrl, (thumbDataUrl) => {
                    item.thumbnail = thumbDataUrl;
                    renderPlaylist();
                    broadcastP2PState();
                });
            }
        });
        localFileInput.value = '';
        switchTab('playlist-tab');
    });
}

// --- 10 秒進場爆破性炫爛舞台動畫引擎 ---
const introStageEl = document.getElementById('intro-stage');
const introCanvas = document.getElementById('intro-fireworks-canvas');
const replayIntroBtn = document.getElementById('replay-intro-btn');
const manualHeaderBtn = document.getElementById('manual-btn');

let introAnimId = null;
let introTimers = [];
let introParticles = [];
let introShockwaves = [];
let introActive = false;

function clearIntroTimers() {
    introTimers.forEach(t => clearTimeout(t));
    introTimers = [];
}

function hideIntroStage() {
    if (!introStageEl) return;
    introActive = false;
    clearIntroTimers();
    if (introAnimId) {
        cancelAnimationFrame(introAnimId);
        introAnimId = null;
    }
    introStageEl.classList.add('hidden');
    if (manualHeaderBtn) manualHeaderBtn.classList.remove('guide-highlight');
}

function showIntroStage(playFullShow = true) {
    if (!introStageEl || !introCanvas) return;

    clearIntroTimers();
    introActive = true;
    introStageEl.classList.remove('hidden', 'phase-boom', 'phase-title', 'phase-mascot', 'phase-guide', 'phase-idle', 'shake-hit');

    const ctx = introCanvas.getContext('2d');
    const palette = ['#bb86fc', '#03dac6', '#ff4081', '#ffd54f', '#4ea3ff', '#ffffff'];
    const musicGlyphs = ['♪', '♫', '★', '✦'];

    const resizeCanvas = () => {
        const rect = introStageEl.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        introCanvas.width = Math.max(1, Math.floor(rect.width * dpr));
        introCanvas.height = Math.max(1, Math.floor(rect.height * dpr));
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resizeCanvas();

    const getSize = () => ({
        w: introStageEl.clientWidth || 800,
        h: introStageEl.clientHeight || 450,
    });

    const spawnBurst = (cx, cy, count = 80, speedMax = 9, withGlyphs = false) => {
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 1.5 + Math.random() * speedMax;
            introParticles.push({
                x: cx,
                y: cy,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                size: 1.8 + Math.random() * 3.8,
                color: palette[Math.floor(Math.random() * palette.length)],
                alpha: 1,
                decay: 0.011 + Math.random() * 0.015,
                gravity: 0.06,
                glyph: withGlyphs && Math.random() < 0.22 ? musicGlyphs[Math.floor(Math.random() * musicGlyphs.length)] : null,
            });
        }
    };

    const spawnImplosion = (count = 110) => {
        const { w, h } = getSize();
        const cx = w / 2;
        const cy = h / 2;
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2;
            const dist = Math.max(w, h) * (0.45 + Math.random() * 0.25);
            const sx = cx + Math.cos(angle) * dist;
            const sy = cy + Math.sin(angle) * dist;
            const speed = dist / 46;
            introParticles.push({
                x: sx,
                y: sy,
                vx: -Math.cos(angle) * speed,
                vy: -Math.sin(angle) * speed,
                size: 2 + Math.random() * 3,
                color: palette[Math.floor(Math.random() * palette.length)],
                alpha: 0.95,
                decay: 0.018,
                gravity: 0,
                glyph: null,
            });
        }
    };

    const spawnShockwave = (cx, cy, maxR, color) => {
        introShockwaves.push({ x: cx, y: cy, r: 8, maxR, color, alpha: 0.95 });
    };

    introParticles = [];
    introShockwaves = [];

    if (playFullShow) {
        if (manualHeaderBtn) manualHeaderBtn.classList.remove('guide-highlight');
        spawnImplosion(120);

        // 1.1s: 核心大爆破 + 衝擊波 + 畫面微震
        introTimers.push(setTimeout(() => {
            if (!introActive) return;
            const { w, h } = getSize();
            introStageEl.classList.add('phase-boom', 'shake-hit');
            spawnShockwave(w / 2, h / 2, Math.max(w, h) * 0.65, '#03dac6');
            spawnShockwave(w / 2, h / 2, Math.max(w, h) * 0.5, '#ff4081');
            spawnBurst(w / 2, h / 2, 180, 12, true);
        }, 1100));

        // 1.5s: 主標題 & 副標題霸氣登場 + 雙側煙火
        introTimers.push(setTimeout(() => {
            if (!introActive) return;
            const { w, h } = getSize();
            introStageEl.classList.add('phase-title');
            spawnBurst(w * 0.2, h * 0.3, 65, 7, false);
            spawnBurst(w * 0.8, h * 0.3, 65, 7, false);
        }, 1500));

        // 3.9s: 吉祥物 + FB 粉絲專頁登場 + 音符星塵噴發
        introTimers.push(setTimeout(() => {
            if (!introActive) return;
            const { w, h } = getSize();
            introStageEl.classList.add('phase-mascot');
            spawnShockwave(w * 0.38, h * 0.62, Math.min(w, h) * 0.45, '#ffd54f');
            spawnBurst(w * 0.38, h * 0.62, 95, 8, true);
            spawnBurst(w * 0.68, h * 0.58, 70, 7, false);
        }, 3900));

        // 6.4s: 指引右上方「使用說明書」+ 頂部按鈕同步發光 + 流光爆破
        introTimers.push(setTimeout(() => {
            if (!introActive) return;
            const { w, h } = getSize();
            introStageEl.classList.add('phase-guide');
            if (manualHeaderBtn) manualHeaderBtn.classList.add('guide-highlight');
            spawnBurst(w * 0.86, h * 0.14, 80, 7.5, true);
            spawnShockwave(w * 0.86, h * 0.14, 180, '#03dac6');
        }, 6400));

        // 8.2s: 高潮雙連發煙火
        introTimers.push(setTimeout(() => {
            if (!introActive) return;
            const { w, h } = getSize();
            spawnBurst(w * 0.25, h * 0.22, 65, 8, true);
            spawnBurst(w * 0.75, h * 0.24, 65, 8, true);
        }, 8200));

        // 10.0s: 轉入高質感待機舞台
        introTimers.push(setTimeout(() => {
            if (!introActive) return;
            introStageEl.classList.add('phase-idle');
            introStageEl.classList.remove('shake-hit');
            if (manualHeaderBtn) manualHeaderBtn.classList.remove('guide-highlight');
        }, 10000));
    } else {
        introStageEl.classList.add('phase-boom', 'phase-title', 'phase-mascot', 'phase-guide', 'phase-idle');
    }

    if (introAnimId) cancelAnimationFrame(introAnimId);
    let lastAmbientAt = 0;

    const tick = (now) => {
        if (!introActive) return;
        const { w, h } = getSize();
        if (introCanvas.width === 0) resizeCanvas();

        ctx.fillStyle = 'rgba(6, 4, 14, 0.22)';
        ctx.fillRect(0, 0, w, h);

        // 待機期間偶爾自動施放柔和星塵煙火
        if (now - lastAmbientAt > 2400 && introStageEl.classList.contains('phase-idle')) {
            lastAmbientAt = now;
            spawnBurst(w * (0.15 + Math.random() * 0.7), h * (0.15 + Math.random() * 0.45), 32, 4.8, true);
        }

        // 更新衝擊波
        for (let i = introShockwaves.length - 1; i >= 0; i--) {
            const sw = introShockwaves[i];
            sw.r += (sw.maxR - sw.r) * 0.11 + 3;
            sw.alpha *= 0.93;
            ctx.save();
            ctx.beginPath();
            ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
            ctx.strokeStyle = sw.color;
            ctx.globalAlpha = Math.max(0, sw.alpha);
            ctx.lineWidth = 3.5;
            ctx.shadowBlur = 18;
            ctx.shadowColor = sw.color;
            ctx.stroke();
            ctx.restore();
            if (sw.alpha < 0.03 || sw.r >= sw.maxR) introShockwaves.splice(i, 1);
        }

        // 更新粒子
        for (let i = introParticles.length - 1; i >= 0; i--) {
            const p = introParticles[i];
            p.x += p.vx;
            p.y += p.vy;
            p.vy += p.gravity;
            p.vx *= 0.985;
            p.alpha -= p.decay;
            if (p.alpha <= 0.02) {
                introParticles.splice(i, 1);
                continue;
            }
            ctx.save();
            ctx.globalAlpha = p.alpha;
            ctx.fillStyle = p.color;
            ctx.shadowBlur = 12;
            ctx.shadowColor = p.color;
            if (p.glyph) {
                ctx.font = `bold ${Math.round(p.size * 4)}px sans-serif`;
                ctx.fillText(p.glyph, p.x, p.y);
            } else {
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }

        introAnimId = requestAnimationFrame(tick);
    };

    introAnimId = requestAnimationFrame(tick);
}

if (replayIntroBtn) {
    replayIntroBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        showIntroStage(true);
    });
}

if (currentIndex === -1) {
    showIntroStage(true);
}
