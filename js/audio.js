/**
 * 《农业模拟 PRO v5.1.0》原生 Web Audio API 音乐/音效引擎
 * 修复：自动恢复 suspended 状态、防止未交互前报错、支持首次点击自动激活音效
 */
class SoundEngine {
    constructor() {
        this.ctx = null;
        this.bgmGain = null;
        this.sfxGain = null;
        this.isMuted = false;
        try {
            const savedMute = localStorage.getItem('agrisim_pro_muted');
            if (savedMute === '1') this.isMuted = true;
        } catch (e) {}
        this.isBgmPlaying = false;
        this.bgmTimer = null;
        this.step = 0;

        // 五声音阶田园旋律音符频率 (Hz)
        this.scale = [
            261.63, // C4
            293.66, // D4
            329.63, // E4
            392.00, // G4
            440.00, // A4
            523.25, // C5
            587.33, // D5
            659.25  // E5
        ];

        this.melody = [0, 2, 3, 5, 4, 2, 3, 1, 0, 3, 2, 4, 3, 5, 4, 2];
        this._bindFirstGesture();
    }

    _bindFirstGesture() {
        const unlock = () => {
            try {
                if (!this.ctx && !this.isMuted) {
                    this.init();
                } else if (this.ctx && this.ctx.state === 'suspended') {
                    this.ctx.resume();
                }
            } catch (e) {}
        };
        window.addEventListener('pointerdown', unlock, { once: true, passive: true });
        window.addEventListener('keydown', unlock, { once: true, passive: true });
    }

    init() {
        if (this.ctx) {
            if (this.ctx.state === 'suspended') {
                try { this.ctx.resume(); } catch (e) {}
            }
            return;
        }
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        try {
            this.ctx = new AudioContext();
            this.bgmGain = this.ctx.createGain();
            this.bgmGain.gain.setValueAtTime(this.isMuted ? 0 : 0.10, this.ctx.currentTime);
            this.bgmGain.connect(this.ctx.destination);

            this.sfxGain = this.ctx.createGain();
            this.sfxGain.gain.setValueAtTime(this.isMuted ? 0 : 0.22, this.ctx.currentTime);
            this.sfxGain.connect(this.ctx.destination);

            this.startBGM();
        } catch (e) {}
    }

    toggleMute() {
        if (!this.ctx) this.init();
        if (this.ctx && this.ctx.state === 'suspended') {
            try { this.ctx.resume(); } catch (e) {}
        }

        this.isMuted = !this.isMuted;
        try {
            localStorage.setItem('agrisim_pro_muted', this.isMuted ? '1' : '0');
        } catch (e) {}
        if (this.bgmGain && this.ctx) {
            this.bgmGain.gain.setValueAtTime(this.isMuted ? 0 : 0.10, this.ctx.currentTime);
        }
        if (this.sfxGain && this.ctx) {
            this.sfxGain.gain.setValueAtTime(this.isMuted ? 0 : 0.22, this.ctx.currentTime);
        }
        return !this.isMuted;
    }

    startBGM() {
        if (this.isBgmPlaying) return;
        this.isBgmPlaying = true;

        const playNote = () => {
            if (!this.ctx || this.isMuted || this.ctx.state !== 'running') return;
            try {
                const now = this.ctx.currentTime;
                const osc = this.ctx.createOscillator();
                const gain = this.ctx.createGain();

                const noteFreq = this.scale[this.melody[this.step % this.melody.length]];
                this.step++;

                osc.type = 'triangle';
                osc.frequency.setValueAtTime(noteFreq, now);

                gain.gain.setValueAtTime(0.001, now);
                gain.gain.exponentialRampToValueAtTime(0.18, now + 0.08);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);

                osc.connect(gain);
                gain.connect(this.bgmGain);

                osc.start(now);
                osc.stop(now + 0.95);
            } catch (e) {}
        };

        if (this.bgmTimer) clearInterval(this.bgmTimer);
        this.bgmTimer = setInterval(playNote, 420);
    }

    _ensureRunning() {
        if (!this.ctx) this.init();
        if (!this.ctx || this.isMuted) return false;
        if (this.ctx.state === 'suspended') {
            try { this.ctx.resume(); } catch (e) {}
        }
        return this.ctx.state === 'running';
    }

    playClick() {
        if (!this._ensureRunning()) return;
        try {
            const now = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            osc.type = 'sine';
            osc.frequency.setValueAtTime(800, now);
            osc.frequency.exponentialRampToValueAtTime(420, now + 0.035);

            gain.gain.setValueAtTime(0.18, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);

            osc.connect(gain);
            gain.connect(this.sfxGain);

            osc.start(now);
            osc.stop(now + 0.04);
        } catch (e) {}
    }

    playCoin() {
        if (!this._ensureRunning()) return;
        try {
            const now = this.ctx.currentTime;
            [987.77, 1318.51].forEach((freq, idx) => {
                const osc = this.ctx.createOscillator();
                const gain = this.ctx.createGain();
                const startTime = now + idx * 0.075;

                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, startTime);

                gain.gain.setValueAtTime(0.22, startTime);
                gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.20);

                osc.connect(gain);
                gain.connect(this.sfxGain);

                osc.start(startTime);
                osc.stop(startTime + 0.21);
            });
        } catch (e) {}
    }

    playHarvest() {
        if (!this._ensureRunning()) return;
        try {
            const now = this.ctx.currentTime;
            [523.25, 659.25, 783.99, 1046.50].forEach((freq, idx) => {
                const osc = this.ctx.createOscillator();
                const gain = this.ctx.createGain();
                const startTime = now + idx * 0.055;

                osc.type = 'triangle';
                osc.frequency.setValueAtTime(freq, startTime);

                gain.gain.setValueAtTime(0.26, startTime);
                gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.22);

                osc.connect(gain);
                gain.connect(this.sfxGain);

                osc.start(startTime);
                osc.stop(startTime + 0.23);
            });
        } catch (e) {}
    }

    playWater() {
        if (!this._ensureRunning()) return;
        try {
            const now = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            osc.type = 'sine';
            osc.frequency.setValueAtTime(350, now);
            osc.frequency.exponentialRampToValueAtTime(650, now + 0.14);

            gain.gain.setValueAtTime(0.22, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

            osc.connect(gain);
            gain.connect(this.sfxGain);

            osc.start(now);
            osc.stop(now + 0.15);
        } catch (e) {}
    }

    playWeed() {
        if (!this._ensureRunning()) return;
        try {
            const now = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(220, now);
            osc.frequency.exponentialRampToValueAtTime(110, now + 0.09);

            gain.gain.setValueAtTime(0.16, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

            osc.connect(gain);
            gain.connect(this.sfxGain);

            osc.start(now);
            osc.stop(now + 0.095);
        } catch (e) {}
    }

    playPest() {
        if (!this._ensureRunning()) return;
        try {
            const now = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            osc.type = 'square';
            osc.frequency.setValueAtTime(600, now);
            osc.frequency.exponentialRampToValueAtTime(200, now + 0.11);

            gain.gain.setValueAtTime(0.14, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

            osc.connect(gain);
            gain.connect(this.sfxGain);

            osc.start(now);
            osc.stop(now + 0.115);
        } catch (e) {}
    }

    playPlant() {
        if (!this._ensureRunning()) return;
        try {
            const now = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            osc.type = 'sine';
            osc.frequency.setValueAtTime(240, now);
            osc.frequency.exponentialRampToValueAtTime(180, now + 0.09);

            gain.gain.setValueAtTime(0.25, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

            osc.connect(gain);
            gain.connect(this.sfxGain);

            osc.start(now);
            osc.stop(now + 0.095);
        } catch (e) {}
    }

    playError() {
        if (!this._ensureRunning()) return;
        try {
            const now = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(160, now);
            osc.frequency.setValueAtTime(130, now + 0.09);

            gain.gain.setValueAtTime(0.26, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.20);

            osc.connect(gain);
            gain.connect(this.sfxGain);

            osc.start(now);
            osc.stop(now + 0.21);
        } catch (e) {}
    }
}

window.soundEngine = new SoundEngine();
