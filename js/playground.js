/**
 * Trickcal Chibi Go! 2.5D Interactive Playground (Inspired by Test2)
 * - Single Pristine White Sci-Fi Room (perspective floor, depth lines, soft drop shadows)
 * - Top Bar: Quick Search & Switch Character, Live Status Badges, Summon / Toss / Line Up / Clear
 * - Bottom Bar: Skin Selection Dropdown, Real-time Animation Chip Buttons, Playback Speed Slider
 * - Interactive Chibis:
 *     * Click Chibi: Plays Touch / Attack / Tickle animation & selects as active
 *     * Hold Left-Click & Drag: Grabs, wobbles with momentum, and throws into the air
 *     * Click Floor or WASD / Arrow Keys: Walks across 2.5D perspective floor
 *     * Spacebar: Stops immediately
 * - Summon Modal: Search, Rarity Filters, Grid Spawning, Random Summon, Clear
 */

class ChibiPlayground {
    constructor() {
        this.viewport = document.getElementById("pg-viewport");
        this.bgCanvas = document.getElementById("pg-bg-canvas");
        this.bgCtx = this.bgCanvas ? this.bgCanvas.getContext("2d", { alpha: false, desynchronized: true }) : null;

        this.entities = [];
        this.activeEntity = null;
        this.activeDragEntity = null;

        // 2.5D Perspective Dimensions
        this.HORIZON_RATIO = 0.35;
        this.minDepthScale = 0.75;
        this.maxDepthScale = 1.25;

        // Physics
        this.physics = {
            gravity: 1600,
            bounciness: 0.48,
            friction: 0.985,
            floorFriction: 0.88,
            throwMultiplier: 1.15
        };

        // Keyboard navigation
        this.keys = { w: false, a: false, s: false, d: false, ArrowUp: false, ArrowDown: false, ArrowLeft: false, ArrowRight: false };

        this.lastFrameTime = performance.now();
        this.speedMultiplier = 1.0;
        this.destPin = null;

        this.initUI();
        this.initCanvasResize();
        this.initKeyboardControls();
        this.startPhysicsAndRenderLoop();
    }

    initUI() {
        // Top Bar Search & Results
        this.searchInput = document.getElementById("pg-search-input");
        this.searchResults = document.getElementById("pg-search-results");

        if (this.searchInput) {
            this.searchInput.addEventListener("input", (e) => this.handleSearchInput(e.target.value));
            this.searchInput.addEventListener("focus", () => {
                if (this.searchInput.value.trim()) this.handleSearchInput(this.searchInput.value);
            });
            document.addEventListener("click", (e) => {
                if (!e.target.closest(".pg-search-wrap")) {
                    if (this.searchResults) this.searchResults.classList.remove("show");
                }
            });
        }

        // Top Action Buttons
        this.btnOpenSpawner = document.getElementById("btn-open-spawner");
        this.btnScatter = document.getElementById("btn-scatter-chibis");
        this.btnLineUp = document.getElementById("btn-reset-positions");
        this.btnClear = document.getElementById("btn-clear-arena");

        if (this.btnOpenSpawner) this.btnOpenSpawner.addEventListener("click", () => this.openSpawner());
        if (this.btnScatter) this.btnScatter.addEventListener("click", () => this.scatterAll());
        if (this.btnLineUp) this.btnLineUp.addEventListener("click", () => this.alignAll());
        if (this.btnClear) this.btnClear.addEventListener("click", () => this.clearAll());

        // Bottom Bar Controls
        this.skinSelect = document.getElementById("pg-skin-sel");
        this.animButtonsContainer = document.getElementById("pg-anim-buttons");
        this.speedSlider = document.getElementById("pg-speed-sl");
        this.speedLabel = document.getElementById("pg-speed-lbl");

        if (this.skinSelect) {
            this.skinSelect.addEventListener("change", (e) => {
                if (this.activeEntity) {
                    this.changeEntitySkin(this.activeEntity, e.target.value);
                }
            });
        }

        if (this.speedSlider) {
            this.speedSlider.addEventListener("input", (e) => {
                const val = parseFloat(e.target.value);
                this.speedMultiplier = val;
                if (this.speedLabel) this.speedLabel.textContent = `x${val.toFixed(1)}`;
                if (this.activeEntity && this.activeEntity.player) {
                    this.activeEntity.player.timeScale = val;
                }
            });
        }

        // Spawner Modal
        this.spawnerModal = document.getElementById("spawner-modal");
        this.btnCloseSpawner = document.getElementById("btn-close-spawner");
        this.spawnerSearch = document.getElementById("spawner-search");
        this.spawnerGrid = document.getElementById("spawner-grid");
        this.spawnerFilterBtns = document.querySelectorAll("[data-spawner-filter]");
        this.spawnerFilterRarity = "ALL";

        this.btnRandomSpawn = document.getElementById("spawner-btn-random");
        this.btnDismissAll = document.getElementById("spawner-btn-dismiss-all");

        if (this.btnCloseSpawner) this.btnCloseSpawner.addEventListener("click", () => this.closeSpawner());
        if (this.spawnerModal) {
            this.spawnerModal.addEventListener("click", (e) => {
                if (e.target === this.spawnerModal) this.closeSpawner();
            });
        }
        if (this.spawnerSearch) {
            this.spawnerSearch.addEventListener("input", (e) => this.renderSpawnerGrid(e.target.value));
        }

        this.spawnerFilterBtns.forEach(btn => {
            btn.addEventListener("click", () => {
                this.spawnerFilterBtns.forEach(b => b.classList.remove("active"));
                btn.classList.add("active");
                this.spawnerFilterRarity = btn.getAttribute("data-spawner-filter");
                this.renderSpawnerGrid(this.spawnerSearch ? this.spawnerSearch.value : "");
            });
        });

        if (this.btnRandomSpawn) this.btnRandomSpawn.addEventListener("click", () => this.spawnRandomChibi());
        if (this.btnDismissAll) this.btnDismissAll.addEventListener("click", () => this.clearAll());

        // Global Pointer Listeners for Smooth Dragging & Floor Clicks
        window.addEventListener("pointermove", (e) => this.onGlobalPointerMove(e), { passive: false });
        window.addEventListener("pointerup", (e) => this.onGlobalPointerUp(e), { passive: true });
        window.addEventListener("pointercancel", (e) => this.onGlobalPointerUp(e), { passive: true });

        // Click on viewport floor to walk
        if (this.viewport) {
            this.viewport.addEventListener("click", (e) => {
                if (e.target === this.viewport || e.target === this.bgCanvas) {
                    const rect = this.viewport.getBoundingClientRect();
                    const clickX = e.clientX - rect.left;
                    const clickY = e.clientY - rect.top;
                    this.walkActiveEntityTo(clickX, clickY);
                }
            });
        }
    }

    initCanvasResize() {
        const resize = () => {
            if (!this.viewport || !this.bgCanvas) return;
            const rect = this.viewport.getBoundingClientRect();
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            this.cw = rect.width;
            this.ch = rect.height;

            this.bgCanvas.width = this.cw * dpr;
            this.bgCanvas.height = this.ch * dpr;

            if (this.bgCtx) {
                this.bgCtx.scale(dpr, dpr);
            }

            this.horizonY = this.ch * this.HORIZON_RATIO;
            this.floorMinY = this.horizonY + 40;
            this.floorMaxY = this.ch - 60;
        };

        window.addEventListener("resize", resize);
        setTimeout(resize, 80);
    }

    initKeyboardControls() {
        window.addEventListener("keydown", (e) => {
            if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)) return;
            const k = e.key;

            if (e.code === "Space" || k === " ") {
                e.preventDefault();
                if (this.activeEntity) {
                    this.activeEntity.isWalking = false;
                    this.activeEntity.vx = 0;
                    this.activeEntity.vy = 0;
                    const idle = this.findIdleAnimation(this.activeEntity);
                    this.setEntityAnimation(this.activeEntity, idle, true);
                    this.updateStatusBadge(`${idle} (Stopped)`, "#10b981");
                }
                return;
            }

            if (k in this.keys) {
                this.keys[k] = true;
                if (this.activeEntity && !this.activeEntity.isDragging) {
                    this.activeEntity.isWalking = true;
                }
            }
        });

        window.addEventListener("keyup", (e) => {
            const k = e.key;
            if (k in this.keys) this.keys[k] = false;
        });
    }

    resolveAssetUrl(url) {
        if (!url) return "";
        if (url.startsWith("downloads/")) {
            const basePath = window.location.pathname.replace(/\/index\.html$/, "").replace(/\/$/, "");
            return `${basePath}/${url}`.replace(/\/+/g, "/");
        }
        const isStaticHost = window.location.hostname.includes("github.io") || window.location.protocol === "file:";
        if (isStaticHost) {
            return url;
        }
        if (url.startsWith("http://") || url.startsWith("https://")) {
            return `/proxy?url=${url}`;
        }
        return url;
    }

    handleSearchInput(query) {
        if (!this.searchResults || !window.TRICKCAL_CHARACTERS) return;
        const q = query.toLowerCase().trim();
        if (!q) {
            this.searchResults.classList.remove("show");
            return;
        }

        const matches = window.TRICKCAL_CHARACTERS.filter(c => {
            return c.name.toLowerCase().includes(q) || (c.personality || '').toLowerCase().includes(q);
        }).slice(0, 10);

        if (matches.length === 0) {
            this.searchResults.innerHTML = `<div style="padding:10px; font-size:0.8rem; color:#64748b; text-align:center;">No Chibis found</div>`;
        } else {
            this.searchResults.innerHTML = matches.map(c => `
                <div class="pg-res-item" data-char-name="${c.name}">
                    <img src="${c.avatar || 'assets/placeholder.png'}" alt="${c.name}">
                    <div>
                        <div style="font-weight:700;">${c.name}</div>
                        <div style="font-size:0.7rem; color:#64748b;">${c.rarity || 'SSR'} · ${c.personality || 'Chibi'}</div>
                    </div>
                </div>
            `).join("");

            this.searchResults.querySelectorAll(".pg-res-item").forEach(item => {
                item.addEventListener("click", () => {
                    const charName = item.getAttribute("data-char-name");
                    const targetChar = window.TRICKCAL_CHARACTERS.find(c => c.name === charName);
                    if (targetChar) {
                        this.spawnChibi(targetChar);
                        this.searchResults.classList.remove("show");
                        if (this.searchInput) this.searchInput.value = "";
                    }
                });
            });
        }
        this.searchResults.classList.add("show");
    }

    async spawnChibi(char, startX = null, startY = null, skinId = null) {
        if (!this.viewport) return;

        const cw = this.cw || this.viewport.clientWidth || 900;
        const ch = this.ch || this.viewport.clientHeight || 600;
        const horizon = ch * this.HORIZON_RATIO;
        const floorMinY = horizon + 70;
        const floorMaxY = ch - 80;

        const floorX = startX !== null ? startX : (cw * 0.25 + Math.random() * (cw * 0.5));
        const floorY = startY !== null ? startY : (floorMinY + Math.random() * (floorMaxY - floorMinY));

        const entityId = "chibi_" + Date.now() + "_" + Math.floor(Math.random() * 1000);
        const skins = char.skins && char.skins.length > 0 ? char.skins : [
            { id: "base", label: "Base", atlas: "", skel: "" }
        ];
        const selectedSkin = skins.find(s => s.id === skinId) || skins[0];

        const el = document.createElement("div");
        el.id = entityId;
        el.className = "chibi-entity";
        el.style.left = `0px`;
        el.style.top = `0px`;

        el.innerHTML = `
            <div class="chibi-shadow-wrap">
                <div class="chibi-shadow" id="shadow_${entityId}"></div>
                <div class="chibi-active-ring"></div>
            </div>
            <div class="chibi-mini-controls">
                <button class="btn-mini btn-mini-delete" title="Dismiss Chibi"><i data-lucide="x"></i></button>
            </div>
            <div class="chibi-nametag">
                <span class="badge-rarity ${(char.rarity || 'ssr').toLowerCase()}">${char.rarity || 'SSR'}</span>
                <span>${char.name}</span>
            </div>
            <div class="chibi-spine-slot" id="slot_${entityId}"></div>
            <div class="chibi-grab-hitbox"></div>
        `;

        this.viewport.appendChild(el);
        if (window.lucide) lucide.createIcons({ root: el });

        const entity = {
            id: entityId,
            el: el,
            shadowEl: el.querySelector(".chibi-shadow"),
            slotId: `slot_${entityId}`,
            char: char,
            skin: selectedSkin,
            skinIndex: skins.indexOf(selectedSkin),
            availableSkins: skins,
            availableAnims: [],

            x: floorX,
            y: floorY - 150,
            groundY: floorY,
            elevationZ: 150,

            vx: (Math.random() - 0.5) * 60,
            vy: 0,
            vz: -150,

            depthScale: 1.0,
            scaleX: 1,
            scaleY: 1,
            facing: 1,
            wobble: 0,
            tiltAngle: 0,
            targetTilt: 0,

            isDragging: false,
            isWalking: false,
            targetWalkX: floorX,
            targetWalkY: floorY,
            pointerId: null,
            dragStartX: 0,
            dragStartY: 0,
            grabOffsetX: 0,
            grabOffsetY: 0,

            lastMouseX: floorX,
            lastMouseY: floorY,
            lastMouseTime: performance.now(),
            mouseVelocityX: 0,
            mouseVelocityY: 0,

            player: null,
            currentAnim: "Idle_1",
            state: "falling"
        };

        this.entities.push(entity);
        this.bindEntityEvents(entity);
        await this.loadEntitySpine(entity);

        this.setActiveEntity(entity);
        this.updateCompanionCount();

        return entity;
    }

    async loadEntitySpine(entity) {
        const skelUrl = this.resolveAssetUrl(entity.skin.skel);
        const atlasUrl = this.resolveAssetUrl(entity.skin.atlas);
        if (!skelUrl || !atlasUrl) return;

        const slot = document.getElementById(entity.slotId);
        if (!slot) return;
        slot.innerHTML = "";

        try {
            entity.player = new spine.SpinePlayer(entity.slotId, {
                skelUrl: skelUrl,
                atlasUrl: atlasUrl,
                premultipliedAlpha: true,
                backgroundColor: "#00000000",
                alpha: true,
                showControls: false,
                showLoading: false,
                preserveDrawingBuffer: true,
                viewport: {
                    transitionTime: 0,
                    padTop: "15%",
                    padBottom: "25%",
                    padLeft: "5%",
                    padRight: "5%"
                },
                success: (player) => {
                    const skeleton = player.skeleton;
                    const skeletonData = skeleton ? skeleton.data : null;

                    // 1. Auto-select valid non-default skin (Normal) for complete body & clothing
                    if (skeleton && skeletonData) {
                        const skins = skeletonData.skins || [];
                        if (skins.length > 1) {
                            const activeSkin = skins.find(s => s.name.toLowerCase() === "normal") ||
                                               skins.find(s => s.name !== "default") ||
                                               skins[0];
                            if (activeSkin) {
                                skeleton.setSkinByName(activeSkin.name);
                                skeleton.setSlotsToSetupPose();
                            }
                        } else if (skins.length === 1) {
                            skeleton.setSkinByName(skins[0].name);
                            skeleton.setSlotsToSetupPose();
                        }
                    }

                    // 2. Discover available animations
                    let animNames = [];
                    if (skeletonData && skeletonData.animations) {
                        animNames = skeletonData.animations.map(a => a.name);
                    } else if (player.animationState && player.animationState.data && player.animationState.data.skeletonData) {
                        animNames = player.animationState.data.skeletonData.animations.map(a => a.name);
                    }
                    entity.availableAnims = animNames;

                    // 3. Play default Idle_1 animation
                    let defaultAnim = this.findIdleAnimation(entity);
                    entity.currentAnim = defaultAnim;
                    try {
                        player.setAnimation(defaultAnim, true);
                    } catch (e) {
                        try {
                            if (player.animationState) {
                                player.animationState.setAnimation(0, defaultAnim, true);
                            }
                        } catch (ex) {}
                    }

                    // 4. Lock Viewport (2:1 proportion)
                    setTimeout(() => {
                        this.lockHeightViewport(player, defaultAnim);
                        this.update2DTransform(entity);
                        if (this.activeEntity === entity) {
                            this.updateBottomBarUI(entity);
                        }
                    }, 50);
                },
                error: (player, reason) => {
                    console.warn(`Spine load error for ${entity.char.name}:`, reason);
                    slot.innerHTML = `
                        <img src="${entity.char.avatar || 'assets/placeholder.png'}" 
                             style="width:130px; height:130px; border-radius:50%; object-fit:cover; margin-top:50px; box-shadow:0 8px 24px rgba(0,0,0,0.2);">
                    `;
                }
            });
        } catch (e) {
            console.error("Error loading chibi spine:", e);
        }
    }

    findIdleAnimation(entity) {
        const anims = entity.availableAnims || [];
        return anims.find(a => a === "Idle_1") || 
               anims.find(a => a.toLowerCase() === "idle_1") || 
               anims.find(a => a === "Idle") ||
               anims.find(a => a.toLowerCase().includes("idle")) || 
               anims[0] || "Idle_1";
    }

    lockHeightViewport(player, animationName) {
        try {
            const bounds = player.currentViewport;
            if (!bounds || !(bounds.width > 0) || !(bounds.height > 0)) return;

            const cfg = player.config.viewport;
            const width = bounds.height / 1.75;
            cfg.x = bounds.x + bounds.width / 2 - width / 2;
            cfg.y = bounds.y;
            cfg.width = width;
            cfg.height = bounds.height;
            cfg.padLeft = 0;
            cfg.padRight = 0;
            cfg.padTop = "18%";
            cfg.padBottom = "28%";
            player.setViewport(animationName);
        } catch (e) {}
    }

    bindEntityEvents(entity) {
        const hitbox = entity.el.querySelector(".chibi-grab-hitbox");
        const btnDelete = entity.el.querySelector(".btn-mini-delete");

        if (btnDelete) {
            btnDelete.addEventListener("click", (e) => {
                e.stopPropagation();
                this.removeEntity(entity);
            });
        }

        if (hitbox) {
            hitbox.addEventListener("pointerdown", (e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation();
                this.setActiveEntity(entity);
                this.startDragging(entity, e);
            });
        }
    }

    setActiveEntity(entity) {
        if (!entity) return;
        this.activeEntity = entity;

        this.entities.forEach(e => {
            e.el.classList.toggle("is-active", e === entity);
        });

        // Update Top HUD Badges
        const nameBadge = document.getElementById("pg-badge-name");
        const skinBadge = document.getElementById("pg-badge-skin");
        const stateBadge = document.getElementById("pg-badge-state");

        if (nameBadge) nameBadge.textContent = entity.char.name;
        if (skinBadge) skinBadge.textContent = entity.skin.label || "Normal";
        if (stateBadge) stateBadge.textContent = `${entity.currentAnim} (Active)`;

        // Update Bottom Bar Controls
        this.updateBottomBarUI(entity);
    }

    updateBottomBarUI(entity) {
        // 1. Populate Skin Dropdown
        if (this.skinSelect) {
            this.skinSelect.innerHTML = "";
            const skins = entity.availableSkins || [];
            skins.forEach(s => {
                const opt = document.createElement("option");
                opt.value = s.id;
                opt.textContent = s.label || s.id;
                if (s.id === entity.skin.id) opt.selected = true;
                this.skinSelect.appendChild(opt);
            });
        }

        // 2. Populate Animation Chip Buttons
        if (this.animButtonsContainer) {
            this.animButtonsContainer.innerHTML = "";
            const anims = entity.availableAnims || ["Idle_1", "Touch_Idle", "Attack", "Move"];
            
            // Priority ordering for cleaner UX, but listing 100% of all animations
            const priority = ["Idle_1", "Touch_Idle", "Tickle_Idle", "Tickle_Idle_1", "Tickle_Idle_2", "Pat_Idle", "Move", "Character_Ball_Move", "Attack", "Die"];
            const sortedAnims = [...new Set([
                ...priority.filter(a => anims.includes(a)), 
                ...anims.sort((a, b) => a.localeCompare(b))
            ])];

            sortedAnims.forEach(anim => {
                const btn = document.createElement("button");
                btn.className = `pg-anim-btn ${anim === entity.currentAnim ? 'active' : ''}`;
                btn.textContent = anim;
                btn.title = `Play ${anim}`;
                btn.addEventListener("click", () => {
                    this.animButtonsContainer.querySelectorAll(".pg-anim-btn").forEach(b => b.classList.remove("active"));
                    btn.classList.add("active");
                    this.setEntityAnimation(entity, anim, true, true);
                    this.updateStatusBadge(`${anim}`, "#ff6b9d");
                });
                this.animButtonsContainer.appendChild(btn);
            });
        }
    }

    changeEntitySkin(entity, skinId) {
        const targetSkin = (entity.availableSkins || []).find(s => s.id === skinId);
        if (!targetSkin) return;
        entity.skin = targetSkin;
        entity.skinIndex = entity.availableSkins.indexOf(targetSkin);
        this.loadEntitySpine(entity);

        const skinBadge = document.getElementById("pg-badge-skin");
        if (skinBadge) skinBadge.textContent = targetSkin.label || "Normal";
        window.App.showToast(`Switched to ${targetSkin.label || 'Skin'}`);
    }

    updateStatusBadge(text, color = "#10b981") {
        const stateBadge = document.getElementById("pg-badge-state");
        if (stateBadge) {
            stateBadge.textContent = text;
            stateBadge.style.color = color;
        }
    }

    updateCompanionCount() {
        const count = this.entities.length;
        const countBadge = document.getElementById("pg-badge-comp-count");
        const modalCount = document.getElementById("spawner-count-text");
        if (countBadge) countBadge.textContent = `Chibis: ${count}/32`;
        if (modalCount) modalCount.textContent = `${count} / 32`;
    }

    startDragging(entity, e) {
        this.activeDragEntity = entity;
        entity.isDragging = true;
        entity.isWalking = false;
        entity.pointerId = e.pointerId;
        entity.state = "dragging";

        const arenaRect = this.viewport.getBoundingClientRect();
        const mouseX = e.clientX - arenaRect.left;
        const mouseY = e.clientY - arenaRect.top;

        entity.dragStartX = mouseX;
        entity.dragStartY = mouseY;
        entity.grabOffsetX = mouseX - entity.x;
        entity.grabOffsetY = mouseY - entity.y;

        entity.lastMouseX = mouseX;
        entity.lastMouseY = mouseY;
        entity.lastMouseTime = performance.now();
        entity.mouseVelocityX = 0;
        entity.mouseVelocityY = 0;
        entity.wobble = 0.25;

        entity.el.classList.add("is-dragging");
        this.setEntityAnimation(entity, this.getRandomDragAnimation(entity), true);
        this.updateStatusBadge("Grabbed (Dragging)", "#f59e0b");
    }

    onGlobalPointerMove(e) {
        if (!this.activeDragEntity) return;

        const entity = this.activeDragEntity;
        const arenaRect = this.viewport.getBoundingClientRect();
        const mouseX = e.clientX - arenaRect.left;
        const mouseY = e.clientY - arenaRect.top;
        const now = performance.now();
        const dt = Math.max(0.001, (now - entity.lastMouseTime) / 1000);

        const dx = mouseX - entity.lastMouseX;
        const dy = mouseY - entity.lastMouseY;

        entity.mouseVelocityX = dx / dt;
        entity.mouseVelocityY = dy / dt;

        entity.lastMouseX = mouseX;
        entity.lastMouseY = mouseY;
        entity.lastMouseTime = now;

        const targetX = mouseX - entity.grabOffsetX;
        const targetY = mouseY - entity.grabOffsetY;

        const smoothFactor = 1 - Math.exp(-28 * dt);
        entity.x += (targetX - entity.x) * smoothFactor;
        entity.y += (targetY - entity.y) * smoothFactor;

        const horizon = (this.ch || arenaRect.height) * this.HORIZON_RATIO;
        const floorMinY = horizon + 40;
        const floorMaxY = (this.ch || arenaRect.height) - 60;

        entity.groundY = Math.max(floorMinY, Math.min(floorMaxY, entity.y + 180));
        entity.elevationZ = Math.max(0, entity.groundY - (entity.y + 180) + 35);

        const maxTilt = 28;
        entity.targetTilt = Math.max(-maxTilt, Math.min(maxTilt, entity.mouseVelocityX * 0.03));

        const speed = Math.sqrt(entity.mouseVelocityX ** 2 + entity.mouseVelocityY ** 2);
        entity.scaleY = Math.min(1.20, 1 + speed * 0.00012 + entity.wobble);
        entity.scaleX = Math.max(0.84, 1 - speed * 0.00008 - entity.wobble * 0.5);

        this.update2DTransform(entity);
    }

    onGlobalPointerUp(e) {
        if (!this.activeDragEntity) return;

        const entity = this.activeDragEntity;
        this.activeDragEntity = null;
        entity.isDragging = false;
        entity.pointerId = null;
        entity.el.classList.remove("is-dragging");

        const dragDist = Math.hypot(entity.lastMouseX - entity.dragStartX, entity.lastMouseY - entity.dragStartY);

        if (dragDist < 16) {
            this.handlePoke(entity);
        } else {
            entity.state = "falling";
            entity.vx = entity.mouseVelocityX * this.physics.throwMultiplier;
            entity.vy = entity.mouseVelocityY * this.physics.throwMultiplier;

            const maxThrow = 1600;
            entity.vx = Math.max(-maxThrow, Math.min(maxThrow, entity.vx));
            entity.vy = Math.max(-maxThrow, Math.min(maxThrow, entity.vy));
            this.updateStatusBadge("Thrown (Airborne)", "#f59e0b");
        }
    }

    handlePoke(entity) {
        entity.isManualAnim = false;
        entity.vz = -280;
        entity.vx = (Math.random() - 0.5) * 120;
        entity.wobble = 0.3;
        entity.state = "poking";

        const anims = entity.availableAnims || [];
        const interactive = anims.filter(a => {
            const low = a.toLowerCase();
            return low.includes("touch") || low.includes("tickle") || low.includes("attack") || low.includes("pat") || low.includes("smash");
        });

        const fallback = anims.filter(a => !a.toLowerCase().includes("idle_1"));
        const chosen = interactive.length > 0 ? interactive[Math.floor(Math.random() * interactive.length)] : (fallback[0] || anims[0] || "Idle_1");

        try {
            entity.currentAnim = chosen;
            entity.player.setAnimation(chosen, false);
            entity.player.timeScale = this.speedMultiplier;
            this.lockHeightViewport(entity.player, chosen);
            this.updateStatusBadge(`${chosen} (Interacting)`, "#ff6b9d");

            setTimeout(() => {
                if (!entity.isDragging && !entity.isWalking && !entity.isManualAnim) {
                    const idle = this.findIdleAnimation(entity);
                    this.setEntityAnimation(entity, idle, true);
                    this.updateStatusBadge(`${idle} (Standing)`, "#10b981");
                }
            }, 1400);
        } catch (e) {
            console.warn("Poke animation error:", e);
        }
    }

    walkActiveEntityTo(targetX, targetY) {
        if (!this.activeEntity || this.activeEntity.isDragging) return;
        const e = this.activeEntity;
        e.isManualAnim = false;

        const horizon = (this.ch || 600) * this.HORIZON_RATIO;
        const floorMinY = horizon + 40;
        const floorMaxY = (this.ch || 600) - 60;

        e.groundY = Math.max(floorMinY, Math.min(floorMaxY, targetY));
        e.targetWalkX = Math.max(40, Math.min((this.cw || 900) - 200, targetX - 80));
        e.targetWalkY = e.groundY - 180;
        e.isWalking = true;

        const moveAnim = (e.availableAnims || []).find(a => a.toLowerCase().includes("move")) || e.currentAnim;
        this.setEntityAnimation(e, moveAnim, true);
        this.updateStatusBadge(`Move (Walking)`, "#00d2ff");

        // Destination pin
        this.destPin = {
            x: targetX,
            y: targetY,
            born: performance.now()
        };
    }

    getRandomDragAnimation(entity) {
        const anims = entity.availableAnims || [];
        const dragAnims = anims.filter(a => {
            const low = a.toLowerCase();
            return low.includes("tickle") || low.includes("touch") || low.includes("pat") || low.includes("move");
        });
        return dragAnims.length > 0 ? dragAnims[Math.floor(Math.random() * dragAnims.length)] : this.findIdleAnimation(entity);
    }

    setEntityAnimation(entity, animName, loop = true, isManual = false) {
        if (!entity || !entity.player || !animName) return;
        entity.currentAnim = animName;
        if (isManual) {
            entity.isManualAnim = true;
            entity.isWalking = false;
        }

        try {
            entity.player.setAnimation(animName, loop);
            entity.player.timeScale = this.speedMultiplier;
            this.lockHeightViewport(entity.player, animName);
        } catch (e) {
            try {
                if (entity.player.animationState) {
                    entity.player.animationState.setAnimation(0, animName, loop);
                }
            } catch (ex) {}
        }

        if (this.activeEntity === entity) {
            const stateBadge = document.getElementById("pg-badge-state");
            if (stateBadge) stateBadge.textContent = `${animName}`;
            if (this.animButtonsContainer) {
                this.animButtonsContainer.querySelectorAll(".pg-anim-btn").forEach(b => {
                    b.classList.toggle("active", b.textContent === animName);
                });
            }
        }
    }

    removeEntity(entity) {
        if (entity.player) {
            try { entity.player.dispose(); } catch (e) {}
        }
        if (entity.el && entity.el.parentNode) {
            entity.el.parentNode.removeChild(entity.el);
        }
        this.entities = this.entities.filter(e => e.id !== entity.id);
        if (this.activeEntity === entity) {
            this.activeEntity = this.entities[0] || null;
            if (this.activeEntity) this.setActiveEntity(this.activeEntity);
        }
        this.updateCompanionCount();
    }

    clearAll() {
        [...this.entities].forEach(e => this.removeEntity(e));
        this.activeEntity = null;
        this.updateCompanionCount();
        this.closeSpawner();
        window.App.showToast("Room cleared.");
    }

    scatterAll() {
        this.entities.forEach(e => {
            e.vx = (Math.random() - 0.5) * 1200;
            e.vy = (Math.random() - 0.5) * 750;
            e.vz = -450 - Math.random() * 400;
            e.wobble = 0.35;
            e.state = "falling";
            this.setEntityAnimation(e, this.getRandomDragAnimation(e), true);
        });
        window.App.showToast("Tossed everyone into the air!");
    }

    alignAll() {
        if (this.entities.length === 0) return;
        const cw = this.cw || this.viewport.clientWidth;
        const ch = this.ch || this.viewport.clientHeight;
        const count = this.entities.length;
        const spacing = Math.min(180, (cw - 200) / Math.max(1, count - 1));
        const startX = (cw - (spacing * (count - 1))) / 2 - 110;
        const floorY = ch - 160;

        this.entities.forEach((e, idx) => {
            e.x = startX + idx * spacing;
            e.groundY = floorY;
            e.y = floorY - 180;
            e.elevationZ = 0;
            e.vx = 0;
            e.vy = 0;
            e.vz = 0;
            e.wobble = 0;
            e.tiltAngle = 0;
            e.state = "idle";
            e.isWalking = false;
            const idle = this.findIdleAnimation(e);
            this.setEntityAnimation(e, idle, true);
            this.update2DTransform(e);
        });
        window.App.showToast("Chibis lined up!");
    }

    spawnRandomChibi() {
        if (!window.TRICKCAL_CHARACTERS || window.TRICKCAL_CHARACTERS.length === 0) return;
        const randomChar = window.TRICKCAL_CHARACTERS[Math.floor(Math.random() * window.TRICKCAL_CHARACTERS.length)];
        this.spawnChibi(randomChar);
        this.closeSpawner();
        window.App.showToast(`Summoned random: ${randomChar.name}`);
    }

    openSpawner() {
        if (!this.spawnerModal) return;
        this.spawnerModal.classList.add("open");
        this.renderSpawnerGrid(this.spawnerSearch ? this.spawnerSearch.value : "");
    }

    closeSpawner() {
        if (this.spawnerModal) this.spawnerModal.classList.remove("open");
    }

    renderSpawnerGrid(filterText = "") {
        if (!this.spawnerGrid || !window.TRICKCAL_CHARACTERS) return;
        this.spawnerGrid.innerHTML = "";

        const query = filterText.toLowerCase().trim();
        const list = window.TRICKCAL_CHARACTERS.filter(c => {
            const matchesQuery = !query || c.name.toLowerCase().includes(query) || (c.personality || '').toLowerCase().includes(query);
            const matchesRarity = this.spawnerFilterRarity === "ALL" || (c.rarity || "SSR").toUpperCase() === this.spawnerFilterRarity;
            return matchesQuery && matchesRarity;
        });

        const activeNames = this.entities.map(e => e.char.name);

        list.forEach(c => {
            const card = document.createElement("div");
            const inRoom = activeNames.includes(c.name);
            card.className = `spawner-card ${inRoom ? 'in-room' : ''}`;
            card.innerHTML = `
                <img class="spawner-avatar" src="${c.avatar || 'assets/placeholder.png'}" alt="${c.name}" loading="lazy">
                <span class="spawner-name">${c.name}</span>
                <span class="badge-rarity ${(c.rarity || 'ssr').toLowerCase()}" style="margin-top:4px; font-size:0.65rem;">${c.rarity || 'SSR'}</span>
            `;
            card.addEventListener("click", () => {
                this.spawnChibi(c);
                this.closeSpawner();
                window.App.showToast(`Summoned ${c.name}`);
            });
            this.spawnerGrid.appendChild(card);
        });
    }

    startPhysicsAndRenderLoop() {
        const loop = (currentTime) => {
            const dt = Math.min(0.04, (currentTime - this.lastFrameTime) / 1000);
            this.lastFrameTime = currentTime;

            this.updatePhysics(dt);
            this.renderPristineWhiteRoom();
            this.depthSortEntities();

            requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
    }

    updatePhysics(dt) {
        if (!this.viewport) return;
        const cw = this.cw || this.viewport.clientWidth || 900;
        const ch = this.ch || this.viewport.clientHeight || 600;
        const horizon = ch * this.HORIZON_RATIO;
        const floorMinY = horizon + 40;
        const floorMaxY = ch - 60;

        // Active Entity Keyboard Navigation
        if (this.activeEntity && !this.activeEntity.isDragging) {
            let kx = 0, ky = 0;
            if (this.keys.a || this.keys.ArrowLeft)  kx -= 1;
            if (this.keys.d || this.keys.ArrowRight) kx += 1;
            if (this.keys.w || this.keys.ArrowUp)    ky -= 1;
            if (this.keys.s || this.keys.ArrowDown)  ky += 1;

            if (kx !== 0 || ky !== 0) {
                const moveSpeed = 220 * this.speedMultiplier;
                this.activeEntity.vx = kx * moveSpeed;
                this.activeEntity.vy = ky * moveSpeed * 0.7;
                this.activeEntity.isWalking = true;
                if (kx !== 0) this.activeEntity.facing = kx > 0 ? 1 : -1;

                const moveAnim = (this.activeEntity.availableAnims || []).find(a => a.toLowerCase().includes("move")) || this.activeEntity.currentAnim;
                if (this.activeEntity.currentAnim !== moveAnim) {
                    this.setEntityAnimation(this.activeEntity, moveAnim, true);
                    this.updateStatusBadge(`Move (Walking)`, "#00d2ff");
                }
            } else if (this.activeEntity.isWalking && !this.destPin) {
                this.activeEntity.isWalking = false;
                this.activeEntity.vx = 0;
                this.activeEntity.vy = 0;
                const idle = this.findIdleAnimation(this.activeEntity);
                this.setEntityAnimation(this.activeEntity, idle, true);
                this.updateStatusBadge(`${idle} (Standing)`, "#10b981");
            }
        }

        // Entities Physics Step
        this.entities.forEach(e => {
            if (e.wobble > 0.001) {
                e.wobble *= Math.exp(-8 * dt);
            } else {
                e.wobble = 0;
            }

            if (e.isDragging) return;

            // Walking to destination pin
            if (e.isWalking && e === this.activeEntity && this.destPin) {
                const dx = e.targetWalkX - e.x;
                const dy = e.targetWalkY - e.y;
                const dist = Math.hypot(dx, dy);

                if (dist > 6) {
                    const walkSpeed = 220 * this.speedMultiplier;
                    e.vx = (dx / dist) * walkSpeed;
                    e.vy = (dy / dist) * walkSpeed * 0.7;
                    if (Math.abs(dx) > 1) e.facing = dx > 0 ? 1 : -1;
                } else {
                    e.isWalking = false;
                    e.vx = 0;
                    e.vy = 0;
                    this.destPin = null;
                    const idle = this.findIdleAnimation(e);
                    this.setEntityAnimation(e, idle, true);
                    this.updateStatusBadge(`${idle} (Standing)`, "#10b981");
                }
            } else if (!e.isWalking) {
                e.vy += this.physics.gravity * 0.7 * dt;
                e.vx *= this.physics.friction;
                e.vy *= this.physics.friction;
            }

            e.x += e.vx * dt;
            e.y += e.vy * dt;

            e.tiltAngle += (0 - e.tiltAngle) * (dt * 8);
            e.scaleX += (1 - e.scaleX) * (dt * 10);
            e.scaleY += (1 - e.scaleY) * (dt * 10);

            // Wall bounds
            const minX = -40;
            const maxX = cw - 180;
            if (e.x < minX) {
                e.x = minX;
                e.vx = -e.vx * this.physics.bounciness;
                e.wobble = 0.2;
            } else if (e.x > maxX) {
                e.x = maxX;
                e.vx = -e.vx * this.physics.bounciness;
                e.wobble = 0.2;
            }

            if (e.y < 20) {
                e.y = 20;
                e.vy = -e.vy * this.physics.bounciness;
            }

            const targetGroundY = Math.max(floorMinY, Math.min(floorMaxY, e.groundY));
            const feetY = e.y + 190;

            if (feetY >= targetGroundY && !e.isWalking) {
                const impactSpeed = e.vy;
                e.y = targetGroundY - 190;

                if (impactSpeed > 160) {
                    e.vy = -impactSpeed * this.physics.bounciness;
                    e.scaleY = 0.82;
                    e.scaleX = 1.18;
                    e.wobble = 0.22;
                } else {
                    e.vy = 0;
                    e.vx *= this.physics.floorFriction;

                    if (!e.isManualAnim && e.state !== "idle" && Math.abs(e.vx) < 5) {
                        e.state = "idle";
                        e.vx = 0;
                        const idle = this.findIdleAnimation(e);
                        this.setEntityAnimation(e, idle, true);
                    }
                }
            }

            this.update2DTransform(e);
        });
    }

    update2DTransform(entity) {
        if (!entity.el) return;
        const ch = this.ch || this.viewport.clientHeight || 600;
        const horizon = ch * this.HORIZON_RATIO;
        const floorMinY = horizon + 40;
        const floorMaxY = ch - 60;

        const depthNormalized = Math.max(0, Math.min(1, (entity.y + 190 - floorMinY) / (floorMaxY - floorMinY)));
        entity.depthScale = this.minDepthScale + depthNormalized * (this.maxDepthScale - this.minDepthScale);

        const rot = entity.isDragging ? entity.targetTilt : entity.tiltAngle;
        const finalScaleX = (entity.scaleX - entity.wobble * 0.4) * entity.depthScale;
        const finalScaleY = (entity.scaleY + entity.wobble * 0.8) * entity.depthScale;

        entity.el.style.transform = `translate3d(${entity.x.toFixed(1)}px, ${entity.y.toFixed(1)}px, 0) rotate(${rot.toFixed(1)}deg) scale(${finalScaleX.toFixed(3)}, ${finalScaleY.toFixed(3)})`;

        if (entity.shadowEl) {
            const shadowElevation = Math.max(0, entity.groundY - (entity.y + 190));
            const shadowScale = Math.max(0.3, (1 - shadowElevation * 0.003)) * entity.depthScale;
            const shadowOpacity = Math.max(0.15, (0.65 - shadowElevation * 0.003));
            entity.shadowEl.style.transform = `scale(${shadowScale.toFixed(2)})`;
            entity.shadowEl.style.opacity = shadowOpacity.toFixed(2);
        }
    }

    depthSortEntities() {
        this.entities.sort((a, b) => (a.y + 190) - (b.y + 190));
        this.entities.forEach((e, idx) => {
            if (e.el && !e.isDragging) {
                e.el.style.zIndex = 10 + idx;
            }
        });
    }

    renderPristineWhiteRoom() {
        if (!this.bgCtx || !this.cw || !this.ch) return;
        const ctx = this.bgCtx;
        const cw = this.cw;
        const ch = this.ch;
        const horizon = ch * this.HORIZON_RATIO;

        ctx.clearRect(0, 0, cw, ch);

        // ── 1. Pristine High-Tech White Wall Panels ──
        const wallGrad = ctx.createLinearGradient(0, 0, 0, horizon);
        wallGrad.addColorStop(0, "#f8fafc");
        wallGrad.addColorStop(0.6, "#f1f5f9");
        wallGrad.addColorStop(1, "#e2e8f0");
        ctx.fillStyle = wallGrad;
        ctx.fillRect(0, 0, cw, horizon);

        // Vertical panel seams every 260px
        ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
        ctx.lineWidth = 1.5;
        for (let x = 80; x < cw; x += 260) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, horizon);
            ctx.stroke();

            // Panel joint nodes
            ctx.fillStyle = "rgba(100, 116, 139, 0.35)";
            ctx.fillRect(x - 3, 50, 6, 12);
            ctx.fillRect(x - 3, 120, 6, 12);
        }

        // Horizontal panel dividers
        ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, 56); ctx.lineTo(cw, 56);
        ctx.moveTo(0, 126); ctx.lineTo(cw, 126);
        ctx.stroke();

        // Overhead Ambient Cyan Light Bar
        const lightGrad = ctx.createLinearGradient(0, 0, cw, 0);
        lightGrad.addColorStop(0, "rgba(255, 107, 157, 0.35)");
        lightGrad.addColorStop(0.5, "rgba(255, 107, 157, 0.85)");
        lightGrad.addColorStop(1, "rgba(255, 107, 157, 0.35)");
        ctx.fillStyle = lightGrad;
        ctx.fillRect(0, 4, cw, 4);

        // Soft ambient downward glow
        const glowGrad = ctx.createLinearGradient(0, 8, 0, 90);
        glowGrad.addColorStop(0, "rgba(255, 107, 157, 0.12)");
        glowGrad.addColorStop(1, "rgba(255, 107, 157, 0)");
        ctx.fillStyle = glowGrad;
        ctx.fillRect(0, 8, cw, 82);

        // Trickcal Headquarters Wall Emblem
        ctx.save();
        const emblemX = cw / 2;
        ctx.fillStyle = "rgba(71, 85, 105, 0.75)";
        ctx.font = 'bold 12px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.textAlign = "center";
        ctx.letterSpacing = "1px";
        ctx.fillText("TRICKCAL CHIBI HEADQUARTERS // DORM DECK", emblemX, horizon - 50);

        ctx.fillStyle = "rgba(100, 116, 139, 0.60)";
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.fillText("SPINE 4.1 PHYSICS SANDBOX ONLINE", emblemX, horizon - 34);
        ctx.restore();

        // ── 2. Perspective Floor (Clean Platinum White Tiles) ──
        const floorGrad = ctx.createLinearGradient(0, horizon, 0, ch);
        floorGrad.addColorStop(0, "#f1f5f9");
        floorGrad.addColorStop(0.35, "#e2e8f0");
        floorGrad.addColorStop(1, "#cbd5e1");
        ctx.fillStyle = floorGrad;
        ctx.fillRect(0, horizon, cw, ch - horizon);

        // Horizontal Depth Grid Lines
        ctx.strokeStyle = "rgba(148, 163, 184, 0.40)";
        ctx.lineWidth = 1;
        const depthSteps = [horizon + 25, horizon + 55, horizon + 95, horizon + 145, horizon + 210, horizon + 290, horizon + 380, horizon + 480];
        depthSteps.forEach(dy => {
            if (dy < ch) {
                ctx.beginPath();
                ctx.moveTo(0, dy);
                ctx.lineTo(cw, dy);
                ctx.stroke();
            }
        });

        // Perspective Converging Lines
        const centerX = cw / 2;
        for (let i = -10; i <= 10; i++) {
            const topSx = centerX + i * 50;
            const botSx = centerX + i * 140;
            ctx.beginPath();
            ctx.moveTo(topSx, horizon);
            ctx.lineTo(botSx, ch);
            ctx.stroke();
        }

        // Luminous Pink Baseboard LED Strip
        ctx.fillStyle = "#334155";
        ctx.fillRect(0, horizon - 2, cw, 3);

        ctx.save();
        ctx.shadowColor = "#ff6b9d";
        ctx.shadowBlur = 10;
        ctx.strokeStyle = "#ff6b9d";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(0, horizon + 1);
        ctx.lineTo(cw, horizon + 1);
        ctx.stroke();
        ctx.restore();

        // ── 3. Destination Pin ──
        if (this.destPin) {
            const age = performance.now() - this.destPin.born;
            if (age < 2200) {
                const alpha = Math.max(0, 1 - age / 2200);
                const bounce = Math.sin(performance.now() * 0.008) * 5;
                const pinY = this.destPin.y - 24 + bounce;

                ctx.save();
                ctx.globalAlpha = alpha;
                ctx.shadowColor = "#ff6b9d";
                ctx.shadowBlur = 12;
                ctx.strokeStyle = "#ff6b9d";
                ctx.lineWidth = 2.5;

                // Chevron
                ctx.beginPath();
                ctx.moveTo(this.destPin.x - 10, pinY - 8);
                ctx.lineTo(this.destPin.x, pinY);
                ctx.lineTo(this.destPin.x + 10, pinY - 8);
                ctx.stroke();

                // Circle at landing point
                ctx.fillStyle = "rgba(255, 107, 157, 0.35)";
                ctx.beginPath();
                ctx.ellipse(this.destPin.x, this.destPin.y, 16, 6, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.restore();
            } else {
                this.destPin = null;
            }
        }
    }
}

window.ChibiPlayground = ChibiPlayground;
