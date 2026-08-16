/**
 * Trickcal Chibi Go! 2.5D High-Performance Physics Playground & Drag Sandbox
 * - Clean, authentic gameplay without emoji / speech bubble spam
 * - Proper Spine 4.1 Skin Resolution (auto-selects non-default skin like 'Normal')
 * - Interactive animation triggers on Click (Touch / Attack / Tickle) and Drag
 * - LockHeightViewport framing for crisp 2:1 Chibi proportions
 * - Offscreen Canvas Buffer for locked 60/120 FPS rendering
 * - Natural Floor Spawning Bounds (room middle-to-bottom)
 * - Frame-Rate Independent Exponential Smoothing (Lerp) for dragging
 */

class ChibiPlayground {
    constructor() {
        this.arena = document.getElementById("sandbox-arena");
        this.bgCanvas = document.getElementById("sandbox-25d-canvas");
        this.bgCtx = this.bgCanvas ? this.bgCanvas.getContext("2d", { alpha: false, desynchronized: true }) : null;
        
        // Offscreen canvas buffer for instant 2.5D background rendering
        this.offscreenCanvas = document.createElement("canvas");
        this.offscreenCtx = this.offscreenCanvas.getContext("2d");
        this.needsBgRedraw = true;

        this.entities = [];
        this.activeDragEntity = null;
        
        // 2.5D Perspective Dimensions
        this.HORIZON_RATIO = 0.35;
        this.minDepthScale = 0.75;
        this.maxDepthScale = 1.22;
        
        // Physics configuration
        this.physics = {
            gravity: 1600,
            bounciness: 0.48,
            friction: 0.985,
            floorFriction: 0.88,
            throwMultiplier: 1.15
        };

        this.currentTheme = "white";
        this.lastFrameTime = performance.now();
        this.ambientTime = 0;
        
        this.initUI();
        this.initCanvasResize();
        this.startPhysicsAndRenderLoop();
    }

    initUI() {
        this.btnOpenSpawner = document.getElementById("btn-open-spawner");
        this.spawnerModal = document.getElementById("spawner-modal");
        this.btnCloseSpawner = document.getElementById("btn-close-spawner");
        this.spawnerSearch = document.getElementById("spawner-search");
        this.spawnerGrid = document.getElementById("spawner-grid");

        this.bgButtons = document.querySelectorAll("[data-bg]");
        this.bgButtons.forEach(btn => {
            btn.addEventListener("click", () => {
                const bg = btn.getAttribute("data-bg");
                this.setTheme(bg);
                this.bgButtons.forEach(b => b.classList.remove("active"));
                btn.classList.add("active");
            });
        });

        this.btnClearArena = document.getElementById("btn-clear-arena");
        this.btnScatterChibis = document.getElementById("btn-scatter-chibis");
        this.btnResetPositions = document.getElementById("btn-reset-positions");

        if (this.btnOpenSpawner) this.btnOpenSpawner.addEventListener("click", () => this.openSpawner());
        if (this.btnCloseSpawner) this.btnCloseSpawner.addEventListener("click", () => this.closeSpawner());
        if (this.spawnerModal) {
            this.spawnerModal.addEventListener("click", (e) => {
                if (e.target === this.spawnerModal) this.closeSpawner();
            });
        }
        if (this.spawnerSearch) {
            this.spawnerSearch.addEventListener("input", (e) => this.filterSpawner(e.target.value));
        }

        if (this.btnClearArena) this.btnClearArena.addEventListener("click", () => this.clearAll());
        if (this.btnScatterChibis) this.btnScatterChibis.addEventListener("click", () => this.scatterAll());
        if (this.btnResetPositions) this.btnResetPositions.addEventListener("click", () => this.alignAll());

        window.addEventListener("pointermove", (e) => this.onGlobalPointerMove(e), { passive: false });
        window.addEventListener("pointerup", (e) => this.onGlobalPointerUp(e), { passive: true });
        window.addEventListener("pointercancel", (e) => this.onGlobalPointerUp(e), { passive: true });
    }

    initCanvasResize() {
        const resize = () => {
            if (!this.arena || !this.bgCanvas) return;
            const rect = this.arena.getBoundingClientRect();
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            this.cw = rect.width;
            this.ch = rect.height;

            this.bgCanvas.width = this.cw * dpr;
            this.bgCanvas.height = this.ch * dpr;

            this.offscreenCanvas.width = this.cw * dpr;
            this.offscreenCanvas.height = this.ch * dpr;

            if (this.bgCtx) this.bgCtx.scale(dpr, dpr);
            if (this.offscreenCtx) this.offscreenCtx.scale(dpr, dpr);

            this.horizonY = this.ch * this.HORIZON_RATIO;
            this.floorMinY = this.horizonY + 40;
            this.floorMaxY = this.ch - 60;
            this.needsBgRedraw = true;
        };

        window.addEventListener("resize", resize);
        setTimeout(resize, 80);
    }

    setTheme(themeName) {
        this.currentTheme = themeName;
        this.needsBgRedraw = true;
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

    async spawnChibi(char, startX = null, startY = null, skinId = null) {
        if (!this.arena) return;

        const cw = this.cw || this.arena.clientWidth || 900;
        const ch = this.ch || this.arena.clientHeight || 600;
        const horizon = ch * this.HORIZON_RATIO;
        
        // Spawn on the playable floor (middle to bottom)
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
            <div class="chibi-shadow" id="shadow_${entityId}"></div>
            <div class="chibi-mini-controls">
                <button class="btn-mini btn-mini-skin" title="Change Skin"><i data-lucide="sparkles"></i></button>
                <button class="btn-mini btn-mini-delete" title="Remove Chibi"><i data-lucide="x"></i></button>
            </div>
            <div class="chibi-nametag">
                <span class="badge-rarity ${(char.rarity || 'ssr').toLowerCase()}">${char.rarity || 'SSR'}</span>
                <span>${char.name}</span>
            </div>
            <div class="chibi-spine-slot" id="slot_${entityId}"></div>
            <div class="chibi-grab-hitbox"></div>
        `;

        this.arena.appendChild(el);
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
            y: floorY - 140,
            groundY: floorY,
            elevationZ: 140,
            
            vx: (Math.random() - 0.5) * 60,
            vy: 0,
            vz: -150,
            
            depthScale: 1.0,
            scaleX: 1,
            scaleY: 1,
            wobble: 0,
            tiltAngle: 0,
            targetTilt: 0,
            
            isDragging: false,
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

                    // 1. CRITICAL: Select valid non-default skin (Normal) so body & clothes render!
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

                    // 2. Discover available animations safely
                    let animNames = [];
                    if (skeletonData && skeletonData.animations) {
                        animNames = skeletonData.animations.map(a => a.name);
                    } else if (player.animationState && player.animationState.data && player.animationState.data.skeletonData) {
                        animNames = player.animationState.data.skeletonData.animations.map(a => a.name);
                    }
                    entity.availableAnims = animNames;

                    // 3. Play default idle animation
                    let defaultAnim = animNames.find(a => a === "Idle_1") || 
                                      animNames.find(a => a.toLowerCase().includes("idle")) || 
                                      animNames[0];
                    if (defaultAnim) {
                        entity.currentAnim = defaultAnim;
                        try {
                            player.setAnimation(defaultAnim, true);
                        } catch (e) {}
                    }

                    // 4. Lock Viewport Framing (2:1 proportion)
                    setTimeout(() => {
                        this.lockHeightViewport(player, defaultAnim);
                        this.update2DTransform(entity);
                    }, 50);
                },
                error: (player, reason) => {
                    console.warn(`Spine load error for ${entity.char.name}:`, reason);
                    slot.innerHTML = `
                        <img src="${entity.char.avatar || 'assets/placeholder.png'}" 
                             style="width:130px; height:130px; border-radius:50%; object-fit:cover; margin-top:50px; box-shadow:0 8px 24px rgba(0,0,0,0.5);">
                    `;
                }
            });
        } catch (e) {
            console.error("Error loading 2.5D chibi spine:", e);
        }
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
        const btnSkin = entity.el.querySelector(".btn-mini-skin");
        const miniControls = entity.el.querySelector(".chibi-mini-controls");

        if (btnDelete) {
            btnDelete.addEventListener("click", (e) => {
                e.stopPropagation();
                this.removeEntity(entity);
            });
        }

        if (btnSkin) {
            btnSkin.addEventListener("click", (e) => {
                e.stopPropagation();
                this.cycleSkin(entity);
            });
        }

        if (hitbox) {
            hitbox.addEventListener("pointerdown", (e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation();
                this.startDragging(entity, e);
            });
        }

        // JS hover tracking with delay so mouse can move to mini controls without flicker
        // (CSS :hover fails because miniControls at top:-40px was outside overflow:hidden arena)
        let _hideTimer = null;
        const showControls = () => {
            clearTimeout(_hideTimer);
            if (miniControls) miniControls.classList.add("is-visible");
        };
        const hideControls = () => {
            clearTimeout(_hideTimer);
            _hideTimer = setTimeout(() => {
                if (miniControls) miniControls.classList.remove("is-visible");
            }, 120);
        };

        entity.el.addEventListener("mouseenter", showControls);
        entity.el.addEventListener("mouseleave", hideControls);
        if (miniControls) {
            miniControls.addEventListener("mouseenter", showControls);
            miniControls.addEventListener("mouseleave", hideControls);
        }
    }

    startDragging(entity, e) {
        this.activeDragEntity = entity;
        entity.isDragging = true;
        entity.pointerId = e.pointerId;
        entity.state = "dragging";

        const arenaRect = this.arena.getBoundingClientRect();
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
        entity.wobble = 0.2;

        entity.el.classList.add("is-dragging");
        this.setEntityAnimation(entity, this.getRandomDragAnimation(entity), true);
    }

    onGlobalPointerMove(e) {
        if (!this.activeDragEntity) return;

        const entity = this.activeDragEntity;
        const arenaRect = this.arena.getBoundingClientRect();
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

        // Increase threshold: anything < 18px is a tap/click, not a drag
        const dragDist = Math.hypot(entity.lastMouseX - entity.dragStartX, entity.lastMouseY - entity.dragStartY);

        if (dragDist < 18) {
            this.handlePoke(entity);
        } else {
            entity.state = "falling";
            entity.vx = entity.mouseVelocityX * this.physics.throwMultiplier;
            entity.vy = entity.mouseVelocityY * this.physics.throwMultiplier;

            const maxThrow = 1600;
            entity.vx = Math.max(-maxThrow, Math.min(maxThrow, entity.vx));
            entity.vy = Math.max(-maxThrow, Math.min(maxThrow, entity.vy));
        }
    }

    handlePoke(entity) {
        entity.vz = -260;
        entity.vx = (Math.random() - 0.5) * 100;
        entity.wobble = 0.28;
        entity.state = "poking";

        // Trigger interactive animation on click (Touch / Tickle / Attack / Move)
        const anims = entity.availableAnims || [];
        const interactiveAnims = anims.filter(a => {
            const low = a.toLowerCase();
            return low.includes("touch") || low.includes("tickle") || low.includes("pat") || low.includes("attack") || low.includes("move");
        });

        // Fallback: any animation that isn't idle (if no touch/attack anims found)
        const fallbackAnims = anims.filter(a => !a.toLowerCase().includes("idle"));

        const pool = interactiveAnims.length > 0 ? interactiveAnims : fallbackAnims;
        if (pool.length > 0) {
            const nextAnim = pool[Math.floor(Math.random() * pool.length)];
            this.setEntityAnimation(entity, nextAnim, false);
            // Always return to idle after ~1.5s, regardless of state
            setTimeout(() => {
                if (!entity.isDragging) {
                    const idleAnim = anims.find(a => a === "Idle_1") || anims.find(a => a.toLowerCase().includes("idle")) || anims[0];
                    if (idleAnim) this.setEntityAnimation(entity, idleAnim, true);
                    entity.state = "idle";
                }
            }, 1500);
        }
    }

    getRandomDragAnimation(entity) {
        const anims = entity.availableAnims || [];
        const dragAnims = anims.filter(a => {
            const low = a.toLowerCase();
            return low.includes("tickle") || low.includes("touch") || low.includes("pat") || low.includes("move");
        });
        if (dragAnims.length > 0) {
            return dragAnims[Math.floor(Math.random() * dragAnims.length)];
        }
        return entity.currentAnim || "Idle_1";
    }

    setEntityAnimation(entity, animName, loop = true) {
        if (!entity.player || !animName) return;
        entity.currentAnim = animName;
        try {
            entity.player.setAnimation(animName, loop);
        } catch (e) {
            if (entity.availableAnims && entity.availableAnims.length > 0) {
                try {
                    entity.player.setAnimation(entity.availableAnims[0], loop);
                } catch (ex) {}
            }
        }
    }

    cycleSkin(entity) {
        if (!entity.availableSkins || entity.availableSkins.length <= 1) {
            window.App.showToast(`${entity.char.name} only has 1 skin.`);
            return;
        }

        entity.skinIndex = (entity.skinIndex + 1) % entity.availableSkins.length;
        entity.skin = entity.availableSkins[entity.skinIndex];
        this.loadEntitySpine(entity);
        window.App.showToast(`Switched to ${entity.skin.label || 'Skin ' + (entity.skinIndex + 1)}`);
    }

    removeEntity(entity) {
        if (entity.player) {
            try { entity.player.dispose(); } catch (e) {}
        }
        if (entity.el && entity.el.parentNode) {
            entity.el.parentNode.removeChild(entity.el);
        }
        this.entities = this.entities.filter(e => e.id !== entity.id);
    }

    clearAll() {
        [...this.entities].forEach(e => this.removeEntity(e));
        window.App.showToast("Playground cleared.");
    }

    scatterAll() {
        if (!this.arena) return;
        this.entities.forEach(e => {
            e.vx = (Math.random() - 0.5) * 1100;
            e.vy = (Math.random() - 0.5) * 700;
            e.vz = -400 - Math.random() * 400;
            e.wobble = 0.3;
            e.state = "falling";
            this.setEntityAnimation(e, this.getRandomDragAnimation(e), true);
        });
    }

    alignAll() {
        if (!this.arena || this.entities.length === 0) return;
        const cw = this.cw || this.arena.clientWidth;
        const ch = this.ch || this.arena.clientHeight;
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
            const idle = (e.availableAnims || []).find(a => a.toLowerCase().includes("idle")) || e.currentAnim;
            this.setEntityAnimation(e, idle, true);
            this.update2DTransform(e);
        });
    }

    startPhysicsAndRenderLoop() {
        const loop = (currentTime) => {
            const dt = Math.min(0.04, (currentTime - this.lastFrameTime) / 1000);
            this.lastFrameTime = currentTime;
            this.ambientTime += dt;

            this.updatePhysics(dt);
            this.render25DRoom();
            this.depthSortEntities();

            requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
    }

    updatePhysics(dt) {
        if (!this.arena) return;
        const cw = this.cw || this.arena.clientWidth || 900;
        const ch = this.ch || this.arena.clientHeight || 600;
        const horizon = ch * this.HORIZON_RATIO;
        const floorMinY = horizon + 40;
        const floorMaxY = ch - 60;

        this.entities.forEach(e => {
            if (e.wobble > 0.001) {
                e.wobble *= Math.exp(-8 * dt);
            } else {
                e.wobble = 0;
            }

            if (e.isDragging) return;

            e.vy += this.physics.gravity * 0.7 * dt;
            e.vx *= this.physics.friction;
            e.vy *= this.physics.friction;

            e.x += e.vx * dt;
            e.y += e.vy * dt;

            e.tiltAngle += (0 - e.tiltAngle) * (dt * 8);
            e.scaleX += (1 - e.scaleX) * (dt * 10);
            e.scaleY += (1 - e.scaleY) * (dt * 10);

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

            if (feetY >= targetGroundY) {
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

                    if (e.state !== "idle" && Math.abs(e.vx) < 5) {
                        e.state = "idle";
                        e.vx = 0;
                        const idle = (e.availableAnims || []).find(a => a.toLowerCase().includes("idle")) || e.currentAnim;
                        this.setEntityAnimation(e, idle, true);
                    }
                }
            }

            this.update2DTransform(e);
        });
    }

    update2DTransform(entity) {
        if (!entity.el) return;
        const ch = this.ch || this.arena.clientHeight || 600;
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
            entity.shadowEl.style.transform = `translateX(-50%) scale(${shadowScale.toFixed(2)})`;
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

    render25DRoom() {
        if (!this.bgCtx || !this.cw || !this.ch) return;

        if (this.needsBgRedraw) {
            this.drawBackgroundToBuffer();
            this.needsBgRedraw = false;
        }

        this.bgCtx.drawImage(this.offscreenCanvas, 0, 0, this.cw, this.ch);
    }

    drawBackgroundToBuffer() {
        const ctx = this.offscreenCtx;
        const cw = this.cw;
        const ch = this.ch;
        const horizon = ch * this.HORIZON_RATIO;

        ctx.clearRect(0, 0, cw, ch);

        switch (this.currentTheme) {
            case "white":
            default:
                this.draw25DWhite(ctx, cw, ch, horizon);
                break;
            case "bakery":
                this.draw25DBakery(ctx, cw, ch, horizon);
                break;
            case "forest":
                this.draw25DForest(ctx, cw, ch, horizon);
                break;
            case "celestial":
                this.draw25DCelestial(ctx, cw, ch, horizon);
                break;
            case "dorm":
                this.draw25DDorm(ctx, cw, ch, horizon);
                break;
        }
    }

    draw25DWhite(ctx, cw, ch, horizon) {
        // Clean white wall
        const wallGrad = ctx.createLinearGradient(0, 0, 0, horizon);
        wallGrad.addColorStop(0, "#f8f9fc");
        wallGrad.addColorStop(0.8, "#eef0f5");
        wallGrad.addColorStop(1, "#e4e7ef");
        ctx.fillStyle = wallGrad;
        ctx.fillRect(0, 0, cw, horizon);

        // Subtle skirting board line at horizon
        ctx.fillStyle = "rgba(200, 205, 220, 0.9)";
        ctx.fillRect(0, horizon - 3, cw, 5);
        ctx.fillStyle = "rgba(170, 176, 200, 0.55)";
        ctx.fillRect(0, horizon + 2, cw, 2);

        // Bright white floor
        const floorGrad = ctx.createLinearGradient(0, horizon, 0, ch);
        floorGrad.addColorStop(0, "#f0f2f8");
        floorGrad.addColorStop(0.4, "#e8eaf2");
        floorGrad.addColorStop(1, "#dde0ec");
        ctx.fillStyle = floorGrad;
        ctx.fillRect(0, horizon, cw, ch - horizon);

        // Soft shadow beneath chibi feet (horizon crease)
        const creaseShadow = ctx.createLinearGradient(0, horizon, 0, horizon + 55);
        creaseShadow.addColorStop(0, "rgba(140, 150, 185, 0.25)");
        creaseShadow.addColorStop(1, "rgba(140, 150, 185, 0)");
        ctx.fillStyle = creaseShadow;
        ctx.fillRect(0, horizon, cw, 55);

        // Perspective grid lines on floor (very light)
        const centerX = cw / 2;
        ctx.strokeStyle = "rgba(180, 185, 210, 0.40)";
        ctx.lineWidth = 1;
        for (let i = -6; i <= 18; i++) {
            const topX = centerX + (i - 6) * 30;
            const botX = centerX + (i - 6) * 100;
            ctx.beginPath();
            ctx.moveTo(topX, horizon);
            ctx.lineTo(botX, ch);
            ctx.stroke();
        }

        // Horizontal depth lines on floor
        const depthSteps = [horizon + 20, horizon + 50, horizon + 90, horizon + 140, horizon + 200, horizon + 270, horizon + 360];
        ctx.strokeStyle = "rgba(180, 185, 210, 0.30)";
        depthSteps.forEach(dy => {
            if (dy < ch) {
                ctx.beginPath();
                ctx.moveTo(0, dy);
                ctx.lineTo(cw, dy);
                ctx.stroke();
            }
        });
    }

    draw25DBakery(ctx, cw, ch, horizon) {
        const wallGrad = ctx.createLinearGradient(0, 0, 0, horizon);
        wallGrad.addColorStop(0, "#2d1622");
        wallGrad.addColorStop(0.7, "#3d1f2e");
        wallGrad.addColorStop(1, "#4d283b");
        ctx.fillStyle = wallGrad;
        ctx.fillRect(0, 0, cw, horizon);

        ctx.strokeStyle = "rgba(255, 182, 193, 0.08)";
        ctx.lineWidth = 2;
        for (let x = 0; x < cw; x += 40) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, horizon);
            ctx.stroke();
        }

        ctx.fillStyle = "rgba(255, 209, 102, 0.25)";
        ctx.fillRect(80, horizon - 90, cw - 160, 6);
        ctx.fillRect(140, horizon - 50, cw - 280, 6);

        ctx.fillStyle = "#ff6b9d";
        ctx.fillRect(0, horizon - 4, cw, 6);
        ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
        ctx.fillRect(0, horizon + 2, cw, 4);

        const floorGrad = ctx.createLinearGradient(0, horizon, 0, ch);
        floorGrad.addColorStop(0, "#331a26");
        floorGrad.addColorStop(0.4, "#26131c");
        floorGrad.addColorStop(1, "#190c13");
        ctx.fillStyle = floorGrad;
        ctx.fillRect(0, horizon, cw, ch - horizon);

        const centerX = cw / 2;
        const gridCols = 16;
        const colWidth = (cw * 1.5) / gridCols;

        for (let i = -4; i <= gridCols + 4; i++) {
            const topX = centerX + (i - gridCols / 2) * (colWidth * 0.35);
            const botX = centerX + (i - gridCols / 2) * colWidth;

            ctx.strokeStyle = "rgba(255, 107, 157, 0.18)";
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(topX, horizon);
            ctx.lineTo(botX, ch);
            ctx.stroke();
        }

        const depthSteps = [horizon + 20, horizon + 50, horizon + 90, horizon + 140, horizon + 200, horizon + 270, horizon + 360, horizon + 460];
        ctx.strokeStyle = "rgba(255, 209, 102, 0.16)";
        depthSteps.forEach(dy => {
            if (dy < ch) {
                ctx.beginPath();
                ctx.moveTo(0, dy);
                ctx.lineTo(cw, dy);
                ctx.stroke();
            }
        });
    }

    draw25DForest(ctx, cw, ch, horizon) {
        const wallGrad = ctx.createLinearGradient(0, 0, 0, horizon);
        wallGrad.addColorStop(0, "#081a13");
        wallGrad.addColorStop(0.6, "#102f23");
        wallGrad.addColorStop(1, "#184533");
        ctx.fillStyle = wallGrad;
        ctx.fillRect(0, 0, cw, horizon);

        ctx.fillStyle = "rgba(4, 15, 10, 0.6)";
        ctx.fillRect(40, 0, 60, horizon);
        ctx.fillRect(cw - 120, 0, 80, horizon);
        ctx.fillRect(cw * 0.35, 0, 50, horizon);

        const floorGrad = ctx.createLinearGradient(0, horizon, 0, ch);
        floorGrad.addColorStop(0, "#1c4030");
        floorGrad.addColorStop(0.5, "#122a1f");
        floorGrad.addColorStop(1, "#0a1711");
        ctx.fillStyle = floorGrad;
        ctx.fillRect(0, horizon, cw, ch - horizon);

        const centerX = cw / 2;
        ctx.strokeStyle = "rgba(6, 214, 160, 0.22)";
        ctx.lineWidth = 1.5;
        for (let i = -6; i <= 18; i++) {
            const topX = centerX + (i - 6) * 28;
            const botX = centerX + (i - 6) * 90;
            ctx.beginPath();
            ctx.moveTo(topX, horizon);
            ctx.lineTo(botX, ch);
            ctx.stroke();
        }

        const depthSteps = [horizon + 25, horizon + 60, horizon + 105, horizon + 160, horizon + 230, horizon + 310, horizon + 410];
        ctx.strokeStyle = "rgba(255, 209, 102, 0.18)";
        depthSteps.forEach(dy => {
            if (dy < ch) {
                ctx.beginPath();
                ctx.moveTo(0, dy);
                ctx.lineTo(cw, dy);
                ctx.stroke();
            }
        });
    }

    draw25DCelestial(ctx, cw, ch, horizon) {
        const wallGrad = ctx.createLinearGradient(0, 0, 0, horizon);
        wallGrad.addColorStop(0, "#08091a");
        wallGrad.addColorStop(0.6, "#121438");
        wallGrad.addColorStop(1, "#1d1a4d");
        ctx.fillStyle = wallGrad;
        ctx.fillRect(0, 0, cw, horizon);

        ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
        for (let s = 0; s < 30; s++) {
            const sx = (Math.sin(s * 123.4) * 0.5 + 0.5) * cw;
            const sy = (Math.cos(s * 567.8) * 0.5 + 0.5) * horizon;
            ctx.fillRect(sx, sy, 2, 2);
        }

        const floorGrad = ctx.createLinearGradient(0, horizon, 0, ch);
        floorGrad.addColorStop(0, "#191642");
        floorGrad.addColorStop(0.5, "#0e0c26");
        floorGrad.addColorStop(1, "#050412");
        ctx.fillStyle = floorGrad;
        ctx.fillRect(0, horizon, cw, ch - horizon);

        const centerX = cw / 2;
        ctx.strokeStyle = "rgba(112, 214, 255, 0.28)";
        ctx.lineWidth = 1.5;
        for (let i = -6; i <= 18; i++) {
            const topX = centerX + (i - 6) * 32;
            const botX = centerX + (i - 6) * 105;
            ctx.beginPath();
            ctx.moveTo(topX, horizon);
            ctx.lineTo(botX, ch);
            ctx.stroke();
        }

        const depthSteps = [horizon + 25, horizon + 55, horizon + 95, horizon + 150, horizon + 220, horizon + 300, horizon + 400];
        ctx.strokeStyle = "rgba(199, 125, 255, 0.25)";
        depthSteps.forEach(dy => {
            if (dy < ch) {
                ctx.beginPath();
                ctx.moveTo(0, dy);
                ctx.lineTo(cw, dy);
                ctx.stroke();
            }
        });
    }

    draw25DDorm(ctx, cw, ch, horizon) {
        const wallGrad = ctx.createLinearGradient(0, 0, 0, horizon);
        wallGrad.addColorStop(0, "#291a13");
        wallGrad.addColorStop(0.7, "#3b261b");
        wallGrad.addColorStop(1, "#4f3324");
        ctx.fillStyle = wallGrad;
        ctx.fillRect(0, 0, cw, horizon);

        ctx.strokeStyle = "rgba(0, 0, 0, 0.25)";
        ctx.lineWidth = 3;
        for (let x = 0; x < cw; x += 60) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, horizon);
            ctx.stroke();
        }

        const floorGrad = ctx.createLinearGradient(0, horizon, 0, ch);
        floorGrad.addColorStop(0, "#362217");
        floorGrad.addColorStop(0.5, "#24160f");
        floorGrad.addColorStop(1, "#150d09");
        ctx.fillStyle = floorGrad;
        ctx.fillRect(0, horizon, cw, ch - horizon);

        const centerX = cw / 2;
        ctx.strokeStyle = "rgba(245, 158, 11, 0.20)";
        ctx.lineWidth = 1.5;
        for (let i = -6; i <= 18; i++) {
            const topX = centerX + (i - 6) * 30;
            const botX = centerX + (i - 6) * 95;
            ctx.beginPath();
            ctx.moveTo(topX, horizon);
            ctx.lineTo(botX, ch);
            ctx.stroke();
        }

        const depthSteps = [horizon + 30, horizon + 70, horizon + 120, horizon + 180, horizon + 255, horizon + 345, horizon + 450];
        ctx.strokeStyle = "rgba(255, 209, 102, 0.15)";
        depthSteps.forEach(dy => {
            if (dy < ch) {
                ctx.beginPath();
                ctx.moveTo(0, dy);
                ctx.lineTo(cw, dy);
                ctx.stroke();
            }
        });
    }

    openSpawner() {
        if (!this.spawnerModal) return;
        this.spawnerModal.classList.add("open");
        this.renderSpawnerGrid();
    }

    closeSpawner() {
        if (this.spawnerModal) {
            this.spawnerModal.classList.remove("open");
        }
    }

    renderSpawnerGrid(filterText = "") {
        if (!this.spawnerGrid || !window.TRICKCAL_CHARACTERS) return;
        this.spawnerGrid.innerHTML = "";

        const query = filterText.toLowerCase().trim();
        const list = window.TRICKCAL_CHARACTERS.filter(c => {
            return !query || c.name.toLowerCase().includes(query) || (c.personality || '').toLowerCase().includes(query);
        });

        list.forEach(c => {
            const card = document.createElement("div");
            card.className = "spawner-card";
            card.innerHTML = `
                <img class="spawner-avatar" src="${c.avatar || 'assets/placeholder.png'}" alt="${c.name}" loading="lazy">
                <span class="spawner-name">${c.name}</span>
                <span class="badge-rarity ${(c.rarity || 'ssr').toLowerCase()}" style="margin-top:4px; font-size:0.65rem;">${c.rarity || 'SSR'}</span>
            `;
            card.addEventListener("click", () => {
                this.spawnChibi(c);
                this.closeSpawner();
                window.App.showToast(`Spawned ${c.name}`);
            });
            this.spawnerGrid.appendChild(card);
        });
    }

    filterSpawner(text) {
        this.renderSpawnerGrid(text);
    }
}

window.ChibiPlayground = ChibiPlayground;
