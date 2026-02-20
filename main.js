const App = {
    // --- DATABASE ---
    endpoint: 'server.php',
    games: [], // Loaded from Server

    state: {
        cart: JSON.parse(localStorage.getItem('nexus_cart')) || [],
        wishlist: JSON.parse(localStorage.getItem('nexus_wish')) || [],
        theme: localStorage.getItem('nexus_theme') || 'light',
        user: JSON.parse(localStorage.getItem('nexus_user')) || null,
        users: [], // Sync from server
        orders: [], // Sync from server
        reviews: [],
        promos: { "NEXUS10": 0.1, "KORKYT": 0.3, "FAMILY": 0.2 },
        activePromo: null,
        searchQuery: '',
        activeCategory: 'All',
        activeMood: 'All'
    },

    async init() {
        await this.syncWithBackend();
        this.applyTheme();
        this.setupEventListeners();
        this.renderCatalog();
        this.updateUI();
        this.renderAdminData();
        this.handleMoodRedirect();
        if (window.location.pathname.includes('admin.html')) this.initCharts();
    },

    async syncWithBackend() {
        try {
            // Load Games
            const gRes = await fetch(`${this.endpoint}?action=get_games`);
            this.games = await gRes.json();

            // Load Orders
            const oRes = await fetch(`${this.endpoint}?action=get_orders`);
            this.state.orders = await oRes.json();

            // Load Users (Admin only usually, but for local demo we fetch all)
            if (this.state.user?.role === 'admin') {
                const uRes = await fetch(`${this.endpoint}?action=get_users`);
                this.state.users = await uRes.json();
            }
        } catch (err) {
            console.error("Backend offline. Using fallback state.");
            this.games = JSON.parse(localStorage.getItem('nexus_db_catalog')) || [{ id: 1, title: 'FallBack Game', price: 999 }];
        }
    },

    setupEventListeners() {
        document.getElementById('theme-toggle')?.addEventListener('click', () => this.toggleTheme());
        document.getElementById('user-open')?.addEventListener('click', () => this.openAuthModal());
        document.getElementById('cart-open')?.addEventListener('click', () => this.toggleActive('cart-drawer', true));
        document.getElementById('wish-open')?.addEventListener('click', () => this.toggleActive('wish-drawer', true));

        document.querySelectorAll('.close-modal, .close-drawer').forEach(b => b.addEventListener('click', () => {
            document.querySelectorAll('.modal, .drawer').forEach(el => el.classList.remove('active'));
        }));

        document.querySelectorAll('.mood-tag').forEach(tag => {
            tag.addEventListener('click', () => {
                document.querySelectorAll('.mood-tag').forEach(t => t.classList.remove('active'));
                tag.classList.add('active');
                this.state.activeMood = tag.dataset.mood;
                this.renderCatalog();
            });
        });

        document.getElementById('search-games')?.addEventListener('input', (e) => {
            this.state.searchQuery = e.target.value.toLowerCase();
            this.renderCatalog();
        });

        document.getElementById('apply-promo')?.addEventListener('click', () => this.handlePromo());

        document.getElementById('checkout-btn')?.addEventListener('click', () => {
            if (!this.state.cart.length) return this.showToast('Корзина пуста');
            this.renderCheckoutModal();
            this.toggleActive('checkout-modal', true);
        });

        document.getElementById('checkout-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            this.processCheckout();
        });

        document.getElementById('gift-check')?.addEventListener('change', (e) => {
            document.getElementById('gift-msg-container')?.classList.toggle('hidden', !e.target.checked);
        });

        document.getElementById('login-form')?.addEventListener('submit', (e) => this.handleLogin(e));
        document.getElementById('logout-btn')?.addEventListener('click', () => this.handleLogout());

        document.getElementById('admin-add-game')?.addEventListener('submit', (e) => this.addGameAdmin(e));

        document.addEventListener('click', (e) => {
            const id = e.target.closest('[data-id]')?.dataset.id;
            if (e.target.closest('.add-to-cart')) this.addToCart(id);
            else if (e.target.closest('.add-to-wish')) this.addToWishlist(id);
            else if (e.target.closest('.remove-cart')) this.removeFromCart(e.target.closest('.remove-cart').dataset.index);
            else if (e.target.closest('.delete-game')) this.deleteGameAdmin(id);
            else if (e.target.closest('.card-media')) this.showGameDetails(id);
            else if (e.target.closest('.filter-mood')) {
                localStorage.setItem('nexus_initial_mood', e.target.closest('.filter-mood').dataset.mood);
                window.location.href = 'store.html';
            }
        });

        document.querySelector('.burger')?.addEventListener('click', () => document.querySelector('.nav-links').classList.toggle('active'));
    },

    // --- LOGIC ---
    async addGameAdmin(e) {
        e.preventDefault();
        const g = {
            title: document.getElementById('adm-title').value,
            price: parseInt(document.getElementById('adm-price').value),
            category: document.getElementById('adm-cat').value,
            img: document.getElementById('adm-img').value || 'https://images.unsplash.com/photo-1542751371-adc38448a05e',
            description: document.getElementById('adm-desc').value,
            mood: 'teen'
        };

        const res = await fetch(`${this.endpoint}?action=add_game`, {
            method: 'POST',
            body: JSON.stringify(g)
        });

        if (res.ok) {
            await this.syncWithBackend();
            this.renderAdminData();
            this.renderCatalog();
            document.getElementById('add-game-modal').classList.remove('active');
            e.target.reset();
            this.showToast('Игра добавлена на сервер SQLite!');
        }
    },

    async deleteGameAdmin(id) {
        if (!confirm('Удалить игру с сервера?')) return;
        await fetch(`${this.endpoint}?action=delete_game&id=${id}`, { method: 'DELETE' });
        await this.syncWithBackend();
        this.renderAdminData();
        this.renderCatalog();
        this.showToast('Игра удалена навсегда');
    },

    async processCheckout() {
        const subtotal = this.state.cart.reduce((s, i) => s + i.price, 0);
        const discount = this.state.activePromo ? subtotal * this.state.activePromo.discount : 0;
        const total = subtotal - discount;

        const order = {
            id: 'NX' + Math.floor(Math.random() * 99999),
            user: this.state.user ? this.state.user.name : 'Гость',
            email: document.getElementById('check-email').value,
            items: this.state.cart.map(i => i.title).join(', '),
            keys: this.state.cart.map(() => this.generateKey()).join(' | '),
            total: total,
            isGift: document.getElementById('gift-check')?.checked ? 1 : 0,
            date: new Date().toLocaleDateString()
        };

        const res = await fetch(`${this.endpoint}?action=place_order`, {
            method: 'POST',
            body: JSON.stringify(order)
        });

        if (res.ok) {
            this.state.cart = [];
            localStorage.setItem('nexus_cart', JSON.stringify([]));
            await this.syncWithBackend();
            this.toggleActive('checkout-modal', false);
            this.toggleActive('cart-drawer', false);
            this.updateUI();
            this.showToast('Заказ сохранен в базе данных!');
            this.renderDashboard();
        }
    },

    // --- UI HELPERS ---
    renderCatalog() {
        const grid = document.getElementById('games-grid');
        if (!grid) return;
        let list = [...this.games].filter(g => g.title.toLowerCase().includes(this.state.searchQuery));
        if (this.state.activeMood !== 'All') list = list.filter(g => g.mood === this.state.activeMood);

        grid.innerHTML = list.map(g => `
            <div class="card" data-id="${g.id}">
                <div class="card-media">
                    <img src="${g.img}" class="card-img">
                    <div class="card-overlay"><button class="btn btn-primary add-to-cart" data-id="${g.id}">Купить</button></div>
                    <span class="persona-badge badge-${g.mood}">${g.mood}</span>
                </div>
                <div class="card-info">
                    <h3>${g.title}</h3>
                    <p style="color:var(--primary); font-weight:800; margin-top:5px;">${g.price} ₽</p>
                </div>
            </div>
        `).join('') || '<p style="text-align:center; padding:50px;">Каталог пуст. Добавьте игры в админке!</p>';
    },

    updateUI() {
        const sub = this.state.cart.reduce((s, i) => s + i.price, 0);
        const disc = this.state.activePromo ? sub * this.state.activePromo.discount : 0;
        const total = sub - disc;
        if (document.getElementById('cart-total')) document.getElementById('cart-total').innerText = total + " ₽";
        document.querySelectorAll('.cart-count').forEach(el => el.innerText = this.state.cart.length);
        document.querySelectorAll('.wish-count').forEach(el => el.innerText = this.state.wishlist.length);
        const userTxt = document.getElementById('user-btn-txt');
        if (userTxt) userTxt.innerText = this.state.user ? this.state.user.name : 'Войти';

        const cartCont = document.getElementById('cart-items');
        if (cartCont) {
            cartCont.innerHTML = this.state.cart.map((item, idx) => `
                <div class="item-row">
                    <img src="${item.img}" class="item-img"><div style="flex:1"><h4>${item.title}</h4><p>${item.price} ₽</p></div>
                    <button class="remove-cart" data-index="${idx}" style="background:none; border:none; cursor:pointer;">🗑️</button>
                </div>
            `).join('') || '<p style="text-align:center; padding:20px; opacity:0.5;">Корзина пуста</p>';
        }
    },

    renderAdminData() {
        if (!document.querySelector('.admin-layout')) return;
        const rev = this.state.orders.reduce((s, o) => s + parseInt(o.total), 0);
        document.getElementById('stat-revenue').innerText = rev + " ₽";
        document.getElementById('stat-orders').innerText = this.state.orders.length;
        document.getElementById('stat-users').innerText = this.state.users.length || 1;

        document.getElementById('admin-games-list').innerHTML = this.games.map(g => `
            <tr><td><strong>${g.title}</strong></td><td>${g.category}</td><td>${g.price} ₽</td><td>⭐ ${g.rating || 5.0}</td>
            <td><button class="btn-sm delete-game" data-id="${g.id}" style="background:#ff4757; color:white;">Удалить</button></td></tr>
        `).join('');

        document.getElementById('admin-orders-list').innerHTML = this.state.orders.map(o => `
            <tr><td>${o.id}</td><td>${o.user}</td><td>${o.total} ₽</td><td><span class="status status-success">OK</span></td><td>${o.date}</td></tr>
        `).join('');
    },

    // --- OTHER METHODS (MINIFIED) ---
    applyTheme() { document.body.setAttribute('data-theme', this.state.theme); localStorage.setItem('nexus_theme', this.state.theme); const b = document.getElementById('theme-toggle'); if (b) b.innerText = this.state.theme === 'dark' ? '🌙' : '🌞'; },
    toggleTheme() { this.state.theme = this.state.theme === 'light' ? 'dark' : 'light'; this.applyTheme(); },
    showToast(text) { const t = document.getElementById('toast'); if (!t) return; t.innerText = text; t.classList.add('active'); setTimeout(() => t.classList.remove('active'), 3000); },
    toggleActive(id, state) { document.getElementById(id)?.classList.toggle('active', state); },
    renderDashboard() { const list = document.getElementById('user-orders'); if (!list || !this.state.user) return; const myOrders = this.state.orders.filter(o => o.user === this.state.user.name); list.innerHTML = myOrders.map(o => `<div style="background:var(--surface-2); padding:15px; border-radius:12px; margin-bottom:12px;"><div style="display:flex; justify-content:space-between;"><strong>Заказ ${o.id}</strong> <span>${o.total} ₽</span></div><p style="font-size:0.8rem; color:var(--text-muted); margin:5px 0;">${o.items}</p><div style="background:var(--bg); padding:8px; border-radius:8px; font-family:monospace; font-size:0.75rem; color:var(--primary); border:1px dashed var(--primary);">${o.isGift ? '🎁 ПОДАРОК' : 'КЛЮЧИ: ' + o.keys}</div></div>`).join('') || '<p>Заказов нет</p>'; },
    handleLogin(e) { e.preventDefault(); const em = document.getElementById('login-email').value; const ps = document.getElementById('login-pass').value; if (em === 'admin@nexus.com' && ps === 'admin123') { this.state.user = { name: 'Admin', email: em, role: 'admin' }; localStorage.setItem('nexus_user', JSON.stringify(this.state.user)); this.showToast('Админ вошел'); this.updateUI(); this.toggleActive('auth-modal', false); } else this.showToast('Ошибка входа'); },
    handleLogout() { this.state.user = null; localStorage.removeItem('nexus_user'); this.updateUI(); this.toggleActive('auth-modal', false); this.showToast('Вышли'); },
    openAuthModal() { this.state.user ? this.switchAuth('dashboard-box') : this.switchAuth('login-box'); this.renderDashboard(); this.toggleActive('auth-modal', true); },
    switchAuth(id) { ['login-box', 'register-box', 'forgot-box', 'dashboard-box'].forEach(bid => document.getElementById(bid)?.classList.add('hidden')); document.getElementById(id)?.classList.remove('hidden'); },
    addToCart(id) { this.state.cart.push(this.games.find(g => g.id == id)); localStorage.setItem('nexus_cart', JSON.stringify(this.state.cart)); this.updateUI(); this.showToast('В корзине'); },
    removeFromCart(idx) { this.state.cart.splice(idx, 1); localStorage.setItem('nexus_cart', JSON.stringify(this.state.cart)); this.updateUI(); },
    addToWishlist(id) { const exists = this.state.wishlist.find(w => w.id == id); if (exists) this.state.wishlist = this.state.wishlist.filter(w => w.id != id); else this.state.wishlist.push(this.games.find(g => g.id == id)); localStorage.setItem('nexus_wish', JSON.stringify(this.state.wishlist)); this.updateUI(); },
    generateKey() { return 'XXXX-XXXX-XXXX'.replace(/X/g, () => Math.random().toString(36).substr(2, 1).toUpperCase()); },
    showGameDetails(id) { const g = this.games.find(x => x.id == id); if (!g) return; document.getElementById('game-detail-content').innerHTML = `<div class="details-grid"><div class="details-media"><img src="${g.img}" class="details-img"></div><div class="details-info"><p style="color:var(--primary); font-weight:800;">${g.category}</p><h2>${g.title}</h2><p>${g.description}</p><button class="btn btn-primary add-to-cart" data-id="${g.id}" style="margin-top:20px;">Купить за ${g.price} ₽</button></div></div>`; this.toggleActive('game-detail-modal', true); },
    handleMoodRedirect() { const m = localStorage.getItem('nexus_initial_mood'); if (m && document.getElementById('games-grid')) { this.state.activeMood = m; localStorage.removeItem('nexus_initial_mood'); document.querySelectorAll('.mood-tag').forEach(t => t.classList.toggle('active', t.dataset.mood === m)); this.renderCatalog(); } },
    handlePromo() { const c = document.getElementById('promo-input').value.toUpperCase(); if (this.state.promos[c]) { this.state.activePromo = { code: c, discount: this.state.promos[c] }; this.showToast('Применено'); this.updateUI(); } },
    renderCheckoutModal() { const sub = this.state.cart.reduce((s, i) => s + i.price, 0); const disc = this.state.activePromo ? sub * this.state.activePromo.discount : 0; document.getElementById('modal-total').innerText = (sub - disc) + " ₽"; },
    initCharts() { if (window.Chart) new Chart(document.getElementById('revenueChart')?.getContext('2d'), { type: 'line', data: { labels: ['1', '2', '3', '4', '5'], datasets: [{ label: 'Income', data: [5000, 12000, 8000, 15000, 10000], borderColor: '#ff3e00' }] } }); }
};

document.addEventListener('DOMContentLoaded', () => App.init());
