// ==========================================
// NÚCLEO GLOBAL OPTIMIZADO — AUTOEXOTIC
// ==========================================
const socket = io({ transports: ['websocket', 'polling'] });

const RANGOS_JERARQUIA = {
    jefe:        { orden: 8,  label: '👑 Jefe (0%)',                  colorTexto: 'text-amber-300',   comision: 0 },
    subjefe:     { orden: 7,  label: '🛡️ Subjefe (0%)',               colorTexto: 'text-rose-400',    comision: 0 },
    encargado:   { orden: 6,  label: '👔 Encargado (45%)',            colorTexto: 'text-yellow-300',  comision: 45 },
    maestro:     { orden: 5,  label: '🛠️ Mecánico Maestro (43%)',     colorTexto: 'text-orange-300',  comision: 43 },
    experto:     { orden: 4,  label: '⭐ Mecánico Experto (40%)',     colorTexto: 'text-purple-300',  comision: 40 },
    senior:      { orden: 3,  label: '🔩 Mecánico Senior (37%)',      colorTexto: 'text-sky-300',     comision: 37 },
    mecanico:    { orden: 2,  label: '🔧 Mecánico (35%)',             colorTexto: 'text-cyan-300',    comision: 35 },
    pruebas:     { orden: 1,  label: '🔰 En Pruebas (30%)',           colorTexto: 'text-emerald-300', comision: 30 },
    ciudadano:   { orden: 0,  label: '🚫 Expulsado (Ciudadano)',      colorTexto: 'text-rose-400',    comision: -99 },
    inactividad: { orden: -1, label: '💤 Baja por Inactividad',       colorTexto: 'text-slate-400',   comision: -98 }
};

const categoriaConfig = {
    'GENERAL':                { colorBadge: 'text-purple-300 border-purple-500/30 bg-purple-500/10',   colorVenta: 'text-purple-300', colorBtn: 'bg-purple-600 hover:bg-purple-500 text-white' },
    'TURBO':                  { colorBadge: 'text-amber-300 border-amber-500/30 bg-amber-500/10',      colorVenta: 'text-amber-300',  colorBtn: 'bg-amber-500 hover:bg-amber-400 text-black' },
    'DRIFT Y NITRO':          { colorBadge: 'text-cyan-300 border-cyan-500/30 bg-cyan-500/10',         colorVenta: 'text-cyan-300',   colorBtn: 'bg-cyan-500 hover:bg-cyan-400 text-black' },
    'MOTOR':                  { colorBadge: 'text-blue-300 border-blue-500/30 bg-blue-500/10',         colorVenta: 'text-blue-300',   colorBtn: 'bg-blue-600 hover:bg-blue-500 text-white' },
    'FRENOS':                 { colorBadge: 'text-rose-300 border-rose-500/30 bg-rose-500/10',         colorVenta: 'text-rose-300',   colorBtn: 'bg-rose-600 hover:bg-rose-500 text-white' },
    'TRACCIÓN':               { colorBadge: 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10',colorVenta: 'text-emerald-300',colorBtn: 'bg-emerald-500 hover:bg-emerald-400 text-black' },
    'NEUMÁTICOS':             { colorBadge: 'text-teal-300 border-teal-500/30 bg-teal-500/10',         colorVenta: 'text-teal-300',   colorBtn: 'bg-teal-500 hover:bg-teal-400 text-black' },
    'COMBOS (PRECIOS FIJOS)': { colorBadge: 'text-amber-300 border-amber-500/35 bg-amber-500/10',      colorVenta: 'text-amber-300',  colorBtn: 'bg-amber-500 hover:bg-amber-400 text-black' }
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
    { id: 7,  categoria: 'MOTOR', emoji: '🟣', nombre: 'Motor V12', venta: 500000, costo: 300000, noDescuento: true, requiereMotor: 'v12' },
    { id: 8,  categoria: 'MOTOR', emoji: '🔵', nombre: 'Motor V8', venta: 50000, costo: 40000, requiereMotor: 'v8' },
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

// Estado global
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

// Caché ligero por pestaña para apertura instantánea (TTL 15s)
const tabLastLoaded = {};
function necesitaRecarga(tab, ttlMs = 15000) {
    return !tabLastLoaded[tab] || (Date.now() - tabLastLoaded[tab] > ttlMs);
}
function marcarCargada(tab) { tabLastLoaded[tab] = Date.now(); }
function invalidarCacheTabs(...tabs) {
    if (!tabs.length) { Object.keys(tabLastLoaded).forEach(k => delete tabLastLoaded[k]); return; }
    tabs.forEach(t => delete tabLastLoaded[t]);
}

function getAuthHeaders() {
    const token = localStorage.getItem('ae_auth_token');
    return token ? { Authorization: `Bearer ${token}` } : {};
}

function apiFetch(url, options = {}) {
    const headers = { ...getAuthHeaders(), ...(options.headers || {}) };
    if (options.body && typeof options.body === 'string' && !headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
    }
    return fetch(url, { credentials: 'same-origin', ...options, headers });
}

// ==========================================
// MODO RENDIMIENTO
// ==========================================
function aplicarModoRendimiento(activo) {
    modoRendimiento = Boolean(activo);
    localStorage.setItem('ae_perf_mode', modoRendimiento ? '1' : '0');
    document.body.classList.toggle('modo-rendimiento', modoRendimiento);

    const btn = document.getElementById('btnModoRendimiento');
    const txt = document.getElementById('txtModoRendimiento');
    if (btn && txt) {
        txt.innerText = modoRendimiento ? 'Rendimiento: ON' : 'Rendimiento: OFF';
        btn.className = modoRendimiento
            ? 'px-2.5 py-1 rounded-md font-bold border border-emerald-400 bg-emerald-500/15 text-emerald-300'
            : 'px-2.5 py-1 rounded-md font-bold border border-[#22304a] bg-[#0d121d] text-slate-300 hover:border-sky-400 hover:text-sky-300';
    }
}

function toggleModoRendimiento() { aplicarModoRendimiento(!modoRendimiento); }

function lanzarConfeti(opts) {
    if (modoRendimiento || typeof confetti !== 'function') return;
    confetti(opts);
}

// Reloj eficiente (pausa cuando la pestaña no está visible)
const fmtMx = new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
const fmtEs = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
const fmtAr = new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });

function actualizarRelojesMultiZona() {
    if (document.hidden) return;
    const ahora = new Date();
    const mx = document.getElementById('relojMexico');
    const es = document.getElementById('relojEspana');
    const ar = document.getElementById('relojArgentina');
    if (mx) mx.textContent = fmtMx.format(ahora);
    if (es) es.textContent = fmtEs.format(ahora);
    if (ar) ar.textContent = fmtAr.format(ahora);
}
setInterval(actualizarRelojesMultiZona, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) actualizarRelojesMultiZona(); });

// Stock V8 / V12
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
        elV8.textContent = v8 > 0 ? `V8: ${v8} disp.` : 'V8: AGOTADO (0)';
        elV8.className = v8 > 0
            ? 'px-3 py-1 rounded-lg bg-blue-500/10 border border-blue-500/35 text-blue-300'
            : 'px-3 py-1 rounded-lg bg-rose-500/15 border border-rose-500/45 text-rose-300';
    }
    if (elV12) {
        elV12.textContent = v12 > 0 ? `V12: ${v12} disp.` : 'V12: AGOTADO (0)';
        elV12.className = v12 > 0
            ? 'px-3 py-1 rounded-lg bg-purple-500/10 border border-purple-500/35 text-purple-300'
            : 'px-3 py-1 rounded-lg bg-rose-500/15 border border-rose-500/45 text-rose-300';
    }
    if (typeof renderCatalogo === 'function') renderCatalogo();
}

// Helpers de Avatar, Fechas, Rangos y Medallas
function renderAvatar(avatarUrl, sizePx = 44) {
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
    const tag = zonaHorariaActiva === 'Europe/Madrid' ? 'ES' : zonaHorariaActiva === 'America/Argentina/Buenos_Aires' ? 'AR' : 'MX';
    const f = d.toLocaleDateString('es-MX', { timeZone: zonaHorariaActiva, year: 'numeric', month: 'short', day: 'numeric' });
    const h = d.toLocaleTimeString('es-MX', { timeZone: zonaHorariaActiva, hour: '2-digit', minute: '2-digit', hour12: true });
    return `${tag} · ${f}, ${h}`;
}

function cambiarZonaHorariaFacturas(tz) {
    zonaHorariaActiva = tz;
    localStorage.setItem('ae_timezone', tz);
    [['btnTzMx', 'America/Mexico_City'], ['btnTzEs', 'Europe/Madrid'], ['btnTzAr', 'America/Argentina/Buenos_Aires']].forEach(([id, val]) => {
        document.getElementById(id)?.classList.toggle('active', tz === val);
    });
    [['btnAdminTzMx', 'America/Mexico_City'], ['btnAdminTzEs', 'Europe/Madrid'], ['btnAdminTzAr', 'America/Argentina/Buenos_Aires']].forEach(([id, val]) => {
        document.getElementById(id)?.classList.toggle('active', tz === val);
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
    const badgeAdmin = rol === 'admin' ? '<span class="bg-rose-500/20 text-rose-300 border border-rose-500/35 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ml-1">Admin</span>' : '';
    const com = Number(comision);
    if (rol === 'jefe' || com === -1) return `<span class="inline-flex items-center gap-1 bg-amber-500/15 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase">👑 Jefe (0%)</span>`;
    if (com === 0)   return `<span class="inline-flex items-center gap-1 bg-rose-500/15 text-rose-300 border border-rose-500/35 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase">🛡️ Subjefe (0%)${badgeAdmin}</span>`;
    if (com >= 45)   return `<span class="inline-flex items-center gap-1 bg-yellow-500/15 text-yellow-300 border border-yellow-500/35 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase">👔 Encargado (${com}%)${badgeAdmin}</span>`;
    if (com === 43)  return `<span class="inline-flex items-center gap-1 bg-orange-500/15 text-orange-300 border border-orange-500/35 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase">🛠️ Maestro (${com}%)${badgeAdmin}</span>`;
    if (com === 40)  return `<span class="inline-flex items-center gap-1 bg-purple-500/15 text-purple-300 border border-purple-500/35 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase">⭐ Experto (${com}%)${badgeAdmin}</span>`;
    if (com === 37)  return `<span class="inline-flex items-center gap-1 bg-sky-500/15 text-sky-300 border border-sky-500/35 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase">🔩 Senior (${com}%)${badgeAdmin}</span>`;
    if (com === 35)  return `<span class="inline-flex items-center gap-1 bg-cyan-500/10 text-cyan-300 border border-cyan-500/30 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase">🔧 Mecánico (${com}%)${badgeAdmin}</span>`;
    return `<span class="inline-flex items-center gap-1 bg-emerald-500/12 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase">🔰 En Pruebas (${com || 30}%)${badgeAdmin}</span>`;
}

function obtenerClaseColorNombre(rol, comision) {
    const com = Number(comision);
    if (rol === 'jefe' || com === -1) return 'text-amber-300 font-bold';
    if (com === 0)  return 'text-rose-400 font-bold';
    if (com >= 45)  return 'text-yellow-300 font-bold';
    if (com === 43) return 'text-orange-300 font-bold';
    if (com >= 40)  return 'text-purple-300 font-semibold';
    if (com === 37) return 'text-sky-300 font-semibold';
    if (com >= 35)  return 'text-cyan-300 font-semibold';
    return 'text-emerald-300 font-semibold';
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
        { id: 'm1', titulo: 'Rey del V12',     icon: '👑', colorRibbon: 'bg-amber-500',   colorBorde: 'border-amber-500/50 text-amber-300',     desc: '3+ Motores V12',    activa: ov.m1 !== undefined ? ov.m1 : totalV12 >= 3 },
        { id: 'm2', titulo: 'Adicto al Nitro', icon: '💨', colorRibbon: 'bg-cyan-500',    colorBorde: 'border-cyan-500/50 text-cyan-300',       desc: '5+ Piezas Nitro',   activa: ov.m2 !== undefined ? ov.m2 : totalNitro >= 5 },
        { id: 'm3', titulo: 'Rey del Drift',   icon: '🏎️', colorRibbon: 'bg-fuchsia-500', colorBorde: 'border-fuchsia-500/50 text-fuchsia-300', desc: '2+ Kits de Drift',  activa: ov.m3 !== undefined ? ov.m3 : totalDrift >= 2 },
        { id: 'm4', titulo: 'Mente V8',        icon: '⚙️', colorRibbon: 'bg-blue-500',    colorBorde: 'border-blue-500/50 text-blue-300',       desc: '5+ Motores V8',     activa: ov.m4 !== undefined ? ov.m4 : totalV8 >= 5 },
        { id: 'm5', titulo: 'Detallador Pro',  icon: '🧼', colorRibbon: 'bg-emerald-500', colorBorde: 'border-emerald-500/50 text-emerald-300', desc: '10+ Kits Limpieza', activa: ov.m5 !== undefined ? ov.m5 : totalLimpieza >= 10 },
        { id: 'm6', titulo: 'Gran Negocio',    icon: '⚡', colorRibbon: 'bg-yellow-400',  colorBorde: 'border-yellow-400/50 text-yellow-300',   desc: 'Orden de $1M+',     activa: ov.m6 !== undefined ? ov.m6 : facturasGrandes >= 1 },
        { id: 'm7', titulo: 'Medio Millón',    icon: '💎', colorRibbon: 'bg-teal-400',    colorBorde: 'border-teal-400/50 text-teal-300',       desc: 'Vende $500,000+',   activa: ov.m7 !== undefined ? ov.m7 : totalVendido >= 500000 },
        { id: 'm8', titulo: 'Millonario',      icon: '💰', colorRibbon: 'bg-rose-500',    colorBorde: 'border-rose-500/50 text-rose-300',       desc: 'Vende $5,000,000+', activa: ov.m8 !== undefined ? ov.m8 : totalVendido >= 5000000 }
    ];
}

function generarRibbonBarHTML(medallas) {
    const chips = medallas.filter(m => m.activa).map(m => `<span class="ribbon-chip ${m.colorRibbon}" title="${m.titulo}: ${m.desc}"></span>`).join('');
    return `<div class="ribbon-bar">${chips || '<span class="text-[10px] text-slate-500 px-1">Sin medallas</span>'}</div>`;
}

function generarMedallasTopHTML(medallas) {
    const badges = medallas.filter(m => m.activa).map(m => `
        <div class="top-medal-badge border ${m.colorBorde}" title="${m.titulo}: ${m.desc}">
            <span class="text-[11px] leading-none">${m.icon}</span>
            <span class="text-[10px] font-bold uppercase">${m.titulo}</span>
        </div>`).join('');
    return badges ? `<div class="flex flex-wrap items-center gap-1.5 mt-1.5">${badges}</div>` : '';
}

function mostrarAviso(titulo, mensaje, esError = false) {
    document.getElementById('modalAvisoTitulo').textContent = titulo;
    document.getElementById('modalAvisoMensaje').textContent = mensaje;
    const icono = document.getElementById('modalAvisoIcono');
    icono.textContent = esError ? '✕' : '!';
    icono.className = `w-11 h-11 ${esError ? 'bg-rose-500/15 text-rose-400 border-rose-500/30' : 'bg-sky-500/15 text-sky-400 border-sky-500/30'} rounded-full flex items-center justify-center mx-auto text-lg font-black border`;
    document.getElementById('modalAviso').classList.remove('hidden');
}
function cerrarModalAviso() { document.getElementById('modalAviso').classList.add('hidden'); }
function cerrarModal() { document.getElementById('modalExito').classList.add('hidden'); }

let liveFeedTimeout = null;
function mostrarLiveFeedVenta(trabajador, cliente, total) {
    const feed = document.getElementById('liveFeedVentas');
    document.getElementById('liveFeedTexto').textContent = `${trabajador} registró una orden de $${total.toLocaleString()} para ${cliente}`;
    feed.classList.remove('hidden');
    clearTimeout(liveFeedTimeout);
    liveFeedTimeout = setTimeout(() => feed.classList.add('hidden'), 5500);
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
    document.getElementById('txtOnlineCount').textContent = `${onlineList.length} en línea`;
    const contenedor = document.getElementById('listaUsuariosOnlineChips');
    const barra = document.getElementById('barraUsuariosOnline');
    if (!usuarioActual || onlineList.length === 0) { barra.classList.add('hidden'); return; }
    barra.classList.remove('hidden');
    barra.classList.add('flex');

    contenedor.innerHTML = onlineList.map(u => `
        <div class="flex items-center gap-1.5 bg-[#080b11] px-2.5 py-1 rounded-lg border border-[#192336]">
            <img src="${u.avatar || obtenerAvatarTrabajador(u.id)}" loading="lazy" onerror="this.src='/logo.png'" class="w-4 h-4 rounded-full object-cover" />
            <span class="${obtenerClaseColorNombre(u.rol, u.comision_porcentaje ?? 30)} text-[11px]">${u.nombre}</span>
        </div>`).join('');
}

function actualizarVistaUsuario() {
    const container = document.getElementById('userInfo');
    const nav = document.getElementById('navPrincipal');
    const esAdminOJefe = usuarioActual && (usuarioActual.rol === 'admin' || usuarioActual.rol === 'jefe');

    ['tab-admin', 'tab-ascensos', 'tab-almacen', 'tab-logs', 'navSeparadorAdmin', 'contenedorModoFabrica'].forEach(id => {
        document.getElementById(id)?.classList.toggle('hidden', !esAdminOJefe);
    });

    if (usuarioActual) {
        nav.classList.remove('hidden');
        document.getElementById('headerAvatarContainer').innerHTML = renderAvatar(usuarioActual.avatar || obtenerAvatarTrabajador(usuarioActual.id), 44);

        if (!esAdminOJefe) {
            modoPrecioFabrica = false;
            const chk = document.getElementById('checkPrecioFabrica');
            if (chk) chk.checked = false;
        }

        container.innerHTML = `
            <span class="${obtenerClaseColorNombre(usuarioActual.rol, usuarioActual.comision_porcentaje)} text-xs">${usuarioActual.nombre}</span>
            ${obtenerBadgeRango(usuarioActual.rol, usuarioActual.comision_porcentaje)}
            <span class="font-bold text-fuchsia-300 text-[11px] bg-fuchsia-500/12 border border-fuchsia-500/30 px-2 py-0.5 rounded-md">🪙 ${usuarioActual.puntos || 0} Pts</span>
            <button onclick="cerrarSesion()" class="text-slate-400 hover:text-rose-400 text-[11px] font-semibold ml-1 transition">Salir</button>
        `;

        document.getElementById('seccion-auth').classList.add('hidden');
        cambiarPestana(pestanaActiva || 'calculadora');
        cambiarZonaHorariaFacturas(zonaHorariaActiva);
        cargarStockMotores();
        if (typeof cargarConvenios === 'function') cargarConvenios();
        const tp = document.getElementById('tiendaMisPuntos');
        if (tp) tp.textContent = `🪙 ${usuarioActual.puntos || 0}`;
        socket.emit('user_connected', usuarioActual);
    } else {
        nav.classList.add('hidden');
        document.getElementById('barraUsuariosOnline').classList.add('hidden');
        document.getElementById('headerAvatarContainer').innerHTML = renderAvatar('/logo.png', 44);
        container.innerHTML = `<span class="text-slate-500">Sesión no iniciada</span>`;
        document.getElementById('seccion-auth').classList.remove('hidden');
        ['calculadora', 'almacen', 'combos', 'historial', 'top', 'ascensos', 'logs', 'admin', 'tienda'].forEach(s => {
            document.getElementById(`seccion-${s}`)?.classList.add('hidden');
        });
    }
}

async function cerrarSesion() {
    localStorage.removeItem('ae_auth_token');
    invalidarCacheTabs();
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

    const mapTabId = {
        calculadora: 'calc', combos: 'combos', historial: 'hist', top: 'top',
        tienda: 'tienda', almacen: 'almacen', ascensos: 'ascensos', logs: 'logs', admin: 'admin'
    };

    Object.entries(mapTabId).forEach(([sec, id]) => {
        document.getElementById(`tab-${id}`)?.classList.toggle('active', sec === pestana);
        const el = document.getElementById(`seccion-${sec}`);
        if (!el) return;
        el.classList.remove('view-anim');
        if (sec === pestana) {
            el.classList.remove('hidden');
            if (!modoRendimiento) { void el.offsetWidth; el.classList.add('view-anim'); }
        } else {
            el.classList.add('hidden');
        }
    });

    // Apertura instantánea: usa caché si es reciente y refresca en segundo plano
    if (pestana === 'calculadora' && necesitaRecarga('calculadora', 10000)) { cargarStockMotores(); marcarCargada('calculadora'); }
    if (pestana === 'almacen' && esAdminOJefe && necesitaRecarga('almacen') && typeof cargarAlmacen === 'function') cargarAlmacen();
    if (pestana === 'historial' && necesitaRecarga('historial') && typeof cargarHistorial === 'function') cargarHistorial();
    if (pestana === 'top' && necesitaRecarga('top') && typeof cargarTop === 'function') cargarTop();
    if (pestana === 'tienda' && typeof renderTienda === 'function') renderTienda();
    if (pestana === 'ascensos' && esAdminOJefe && typeof cargarSeccionAscensos === 'function') cargarSeccionAscensos(false);
    if (pestana === 'logs' && esAdminOJefe && typeof cargarSeccionLogsDiscord === 'function') cargarSeccionLogsDiscord();
    if (pestana === 'admin' && esAdminOJefe && necesitaRecarga('admin') && typeof cargarGestionAdmin === 'function') {
        cargarGestionAdmin();
        if (typeof cargarConvenios === 'function') cargarConvenios();
    }
}

// Eventos Socket.io sin sobrecargar CPU
let debounceTimer = null;
socket.on('online_users_update', actualizarBarraOnline);

socket.on('db_update', (data) => {
    if (data.evento === 'stock_actualizado') {
        stockMotores = { stock_v8: Number(data.stock_v8) || 0, stock_v12: Number(data.stock_v12) || 0 };
        actualizarIndicadorStockCalculadora();
        invalidarCacheTabs('almacen');
        if (pestanaActiva === 'almacen' && typeof cargarAlmacen === 'function') cargarAlmacen();
        return;
    }

    if (data.evento === 'convenios_actualizados' && typeof cargarConvenios === 'function') cargarConvenios();
    if (data.evento === 'piezas_imagenes_actualizadas') cargarImagenesPiezas();

    if (data.evento === 'nueva_factura' && data.total) {
        invalidarCacheTabs('top', 'historial', 'admin', 'almacen');
        const tieneV12 = Array.isArray(data.items) && data.items.some(it => [7, 20, 21].includes(it.id));
        mostrarLiveFeedVenta(data.usuario_nombre || 'Un mecánico', data.cliente, data.total);
        if (data.total >= 500000 || tieneV12) {
            lanzarConfeti({ particleCount: 70, spread: 70, origin: { y: 0.55 } });
        }
    } else {
        invalidarCacheTabs('top', 'historial', 'admin', 'almacen', 'ascensos');
    }

    if (data.evento === 'usuario_eliminado' && usuarioActual && Number(usuarioActual.id) === Number(data.usuario_id)) {
        mostrarAviso('Cuenta Eliminada', 'Tu cuenta fue dada de baja por Dirección.', true);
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
        if (pestanaActiva === 'ascensos' && usuarioActual && ['admin', 'jefe'].includes(usuarioActual.rol) && typeof cargarSeccionAscensos === 'function') cargarSeccionAscensos(false);
    }, 400);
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

    // Cargar imágenes y sesión EN PARALELO para reducir a la mitad el tiempo de arranque
    const [_, authResult] = await Promise.all([
        cargarImagenesPiezas(),
        apiFetch('/api/auth/me', { cache: 'no-store' })
            .then(async res => ({ ok: res.ok, status: res.status, data: await res.json() }))
            .catch(e => ({ ok: false, error: e.message }))
    ]);

    if (authResult.ok && authResult.data?.authenticated && authResult.data?.user) {
        usuarioActual = authResult.data.user;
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
    } else if (!authResult.ok && authResult.error) {
        mostrarAviso('Error de Conexión', authResult.error, true);
    }
}

if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', iniciarAplicacion);
else iniciarAplicacion();