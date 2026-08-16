/**
 * Trickcal Chibi Go! Main App & Coordinator
 */

class TrickcalApp {
    constructor() {
        this.characters = window.TRICKCAL_CHARACTERS || [];
        this.filteredCharacters = [...this.characters];
        this.activeTab = "roster";
        
        // Active Filters
        this.filters = {
            search: "",
            rarity: "ALL",
            personality: "ALL",
            server: "ALL"
        };

        this.viewer = null;
        this.playground = null;

        this.init();
    }

    async init() {
        this.initDOM();
        this.initFilters();
        this.initTabs();
        this.renderRoster();

        // Initialize Viewer and Playground
        this.viewer = new SpineViewer();
        this.playground = new ChibiPlayground();

        // Default: load Butter or first character in viewer
        const defaultChar = this.characters.find(c => c.name.toLowerCase() === "butter") || this.characters[0];
        if (defaultChar) {
            this.viewer.loadCharacter(defaultChar);
            
            // Auto-spawn initial cute squad in Playground: Butter & Erpin
            setTimeout(() => {
                const erpin = this.characters.find(c => c.name.toLowerCase() === "erpin") || this.characters[1];
                if (defaultChar) this.playground.spawnChibi(defaultChar, 250, null);
                if (erpin) this.playground.spawnChibi(erpin, 520, null);
            }, 600);
        }

        // Fetch live download statuses from server
        this.syncDownloadStatus();

        if (window.lucide) lucide.createIcons();
    }

    initDOM() {
        this.gridEl = document.getElementById("character-grid");
        this.searchInput = document.getElementById("search-input");
        this.rosterCountEl = document.getElementById("roster-count");
        this.toastContainer = document.getElementById("toast-container");
    }

    initTabs() {
        const tabs = document.querySelectorAll(".nav-tab");
        tabs.forEach(tab => {
            tab.addEventListener("click", () => {
                const target = tab.getAttribute("data-tab");
                this.switchTab(target);
            });
        });
    }

    switchTab(tabId) {
        this.activeTab = tabId;

        // Update nav tabs
        document.querySelectorAll(".nav-tab").forEach(tab => {
            tab.classList.toggle("active", tab.getAttribute("data-tab") === tabId);
        });

        // Update tab views
        document.querySelectorAll(".tab-content").forEach(content => {
            content.classList.toggle("active", content.id === `tab-${tabId}`);
        });

        // Trigger resize / adjustments when switching
        if (tabId === "viewer" && this.viewer && this.viewer.currentPlayer) {
            setTimeout(() => {
                if (this.viewer.currentPlayer.canvas) {
                    this.viewer.adjustViewport(this.viewer.currentPlayer, this.viewer.currentAnim);
                }
            }, 100);
        }

        if (tabId === "playground" && this.playground) {
            setTimeout(() => {
                this.playground.alignAll();
            }, 100);
        }

        if (window.lucide) lucide.createIcons();
    }

    initFilters() {
        if (this.searchInput) {
            this.searchInput.addEventListener("input", (e) => {
                this.filters.search = e.target.value.toLowerCase().trim();
                this.applyFilters();
            });
        }

        // Rarity Filter buttons
        const rarityBtns = document.querySelectorAll("[data-filter-rarity]");
        rarityBtns.forEach(btn => {
            btn.addEventListener("click", () => {
                rarityBtns.forEach(b => b.classList.remove("active"));
                btn.classList.add("active");
                this.filters.rarity = btn.getAttribute("data-filter-rarity");
                this.applyFilters();
            });
        });

        // Personality Filter buttons
        const personalityBtns = document.querySelectorAll("[data-filter-personality]");
        personalityBtns.forEach(btn => {
            btn.addEventListener("click", () => {
                personalityBtns.forEach(b => b.classList.remove("active"));
                btn.classList.add("active");
                this.filters.personality = btn.getAttribute("data-filter-personality");
                this.applyFilters();
            });
        });
    }

    applyFilters() {
        this.filteredCharacters = this.characters.filter(c => {
            // Search
            if (this.filters.search) {
                const nameMatch = c.name.toLowerCase().includes(this.filters.search);
                const roleMatch = (c.role || "").toLowerCase().includes(this.filters.search);
                const raceMatch = (c.race || "").toLowerCase().includes(this.filters.search);
                if (!nameMatch && !roleMatch && !raceMatch) return false;
            }

            // Rarity
            if (this.filters.rarity !== "ALL" && (c.rarity || "").toUpperCase() !== this.filters.rarity) {
                return false;
            }

            // Personality
            if (this.filters.personality !== "ALL" && (c.personality || "").toUpperCase() !== this.filters.personality.toUpperCase()) {
                return false;
            }

            return true;
        });

        this.renderRoster();
    }

    renderRoster() {
        if (!this.gridEl) return;
        this.gridEl.innerHTML = "";

        if (this.rosterCountEl) {
            this.rosterCountEl.innerHTML = `Showing <strong>${this.filteredCharacters.length}</strong> of ${this.characters.length} characters`;
        }

        if (this.filteredCharacters.length === 0) {
            this.gridEl.innerHTML = `
                <div style="grid-column: 1 / -1; text-align: center; padding: 3rem; color: var(--text-muted);">
                    <p style="font-size: 1.2rem; margin-bottom: 0.5rem;">No Chibis found</p>
                    <p style="font-size: 0.85rem;">Try adjusting your search terms or filters.</p>
                </div>
            `;
            return;
        }

        this.filteredCharacters.forEach(c => {
            const card = document.createElement("div");
            card.className = "char-card";
            
            const skinCount = (c.skins && c.skins.length) || 1;
            const rarity = (c.rarity || "SSR").toUpperCase();
            const personality = c.personality || "Chibi";

            card.innerHTML = `
                <div class="card-top-badges">
                    <span class="badge-rarity ${rarity.toLowerCase()}">${rarity}</span>
                    <span class="badge-skins">${skinCount} Skin${skinCount > 1 ? 's' : ''}</span>
                </div>
                <div class="char-avatar-container">
                    <img class="char-avatar" src="${c.avatar || 'web/assets/placeholder.png'}" alt="${c.name}" loading="lazy">
                </div>
                <div class="char-name" title="${c.name}">${c.name}</div>
                <div class="char-meta-row">
                    <span class="meta-pill personality-${personality.toLowerCase()}">${personality}</span>
                    <span class="meta-pill">${c.role || 'Dealer'}</span>
                    <span class="meta-pill">${c.damage || 'Physical'}</span>
                </div>
                <div class="card-action-bar">
                    <button class="btn-card btn-card-view" data-action="view"><i data-lucide="eye"></i> Inspect</button>
                    <button class="btn-card btn-card-spawn" data-action="spawn"><i data-lucide="play"></i> Play</button>
                </div>
            `;

            // Click Inspect
            const btnView = card.querySelector('[data-action="view"]');
            btnView.addEventListener("click", (e) => {
                e.stopPropagation();
                this.inspectCharacter(c);
            });

            // Click Spawn in Playground
            const btnSpawn = card.querySelector('[data-action="spawn"]');
            btnSpawn.addEventListener("click", (e) => {
                e.stopPropagation();
                this.spawnInPlayground(c);
            });

            // Card click defaults to inspect
            card.addEventListener("click", () => {
                this.inspectCharacter(c);
            });

            this.gridEl.appendChild(card);
        });

        if (window.lucide) lucide.createIcons({ root: this.gridEl });
    }

    inspectCharacter(char) {
        if (this.viewer) {
            this.viewer.loadCharacter(char);
            this.switchTab("viewer");
            this.showToast(`Inspecting ${char.name}`);
        }
    }

    spawnInPlayground(char) {
        if (this.playground) {
            this.playground.spawnChibi(char);
            this.switchTab("playground");
            this.showToast(`Spawned ${char.name} in Playground!`);
        }
    }

    async downloadCharacter(charName) {
        this.showToast(`Downloading assets for ${charName}...`);
        try {
            const resp = await fetch(`/api/download?char=${encodeURIComponent(charName)}`);
            const data = await resp.json();
            if (data.success) {
                this.showToast(`✅ Downloaded ${charName} for offline play!`);
                this.syncDownloadStatus();
            } else {
                this.showToast(`❌ Error: ${data.error}`);
            }
        } catch (e) {
            this.showToast(`❌ Download request failed: ${e.message}`);
        }
    }

    async syncDownloadStatus() {
        try {
            const resp = await fetch("/api/characters");
            const data = await resp.json();
            if (data.success && data.characters) {
                this.characters = data.characters;
                this.applyFilters();
            }
        } catch (e) {
            // Offline / static file fallback
        }
    }

    showToast(message) {
        if (!this.toastContainer) return;
        const toast = document.createElement("div");
        toast.className = "toast";
        toast.innerHTML = `<i data-lucide="info"></i> <span>${message}</span>`;
        this.toastContainer.appendChild(toast);
        if (window.lucide) lucide.createIcons({ root: toast });

        setTimeout(() => {
            toast.style.opacity = "0";
            toast.style.transform = "translateX(100%)";
            setTimeout(() => {
                if (toast.parentNode) toast.parentNode.removeChild(toast);
            }, 300);
        }, 3200);
    }
}

// Boot
window.addEventListener("DOMContentLoaded", () => {
    window.App = new TrickcalApp();
});
