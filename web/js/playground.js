/**
 * Trickcal Chibi Go! 2.5D Pseudo-3D Interactive Physics Playground
 * Features:
 * - 2.5D Perspective Depth Floor & Horizon Wall Rendering
 * - Dynamic Depth Scaling (Chibis scale larger in front, smaller in back)
 * - Depth Z-Index Sorting (Characters in front occlude characters behind)
 * - Projected 2.5D Drop Shadows on Floor Plane with Elevation Separation
 * - Hold Left-Click Grab, Lift & Drag anywhere on the 2.5D Floor
 * - 2.5D Parabolic Momentum Throw & Bounce Physics
 * - 4 Rich Themed 2.5D Environments (Bakery, Fairy Forest, Celestial, Cozy Dorm)
 */

class ChibiPlayground {
    constructor() {
        this.arena = document.getElementById("sandbox-arena");
        this.bgCanvas = document.getElementById("sandbox-25d-canvas");
        this.bgCtx = this.bgCanvas ? this.bgCanvas.getContext("2d") : null;
        
        this.entities = [];
        this.activeDragEntity = null;
        
        // 2.5D Dimension & Depth Configuration
        this.HORIZON_RATIO = 0.38; // Horizon line at 38% of arena height
        this.minDepthScale = 0.72; // Scale at back wall / horizon
        this.maxDepthScale = 1.25; // Scale at front edge of screen
        
        // Physics constants (2.5D)
        this.physics = {
            gravity: 1600,          // px/s^2
            bounciness: 0.52,       // elasticity
            friction: 0.985,        // air resistance
            floorFriction: 0.90,    // ground friction
            throwMultiplier: 1.15
        };

        this.currentTheme = "bakery";
        this.lastFrameTime = performance.now();
        this.ambientTime = 0;
        
        this.initUI();
        this.initCanvasResize();
        this.startPhysicsAndRenderLoop();
    }

    initUI() {
        // Spawner modal
        this.btnOpenSpawner = document.getElementById("btn-open-spawner");
        this.spawnerModal = document.getElementById("spawner-modal");
        this.btnCloseSpawner = document.getElementById("btn-close-spawner");
        this.spawnerSearch = document.getElementById("spawner-search");
        this.spawnerGrid = document.getElementById("spawner-grid");

        // Theme buttons
        this.bgButtons = document.querySelectorAll("[data-bg]");
        this.bgButtons.forEach(btn => {
            btn.addEventListener("click", () => {
                const bg = btn.getAttribute("data-bg");
                this.setTheme(bg);
                this.bgButtons.forEach(b => b.classList.remove("active"));
                btn.classList.add("active");
            });
        });

        // Quick actions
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

        // Global drag handlers
        window.addEventListener("pointermove", (e) => this.onGlobalPointerMove(e));
        window.addEventListener("pointerup", (e) => this.onGlobalPointerUp(e));
        window.addEventListener("pointercancel", (e) => this.onGlobalPointerUp(e));
    }

    initCanvasResize() {
        const resize = () => {
            if (!this.arena || !this.bgCanvas) return;
            const rect = this.arena.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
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
        setTimeout(resize, 100);
    }

    setTheme(themeName) {
        this.currentTheme = themeName;
    }

    resolveAssetUrl(url) {
        if (!url) return "";
        if (url.startsWith("downloads/")) return `/${url}`;
        if (url.startsWith("http://") || url.startsWith("https://")) {
            return `/proxy?url=${encodeURIComponent(url)}`;
        }
        return url;
    }

    /**
     * Spawn a new Chibi into the 2.5D pseudo-3D playground.
     */
    async spawnChibi(char, startX = null, startY = null, skinId = null) {
        if (!this.arena) return;

        const cw = this.cw || this.arena.clientWidth || 900;
        const ch = this.ch || this.arena.clientHeight || 600;
        const horizon = ch * this.HORIZON_RATIO;
        const floorMinY = horizon + 50;
        const floorMaxY = ch - 80;

        // Position on the 2.5D floor
        const floorX = startX !== null ? startX : (cw / 2 + (Math.random() - 0.5) * (cw * 0.6));
        const floorY = startY !== null ? startY : (floorMinY + Math.random() * (floorMaxY - floorMinY));

        const entityId = "chibi_" + Date.now() + "_" + Math.floor(Math.random() * 1000);
        const skins = char.skins && char.skins.length > 0 ? char.skins : [
            { id: "base", label: "Base", atlas: "", skel: "" }
        ];
        const selectedSkin = skins.find(s => s.id === skinId) || skins[0];

        // Create DOM element for Chibi
        const el = document.createElement("div");
        el.id = entityId;
        el.className = "chibi-entity 25d-chibi";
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
            
            // 2.5D Coordinates
            // x: horizontal position
            // y: position on screen (floor plane + elevation)
            // groundY: shadow anchor position on the 2.5D floor plane
            // elevationZ: height lifted into the air (>= 0)
            x: floorX,
            y: floorY - 100, // Spawn from air
            groundY: floorY,
            elevationZ: 100,
            
            vx: (Math.random() - 0.5) * 100,
            vy: 0,
            vz: -150, // falling velocity in Z
            
            depthScale: 1.0,
            scaleX: 1,
            scaleY: 1,
            tiltAngle: 0,
            targetTilt: 0,
            
            // Dragging State
            isDragging: false,
            pointerId: null,
            dragStartX: 0,
            dragStartY: 0,
            grabOffsetX: 0,
            grabOffsetY: 0,
            
            // Velocity tracking for throw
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

        this.createParticleFx(floorX + 110, floorY, "✨");
        this.showPokeBubble(floorX + 110, floorY - 70, `Welcome ${char.name}!`);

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
                animation: "Idle_1",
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
                successPlayer: (player) => {
                    const nameKey = (entity.char.name || "").toLowerCase();
                    if (window.App && window.App.viewer) {
                        const override = window.App.viewer.defaultSkinOverrides[nameKey];
                        if (override && player.skeleton) {
                            try {
                                player.skeleton.setSkinByName(override);
                                player.skeleton.setSlotsToSetupPose();
                            } catch (e) {}
                        }
                    }
                }
            });
        } catch (e) {
            console.error("Error loading 2.5D chibi spine:", e);
        }
    }

    bindEntityEvents(entity) {
        const hitbox = entity.el.querySelector(".chibi-grab-hitbox");
        const btnDelete = entity.el.querySelector(".btn-mini-delete");
        const btnSkin = entity.el.querySelector(".btn-mini-skin");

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

        // ── Main Left-Click Hold Grab Handler ──
        if (hitbox) {
            hitbox.addEventListener("pointerdown", (e) => {
                if (e.button !== 0) return; // Left click only
                e.preventDefault();
                e.stopPropagation();
                this.startDragging(entity, e);
            });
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

        // Lift entity slightly off the 2.5D floor into the air
        entity.elevationZ = 45;

        entity.el.classList.add("is-dragging");

        // Switch to Lift/Dangling animation (Tickle or Touch or Pat)
        this.setEntityAnimation(entity, this.getRandomDragAnimation(), true);

        // Cute particle burst
        const emojis = ["❤️", "⭐", "🐾", "🍰", "✨", "💦"];
        const randEmoji = emojis[Math.floor(Math.random() * emojis.length)];
        this.createParticleFx(mouseX, mouseY - 30, randEmoji);
    }

    onGlobalPointerMove(e) {
        if (!this.activeDragEntity) return;

        const entity = this.activeDragEntity;
        const arenaRect = this.arena.getBoundingClientRect();
        const mouseX = e.clientX - arenaRect.left;
        const mouseY = e.clientY - arenaRect.top;
        const now = performance.now();
        const dt = Math.max(1, now - entity.lastMouseTime) / 1000;

        // Calculate drag velocities
        const dx = mouseX - entity.lastMouseX;
        const dy = mouseY - entity.lastMouseY;
        
        entity.mouseVelocityX = dx / dt;
        entity.mouseVelocityY = dy / dt;

        entity.lastMouseX = mouseX;
        entity.lastMouseY = mouseY;
        entity.lastMouseTime = now;

        // Target coordinates in 2.5D space
        const targetX = mouseX - entity.grabOffsetX;
        const targetY = mouseY - entity.grabOffsetY;

        // Smooth spring follow
        entity.x += (targetX - entity.x) * 0.45;
        entity.y += (targetY - entity.y) * 0.45;

        // In 2.5D, the floor projection tracks the bottom of the grab point
        const horizon = (this.ch || arenaRect.height) * this.HORIZON_RATIO;
        const floorMinY = horizon + 30;
        const floorMaxY = (this.ch || arenaRect.height) - 70;
        
        entity.groundY = Math.max(floorMinY, Math.min(floorMaxY, entity.y + 120));
        entity.elevationZ = Math.max(0, entity.groundY - (entity.y + 120) + 40);

        // Dynamic tilt angle proportional to drag velocity
        const maxTilt = 28;
        entity.targetTilt = Math.max(-maxTilt, Math.min(maxTilt, entity.mouseVelocityX * 0.035));

        // Squishy stretch based on speed
        const speed = Math.sqrt(entity.mouseVelocityX ** 2 + entity.mouseVelocityY ** 2);
        entity.scaleY = Math.min(1.22, 1 + speed * 0.00015);
        entity.scaleX = Math.max(0.82, 1 - speed * 0.0001);

        this.update2DTransform(entity);
    }

    onGlobalPointerUp(e) {
        if (!this.activeDragEntity) return;

        const entity = this.activeDragEntity;
        this.activeDragEntity = null;
        entity.isDragging = false;
        entity.pointerId = null;
        entity.el.classList.remove("is-dragging");

        // Check if quick tap/poke or throw
        const dragDist = Math.hypot(entity.lastMouseX - entity.dragStartX, entity.lastMouseY - entity.dragStartY);

        if (dragDist < 8) {
            this.handlePoke(entity);
        } else {
            // Throw with 2.5D momentum
            entity.state = "falling";
            entity.vx = entity.mouseVelocityX * this.physics.throwMultiplier;
            entity.vy = entity.mouseVelocityY * this.physics.throwMultiplier;

            // Cap throw speeds
            const maxThrow = 1800;
            entity.vx = Math.max(-maxThrow, Math.min(maxThrow, entity.vx));
            entity.vy = Math.max(-maxThrow, Math.min(maxThrow, entity.vy));

            if (Math.abs(entity.vx) > 300 || Math.abs(entity.vy) > 300) {
                this.showPokeBubble(entity.x + 110, entity.y, "Waaaah~!");
            }
        }
    }

    handlePoke(entity) {
        entity.elevationZ = 30;
        entity.vz = -280; // Little surprise hop
        entity.vx = (Math.random() - 0.5) * 120;
        this.setEntityAnimation(entity, "Touch_Idle", false, () => {
            this.setEntityAnimation(entity, "Idle_1", true);
        });

        const pokeReplies = ["Eeek!", "Hehe!", "Pat pat~", "Chuu~", "Trickcal 2.5D! ⭐", "Poke! ❤️"];
        const reply = pokeReplies[Math.floor(Math.random() * pokeReplies.length)];
        this.showPokeBubble(entity.x + 110, entity.y - 10, reply);
        this.createParticleFx(entity.x + 110, entity.y + 60, "❤️");
    }

    getRandomDragAnimation() {
        const list = ["Tickle_Idle_1", "Touch_Idle", "Tickle_Idle_2", "Pat_Idle"];
        return list[Math.floor(Math.random() * list.length)];
    }

    setEntityAnimation(entity, animName, loop = true, onComplete = null) {
        if (!entity.player) return;
        entity.currentAnim = animName;
        try {
            entity.player.setAnimation(animName, loop);
        } catch (e) {
            try { entity.player.setAnimation("Idle_1", true); } catch (ex) {}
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
        this.showPokeBubble(entity.x + 110, entity.y - 10, `Skin: ${entity.skin.label}!`);
        this.createParticleFx(entity.x + 110, entity.y + 50, "✨");
    }

    removeEntity(entity) {
        if (entity.player) {
            try { entity.player.dispose(); } catch (e) {}
        }
        if (entity.el && entity.el.parentNode) {
            entity.el.parentNode.removeChild(entity.el);
        }
        this.entities = this.entities.filter(e => e.id !== entity.id);
        this.createParticleFx(entity.x + 110, entity.y + 100, "💨");
    }

    clearAll() {
        [...this.entities].forEach(e => this.removeEntity(e));
        window.App.showToast("Playground cleared.");
    }

    scatterAll() {
        if (!this.arena) return;
        this.entities.forEach(e => {
            e.vx = (Math.random() - 0.5) * 1200;
            e.vy = (Math.random() - 0.5) * 800;
            e.vz = -500 - Math.random() * 500;
            e.state = "falling";
            this.setEntityAnimation(e, this.getRandomDragAnimation(), true);
        });
        this.createParticleFx((this.cw || 600) / 2, (this.ch || 400) / 2, "💥");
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
            e.y = floorY - 120;
            e.elevationZ = 0;
            e.vx = 0;
            e.vy = 0;
            e.vz = 0;
            e.tiltAngle = 0;
            e.state = "idle";
            this.setEntityAnimation(e, "Idle_1", true);
            this.update2DTransform(e);
        });
    }

    /* ── 2.5D Physics & Canvas Render Loop ── */
    startPhysicsAndRenderLoop() {
        const loop = (currentTime) => {
            const dt = Math.min(0.05, (currentTime - this.lastFrameTime) / 1000);
            this.lastFrameTime = currentTime;
            this.ambientTime += dt;

            // 1. Update 2.5D Physics
            this.updatePhysics(dt);

            // 2. Render 2.5D Room Background (Floor & Walls)
            this.render25DRoom();

            // 3. Sort entities by 2.5D groundY (Depth Z-index sorting)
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
        const floorMinY = horizon + 30;
        const floorMaxY = ch - 60;

        this.entities.forEach(e => {
            if (e.isDragging) return;

            // Apply 2.5D gravity & air friction
            e.vy += this.physics.gravity * 0.7 * dt;
            e.vx *= this.physics.friction;
            e.vy *= this.physics.friction;

            // Update X & Y positions
            e.x += e.vx * dt;
            e.y += e.vy * dt;

            // Tilt & scale recovery
            e.tiltAngle += (0 - e.tiltAngle) * (dt * 8);
            e.scaleX += (1 - e.scaleX) * (dt * 10);
            e.scaleY += (1 - e.scaleY) * (dt * 10);

            // Left & Right Wall Collisions (in 2.5D perspective bounds)
            const minX = -40;
            const maxX = cw - 180;
            if (e.x < minX) {
                e.x = minX;
                e.vx = -e.vx * this.physics.bounciness;
                this.createBounceParticle(e.x + 30, e.y + 130);
            } else if (e.x > maxX) {
                e.x = maxX;
                e.vx = -e.vx * this.physics.bounciness;
                this.createBounceParticle(e.x + 180, e.y + 130);
            }

            // Ceiling Collision
            if (e.y < 20) {
                e.y = 20;
                e.vy = -e.vy * this.physics.bounciness;
            }

            // 2.5D Floor Collision & Landing Plane
            const targetGroundY = Math.max(floorMinY, Math.min(floorMaxY, e.groundY));
            const feetY = e.y + 140;

            if (feetY >= targetGroundY) {
                const impactSpeed = e.vy;
                e.y = targetGroundY - 140;

                if (impactSpeed > 180) {
                    // Bounce on floor
                    e.vy = -impactSpeed * this.physics.bounciness;
                    e.scaleY = 0.76; // Squish on landing
                    e.scaleX = 1.24;
                    this.createBounceParticle(e.x + 110, targetGroundY + 10);
                } else {
                    // Settled on floor
                    e.vy = 0;
                    e.vx *= this.physics.floorFriction;

                    if (e.state !== "idle" && Math.abs(e.vx) < 5) {
                        e.state = "idle";
                        e.vx = 0;
                        this.setEntityAnimation(e, "Idle_1", true);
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
        const floorMinY = horizon + 30;
        const floorMaxY = ch - 60;

        // Calculate 2.5D Depth Scale (Smaller near horizon/back wall, larger near front screen)
        const depthNormalized = Math.max(0, Math.min(1, (entity.y + 140 - floorMinY) / (floorMaxY - floorMinY)));
        entity.depthScale = this.minDepthScale + depthNormalized * (this.maxDepthScale - this.minDepthScale);

        const rot = entity.isDragging ? entity.targetTilt : entity.tiltAngle;
        const finalScaleX = entity.scaleX * entity.depthScale;
        const finalScaleY = entity.scaleY * entity.depthScale;

        entity.el.style.transform = `translate3d(${entity.x}px, ${entity.y}px, 0) rotate(${rot}deg) scale(${finalScaleX}, ${finalScaleY})`;

        // Projected 2.5D Shadow
        if (entity.shadowEl) {
            const shadowElevation = Math.max(0, entity.groundY - (entity.y + 140));
            const shadowScale = Math.max(0.3, (1 - shadowElevation * 0.003)) * entity.depthScale;
            const shadowOpacity = Math.max(0.15, (0.65 - shadowElevation * 0.003));
            entity.shadowEl.style.transform = `translateX(-50%) scale(${shadowScale})`;
            entity.shadowEl.style.opacity = shadowOpacity;
        }
    }

    depthSortEntities() {
        // Sort entities so characters lower on screen (closer to camera) have higher z-index
        this.entities.sort((a, b) => (a.y + 140) - (b.y + 140));
        this.entities.forEach((e, idx) => {
            if (e.el && !e.isDragging) {
                e.el.style.zIndex = 10 + idx;
            }
        });
    }

    /* ── Render 2.5D Pseudo-3D Room Environments on Canvas ── */
    render25DRoom() {
        if (!this.bgCtx || !this.cw || !this.ch) return;
        const ctx = this.bgCtx;
        const cw = this.cw;
        const ch = this.ch;
        const horizon = ch * this.HORIZON_RATIO;

        ctx.clearRect(0, 0, cw, ch);

        switch (this.currentTheme) {
            case "forest":
                this.draw25DForest(ctx, cw, ch, horizon);
                break;
            case "celestial":
                this.draw25DCelestial(ctx, cw, ch, horizon);
                break;
            case "dorm":
                this.draw25DDorm(ctx, cw, ch, horizon);
                break;
            case "bakery":
            default:
                this.draw25DBakery(ctx, cw, ch, horizon);
                break;
        }
    }

    /* ── Theme 1: 2.5D Sweet Bakery Room ── */
    draw25DBakery(ctx, cw, ch, horizon) {
        // 1. Back Wall (Pastel Warm Strawberry Cream with Wall Moulding)
        const wallGrad = ctx.createLinearGradient(0, 0, 0, horizon);
        wallGrad.addColorStop(0, "#2d1622");
        wallGrad.addColorStop(0.7, "#3d1f2e");
        wallGrad.addColorStop(1, "#4d283b");
        ctx.fillStyle = wallGrad;
        ctx.fillRect(0, 0, cw, horizon);

        // Wall stripes / Wallpaper Pattern
        ctx.strokeStyle = "rgba(255, 182, 193, 0.08)";
        ctx.lineWidth = 2;
        for (let x = 0; x < cw; x += 40) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, horizon);
            ctx.stroke();
        }

        // Bakery Wall Shelves with Cake & Teapot silhouettes
        ctx.fillStyle = "rgba(255, 209, 102, 0.25)";
        ctx.fillRect(80, horizon - 90, cw - 160, 6);
        ctx.fillRect(140, horizon - 50, cw - 280, 6);

        // Wall Baseboard Moulding (Separating wall and floor)
        ctx.fillStyle = "#ff6b9d";
        ctx.fillRect(0, horizon - 4, cw, 6);
        ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
        ctx.fillRect(0, horizon + 2, cw, 4);

        // 2. Perspective 2.5D Floor Plane (Checkerboard Pastel Tiles)
        const floorGrad = ctx.createLinearGradient(0, horizon, 0, ch);
        floorGrad.addColorStop(0, "#331a26");
        floorGrad.addColorStop(0.4, "#26131c");
        floorGrad.addColorStop(1, "#190c13");
        ctx.fillStyle = floorGrad;
        ctx.fillRect(0, horizon, cw, ch - horizon);

        // Perspective Longitudinal Lines (Vanishing toward center horizon)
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

        // Perspective Horizontal Depth Lines (Increasing spacing closer to camera)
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

        // Ambient Warm Floor Glow
        const glow = ctx.createRadialGradient(centerX, horizon + 100, 20, centerX, horizon + 120, cw * 0.5);
        glow.addColorStop(0, "rgba(255, 107, 157, 0.12)");
        glow.addColorStop(1, "transparent");
        ctx.fillStyle = glow;
        ctx.fillRect(0, horizon, cw, ch - horizon);
    }

    /* ── Theme 2: 2.5D Enchanted Fairy Forest ── */
    draw25DForest(ctx, cw, ch, horizon) {
        // Back Wall: Mystical Forest Trees & God Rays
        const wallGrad = ctx.createLinearGradient(0, 0, 0, horizon);
        wallGrad.addColorStop(0, "#081a13");
        wallGrad.addColorStop(0.6, "#102f23");
        wallGrad.addColorStop(1, "#184533");
        ctx.fillStyle = wallGrad;
        ctx.fillRect(0, 0, cw, horizon);

        // Giant Forest Trees Silhouettes
        ctx.fillStyle = "rgba(4, 15, 10, 0.6)";
        ctx.fillRect(40, 0, 60, horizon);
        ctx.fillRect(cw - 120, 0, 80, horizon);
        ctx.fillRect(cw * 0.35, 0, 50, horizon);

        // 2.5D Mossy Forest Floor
        const floorGrad = ctx.createLinearGradient(0, horizon, 0, ch);
        floorGrad.addColorStop(0, "#1c4030");
        floorGrad.addColorStop(0.5, "#122a1f");
        floorGrad.addColorStop(1, "#0a1711");
        ctx.fillStyle = floorGrad;
        ctx.fillRect(0, horizon, cw, ch - horizon);

        // Perspective Cobblestone Paths & Grid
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

        // Floating Spores / Fireflies
        for (let f = 0; f < 8; f++) {
            const fx = (Math.sin(this.ambientTime * 0.8 + f * 1.5) * 0.4 + 0.5) * cw;
            const fy = horizon - 40 + Math.cos(this.ambientTime * 1.1 + f * 2) * 50;
            ctx.fillStyle = "rgba(6, 214, 160, 0.7)";
            ctx.beginPath();
            ctx.arc(fx, fy, 3, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    /* ── Theme 3: 2.5D Celestial Astral Shrine ── */
    draw25DCelestial(ctx, cw, ch, horizon) {
        // Deep Space Back Wall with Nebula
        const wallGrad = ctx.createLinearGradient(0, 0, 0, horizon);
        wallGrad.addColorStop(0, "#08091a");
        wallGrad.addColorStop(0.6, "#121438");
        wallGrad.addColorStop(1, "#1d1a4d");
        ctx.fillStyle = wallGrad;
        ctx.fillRect(0, 0, cw, horizon);

        // Cosmic Stars in background
        ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
        for (let s = 0; s < 25; s++) {
            const sx = (Math.sin(s * 123.4) * 0.5 + 0.5) * cw;
            const sy = (Math.cos(s * 567.8) * 0.5 + 0.5) * horizon;
            ctx.fillRect(sx, sy, 2, 2);
        }

        // 2.5D Cosmic Marble Floor with Constellation Grid
        const floorGrad = ctx.createLinearGradient(0, horizon, 0, ch);
        floorGrad.addColorStop(0, "#191642");
        floorGrad.addColorStop(0.5, "#0e0c26");
        floorGrad.addColorStop(1, "#050412");
        ctx.fillStyle = floorGrad;
        ctx.fillRect(0, horizon, cw, ch - horizon);

        // Perspective Laser Grid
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

    /* ── Theme 4: 2.5D Cozy Chibi Dormitory ── */
    draw25DDorm(ctx, cw, ch, horizon) {
        // Back Wall: Warm Wood Panels & Fairy Lights
        const wallGrad = ctx.createLinearGradient(0, 0, 0, horizon);
        wallGrad.addColorStop(0, "#291a13");
        wallGrad.addColorStop(0.7, "#3b261b");
        wallGrad.addColorStop(1, "#4f3324");
        ctx.fillStyle = wallGrad;
        ctx.fillRect(0, 0, cw, horizon);

        // Wall Paneling
        ctx.strokeStyle = "rgba(0, 0, 0, 0.25)";
        ctx.lineWidth = 3;
        for (let x = 0; x < cw; x += 60) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, horizon);
            ctx.stroke();
        }

        // 2.5D Parquet Floor
        const floorGrad = ctx.createLinearGradient(0, horizon, 0, ch);
        floorGrad.addColorStop(0, "#362217");
        floorGrad.addColorStop(0.5, "#24160f");
        floorGrad.addColorStop(1, "#150d09");
        ctx.fillStyle = floorGrad;
        ctx.fillRect(0, horizon, cw, ch - horizon);

        // Perspective Planks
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

    createParticleFx(x, y, emoji) {
        if (!this.arena) return;
        const p = document.createElement("div");
        p.className = "particle-fx";
        p.textContent = emoji;
        p.style.left = `${x}px`;
        p.style.top = `${y}px`;
        p.style.setProperty("--dx", `${(Math.random() - 0.5) * 60}px`);
        p.style.setProperty("--rot", `${(Math.random() - 0.5) * 50}deg`);

        this.arena.appendChild(p);
        setTimeout(() => {
            if (p.parentNode) p.parentNode.removeChild(p);
        }, 850);
    }

    createBounceParticle(x, y) {
        this.createParticleFx(x, y, "💥");
    }

    showPokeBubble(x, y, text) {
        if (!this.arena) return;
        const b = document.createElement("div");
        b.className = "poke-bubble";
        b.textContent = text;
        b.style.left = `${x}px`;
        b.style.top = `${y}px`;

        this.arena.appendChild(b);
        setTimeout(() => {
            if (b.parentNode) b.parentNode.removeChild(b);
        }, 950);
    }

    /* ── Spawner Modal ── */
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
                <img class="spawner-avatar" src="${c.avatar || 'web/assets/placeholder.png'}" alt="${c.name}" loading="lazy">
                <span class="spawner-name">${c.name}</span>
                <span class="badge-rarity ${(c.rarity || 'ssr').toLowerCase()}" style="margin-top:4px; font-size:0.65rem;">${c.rarity || 'SSR'}</span>
            `;
            card.addEventListener("click", () => {
                this.spawnChibi(c);
                this.closeSpawner();
                window.App.showToast(`Spawned ${c.name} in 2.5D Playground!`);
            });
            this.spawnerGrid.appendChild(card);
        });
    }

    filterSpawner(text) {
        this.renderSpawnerGrid(text);
    }
}

window.ChibiPlayground = ChibiPlayground;
