/**
 * REFINERY CARD - IMMERSIVE CANVAS EDITION v3
 * Refined thermodynamics, fog banks, and acoustic shimmer.
 */

console.info(
    "%c REFINERY CARD %c v3.0 ",
    "color: white; font-weight: 700; background: #b21f1f; padding: 4px 8px; border-radius: 4px 0 0 4px;",
    "color: white; font-weight: 700; background: #1a2a6c; padding: 4px 8px; border-radius: 0 4px 4px 0;"
);

class RefineryCard extends HTMLElement {
    constructor() {
        super();
        this.attachShadow({ mode: 'open' });

        this._animID = null;
        this._lastFrameTime = 0;
        this._boundAnimate = this._animate.bind(this);
        this._boundVisibilityChange = this._handleVisibilityChange.bind(this);

        this._particles = {
            flare: [],
            smoke: [],
            steam: [],
            dust: [],      // Replaces shockwaves
            fogBanks: []   // Replaces static smell haze
        };

        this._clock = 0;
        this._isVisible = false;
        this._cachedDimensions = { width: 0, height: 0, cssW: 0, cssH: 0, dpr: 1 };
        
        // Mapped to your specific silhouette
        this._emitters = {
            flare: { x: 0.835, y: 0.28 },
            smoke: { x: 0.435, y: 0.40 },
            steam: { x: 0.230, y: 0.40 }
        };
    }

    static _buildStyles() {
        return `
            :host { display: block; width: 100%; position: relative; }
            #card-root {
                position: relative; width: 100%; height: var(--card-height, 300px);
                border-radius: var(--ha-card-border-radius, 12px);
                background: linear-gradient(to bottom, #2b4b73 0%, #050912 100%);
                overflow: hidden;
                box-shadow: var(--ha-card-box-shadow, 0px 4px 10px rgba(0,0,0,0.3));
            }
            #card-root::before {
                content: ""; position: absolute; inset: 0; z-index: 4; opacity: 0.08; pointer-events: none;
                background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E");
            }
            canvas {
                position: absolute; top: 0; left: 0; width: 100%; height: 100%;
                pointer-events: none;
            }
            #bg-canvas { z-index: 0; }
            #fg-canvas { z-index: 3; }
            img {
                position: absolute; bottom: 0; left: 0; width: 100%; height: 85%;
                object-fit: contain; z-index: 2; pointer-events: none;
                filter: drop-shadow(0px -2px 10px rgba(0,0,0,0.8));
            }
            
            .hud {
                position: absolute; inset: 0; z-index: 5; pointer-events: none;
                border: 2px solid rgba(255, 170, 0, 0); transition: 0.5s;
                display: flex; flex-direction: column; justify-content: flex-start; padding: 15px;
            }
            .hud.active { border-color: rgba(255, 170, 0, 0.4); background: rgba(255,170,0,0.03); }
            .hud-text { color: #fa0; font-family: monospace; font-size: 12px; font-weight: bold; opacity: 0; transition: 0.5s; text-shadow: 0 0 5px #fa0; }
            .hud.active .hud-text { opacity: 1; animation: blink 2s infinite; }
            @keyframes blink { 50% { opacity: 0.5; } }
            
            .footer {
                position: absolute; bottom: 0; width: 100%; box-sizing: border-box;
                padding: 12px 16px; background: linear-gradient(to top, rgba(0,0,0,0.95), transparent);
                color: white; font-family: sans-serif; font-size: 14px; font-weight: 600;
                letter-spacing: 0.5px; z-index: 10; display: flex; justify-content: space-between; align-items: center;
            }
            .led { width: 10px; height: 10px; border-radius: 50%; background: #333; transition: 0.3s; box-shadow: inset 0 2px 4px rgba(0,0,0,0.5); }
            .led.on { background: #0f0; box-shadow: 0 0 10px #0f0, inset 0 0 2px #fff; }
        `;
    }

    _initDOM() {
        if (this._initialized) return;
        this._initialized = true;

        const style = document.createElement('style');
        style.textContent = RefineryCard._buildStyles();

        const root = document.createElement('div');
        root.id = 'card-root';

        const bg = document.createElement('canvas'); bg.id = 'bg-canvas';
        const fg = document.createElement('canvas'); fg.id = 'fg-canvas';
        
        const img = document.createElement('img');
        img.src = this._config.image_path || "";

        const hud = document.createElement('div');
        hud.className = 'hud';
        hud.innerHTML = `<span class="hud-text">⚠ MAINTENANCE ACTIVE</span>`;

        const footer = document.createElement('div');
        footer.className = 'footer';
        footer.innerHTML = `<span>${this._config.title || 'Refinery Status'}</span><div class="led"></div>`;

        root.append(bg, img, hud, fg, footer);
        this.shadowRoot.append(style, root);

        this._elements = { root, bg, fg, img, hud, led: footer.querySelector('.led') };
        
        const ctxOpts = { alpha: true };
        this._ctxs = { bg: bg.getContext('2d', ctxOpts), fg: fg.getContext('2d', ctxOpts) };

        // Pre-initialize Fog Banks for the Smell effect
        for (let i = 0; i < 4; i++) {
            this._particles.fogBanks.push({
                x: Math.random() * 800,
                w: 250 + Math.random() * 200,
                h: 40 + Math.random() * 30,
                speed: 0.3 + Math.random() * 0.4,
                layer: i
            });
        }
    }

    connectedCallback() {
        if (!this._resizeObserver) this._resizeObserver = new ResizeObserver(() => this._updateCanvasDimensions());
        if (!this._intersectionObserver) this._intersectionObserver = new IntersectionObserver(this._boundVisibilityChange, { threshold: 0.01 });

        if (this._elements?.root) {
            this._resizeObserver.observe(this._elements.root);
            this._intersectionObserver.observe(this._elements.root);
        }
    }

    disconnectedCallback() {
        this._stopAnimation();
        if (this._resizeObserver) this._resizeObserver.disconnect();
        if (this._intersectionObserver) this._intersectionObserver.disconnect();
    }

    setConfig(config) {
        if (!config.entities) throw new Error("Please define entities");
        this._config = {
            title: "Industrial Complex",
            image_path: "/local/image_c5cb64.png", 
            card_height: 320,
            ...config
        };
        this._initDOM();
        this._elements.root.style.setProperty('--card-height', `${this._config.card_height}px`);
    }

    set hass(hass) {
        if (!hass || !this._config) return;

        const e = this._config.entities;
        const s = {
            fire: hass.states[e.fire]?.state === 'on',
            smell: hass.states[e.smell]?.state === 'on',
            noise: hass.states[e.noise]?.state === 'on',
            water: hass.states[e.water]?.state === 'on',
            smoke: hass.states[e.smoke]?.state === 'on',
            work: hass.states[e.work]?.state === 'on',
        };

        this._currentStates = s;

        if (this._elements) {
            this._elements.hud.classList.toggle('active', s.work);
            this._elements.led.classList.toggle('on', s.work);
        }

        if (!this._animID && this._isVisible) this._startAnimation();
    }

    _handleVisibilityChange(entries) {
        this._isVisible = entries[0].isIntersecting;
        if (this._isVisible) this._startAnimation();
        else this._stopAnimation();
    }

    _updateCanvasDimensions() {
        if (!this._elements?.root || !this._ctxs) return;
        const rect = this._elements.root.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        
        const w = Math.floor(rect.width * dpr);
        const h = Math.floor(rect.height * dpr);

        if (w === 0 || h === 0) return;

        this._cachedDimensions = { width: w, height: h, cssW: rect.width, cssH: rect.height, dpr };

        ['bg', 'fg'].forEach(k => {
            const canvas = this._elements[k];
            canvas.width = w; canvas.height = h;
            this._ctxs[k].setTransform(1, 0, 0, 1, 0, 0);
            this._ctxs[k].scale(dpr, dpr);
        });
    }

    _spawnParticles(w, h, s) {
        // --- REALISTIC GAS FLARE (SLOW & MASSIVE) ---
        if (s.fire && Math.random() < 0.4) {
            this._particles.flare.push({
                x: w * this._emitters.flare.x + (Math.random() - 0.5) * 8,
                y: h * this._emitters.flare.y,
                // Drastically reduced speed for a lazy, rolling plasma look
                vx: 0.2 + Math.random() * 0.4, 
                vy: -0.6 - Math.random() * 0.8,
                life: 1.0,
                // Reduced decay means particles live much longer
                decay: 0.005 + Math.random() * 0.005,
                // Increased base size for massive volume
                size: 8 + Math.random() * 10,
                growth: 0.2 + Math.random() * 0.3,
                turbulence: Math.random() * Math.PI * 2
            });
        }

        // --- SMOKE PLUMES ---
        if (s.smoke && Math.random() < 0.2) {
            this._particles.smoke.push({
                x: w * this._emitters.smoke.x + (Math.random() - 0.5) * 10,
                y: h * this._emitters.smoke.y,
                vx: 1.0 + Math.random() * 1.5, 
                vy: -0.5 - Math.random() * 1.0,
                life: 1.0,
                decay: 0.0025 + Math.random() * 0.002,
                size: 20 + Math.random() * 15,
                growth: 0.4 + Math.random() * 0.3
            });
        }

        // --- STEAM/WATER ---
        if (s.water && Math.random() < 0.2) {
            this._particles.steam.push({
                x: w * this._emitters.steam.x + (Math.random() - 0.5) * 20,
                y: h * this._emitters.steam.y,
                vx: 0.5 + Math.random() * 1.0,
                vy: -1.0 - Math.random() * 1.5,
                life: 1.0,
                decay: 0.005 + Math.random() * 0.004,
                size: 15 + Math.random() * 10,
                growth: 0.6 + Math.random() * 0.4
            });
        }

        // --- NOISE (Falling Dust from Vibration) ---
        if (s.noise && Math.random() < 0.4) {
            this._particles.dust.push({
                // Spawns randomly across the structures
                x: Math.random() * w,
                y: Math.random() * (h * 0.6), 
                vx: (Math.random() - 0.5) * 0.5,
                vy: 1.0 + Math.random() * 2.0, // Falls downwards
                life: 1.0,
                decay: 0.015 + Math.random() * 0.01,
                size: 0.8 + Math.random() * 1.5
            });
        }
    }

    _animate(timestamp) {
        if (!this.isConnected || !this._isVisible) {
            this._stopAnimation();
            return;
        }

        const delta = timestamp - this._lastFrameTime;
        if (delta < 16) {
            this._animID = requestAnimationFrame(this._boundAnimate);
            return;
        }
        this._lastFrameTime = timestamp;

        const { cssW: w, cssH: h, dpr } = this._cachedDimensions;
        if (w === 0 || h === 0 || !this._currentStates) {
            this._animID = requestAnimationFrame(this._boundAnimate);
            return;
        }

        const bg = this._ctxs.bg;
        const fg = this._ctxs.fg;
        const s = this._currentStates;
        this._clock++;

        bg.clearRect(0, 0, w, h);
        fg.clearRect(0, 0, w, h);

        this._spawnParticles(w, h, s);

        // ==========================================
        // BACKGROUND LAYER (Sky & Creeping Fog Bank)
        // ==========================================
        if (s.fire) {
            const fx = w * this._emitters.flare.x;
            const fy = h * this._emitters.flare.y;
            const skyGlow = bg.createRadialGradient(fx, fy, 0, fx, fy, w * 0.7);
            skyGlow.addColorStop(0, 'rgba(200, 50, 0, 0.3)');
            skyGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
            bg.fillStyle = skyGlow;
            bg.fillRect(0, 0, w, h);
        }

        // SMELL: Creeping toxic fog bank
        if (s.smell) {
            bg.save();
            bg.globalCompositeOperation = 'screen';
            for (let i = 0; i < this._particles.fogBanks.length; i++) {
                const f = this._particles.fogBanks[i];
                f.x += f.speed;
                if (f.x > w + f.w) f.x = -f.w; // Wrap around

                const undulation = Math.sin(this._clock * 0.03 + f.layer) * 15;
                const grad = bg.createRadialGradient(0, 0, 0, 0, 0, f.w / 2);
                grad.addColorStop(0, `rgba(160, 220, 40, ${0.25 - f.layer * 0.04})`);
                grad.addColorStop(1, `rgba(160, 220, 40, 0)`);
                
                // Draw a stretched ellipse for the fog bank
                bg.save();
                bg.translate(f.x, h - 15 + undulation);
                bg.scale(1, f.h / (f.w / 2));
                bg.fillStyle = grad;
                bg.beginPath(); bg.arc(0, 0, f.w / 2, 0, Math.PI * 2); bg.fill();
                bg.restore();
            }
            bg.restore();
        }

        // ==========================================
        // FOREGROUND LAYER (Fire, Smoke, Steam, Noise)
        // ==========================================
        fg.save();

        // 1. NOISE: Acoustic Air Shimmer
        if (s.noise) {
            fg.strokeStyle = 'rgba(255, 255, 255, 0.06)';
            fg.lineWidth = 1.5;
            for (let i = 0; i < 5; i++) {
                fg.beginPath();
                const baseY = h * 0.4 + i * 25;
                for (let x = 0; x <= w; x += 15) {
                    // Fast, erratic sine wave mimicking intense acoustic displacement
                    const y = baseY + Math.sin(x * 0.04 + this._clock * 0.8 + i) * 6;
                    if (x === 0) fg.moveTo(x, y);
                    else fg.lineTo(x, y);
                }
                fg.stroke();
            }
        }

        // 2. NOISE: Falling Dust
        for (let i = this._particles.dust.length - 1; i >= 0; i--) {
            const p = this._particles.dust[i];
            p.x += p.vx; p.y += p.vy; p.life -= p.decay;
            if (p.life <= 0) { this._particles.dust.splice(i, 1); continue; }

            fg.fillStyle = `rgba(180, 190, 200, ${p.life * 0.8})`;
            fg.beginPath(); fg.arc(p.x, p.y, p.size, 0, Math.PI * 2); fg.fill();
        }

        // 3. STEAM
        for (let i = this._particles.steam.length - 1; i >= 0; i--) {
            const p = this._particles.steam[i];
            p.x += p.vx; p.y += p.vy; p.size += p.growth; p.life -= p.decay;
            if (p.life <= 0) { this._particles.steam.splice(i, 1); continue; }

            const grad = fg.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
            grad.addColorStop(0, `rgba(200, 220, 240, ${p.life * 0.4})`);
            grad.addColorStop(1, `rgba(200, 220, 240, 0)`);
            fg.fillStyle = grad;
            fg.beginPath(); fg.arc(p.x, p.y, p.size, 0, Math.PI * 2); fg.fill();
        }

        // 4. SMOKE
        for (let i = this._particles.smoke.length - 1; i >= 0; i--) {
            const p = this._particles.smoke[i];
            p.x += p.vx; p.y += p.vy; p.size += p.growth; p.life -= p.decay;
            if (p.life <= 0) { this._particles.smoke.splice(i, 1); continue; }

            const grad = fg.createRadialGradient(p.x - p.size*0.2, p.y - p.size*0.2, 0, p.x, p.y, p.size);
            const op = p.life * (s.fire ? 0.7 : 0.4); 
            grad.addColorStop(0, `rgba(60, 65, 70, ${op})`);
            grad.addColorStop(0.5, `rgba(30, 35, 40, ${op * 0.8})`);
            grad.addColorStop(1, `rgba(10, 15, 20, 0)`);
            
            fg.fillStyle = grad;
            fg.beginPath(); fg.arc(p.x, p.y, p.size, 0, Math.PI * 2); fg.fill();
        }

        // 5. FIRE (Slow, Rolling Plasma)
        if (s.fire) {
            fg.globalCompositeOperation = 'lighter'; 

            for (let i = this._particles.flare.length - 1; i >= 0; i--) {
                const p = this._particles.flare[i];
                
                // Slower sine wave turbulence for a lazy, rolling effect
                p.turbulence += 0.05;
                p.x += p.vx + Math.sin(p.turbulence) * 0.4;
                p.y += p.vy;
                p.size += p.growth;
                p.life -= p.decay;
                
                if (p.life <= 0) { this._particles.flare.splice(i, 1); continue; }

                let r, g, b, a;
                if (p.life > 0.8) {
                    r = 255; g = 255; b = 200; a = p.life;
                } else if (p.life > 0.5) {
                    r = 255; g = 180; b = 0; a = p.life;
                } else if (p.life > 0.2) {
                    r = 200; g = 60; b = 0; a = p.life;
                } else {
                    r = 80; g = 80; b = 80; a = p.life * 0.5;
                    fg.globalCompositeOperation = 'source-over'; 
                }

                const grad = fg.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
                grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${a * 0.7})`);
                grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
                
                fg.fillStyle = grad;
                fg.beginPath(); fg.arc(p.x, p.y, p.size, 0, Math.PI * 2); fg.fill();
                
                fg.globalCompositeOperation = 'lighter';
            }
            fg.globalCompositeOperation = 'source-over'; 
        }

        fg.restore();
        this._animID = requestAnimationFrame(this._boundAnimate);
    }

    _startAnimation() {
        if (this._animID === null && this._isVisible) {
            this._lastFrameTime = performance.now();
            this._animID = requestAnimationFrame(this._boundAnimate);
        }
    }

    _stopAnimation() {
        if (this._animID !== null) {
            cancelAnimationFrame(this._animID);
            this._animID = null;
        }
    }

    getCardSize() { return 4; }
}

customElements.define("refinery-card", RefineryCard);