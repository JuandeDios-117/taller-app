// ==========================================
// NÚCLEO GLOBAL OPTIMIZADO, MODO RENDIMIENTO & AUTH
// ==========================================
const socket = io({ transports: ['websocket', 'polling'] });

const RANGOS_JERARQUIA = {
    jefe:      { orden: 8, label: '『👑』 Jefe (0%)',             colorTexto: 'text-amber-300',   comision: 0 },
    subjefe:   { orden: 7, label: '『🛡️』 Subjefe (0%)',          colorTexto: 'text-rose-400',    comision: 0 },
    encargado: { orden: 6, label: '『👔』 Encargado (45%)',       colorTexto: 'text-yellow-300',  comision: 45 },
    maestro:   { orden: 5, label: '『🛠️』 Mecánico Maestro (43%)', colorTexto: 'text-orange-300',  comision: 43 },
    experto:   { orden: 4, label: '『⭐』 Mecánico Experto (40%)', colorTexto: 'text-purple-300',  comision: 40 },
    senior:    { orden: 3, label: '『🔩』 Mecánico Senior (37%)',  colorTexto: 'text-sky-300',     comision: 37 },
    mecanico:  { orden: 2, label: '『🔧』 Mecánico (35%)',        colorTexto: 'text-cyan-300',    comision: 35 },
    pruebas:   { orden: 1, label: '『🔰』 Pruebas (30%)',         colorTexto: 'text-emerald-300', comision: 30 },
    ciudadano: { orden: 0, label: '『👤』 Ciudadano (Baja)',      colorTexto: 'text-red-400',     comision: -99 }
};

const LOL_RANKS_CONFIG = {
    iron:        { key: 'iron',        nombre: 'Hierro (Iron)',              crestSvg: `<svg viewBox="0 0 100 100" fill="none"><path d="M50 8L74 24L68 66L50 90L32 66L26 24L50 8Z" fill="#2d2e30" stroke="#71717a" stroke-width="3"/><circle cx="50" cy="48" r="6" fill="#71717a"/></svg>` },
    bronze:      { key: 'bronze',      nombre: 'Bronce (Bronze)',            crestSvg: `<svg viewBox="0 0 100 100" fill="none"><path d="M50 6L78 22L70 68L50 92L30 68L22 22L50 6Z" fill="#451a03" stroke="#b45309" stroke-width="3.5"/><polygon points="50,22 62,38 78,40 65,54 68,70 50,60 32,70 35,54 22,40 38,38" fill="#d97706"/></svg>` },
    silver:      { key: 'silver',      nombre: 'Plata (Silver)',             crestSvg: `<svg viewBox="0 0 100 100" fill="none"><path d="M50 5L80 20L72 70L50 94L28 70L20 20L50 5Z" fill="#334155" stroke="#94a3b8" stroke-width="3.5"/><polygon points="50,20 70,42 50,75 30,42" fill="#cbd5e1"/><circle cx="50" cy="46" r="7" fill="#ffffff"/></svg>` },
    gold:        { key: 'gold',        nombre: 'Oro (Gold)',                 crestSvg: `<svg viewBox="0 0 100 100" fill="none"><path d="M50 4L84 18L75 72L50 95L25 72L16 18L50 4Z" fill="#713f12" stroke="#f59e0b" stroke-width="4"/><polygon points="50,18 64,36 82,38 68,52 72,70 50,60 28,70 32,52 18,38 36,36" fill="#fbbf24"/><circle cx="50" cy="46" r="8" fill="#fffbeb"/></svg>` },
    emerald:     { key: 'emerald',     nombre: 'Esmeralda (Emerald)',        crestSvg: `<svg viewBox="0 0 100 100" fill="none"><path d="M50 4L86 18L78 74L50 96L22 74L14 18L50 4Z" fill="#064e3b" stroke="#34d399" stroke-width="4"/><polygon points="50,18 72,42 50,76 28,42" fill="#10b981"/><circle cx="50" cy="46" r="9" fill="#a7f3d0"/></svg>` },
    diamond:     { key: 'diamond',     nombre: 'Diamante (Diamond)',         crestSvg: `<svg viewBox="0 0 100 100" fill="none"><path d="M50 2L88 16L80 76L50 98L20 76L12 16L50 2Z" fill="#0c4a6e" stroke="#38bdf8" stroke-width="4"/><polygon points="50,14 80,40 50,82 20,40" fill="#0284c7"/><circle cx="50" cy="45" r="9" fill="#ffffff"/></svg>` },
    master:      { key: 'master',      nombre: 'Master (Maestro)',           crestSvg: `<svg viewBox="0 0 100 100" fill="none"><path d="M50 2L90 16L82 78L50 99L18 78L10 16L50 2Z" fill="#3b0764" stroke="#c084fc" stroke-width="4.5"/><polygon points="50,14 78,38 50,84 22,38" fill="#9333ea"/><circle cx="50" cy="45" r="10" fill="#f3e8ff"/></svg>` },
    grandmaster: { key: 'grandmaster', nombre: 'Grandmaster (Gran Maestro)', crestSvg: `<svg viewBox="0 0 100 100" fill="none"><path d="M50 2L92 15L84 80L50 100L16 80L8 15L50 2Z" fill="#450a0a" stroke="#ef4444" stroke-width="5"/><polygon points="50,14 82,40 50,86 18,40" fill="#dc2626"/><circle cx="50" cy="45" r="11" fill="#ffffff"/></svg>` },
    challenger:  { key: 'challenger',  nombre: 'Challenger 👑 (Retador)',    crestSvg: `<svg viewBox="0 0 100 100" fill="none"><path d="M50 0L94 14L86 82L50 100L14 82L6 14L50 0Z" fill="#422006" stroke="#facc15" stroke-width="5"/><polygon points="50,12 86,38 50,88 14,38" fill="#eab308"/><circle cx="50" cy="45" r="12" fill="#ffffff"/></svg>` }
};

const categoriaConfig = {
    'GENERAL':               { colorBadge: 'bg-purple-500/10 text-purple-400 border-purple-500/30', bordeCard: 'border-purple-500/30 hover:border-purple-400/70', bgCard: 'bg-gradient-to-br from-purple-950/25 via-zinc-950/85 to-zinc-950', icon: '🛠️', colorVenta: 'text-purple-300', colorBtn: 'bg-gradient-to-r from-purple-500 to-indigo-500 text-white font-black' },
    'TURBO':                 { colorBadge: 'bg-yellow-500/10 text-yellow-400 border-yellow-500/30', bordeCard: 'border-yellow-500/30 hover:border-yellow-400/70', bgCard: 'bg-gradient-to-br from-yellow-950/25 via-zinc-950/85 to-zinc-950', icon: '🚀', colorVenta: 'text-yellow-300', colorBtn: 'bg-gradient-to-r from-yellow-500 to-amber-500 text-black font-black' },
    'DRIFT Y NITRO':         { colorBadge: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30',       bordeCard: 'border-cyan-500/30 hover:border-cyan-400/70',     bgCard: 'bg-gradient-to-br from-cyan-950/25 via-zinc-950/85 to-zinc-950',   icon: '💨', colorVenta: 'text-cyan-300',   colorBtn: 'bg-gradient-to-r from-cyan-500 to-blue-500 text-black font-black' },
    'MOTOR':                 { colorBadge: 'bg-blue-500/10 text-blue-400 border-blue-500/30',       bordeCard: 'border-blue-500/30 hover:border-blue-400/70',     bgCard: 'bg-gradient-to-br from-blue-950/25 via-zinc-950/85 to-zinc-950',   icon: '⚙️', colorVenta: 'text-blue-300',   colorBtn: 'bg-gradient-to-r from-blue-500 to-indigo-500 text-white font-black' },
    'FRENOS':                { colorBadge: 'bg-rose-500/10 text-rose-400 border-rose-500/30',       bordeCard: 'border-rose-500/30 hover:border-rose-400/70',     bgCard: 'bg-gradient-to-br from-rose-950/25 via-zinc-950/85 to-zinc-950',   icon: '🛑', colorVenta: 'text-rose-300',   colorBtn: 'bg-gradient-to-r from-rose-500 to-red-500 text-white font-black' },
    'TRACCIÓN':              { colorBadge: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30', bordeCard: 'border-emerald-500/30 hover:border-emerald-400/70', bgCard: 'bg-gradient-to-br from-emerald-950/25 via-zinc-950/85 to-zinc-950', icon: '⚡', colorVenta: 'text-emerald-300', colorBtn: 'bg-gradient-to-r from-emerald-500 to-teal-500 text-black font-black' },
    'NEUMÁTICOS':            { colorBadge: 'bg-teal-500/10 text-teal-400 border-teal-500/30',       bordeCard: 'border-teal-500/30 hover:border-teal-400/70',     bgCard: 'bg-gradient-to-br from-teal-950/25 via-zinc-950/85 to-zinc-950',   icon: '🛞', colorVenta: 'text-teal-300',   colorBtn: 'bg-gradient-to-r from-teal-500 to-emerald-500 text-black font-black' },
    'COMBOS (PRECIOS FIJOS)':{ colorBadge: 'bg-amber-500/10 text-amber-400 border-amber-500/30',    bordeCard: 'border-amber-500/30 hover:border-amber-400/70',   bgCard: 'bg-gradient-to-br from-amber-950/25 via-zinc-950/85 to-zinc-950',  icon: '👑', colorVenta: 'text-amber-300',  colorBtn: 'bg-gradient-to-r from-amber-500 to-yellow-400 text-black font-black' }
};

const catalogo = [
    { id: 27, categoria: 'GENERAL', emoji: '🧼', nombre: 'Kit de Limpieza', venta: 500, costo: 250 },
    { id: 1,  categoria: 'GENERAL', emoji: '⚡', nombre: 'Piezas de Rendimiento', venta: 10000, costo: 7000 },
    { id: 2,  categoria: 'GENERAL', emoji: '🛞', nombre: 'Set de Rines', venta: 10000, costo: 7000 },
    { id: 3,  categoria: 'GENERAL', emoji: '💨', nombre: 'Kit de humo para neumáticos', venta: 5000, costo: 2500 },
    { id: 4,  categoria: 'GENERAL', emoji: '✨', nombre: 'Piezas Cosméticas', venta: 3000, costo: 2000 },
    { id: 5,  categoria: 'GENERAL', emoji: '🎨', nombre: 'Kit de pintura', venta: 1500, costo: 500 },
    { id: 6,  categoria: 'GENERAL', emoji: '🧰', nombre: 'Kit de reparación', venta: 1000, costo: 500 },
    { id: 28, categoria: 'GENERAL', emoji: '📐', nombre: 'Kit Stance', venta: 10000, costo: 3000 },
    { id: 17, categoria: 'GENERAL', emoji: '➕', nombre: 'Kit de extras', venta: 5000, costo: 4000 },
    { id: 29, categoria: 'TURBO', emoji: '🚀', nombre: 'Turbo', venta: 10000, costo: 7000 },
    { id: 24, categoria: 'DRIFT Y NITRO', emoji: '🏎️', nombre: 'Kit de Tuning para Drift', venta: 1500000, costo: 1200000 },
    { id: 25, categoria: 'DRIFT Y NITRO', emoji: '🧪', nombre: 'Kit de Instalación de Nitro', venta: 500000, costo: 300000 },
    { id: 26, categoria: 'DRIFT Y NITRO', emoji: '🍾', nombre: 'Botella de Nitro', venta: 200000, costo: 100000 },
    { id: 7,  categoria: 'MOTOR', emoji: '🟣', nombre: 'Motor V12', venta: 500000, costo: 300000, noDescuento: true },
    { id: 8,  categoria: 'MOTOR', emoji: '🔵', nombre: 'Motor V8', venta: 50000, costo: 40000 },
    { id: 15, categoria: 'FRENOS', emoji: '🛑', nombre: 'Frenos Cerámicos', venta: 20000, costo: 8000 },
    { id: 9,  categoria: 'TRACCIÓN', emoji: '⚡', nombre: 'Tracción AWD', venta: 12500, costo: 8000 },
    { id: 10, categoria: 'TRACCIÓN', emoji: '⚡', nombre: 'Tracción RWD', venta: 11500, costo: 7000 },
    { id: 11, categoria: 'TRACCIÓN', emoji: '⚡', nombre: 'Tracción FWD', venta: 10500, costo: 6000 },
    { id: 12, categoria: 'NEUMÁTICOS', emoji: '🛞', nombre: 'Slick', venta: 6000, costo: 4000 },
    { id: 13, categoria: 'NEUMÁTICOS', emoji: '🛞', nombre: 'Semi-Slick', venta: 6000, costo: 3500 },
    { id: 14, categoria: 'NEUMÁTICOS', emoji: '🛞', nombre: 'Offroad', venta: 6500, costo: 4500 },
    {
        id: 18, categoria: 'COMBOS (PRECIOS FIJOS)', emoji: '📦', nombre: 'FULL TUNNING V8 PRO', venta: 140000, costo: 95000, esCombo: true, requiereMotor: 'v8',
        componentes: [{ id: 8, cantidad: 1 }, { id: 15, cantidad: 1 }, { id: 9, cantidad: 1 }, { id: 12, cantidad: 1 }, { id: 29, cantidad: 1 }, { id: 1, cantidad: 3 }, { id: 99, cantidad: 1, nombrePersonalizado: 'Mano de Obra / Instalación V8 PRO', ventaPersonalizada: 11500, costoPersonalizado: 0, noDescuento: true }]
    },
    {
        id: 19, categoria: 'COMBOS (PRECIOS FIJOS)', emoji: '📦', nombre: 'FULL TUNNING V8', venta: 100000, costo: 67000, esCombo: true, requiereMotor: 'v8',
        componentes: [{ id: 8, cantidad: 1 }, { id: 15, cantidad: 1 }, { id: 9, cantidad: 1 }, { id: 12, cantidad: 1 }, { id: 29, cantidad: 1 }, { id: 99, cantidad: 1, nombrePersonalizado: 'Mano de Obra / Instalación V8', ventaPersonalizada: 1500, costoPersonalizado: 0, noDescuento: true }]
    },
    {
        id: 20, categoria: 'COMBOS (PRECIOS FIJOS)', emoji: '📦', nombre: 'FULL TUNNING V12', venta: 550000, costo: 327000, esCombo: true, requiereMotor: 'v12',
        componentes: [{ id: 7, cantidad: 1 }, { id: 15, cantidad: 1 }, { id: 9, cantidad: 1 }, { id: 12, cantidad: 1 }, { id: 29, cantidad: 1 }, { id: 99, cantidad: 1, nombrePersonalizado: 'Mano de Obra / Instalación V12', ventaPersonalizada: 1500, costoPersonalizado: 0, noDescuento: true }]
    },
    {
        id: 21, categoria: 'COMBOS (PRECIOS FIJOS)', emoji: '📦', nombre: 'FULL TUNNING V12 PRO (RENDIMIENTOS)', venta: 580000, costo: 348000, esCombo: true, requiereMotor: 'v12',
        componentes: [{ id: 7, cantidad: 1 }, { id: 15, cantidad: 1 }, { id: 9, cantidad: 1 }, { id: 12, cantidad: 1 }, { id: 29, cantidad: 1 }, { id: 1, cantidad: 3 }, { id: 99, cantidad: 1, nombrePersonalizado: 'Mano de Obra / Instalación V12 PRO', ventaPersonalizada: 1500, costoPersonalizado: 0, noDescuento: true }]
    }
];

let usuarioActual = null;
let pestanaActiva = 'calculadora';
let carrito = {};
let descuentoPorcentaje = 0;
let convenioActivo = null;
let listaConvenios = [];
let modoPrecioFabrica = false;
let facturasAdminGlobal = [];
let usuariosAdminGlobal = [];
let facturaIdParaTransferir = null;
let usuariosOnlineSet = new Set();
let piezasImagenes = {};
let stockMotores = { stock_v8: 0, stock_v12: 0 };
let zonaHorariaActiva = localStorage.getItem('ae_timezone') || 'America/Mexico_City';
let modoRendimiento = localStorage.getItem('ae_perf_mode') === '1';

// Helper centralizado de peticiones autenticadas (evita fugas y fallos de sesión)
function getAuthHeaders() {
    const token = localStorage.getItem('ae_auth_token');
    return token ? { Authorization: `Bearer ${token}` } : {};
}

function apiFetch(url, options = {}) {
    const headers = { ...getAuthHeaders(), ...(options.headers || {}) };
    if (options.body && typeof options.body === 'string' && !headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
    }
    return fetch(url, {
        credentials: 'same-origin',
        ...options,
        headers
    });
}

// ==========================================
// ⚡ MODO RENDIMIENTO PARA PCs BÁSICAS
// ==========================================
function aplicarModoRendimiento(activo) {
    modoRendimiento = Boolean(activo);
    localStorage.setItem('ae_perf_mode', modoRendimiento ? '1' : '0');
    document.body.classList.toggle('modo-rendimiento', modoRendimiento);

    const btn = document.getElementById('btnModoRendimiento');
    const txt = document.getElementById('txtModoRendimiento');
    if (btn && txt) {
        txt.innerText = modoRendimiento ? 'Modo Rendimiento: ON' : 'Modo Rendimiento: OFF';
        btn.className = modoRendimiento
            ? 'px-3 py-1.5 rounded-xl font-black text-[11px] uppercase tracking-wider border border-emerald-400 bg-emerald-500/20 text-emerald-300 flex items-center gap-1.5'
            : 'px-3 py-1.5 rounded-xl font-black text-[11px] uppercase tracking-wider border border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-cyan-400 hover:text-cyan-300 flex items-center gap-1.5';
    }
}

function toggleModoRendimiento() {
    aplicarModoRendimiento(!modoRendimiento);
}

function lanzarConfeti(opts) {
    if (modoRendimiento || typeof confetti !== 'function') return;
    confetti(opts);
}

// Reloj optimizado (se detiene si el usuario cambia de pestaña para ahorrar CPU)
function actualizarRelojesMultiZona() {
    if (document.hidden) return;
    const ahora = new Date();
    const op = { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true };
    const mx = document.getElementById('relojMexico');
    const es = document.getElementById('relojEspana');
    const ar = document.getElementById('relojArgentina');
    if (mx) mx.innerText = ahora.toLocaleTimeString('es-MX', { ...op, timeZone: 'America/Mexico_City' });
    if (es) es.innerText = ahora.toLocaleTimeString('es-ES', { ...op, timeZone: 'Europe/Madrid' });
    if (ar) ar.innerText = ahora.toLocaleTimeString('es-AR', { ...op, timeZone: 'America/Argentina/Buenos_Aires' });
}
setInterval(actualizarRelojesMultiZona, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) actualizarRelojesMultiZona(); });

// Stock en vivo para la calculadora
async function cargarStockMotores() {
    if (!usuarioActual) return;
    try {
        const res = await apiFetch('/api/almacen/stock-motores', { cache: 'no-store' });
        if (res.ok) {
            stockMotores = await res.json();
            actualizarIndicadorStockCalculadora();
        }
    } catch {}
}

function actualizarIndicadorStockCalculadora() {
    const elV8 = document.getElementById('calcStockV8');
    const elV12 = document.getElementById('calcStockV12');
    const v8 = Number(stockMotores.stock_v8) || 0;
    const v12 = Number(stockMotores.stock_v12) || 0;

    if (elV8) {
        elV8.innerText = v8 > 0 ? `🔵 V8: ${v8} disp.` : '🚫 V8: AGOTADO (0)';
        elV8.className = v8 > 0
            ? 'px-3 py-1 rounded-lg bg-blue-500/15 border border-blue-500/35 text-blue-300'
            : 'px-3 py-1 rounded-lg bg-rose-500/20 border border-rose-500/50 text-rose-300';
    }
    if (elV12) {
        elV12.innerText = v12 > 0 ? `🟣 V12: ${v12} disp.` : '🚫 V12: AGOTADO (0)';
        elV12.className = v12 > 0
            ? 'px-3 py-1 rounded-lg bg-purple-500/15 border border-purple-500/35 text-purple-300'
            : 'px-3 py-1 rounded-lg bg-rose-500/20 border border-rose-500/50 text-rose-300';
    }
    if (typeof renderCatalogo === 'function') renderCatalogo();
}

function obtenerRankInfoPorNivel(nivel) {
    if (nivel >= 90) return LOL_RANKS_CONFIG.challenger;
    if (nivel >= 75) return LOL_RANKS_CONFIG.grandmaster;
    if (nivel >= 60) return LOL_RANKS_CONFIG.master;
    if (nivel >= 45) return LOL_RANKS_CONFIG.diamond;
    if (nivel >= 30) return LOL_RANKS_CONFIG.emerald;
    if (nivel >= 20) return LOL_RANKS_CONFIG.gold;
    if (nivel >= 10) return LOL_RANKS_CONFIG.silver;
    if (nivel >= 5)  return LOL_RANKS_CONFIG.bronze;
    return LOL_RANKS_CONFIG.iron;
}

function renderLolAvatar(avatarUrl, nivel, sizePx = 64) {
    return `<img src="${avatarUrl || '/logo.png'}" loading="lazy" decoding="async" class="avatar-clean" style="width:${sizePx}px;height:${sizePx}px;" onerror="this.src='/logo.png'" />`;
}

function obtenerAvatarTrabajador(usuarioId) {
    if (usuarioActual && Number(usuarioActual.id) === Number(usuarioId) && usuarioActual.avatar) return usuarioActual.avatar;
    const user = usuariosAdminGlobal.find(u => Number(u.id) === Number(usuarioId));
    if (user && user.avatar) return user.avatar;
    return localStorage.getItem(`ae_avatar_${usuarioId}`) || '/logo.png';
}

function formatearFechaIngreso(fechaStr) {
    if (!fechaStr) return 'Reciente';
    return new Date(fechaStr).toLocaleDateString('es-MX', { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatearFechaConZona(fechaStr) {
    if (!fechaStr) return '--:--';
    let d = new Date(fechaStr);
    if (typeof fechaStr === 'string' && !fechaStr.endsWith('Z') && !fechaStr.includes('+') && !fechaStr.includes('T')) {
        d = new Date(fechaStr.replace(' ', 'T'));
    }
    const flag = zonaHorariaActiva === 'Europe/Madrid' ? '🇪🇸' : zonaHorariaActiva === 'America/Argentina/Buenos_Aires' ? '🇦🇷' : '🇲🇽';
    const f = d.toLocaleDateString('es-MX', { timeZone: zonaHorariaActiva, year: 'numeric', month: 'short', day: 'numeric' });
    const h = d.toLocaleTimeString('es-MX', { timeZone: zonaHorariaActiva, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
    return `${flag} ${f}, ${h}`;
}

function cambiarZonaHorariaFacturas(tz) {
    zonaHorariaActiva = tz;
    localStorage.setItem('ae_timezone', tz);
    [['btnTzMx', 'America/Mexico_City'], ['btnTzEs', 'Europe/Madrid'], ['btnTzAr', 'America/Argentina/Buenos_Aires']].forEach(([id, val]) => {
        const b = document.getElementById(id);
        if (b) b.className = tz === val ? 'px-3 py-1 rounded-lg text-xs font-black bg-cyan-600 text-white border border-cyan-400' : 'px-3 py-1 rounded-lg text-xs font-black bg-zinc-800 text-zinc-300 border border-zinc-700';
    });
    [['btnAdminTzMx', 'America/Mexico_City'], ['btnAdminTzEs', 'Europe/Madrid'], ['btnAdminTzAr', 'America/Argentina/Buenos_Aires']].forEach(([id, val]) => {
        const b = document.getElementById(id);
        if (b) b.className = tz === val ? 'px-2 py-0.5 rounded text-[11px] font-black bg-cyan-600 text-white' : 'px-2 py-0.5 rounded text-[11px] font-bold text-zinc-400';
    });
    if (pestanaActiva === 'historial' && typeof cargarHistorial === 'function') cargarHistorial();
    if (pestanaActiva === 'admin' && typeof filtrarHistorialAdmin === 'function') filtrarHistorialAdmin();
}

function obtenerClaveRango(rol, comision) {
    const com = Number(comision);
    if (rol === 'jefe' || com === -1) return 'jefe';
    if (com === 0) return 'subjefe';
    if (com >= 45) return 'encargado';
    if (com === 43) return 'maestro';
    if (com === 40) return 'experto';
    if (com === 37) return 'senior';
    if (com === 35) return 'mecanico';
    return 'pruebas';
}

function obtenerBadgeRango(rol, comision) {
    const badgeAdmin = rol === 'admin' ? '<span class="bg-rose-500/20 text-rose-400 border border-rose-500/40 px-1.5 py-0.5 rounded text-[9px] font-black uppercase ml-1">👑 Admin</span>' : '';
    const com = Number(comision);
    if (rol === 'jefe' || com === -1) return `<span class="inline-flex items-center gap-1 bg-amber-500/20 text-amber-300 border border-amber-500/50 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase">👑 Jefe (0%)</span>`;
    if (com === 0) return `<span class="inline-flex items-center gap-1 bg-rose-500/15 text-rose-400 border border-rose-500/40 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase">🛡️ Subjefe (0%)${badgeAdmin}</span>`;
    if (com >= 45) return `<span class="inline-flex items-center gap-1 bg-yellow-500/15 text-yellow-300 border border-yellow-500/40 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase">👔 Encargado (${com}%)${badgeAdmin}</span>`;
    if (com === 43) return `<span class="inline-flex items-center gap-1 bg-orange-500/15 text-orange-300 border border-orange-500/40 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase">🛠️ M. Maestro (${com}%)${badgeAdmin}</span>`;
    if (com === 40) return `<span class="inline-flex items-center gap-1 bg-purple-500/15 text-purple-300 border border-purple-500/40 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase">⭐ M. Experto (${com}%)${badgeAdmin}</span>`;
    if (com === 37) return `<span class="inline-flex items-center gap-1 bg-sky-500/15 text-sky-300 border border-sky-500/40 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase">🔩 M. Senior (${com}%)${badgeAdmin}</span>`;
    if (com === 35) return `<span class="inline-flex items-center gap-1 bg-zinc-800 text-zinc-300 border border-zinc-700 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase">🔧 Mecánico (${com}%)${badgeAdmin}</span>`;
    return `<span class="inline-flex items-center gap-1 bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase">🔰 En Pruebas (${com || 30}%)${badgeAdmin}</span>`;
}

function obtenerClaseColorNombre(rol, comision) {
    const com = Number(comision);
    if (rol === 'jefe' || com === -1) return 'text-amber-300 font-black';
    if (com === 0) return 'text-rose-400 font-black';
    if (com >= 45) return 'text-yellow-300 font-black';
    if (com === 43) return 'text-orange-300 font-black';
    if (com >= 40) return 'text-purple-300 font-bold';
    if (com === 37) return 'text-sky-300 font-bold';
    if (com >= 35) return 'text-cyan-300 font-bold';
    return 'text-emerald-300 font-bold';
}

function calcularRachaDiaria(usuarioId) {
    const hoyStr = new Date().toISOString().split('T')[0];
    const clave = `ae_streak_${usuarioId}`;
    const data = JSON.parse(localStorage.getItem(clave)) || { racha: 1, ultimaFecha: hoyStr };
    if (data.ultimaFecha !== hoyStr) {
        const ayer = new Date(); ayer.setDate(ayer.getDate() - 1);
        data.racha = data.ultimaFecha === ayer.toISOString().split('T')[0] ? data.racha + 1 : 1;
        data.ultimaFecha = hoyStr;
        localStorage.setItem(clave, JSON.stringify(data));
    }
    return data.racha;
}

function calcularNivelYProgreso(totalVendido, usuarioId) {
    const override = localStorage.getItem(`ae_custom_lvl_${usuarioId}`);
    let xpTotal = Math.floor((totalVendido || 0) / 100);
    if (override) {
        const n = parseInt(override);
        if (!isNaN(n) && n > 0) xpTotal = (n - 1) * 1000 + (xpTotal % 1000);
    }
    const xpPorNivel = 1000;
    const nivel = Math.floor(xpTotal / xpPorNivel) + 1;
    const xpActualNivel = xpTotal % xpPorNivel;
    const porcentaje = Math.min(100, Math.floor((xpActualNivel / xpPorNivel) * 100));
    const rank = obtenerRankInfoPorNivel(nivel);
    return { nivel, xpActualNivel, xpPorNivel, porcentaje, titulo: rank.nombre, xpTotal, rank };
}

function generarMedallas(facturas, totalVendido, usuarioId) {
    let totalV12 = 0, totalV8 = 0, totalNitro = 0, facturasGrandes = 0, totalDrift = 0, totalLimpieza = 0;
    facturas.forEach(f => {
        if (f.total_cliente >= 1000000) facturasGrandes++;
        if (f.items_json) {
            try {
                JSON.parse(f.items_json).forEach(it => {
                    if ([7, 20, 21].includes(it.id)) totalV12 += it.cantidad;
                    if ([8, 18, 19].includes(it.id)) totalV8 += it.cantidad;
                    if ([25, 26, 22, 23].includes(it.id)) totalNitro += it.cantidad;
                    if ([24, 23].includes(it.id)) totalDrift += it.cantidad;
                    if (it.id === 27) totalLimpieza += it.cantidad;
                });
            } catch {}
        }
    });
    const ov = JSON.parse(localStorage.getItem(`ae_custom_badges_${usuarioId}`)) || {};
    return [
        { id: 'm1', titulo: 'Rey del V12',     icon: '👑', colorRibbon: 'bg-amber-500',   colorBorde: 'border-amber-500 text-amber-300',     desc: 'Instala 3+ Motores V12', activa: ov.m1 !== undefined ? ov.m1 : totalV12 >= 3 },
        { id: 'm2', titulo: 'Adicto al Nitro', icon: '💨', colorRibbon: 'bg-cyan-500',    colorBorde: 'border-cyan-500 text-cyan-300',       desc: 'Vende 5+ Piezas Nitro',  activa: ov.m2 !== undefined ? ov.m2 : totalNitro >= 5 },
        { id: 'm3', titulo: 'Rey del Drift',   icon: '🏎️', colorRibbon: 'bg-fuchsia-500', colorBorde: 'border-fuchsia-500 text-fuchsia-300', desc: 'Instala Kits de Drift',  activa: ov.m3 !== undefined ? ov.m3 : totalDrift >= 2 },
        { id: 'm4', titulo: 'Mente V8',        icon: '⚙️', colorRibbon: 'bg-blue-500',    colorBorde: 'border-blue-500 text-blue-300',       desc: 'Instala 5+ Motores V8',  activa: ov.m4 !== undefined ? ov.m4 : totalV8 >= 5 },
        { id: 'm5', titulo: 'Detallador Pro',  icon: '🧼', colorRibbon: 'bg-emerald-500', colorBorde: 'border-emerald-500 text-emerald-300', desc: '10+ Kits de Limpieza',   activa: ov.m5 !== undefined ? ov.m5 : totalLimpieza >= 10 },
        { id: 'm6', titulo: 'Gran Negocio',    icon: '⚡', colorRibbon: 'bg-yellow-400',  colorBorde: 'border-yellow-400 text-yellow-300',   desc: 'Factura de $1,000,000+', activa: ov.m6 !== undefined ? ov.m6 : facturasGrandes >= 1 },
        { id: 'm7', titulo: 'Medio Millón',    icon: '💎', colorRibbon: 'bg-teal-400',    colorBorde: 'border-teal-400 text-teal-300',       desc: 'Vende $500,000+',        activa: ov.m7 !== undefined ? ov.m7 : totalVendido >= 500000 },
        { id: 'm8', titulo: 'Millonario',      icon: '💰', colorRibbon: 'bg-rose-500',    colorBorde: 'border-rose-500 text-rose-400',       desc: 'Factura $5,000,000+',    activa: ov.m8 !== undefined ? ov.m8 : totalVendido >= 5000000 }
    ];
}

function generarRibbonBarHTML(medallas) {
    const chips = medallas.filter(m => m.activa).map(m => `<span class="ribbon-chip ${m.colorRibbon}" title="${m.titulo}: ${m.desc}"></span>`).join('');
    return `<div class="ribbon-bar">${chips || '<span class="text-[9px] text-zinc-600 px-1 italic">Sin medallas</span>'}</div>`;
}

function generarMedallasTopHTML(medallas) {
    const badges = medallas.filter(m => m.activa).map(m => `
        <div class="top-medal-badge border ${m.colorBorde}" title="${m.titulo}: ${m.desc}">
            <span class="text-xs leading-none">${m.icon}</span>
            <span class="text-[10px] font-black uppercase">${m.titulo}</span>
        </div>`).join('');
    return `<div class="flex flex-wrap items-center gap-1.5 mt-2">${badges || '<span class="text-[10px] text-zinc-500 italic">Sin condecoraciones</span>'}</div>`;
}

function mostrarAviso(titulo, mensaje, esError = false) {
    document.getElementById('modalAvisoTitulo').innerText = titulo;
    document.getElementById('modalAvisoMensaje').innerText = mensaje;
    const icono = document.getElementById('modalAvisoIcono');
    icono.innerText = esError ? '❌' : '⚠️';
    icono.className = `w-12 h-12 ${esError ? 'bg-rose-500/10 text-rose-400 border-rose-500/20' : 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20'} rounded-full flex items-center justify-center mx-auto text-2xl font-bold border`;
    document.getElementById('modalAviso').classList.remove('hidden');
}
function cerrarModalAviso() { document.getElementById('modalAviso').classList.add('hidden'); }
function cerrarModal() { document.getElementById('modalExito').classList.add('hidden'); }

function mostrarLiveFeedVenta(trabajador, cliente, total) {
    const feed = document.getElementById('liveFeedVentas');
    document.getElementById('liveFeedTexto').innerText = `¡${trabajador} acaba de cerrar una orden de $${total.toLocaleString()} para ${cliente}!`;
    feed.classList.remove('hidden');
    setTimeout(() => feed.classList.add('hidden'), 6000);
}

async function cargarImagenesPiezas() {
    try {
        const res = await fetch('/api/piezas/imagenes');
        if (res.ok) piezasImagenes = await res.json();
    } catch {}
    if (typeof renderCatalogo === 'function') renderCatalogo();
    if (typeof renderTienda === 'function') renderTienda();
    if (typeof renderGestorFotosPiezas === 'function' && pestanaActiva === 'admin') renderGestorFotosPiezas();
}

function actualizarBarraOnline(onlineList) {
    usuariosOnlineSet = new Set(onlineList.map(u => Number(u.id)));
    document.getElementById('txtOnlineCount').innerText = `${onlineList.length} en línea`;
    const contenedor = document.getElementById('listaUsuariosOnlineChips');
    const barra = document.getElementById('barraUsuariosOnline');
    if (!usuarioActual || onlineList.length === 0) { barra.classList.add('hidden'); return; }
    barra.classList.remove('hidden');

    contenedor.innerHTML = onlineList.map(u => {
        const colorClase = obtenerClaseColorNombre(u.rol, u.comision_porcentaje ?? 30);
        const esAdmin = u.rol === 'admin' || u.rol === 'jefe';
        const avatar = u.avatar || obtenerAvatarTrabajador(u.id);
        return `
            <div class="flex items-center gap-2 bg-black/90 px-3 py-1.5 rounded-xl border border-zinc-800">
                <img src="${avatar}" loading="lazy" onerror="this.src='/logo.png'" class="w-5 h-5 rounded-full object-cover" />
                <span class="w-2 h-2 bg-emerald-500 rounded-full"></span>
                <span class="${colorClase}">${u.nombre}</span>
                ${esAdmin ? '<span class="text-[9px] text-amber-400">👑</span>' : ''}
            </div>`;
    }).join('');
}

async function actualizarBarraNivelHeader() {
    if (!usuarioActual) return;
    try {
        const res = await apiFetch(`/api/mis-facturas/${usuarioActual.id}`);
        if (!res.ok) return;
        const facturas = await res.json();
        if (!Array.isArray(facturas)) return;
        const totalVendido = facturas.reduce((acc, f) => acc + (f.total_cliente || 0), 0);
        const stats = calcularNivelYProgreso(totalVendido, usuarioActual.id);
        document.getElementById('headerAvatarContainer').innerHTML = renderLolAvatar(obtenerAvatarTrabajador(usuarioActual.id), stats.nivel, 52);
        document.getElementById('headerRankCrestContainer').innerHTML = stats.rank.crestSvg;
        document.getElementById('badgeNivelHeader').classList.replace('hidden', 'flex');
        document.getElementById('txtNivelHeader').innerText = `Nivel ${stats.nivel}`;
        document.getElementById('txtTituloNivelHeader').innerText = stats.titulo;
        document.getElementById('barraProgresoXPHeader').style.width = `${stats.porcentaje}%`;

        const racha = calcularRachaDiaria(usuarioActual.id);
        document.getElementById('badgeRachaHeader').classList.replace('hidden', 'flex');
        document.getElementById('txtRachaHeader').innerText = `${racha} ${racha === 1 ? 'día' : 'días'}`;
    } catch {}
}

function actualizarVistaUsuario() {
    const container = document.getElementById('userInfo');
    const esAdminOJefe = usuarioActual && (usuarioActual.rol === 'admin' || usuarioActual.rol === 'jefe');

    ['tab-admin', 'tab-ascensos', 'tab-almacen', 'tab-logs', 'contenedorModoFabrica'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('hidden', !esAdminOJefe);
    });

    if (usuarioActual) {
        if (!esAdminOJefe) {
            modoPrecioFabrica = false;
            const chk = document.getElementById('checkPrecioFabrica');
            if (chk) chk.checked = false;
        }
        container.innerHTML = `
            <div class="flex items-center gap-2 flex-wrap">
                <span>👷 <strong class="${obtenerClaseColorNombre(usuarioActual.rol, usuarioActual.comision_porcentaje)}">${usuarioActual.nombre}</strong></span>
                ${obtenerBadgeRango(usuarioActual.rol, usuarioActual.comision_porcentaje)}
                <span class="font-black text-fuchsia-400 text-xs bg-fuchsia-500/15 border border-fuchsia-500/40 px-2.5 py-0.5 rounded-lg">🪙 ${usuarioActual.puntos || 0} Pts</span>
            </div>
            <button onclick="cerrarSesion()" class="text-rose-400 hover:text-rose-300 underline font-bold ml-1">Salir</button>
        `;
        document.getElementById('seccion-auth').classList.add('hidden');
        cambiarPestana(pestanaActiva || 'calculadora');
        cambiarZonaHorariaFacturas(zonaHorariaActiva);
        actualizarBarraNivelHeader();
        cargarStockMotores();
        if (typeof cargarConvenios === 'function') cargarConvenios();
        const tp = document.getElementById('tiendaMisPuntos');
        if (tp) tp.innerText = `🪙 ${usuarioActual.puntos || 0}`;
        socket.emit('user_connected', usuarioActual);
    } else {
        document.getElementById('barraUsuariosOnline').classList.add('hidden');
        document.getElementById('badgeNivelHeader').classList.add('hidden');
        document.getElementById('badgeRachaHeader').classList.add('hidden');
        document.getElementById('headerAvatarContainer').innerHTML = renderLolAvatar('/logo.png', 1, 48);
        container.innerHTML = `<span>No has iniciado sesión</span>`;
        document.getElementById('seccion-auth').classList.remove('hidden');
        ['calculadora', 'almacen', 'combos', 'historial', 'top', 'ascensos', 'logs', 'admin', 'tienda'].forEach(s => {
            document.getElementById(`seccion-${s}`)?.classList.add('hidden');
        });
    }
}

async function cerrarSesion() {
    localStorage.removeItem('ae_auth_token');
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    socket.disconnect();
    socket.connect();
    usuarioActual = null;
    pestanaActiva = 'calculadora';
    actualizarVistaUsuario();
}

function cambiarPestana(pestana) {
    if (!usuarioActual) return mostrarAviso('Acceso Restringido', 'Debes iniciar sesión con Discord primero.');
    const esAdminOJefe = usuarioActual.rol === 'admin' || usuarioActual.rol === 'jefe';
    if (['admin', 'almacen', 'ascensos', 'logs'].includes(pestana) && !esAdminOJefe) {
        return mostrarAviso('Acceso Denegado', 'Solo administradores y jefes pueden acceder aquí.', true);
    }
    pestanaActiva = pestana;

    ['calc', 'almacen', 'combos', 'hist', 'top', 'ascensos', 'logs', 'admin', 'tienda'].forEach(t => {
        const btn = document.getElementById(`tab-${t}`);
        if (btn) btn.className = 'tab-btn px-4 py-2 rounded-xl font-bold text-xs bg-zinc-900 text-zinc-300 hover:text-white hover:bg-zinc-800';
    });

    const targetId = pestana === 'calculadora' ? 'calc' : pestana === 'historial' ? 'hist' : pestana;
    const targetBtn = document.getElementById(`tab-${targetId}`);
    if (targetBtn) {
        if (pestana === 'tienda') targetBtn.className = 'tab-btn px-4 py-2 rounded-xl font-bold text-xs bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white';
        else if (pestana === 'logs') targetBtn.className = 'tab-btn px-4 py-2 rounded-xl font-bold text-xs btn-discord';
        else targetBtn.className = 'tab-btn px-4 py-2 rounded-xl font-bold text-xs btn-ae-action';
    }

    ['calculadora', 'almacen', 'combos', 'historial', 'top', 'ascensos', 'logs', 'admin', 'tienda'].forEach(s => {
        const el = document.getElementById(`seccion-${s}`);
        if (!el) return;
        el.classList.remove('tab-content-anim');
        if (s === pestana) {
            el.classList.remove('hidden');
            if (!modoRendimiento) { void el.offsetWidth; el.classList.add('tab-content-anim'); }
        } else {
            el.classList.add('hidden');
        }
    });

    if (pestana === 'calculadora') cargarStockMotores();
    if (pestana === 'almacen' && esAdminOJefe && typeof cargarAlmacen === 'function') cargarAlmacen();
    if (pestana === 'historial' && typeof cargarHistorial === 'function') cargarHistorial();
    if (pestana === 'top' && typeof cargarTop === 'function') cargarTop();
    if (pestana === 'tienda' && typeof renderTienda === 'function') renderTienda();
    if (pestana === 'ascensos' && esAdminOJefe && typeof cargarSeccionAscensos === 'function') cargarSeccionAscensos();
    if (pestana === 'logs' && esAdminOJefe && typeof cargarSeccionLogsDiscord === 'function') cargarSeccionLogsDiscord();
    if (pestana === 'admin' && esAdminOJefe && typeof cargarGestionAdmin === 'function') {
        cargarGestionAdmin();
        if (typeof cargarConvenios === 'function') cargarConvenios();
    }
}

// Eventos en tiempo real optimizados (solo recarga la pestaña activa)
let debounceTimer = null;
socket.on('online_users_update', (onlineList) => {
    actualizarBarraOnline(onlineList);
});

socket.on('db_update', (data) => {
    if (data.evento === 'stock_actualizado') {
        stockMotores = { stock_v8: Number(data.stock_v8) || 0, stock_v12: Number(data.stock_v12) || 0 };
        actualizarIndicadorStockCalculadora();
        if (pestanaActiva === 'almacen' && typeof cargarAlmacen === 'function') cargarAlmacen();
        return;
    }

    if (data.evento === 'convenios_actualizados' && typeof cargarConvenios === 'function') cargarConvenios();
    if (data.evento === 'piezas_imagenes_actualizadas') cargarImagenesPiezas();

    if (data.evento === 'nueva_factura' && data.total) {
        const tieneV12 = Array.isArray(data.items) && data.items.some(it => [7, 20, 21].includes(it.id));
        mostrarLiveFeedVenta(data.usuario_nombre || 'Un mecánico', data.cliente, data.total);
        if (data.total >= 500000 || tieneV12) {
            mostrarAviso('🔥 ¡VENTA ÉPICA REGISTRADA!', `👷 ${data.usuario_nombre} cerró una orden de $${data.total.toLocaleString()} para ${data.cliente}`);
            lanzarConfeti({ particleCount: 90, spread: 75, origin: { y: 0.5 } });
        }
        if (usuarioActual && Number(data.usuario_id) === Number(usuarioActual.id)) actualizarBarraNivelHeader();
    }

    if (data.evento === 'usuario_eliminado' && usuarioActual && Number(usuarioActual.id) === Number(data.usuario_id)) {
        mostrarAviso('Cuenta Eliminada', 'Tu cuenta fue eliminada por un Administrador.', true);
        cerrarSesion();
        return;
    }

    if (data.evento === 'usuario_modificado' && usuarioActual && Number(usuarioActual.id) === Number(data.usuario_id)) {
        if (data.nombre) usuarioActual.nombre = data.nombre;
        if (data.avatar) usuarioActual.avatar = data.avatar;
        if (data.comision_porcentaje !== undefined) usuarioActual.comision_porcentaje = data.comision_porcentaje;
        if (data.rol) usuarioActual.rol = data.rol;
        if (data.puntos !== undefined) usuarioActual.puntos = data.puntos;
        actualizarVistaUsuario();
    }

    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
        if (pestanaActiva === 'top' && typeof cargarTop === 'function') cargarTop();
        if (pestanaActiva === 'historial' && typeof cargarHistorial === 'function') cargarHistorial();
        if (pestanaActiva === 'almacen' && usuarioActual && ['admin', 'jefe'].includes(usuarioActual.rol) && typeof cargarAlmacen === 'function') cargarAlmacen();
        if (pestanaActiva === 'admin' && usuarioActual && ['admin', 'jefe'].includes(usuarioActual.rol) && typeof cargarGestionAdmin === 'function') cargarGestionAdmin();
        if (pestanaActiva === 'ascensos' && usuarioActual && ['admin', 'jefe'].includes(usuarioActual.rol) && typeof cargarSeccionAscensos === 'function') cargarSeccionAscensos();
    }, 350);
});

async function iniciarAplicacion() {
    aplicarModoRendimiento(modoRendimiento);
    actualizarRelojesMultiZona();

    if (window.location.hash && window.location.hash.includes('ae_token=')) {
        const hashParams = new URLSearchParams(window.location.hash.slice(1));
        const tokenHash = hashParams.get('ae_token');
        if (tokenHash) localStorage.setItem('ae_auth_token', tokenHash);
    }

    const params = new URLSearchParams(window.location.search);
    const authError = params.get('auth_error');
    const authDetail = params.get('auth_detail');
    const discordLinked = params.get('discord_linked');
    if (authError || discordLinked || window.location.hash) {
        window.history.replaceState({}, document.title, '/');
    }

    await cargarImagenesPiezas();

    let errorMe = null;
    try {
        const res = await apiFetch('/api/auth/me', { cache: 'no-store' });
        const data = await res.json();
        if (res.ok && data.authenticated && data.user) usuarioActual = data.user;
        else if (!res.ok) errorMe = data.error || `HTTP ${res.status}`;
    } catch (e) {
        errorMe = e.message;
    }

    actualizarVistaUsuario();

    if (discordLinked) {
        mostrarAviso('Discord Vinculado', 'Tu cuenta quedó vinculada correctamente.');
    } else if (authError) {
        const msgs = {
            discord_no_configurado: 'Falta DISCORD_CLIENT_ID o DISCORD_CLIENT_SECRET en Render.',
            discord_token: 'Discord rechazó el código/secreto. Revisa DISCORD_CLIENT_SECRET y DISCORD_REDIRECT_URI.',
            discord_perfil: 'No se pudo leer tu perfil desde Discord.',
            discord_ya_vinculado: 'Ese Discord ya está vinculado a otra cuenta.',
            discord_cancelado: 'Se canceló la autorización en Discord.',
            discord_error: 'Error del servidor al guardar tu sesión.'
        };
        mostrarAviso('Error al iniciar con Discord', (msgs[authError] || `Error (${authError})`) + (authDetail ? `\n\nDetalle: ${authDetail}` : ''), true);
    } else if (errorMe) {
        mostrarAviso('Error de Sesión', `No se pudo comprobar tu sesión: ${errorMe}`, true);
    }
}

if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', iniciarAplicacion);
else iniciarAplicacion();