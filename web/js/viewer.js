/**
 * Trickcal Chibi Go! Single Model Inspector (Spine 4.1)
 */

class SpineViewer {
    constructor() {
        this.containerId = "spine-player-container";
        this.currentPlayer = null;
        this.currentChar = null;
        this.currentSkin = null;
        this.currentAnim = "Idle_1";
        this.timeScale = 1.0;
        this.isPaused = false;
        
        // Skin overrides common in Trickcal Chibi models
        this.defaultSkinOverrides = {
            "erpin": "Normal",
            "leone": "Normal",
            "meluna": "Normal",
            "butter": "Normal",
            "chloe": "Normal",
            "vivi": "Normal"
        };

        this.initUIElements();
    }

    initUIElements() {
        this.skinChipsContainer = document.getElementById("viewer-skin-chips");
        this.animSelect = document.getElementById("viewer-anim-select");
        this.speedSlider = document.getElementById("viewer-speed-slider");
        this.speedValue = document.getElementById("viewer-speed-value");
        this.statusText = document.getElementById("viewer-status-text");
        this.charNameEl = document.getElementById("viewer-char-name");
        this.charRarityEl = document.getElementById("viewer-char-rarity");
        this.charAvatarEl = document.getElementById("viewer-avatar-img");
        
        // Download Buttons
        this.btnPng = document.getElementById("btn-download-png");
        this.btnOffline = document.getElementById("btn-download-char-offline");
        this.btnResetCam = document.getElementById("btn-reset-cam");
        this.btnPlayPause = document.getElementById("btn-play-pause");

        if (this.speedSlider) {
            this.speedSlider.addEventListener("input", (e) => {
                const val = parseFloat(e.target.value);
                this.timeScale = val;
                if (this.speedValue) this.speedValue.textContent = `${val.toFixed(1)}x`;
                if (this.currentPlayer) this.currentPlayer.timeScale = val;
            });
        }

        if (this.animSelect) {
            this.animSelect.addEventListener("change", (e) => {
                this.playAnimation(e.target.value);
            });
        }

        if (this.btnPlayPause) {
            this.btnPlayPause.addEventListener("click", () => {
                this.togglePlayPause();
            });
        }

        if (this.btnResetCam) {
            this.btnResetCam.addEventListener("click", () => {
                if (this.currentPlayer) {
                    this.currentPlayer.setViewport(this.currentAnim || "Idle_1");
                }
            });
        }

        if (this.btnPng) {
            this.btnPng.addEventListener("click", () => {
                this.exportPng();
            });
        }

        if (this.btnOffline) {
            this.btnOffline.addEventListener("click", () => {
                if (this.currentChar) {
                    window.App.downloadCharacter(this.currentChar.name);
                }
            });
        }
    }

    resolveAssetUrl(url) {
        if (!url) return "";
        // If local relative path, return directly
        if (url.startsWith("downloads/")) {
            return `/${url}`;
        }
        // If remote URL, route through local proxy to prevent CORS texture taint
        if (url.startsWith("http://") || url.startsWith("https://")) {
            return `/proxy?url=${encodeURIComponent(url)}`;
        }
        return url;
    }

    async loadCharacter(char, skinId = null) {
        this.currentChar = char;
        
        // Update Sidebar info
        if (this.charNameEl) this.charNameEl.textContent = char.name;
        if (this.charRarityEl) {
            this.charRarityEl.textContent = `${char.rarity || 'SSR'} · ${char.personality || 'Chibi'}`;
            this.charRarityEl.className = `badge-rarity ${(char.rarity || 'ssr').toLowerCase()}`;
        }
        if (this.charAvatarEl) {
            this.charAvatarEl.src = char.avatar || "web/assets/placeholder.png";
        }
        if (this.statusText) {
            this.statusText.textContent = `Loading ${char.name}...`;
        }

        // Render Skin Chips
        const skins = char.skins && char.skins.length > 0 ? char.skins : [
            { id: "base", label: "Base", atlas: "", skel: "" }
        ];

        this.renderSkinChips(skins, skinId);

        // Select initial skin
        const targetSkin = skins.find(s => s.id === skinId) || skins[0];
        await this.loadSkin(targetSkin);
    }

    renderSkinChips(skins, activeSkinId) {
        if (!this.skinChipsContainer) return;
        this.skinChipsContainer.innerHTML = "";

        skins.forEach((skin, idx) => {
            const chip = document.createElement("button");
            chip.className = `skin-chip ${(!activeSkinId && idx === 0) || (activeSkinId === skin.id) ? 'active' : ''}`;
            chip.textContent = skin.label || `Skin ${idx + 1}`;
            chip.addEventListener("click", () => {
                this.skinChipsContainer.querySelectorAll(".skin-chip").forEach(c => c.classList.remove("active"));
                chip.classList.add("active");
                this.loadSkin(skin);
            });
            this.skinChipsContainer.appendChild(chip);
        });
    }

    async loadSkin(skin) {
        this.currentSkin = skin;

        if (this.statusText) {
            this.statusText.textContent = `Initializing Spine model...`;
        }

        // Dispose previous player
        if (this.currentPlayer) {
            try {
                this.currentPlayer.dispose();
            } catch (e) {
                console.warn("Dispose error:", e);
            }
            this.currentPlayer = null;
        }

        const container = document.getElementById(this.containerId);
        if (container) container.innerHTML = "";

        const skelUrl = this.resolveAssetUrl(skin.skel);
        const atlasUrl = this.resolveAssetUrl(skin.atlas);

        if (!skelUrl || !atlasUrl) {
            if (this.statusText) {
                this.statusText.textContent = `No Spine assets found for this skin.`;
            }
            return;
        }

        try {
            // Setup Spine Player
            this.currentPlayer = new spine.SpinePlayer(this.containerId, {
                skelUrl: skelUrl,
                atlasUrl: atlasUrl,
                animation: "Idle_1",
                premultipliedAlpha: true,
                backgroundColor: "#00000000",
                alpha: true,
                showControls: true,
                showLoading: true,
                preserveDrawingBuffer: true,
                viewport: {
                    transitionTime: 0,
                    padTop: "15%",
                    padBottom: "25%",
                    padLeft: "5%",
                    padRight: "5%"
                },
                successPlayer: (player) => {
                    this.onPlayerReady(player);
                },
                errorPlayer: (player, reason) => {
                    console.error("Spine Player Error:", reason);
                    if (this.statusText) {
                        this.statusText.textContent = `Failed to load: ${reason}`;
                    }
                }
            });
        } catch (err) {
            console.error("Error creating SpinePlayer:", err);
            if (this.statusText) {
                this.statusText.textContent = `Error: ${err.message}`;
            }
        }
    }

    onPlayerReady(player) {
        if (this.statusText) {
            this.statusText.textContent = `Model Ready: ${this.currentChar.name}`;
        }

        // Apply Speed
        player.timeScale = this.timeScale;

        // Apply Default Skeleton Skin override if necessary
        const charKey = (this.currentChar.name || "").toLowerCase();
        const override = this.defaultSkinOverrides[charKey];
        if (override && player.skeleton) {
            try {
                player.skeleton.setSkinByName(override);
                player.skeleton.setSlotsToSetupPose();
            } catch (e) {}
        }

        // Extract Animations
        this.populateAnimationsList(player);

        // Lock nice viewport framing
        this.adjustViewport(player, "Idle_1");
    }

    adjustViewport(player, animName) {
        try {
            const bounds = player.currentViewport;
            if (bounds && bounds.width > 0 && bounds.height > 0) {
                const cfg = player.config.viewport;
                const width = bounds.height / 1.8;
                cfg.x = bounds.x + bounds.width / 2 - width / 2;
                cfg.y = bounds.y;
                cfg.width = width;
                cfg.height = bounds.height;
                player.setViewport(animName);
            }
        } catch (e) {}
    }

    populateAnimationsList(player) {
        if (!this.animSelect) return;
        this.animSelect.innerHTML = "";

        let animNames = [];

        try {
            if (player.animationState && player.animationState.data && player.animationState.data.skeletonData) {
                animNames = player.animationState.data.skeletonData.animations.map(a => a.name);
            } else if (player.skeleton && player.skeleton.data && player.skeleton.data.animations) {
                animNames = player.skeleton.data.animations.map(a => a.name);
            }
        } catch (e) {
            console.warn("Could not read animation list:", e);
        }

        if (animNames.length === 0) {
            animNames = ["Idle_1", "Touch_Idle", "Tickle_Idle", "Pat_Idle", "Move", "Attack"];
        }

        // Sort animations: Idle_1 first, then Touch/Tickle, then alphabetical
        animNames.sort((a, b) => {
            if (a.toLowerCase().includes("idle_1")) return -1;
            if (b.toLowerCase().includes("idle_1")) return 1;
            return a.localeCompare(b);
        });

        animNames.forEach((name, idx) => {
            const opt = document.createElement("option");
            opt.value = name;
            opt.textContent = name;
            if (idx === 0) opt.selected = true;
            this.animSelect.appendChild(opt);
        });

        this.currentAnim = animNames[0];
    }

    playAnimation(animName) {
        if (!this.currentPlayer || !animName) return;
        this.currentAnim = animName;
        try {
            this.currentPlayer.setAnimation(animName, true);
        } catch (e) {
            console.warn("Failed to set animation:", e);
        }
    }

    togglePlayPause() {
        if (!this.currentPlayer) return;
        this.isPaused = !this.isPaused;
        if (this.isPaused) {
            this.currentPlayer.pause();
            if (this.btnPlayPause) this.btnPlayPause.innerHTML = '<i data-lucide="play"></i> Resume';
        } else {
            this.currentPlayer.play();
            if (this.btnPlayPause) this.btnPlayPause.innerHTML = '<i data-lucide="pause"></i> Pause';
        }
        if (window.lucide) lucide.createIcons();
    }

    exportPng() {
        if (!this.currentPlayer || !this.currentPlayer.canvas) return;
        try {
            const canvas = this.currentPlayer.canvas;
            canvas.toBlob((blob) => {
                if (blob) {
                    const charName = (this.currentChar ? this.currentChar.name : "trickcal").replace(/\s+/g, "_");
                    const link = document.createElement("a");
                    link.href = URL.createObjectURL(blob);
                    link.download = `${charName}_${this.currentAnim || 'pose'}.png`;
                    link.click();
                    URL.revokeObjectURL(link.href);
                    window.App.showToast(`Saved ${link.download}!`);
                }
            }, "image/png");
        } catch (err) {
            console.error("Export PNG failed:", err);
            window.App.showToast("Failed to export PNG");
        }
    }
}

window.SpineViewer = SpineViewer;
