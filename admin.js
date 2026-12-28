// ==========================================
// PERFIL, TOP, ALMACÉN, ASCENSOS, ADMIN Y FOTOS DE PIEZAS
// ==========================================

let plantillaAscensosCache = [];
let filtroAscensosActivo = 'todos';

// --- SUBIDA DE AVATAR PERSONAL ---
function subirFotoPerfilTrabajador(event) {
    if (!usuarioActual) return;
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) return mostrarAviso('Archivo muy pesado', 'Selecciona una foto menor a 15MB.', true);

    comprimirImagenFile(file, 256, 0.85, async (base64) => {
        localStorage.setItem(`ae_avatar_${usuarioActual.id}`, base64);
        await fetch(`/api/usuarios/${usuarioActual.id}/avatar`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ avatar: base64 })
        });
        usuarioActual.avatar = base64;
        actualizarBarraNivelHeader();
        if (pestanaActiva === 'historial') cargarHistorial();
        mostrarAviso('Foto Guardada', 'Tu foto de perfil se actualizó para todos.');
    });
}

function comprimirImagenFile(file, maxDim, calidad, callback) {
    const reader = new FileReader();
    reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            let w = img.width, h = img.height;
            if (w > h && w > maxDim) { h = Math.round((h * maxDim) / w); w = maxDim; }
            else if (h >= w && h > maxDim) { w = Math.round((w * maxDim) / h); h = maxDim; }
            canvas.width = w;
            canvas.height = h;
            canvas.getContext('2d').drawImage(img, 0, 0, w, h);
            callback(canvas.toDataURL('image/webp', calidad));
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

// ==========================================
// GESTOR DE FOTOS DE COMPONENTES (ADMIN)
// ==========================================
let gestorFotosAbierto = false;

function toggleGestorFotosPiezas() {
    gestorFotosAbierto = !gestorFotosAbierto;
    const cont = document.getElementById('listaFotosPiezasAdmin');
    const btn = document.getElementById('btnToggleFotosPiezas');
    cont.classList.toggle('hidden', !gestorFotosAbierto);
    btn.innerText = gestorFotosAbierto ? '✕ Ocultar Gestor de Fotos' : '📂 Abrir Gestor de Fotos';
    if (gestorFotosAbierto) renderGestorFotosPiezas();
}

function renderGestorFotosPiezas() {
    const cont = document.getElementById('listaFotosPiezasAdmin');
    if (!cont) return;

    cont.innerHTML = catalogo.filter(p => p.id !== 99).map((p, idx) => {
        const imgUrl = piezasImagenes[String(p.id)] || '';
        const esBase64 = imgUrl.startsWith('data:');
        return `
            <div class="stagger-item bg-black/75 border border-zinc-800 rounded-2xl p-4 space-y-3 hover:border-cyan-500/45 transition" style="animation-delay:${Math.min(idx * 25, 350)}ms">
                <div class="flex items-center gap-3">
                    <div class="pieza-thumb-box">
                        ${imgUrl
                            ? `<img src="${imgUrl}" class="pieza-thumb-img" alt="${p.nombre}">`
                            : `<span class="text-2xl">${p.emoji || '🔧'}</span>`}
                    </div>
                    <div class="min-w-0 flex-1">
                        <span class="text-[10px] font-black text-cyan-400 uppercase tracking-wider">${p.categoria}</span>
                        <h4 class="text-xs font-black text-white truncate">${p.nombre}</h4>
                        <span class="text-[10px] ${imgUrl ? 'text-emerald-400' : 'text-zinc-500'} font-bold">
                            ${imgUrl ? '✓ Con foto asignada' : 'Sin foto (usa emoji)'}
                        </span>
                    </div>
                </div>

                <div class="flex gap-1.5">
                    <input type="text" id="inpFotoUrl_${p.id}" value="${esBase64 ? '' : imgUrl}" placeholder="Pegar enlace https://..." class="flex-1 input-dark px-2.5 py-1.5 rounded-lg text-[11px] font-mono">
                    <button onclick="guardarFotoPiezaUrl(${p.id})" class="bg-cyan-600 hover:bg-cyan-500 text-white font-black px-2.5 py-1.5 rounded-lg text-[11px] transition">URL</button>
                </div>

                <div class="flex items-center gap-2">
                    <label class="flex-1 text-center bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-cyan-300 font-black py-1.5 rounded-lg text-[11px] cursor-pointer transition">
                        📷 Subir desde PC
                        <input type="file" accept="image/*" class="hidden" onchange="subirFotoPiezaArchivo(event, ${p.id})">
                    </label>
                    ${imgUrl ? `<button onclick="eliminarFotoPieza(${p.id})" class="bg-rose-500/15 hover:bg-rose-500 text-rose-400 hover:text-white border border-rose-500/30 font-black px-2.5 py-1.5 rounded-lg text-[11px] transition">🗑️</button>` : ''}
                </div>
            </div>
        `;
    }).join('');
}

function subirFotoPiezaArchivo(event, piezaId) {
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return mostrarAviso('Imagen muy pesada', 'Usa una imagen menor a 10MB.', true);

    comprimirImagenFile(file, 360, 0.86, async (base64) => {
        const res = await fetch(`/api/piezas/${piezaId}/imagen`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ imagen_url: base64 })
        });
        if (res.ok) {
            piezasImagenes[String(piezaId)] = base64;
            renderGestorFotosPiezas();
            renderCatalogo();
            renderTienda();
        } else {
            mostrarAviso('Error', 'No se pudo guardar la foto de la pieza.', true);
        }
    });
}

async function guardarFotoPiezaUrl(piezaId) {
    const url = document.getElementById(`inpFotoUrl_${piezaId}`).value.trim();
    if (!url.startsWith('http')) return mostrarAviso('Enlace inválido', 'Pega una URL válida que empiece con https://', true);

    const res = await fetch(`/api/piezas/${piezaId}/imagen`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imagen_url: url })
    });
    if (res.ok) {
        piezasImagenes[String(piezaId)] = url;
        renderGestorFotosPiezas();
        renderCatalogo();
        renderTienda();
        mostrarAviso('Foto Guardada', 'La imagen ya aparece en la calculadora y la tienda.');
    }
}

async function eliminarFotoPieza(piezaId) {
    const res = await fetch(`/api/piezas/${piezaId}/imagen`, { method: 'DELETE' });
    if (res.ok) {
        delete piezasImagenes[String(piezaId)];
        renderGestorFotosPiezas();
        renderCatalogo();
        renderTienda();
    }
}

// ==========================================
// VINCULACIÓN Y SINCRONIZACIÓN CON BOT DISCORD
// ==========================================
async function vincularDiscordUsuario(usuarioId) {
    const inp = document.getElementById(`inputDiscordId-${usuarioId}`);
    const discord_id = inp ? inp.value.trim() : '';

    let res = await fetch(`/api/usuarios/${usuarioId}/vincular-discord`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ discord_id, forzar: false })
    });
    let data = await res.json();

    if (res.status === 409 && data.conflicto) {
        const confirmar = confirm(`${data.error}\n\n¿Quieres mover ese Discord ID a esta cuenta para conservar el progreso de esta cuenta?`);
        if (!confirmar) return;
        res = await fetch(`/api/usuarios/${usuarioId}/vincular-discord`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ discord_id, forzar: true })
        });
        data = await res.json();
    }

    if (res.ok) {
        mostrarAviso('Discord Actualizado', data.message);
        cargarGestionAdmin();
        cargarTop();
    } else {
        mostrarAviso('Error', data.error || 'No se pudo vincular Discord.', true);
    }
}

async function sincronizarUsuarioDiscordAdmin(usuarioId) {
    const res = await fetch(`/api/usuarios/${usuarioId}/sincronizar-discord`, { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
        mostrarAviso('Sincronizado con Discord', data.message);
        cargarGestionAdmin();
        cargarTop();
    } else {
        mostrarAviso('No se pudo sincronizar', data.error || 'Revisa el Discord ID y permisos del Bot.', true);
    }
}

async function sincronizarMiDiscord() {
    if (!usuarioActual) return;
    const res = await fetch(`/api/usuarios/${usuarioActual.id}/sincronizar-discord`, { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
        const me = await (await fetch('/api/auth/me', {
            credentials: 'same-origin',
            cache: 'no-store',
            headers: typeof getAuthHeaders === 'function' ? getAuthHeaders() : {}
        })).json();
        if (me.user) usuarioActual = me.user;
        actualizarVistaUsuario();
        cargarHistorial();
        mostrarAviso('Perfil Sincronizado', 'Se actualizó tu nombre y foto desde Discord conservando tu rango actual.');
    } else {
        mostrarAviso('Error de Sincronización', data.error, true);
    }
}

async function sincronizarTodosDiscord() {
    if (!confirm('¿Sincronizar nombres y fotos de TODOS los trabajadores vinculados desde Discord? (Los rangos de la página NO se modifican)')) return;
    const res = await fetch('/api/discord/sincronizar-todos', { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
        mostrarAviso('Sincronización Completa', data.message);
        if (pestanaActiva === 'admin') cargarGestionAdmin();
        if (pestanaActiva === 'ascensos') cargarSeccionAscensos();
        cargarTop();
    } else {
        mostrarAviso('Error', data.error, true);
    }
}

// ==========================================
// PANEL DE ASCENSOS REDISEÑADO (KPIs + FILTROS + ANIMACIONES)
// ==========================================
function togglePanelConfigDiscord() {
    document.getElementById('panelConfigDiscord').classList.toggle('hidden');
}

function cambiarFiltroAscensos(filtro) {
    filtroAscensosActivo = filtro;
    ['todos', 'pendientes', 'activos', 'ausencias'].forEach(f => {
        const btn = document.getElementById(`filtroAsc_${f}`);
        if (btn) btn.classList.toggle('active', f === filtro);
    });
    filtrarTablaAscensos();
}

function filtrarTablaAscensos() {
    const query = (document.getElementById('inpBuscarAscensos')?.value || '').trim().toLowerCase();

    const filtrados = plantillaAscensosCache.filter(u => {
        const claveActual = obtenerClaveRango(u.rol, u.comision_porcentaje);
        const clavePostular = (u.rango_postular && RANGOS_JERARQUIA[u.rango_postular]) ? u.rango_postular : claveActual;
        const estado = u.estado_laboral === 'Ausencia' ? 'Ausencia' : 'Activo';

        if (filtroAscensosActivo === 'pendientes' && clavePostular === claveActual) return false;
        if (filtroAscensosActivo === 'activos' && estado !== 'Activo') return false;
        if (filtroAscensosActivo === 'ausencias' && estado !== 'Ausencia') return false;

        if (query) {
            const matchNombre = (u.nombre || '').toLowerCase().includes(query);
            const matchUser = (u.usuario || '').toLowerCase().includes(query);
            const matchDiscord = (u.discord_id || '').toLowerCase().includes(query);
            if (!matchNombre && !matchUser && !matchDiscord) return false;
        }
        return true;
    });

    renderizarTablaModeloAscensos(filtrados);
}

function actualizarKPIsAscensos(lista) {
    let promos = 0, ajustesBajas = 0, activos = 0, ausencias = 0;

    lista.forEach(u => {
        const claveActual = obtenerClaveRango(u.rol, u.comision_porcentaje);
        const clavePostular = (u.rango_postular && RANGOS_JERARQUIA[u.rango_postular]) ? u.rango_postular : claveActual;
        const pesoAct = RANGOS_JERARQUIA[claveActual]?.orden ?? 1;
        const pesoPost = RANGOS_JERARQUIA[clavePostular]?.orden ?? 1;

        if (clavePostular !== claveActual) {
            if (clavePostular === 'ciudadano' || pesoPost < pesoAct) ajustesBajas++;
            else if (pesoPost > pesoAct) promos++;
        }
        if (u.estado_laboral === 'Ausencia') ausencias++;
        else activos++;
    });

    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.innerText = val; };
    setTxt('kpiAscTotal', lista.length);
    setTxt('kpiAscPromos', promos);
    setTxt('kpiAscAjustesBajas', ajustesBajas);
    setTxt('kpiAscActivos', activos);
    setTxt('kpiAscAusencias', `${ausencias} ${ausencias === 1 ? 'ausencia' : 'ausencias'}`);
}

async function cargarSeccionAscensos() {
    try {
        const resCfg = await fetch('/api/discord/config');
        if (resCfg.ok) {
            const { config: c = {} } = await resCfg.json();
            ['guild_id', 'webhook_url', 'rol_jefe', 'rol_subjefe', 'rol_encargado', 'rol_maestro', 'rol_experto', 'rol_senior', 'rol_mecanico', 'rol_pruebas', 'rol_ciudadano'].forEach(k => {
                const el = document.getElementById(`cfg_${k}`);
                if (el) el.value = c[k] || '';
            });
        }

        const resPlantilla = await fetch('/api/ascensos/plantilla');
        let lista = resPlantilla.ok ? await resPlantilla.json() : [];
        if (!Array.isArray(lista)) lista = [];

        plantillaAscensosCache = [...lista].sort((a, b) => {
            const pesoA = RANGOS_JERARQUIA[obtenerClaveRango(a.rol, a.comision_porcentaje)]?.orden ?? 1;
            const pesoB = RANGOS_JERARQUIA[obtenerClaveRango(b.rol, b.comision_porcentaje)]?.orden ?? 1;
            return pesoB !== pesoA ? pesoB - pesoA : a.id - b.id;
        });

        actualizarKPIsAscensos(plantillaAscensosCache);
        filtrarTablaAscensos();
    } catch {}
}

function generarOpcionesSelectRango(claveSeleccionada, incluirCiudadano = false) {
    const claves = ['jefe', 'subjefe', 'encargado', 'maestro', 'experto', 'senior', 'mecanico', 'pruebas'];
    if (incluirCiudadano) claves.push('ciudadano');
    return claves.map(k => `<option value="${k}" ${k === claveSeleccionada ? 'selected' : ''}>${RANGOS_JERARQUIA[k].label}</option>`).join('');
}

function renderizarTablaModeloAscensos(usuariosOrdenados) {
    const tbody = document.getElementById('tbodyModeloAscensos');
    if (!tbody) return;
    if (!usuariosOrdenados.length) {
        tbody.innerHTML = `<tr><td colspan="6" class="p-8 text-center text-xs text-zinc-500 italic">No hay trabajadores que coincidan con este filtro.</td></tr>`;
        return;
    }

    tbody.innerHTML = usuariosOrdenados.map((u, idx) => {
        const claveActual = obtenerClaveRango(u.rol, u.comision_porcentaje);
        const clavePostular = (u.rango_postular && RANGOS_JERARQUIA[u.rango_postular]) ? u.rango_postular : claveActual;
        const pesoAct = RANGOS_JERARQUIA[claveActual]?.orden ?? 1;
        const pesoPost = RANGOS_JERARQUIA[clavePostular]?.orden ?? 1;
        const estado = u.estado_laboral === 'Ausencia' ? 'Ausencia' : 'Activo';
        const estaOnline = usuariosOnlineSet.has(Number(u.id));

        let rowClass = '';
        let badgeMov = '<span class="text-[10px] text-zinc-500 font-bold">✓ Sin cambio</span>';
        let postSelectColor = RANGOS_JERARQUIA[clavePostular]?.colorTexto || 'text-cyan-300';

        if (clavePostular === 'ciudadano') {
            rowClass = 'row-baja';
            postSelectColor = 'text-rose-400';
            badgeMov = '<span class="inline-flex items-center gap-1 text-[10px] font-black uppercase bg-rose-500/20 text-rose-300 border border-rose-500/40 px-2 py-0.5 rounded-full">🚪 Baja Taller</span>';
        } else if (pesoPost > pesoAct) {
            rowClass = 'row-ascenso';
            postSelectColor = 'text-emerald-300';
            badgeMov = '<span class="inline-flex items-center gap-1 text-[10px] font-black uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 rounded-full"><span class="arrow-anim">🚀</span> Ascenso</span>';
        } else if (pesoPost < pesoAct) {
            rowClass = 'row-ajuste';
            postSelectColor = 'text-amber-300';
            badgeMov = '<span class="inline-flex items-center gap-1 text-[10px] font-black uppercase bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full">📉 Ajuste</span>';
        }

        const numColor = idx === 0 ? 'text-amber-300 bg-amber-500/15 border-amber-500/40'
            : idx === 1 ? 'text-zinc-200 bg-zinc-500/15 border-zinc-400/30'
            : idx === 2 ? 'text-orange-300 bg-orange-500/15 border-orange-500/30'
            : 'text-zinc-400 bg-black/50 border-zinc-800';

        return `
            <tr class="tabla-ascensos-row stagger-item ${rowClass}" style="animation-delay:${Math.min(idx * 28, 420)}ms">
                <td class="py-4 px-5 text-center">
                    <span class="inline-flex items-center justify-center w-7 h-7 rounded-lg border text-xs font-mono font-black ${numColor}">
                        ${idx + 1}
                    </span>
                </td>
                <td class="py-4 px-5">
                    <div class="flex items-center gap-3">
                        <div class="relative shrink-0">
                            <img src="${u.avatar || '/logo.png'}" onerror="this.src='/logo.png'" class="w-10 h-10 rounded-full object-cover avatar-clean border border-white/10" />
                            <span class="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#080a10] ${estaOnline ? 'bg-emerald-400 shadow-[0_0_8px_#10b981]' : 'bg-zinc-600'}" title="${estaOnline ? 'En línea' : 'Desconectado'}"></span>
                        </div>
                        <div class="min-w-0">
                            <div class="font-black text-white text-sm tracking-wide truncate">${u.nombre}</div>
                            <div class="text-[11px] text-zinc-500 font-medium">@${u.usuario}</div>
                        </div>
                    </div>
                </td>
                <td class="py-4 px-5">
                    <input type="text" id="asc_discord_${u.id}" value="${u.discord_id || ''}" placeholder="Pegar Discord ID..." onchange="guardarFilaAscenso(${u.id})"
                        class="input-dark rounded-xl px-3 py-1.5 text-xs font-mono text-indigo-300 w-44" />
                </td>
                <td class="py-4 px-5">
                    <select id="asc_actual_${u.id}" onchange="guardarFilaAscenso(${u.id}, true)" class="select-rango-minimal ${RANGOS_JERARQUIA[claveActual]?.colorTexto || 'text-cyan-300'}">
                        ${generarOpcionesSelectRango(claveActual, false)}
                    </select>
                </td>
                <td class="py-4 px-5">
                    <div class="flex flex-col items-start gap-1.5">
                        <div class="flex items-center gap-2">
                            <span class="text-cyan-400/70 text-xs font-black ${clavePostular !== claveActual ? 'arrow-anim' : ''}">➜</span>
                            <select id="asc_postular_${u.id}" onchange="guardarFilaAscenso(${u.id})" class="select-rango-minimal ${postSelectColor}">
                                ${generarOpcionesSelectRango(clavePostular, true)}
                            </select>
                        </div>
                        <div class="pl-5">${badgeMov}</div>
                    </div>
                </td>
                <td class="py-4 px-5 text-center">
                    <select id="asc_estado_${u.id}" onchange="guardarFilaAscenso(${u.id})" class="px-3.5 py-1.5 rounded-full text-xs font-black cursor-pointer outline-none transition ${estado === 'Activo' ? 'pill-estado-activo' : 'pill-estado-ausencia'}">
                        <option value="Activo" class="bg-[#0b0c12] text-emerald-400" ${estado === 'Activo' ? 'selected' : ''}>🟢 Activo</option>
                        <option value="Ausencia" class="bg-[#0b0c12] text-yellow-400" ${estado === 'Ausencia' ? 'selected' : ''}>🟡 Ausencia</option>
                    </select>
                </td>
            </tr>
        `;
    }).join('');
}

async function guardarFilaAscenso(usuario_id, cambioRangoActual = false) {
    const discord_id = document.getElementById(`asc_discord_${usuario_id}`).value.trim();
    const rango_actual_clave = document.getElementById(`asc_actual_${usuario_id}`).value;
    const rango_postular_clave = cambioRangoActual ? rango_actual_clave : document.getElementById(`asc_postular_${usuario_id}`).value;
    const estado_laboral = document.getElementById(`asc_estado_${usuario_id}`).value;

    await fetch('/api/ascensos/actualizar-fila', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario_id, discord_id, rango_actual_clave, rango_postular_clave, estado_laboral })
    });
    cargarSeccionAscensos();
}

async function guardarConfiguracionDiscord() {
    const payload = {};
    ['guild_id', 'webhook_url', 'rol_jefe', 'rol_subjefe', 'rol_encargado', 'rol_maestro', 'rol_experto', 'rol_senior', 'rol_mecanico', 'rol_pruebas', 'rol_ciudadano'].forEach(k => {
        const el = document.getElementById(`cfg_${k}`);
        if (el) payload[k] = el.value.trim();
    });
    const res = await fetch('/api/discord/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    if (res.ok) mostrarAviso('Configuración Guardada', 'El Servidor, Webhook e IDs de Roles de Discord se guardaron correctamente.');
    else mostrarAviso('Error', 'No se pudo guardar la configuración.', true);
}

async function aplicarAscensosManualmenteAhora() {
    if (!confirm('¿Aplicar cambios de rango, bajas (Ciudadano) y publicar el anuncio en Discord ahora mismo?')) return;
    const res = await fetch('/api/ascensos/aplicar-ahora', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario_nombre: usuarioActual.nombre })
    });
    const data = await res.json();
    if (res.ok) {
        if (typeof confetti === 'function') confetti({ particleCount: 90, spread: 70, origin: { y: 0.55 } });
        const msgW = data.webhook?.enviado ? '✅ Anuncio publicado en Discord.' : `⚠️ Nota Discord: ${data.webhook?.razon || 'Verifica el Webhook'}`;
        mostrarAviso('Cambios Procesados', `${data.message}\n\n${msgW}`);
        cargarSeccionAscensos();
        cargarTop();
    } else mostrarAviso('Error', data.error, true);
}

// ==========================================
// ALMACÉN Y CAPITAL
// ==========================================
async function cargarAlmacen() {
    try {
        const res = await fetch('/api/almacen/estado');
        const data = await res.json();
        if (!res.ok) return;

        const cap = data.estado.capital || 0, v8 = data.estado.stock_v8 || 0, v12 = data.estado.stock_v12 || 0;
        document.getElementById('almCapital').innerText = `$${cap.toLocaleString()}`;
        document.getElementById('almStockV8').innerHTML = `${v8} <span class="text-xs text-zinc-500 font-normal">unidades</span>`;
        document.getElementById('almStockV12').innerHTML = `${v12} <span class="text-xs text-zinc-500 font-normal">unidades</span>`;
        document.getElementById('inpManualCapital').value = cap;
        document.getElementById('inpManualV8').value = v8;
        document.getElementById('inpManualV12').value = v12;

        const container = document.getElementById('listaMovimientosAlmacen');
        if (!data.movimientos?.length) {
            container.innerHTML = `<p class="text-xs text-zinc-500 italic">No hay movimientos registrados.</p>`;
            return;
        }
        container.innerHTML = data.movimientos.map((m, idx) => {
            const esIngreso = m.tipo === 'ingreso_capital';
            return `
                <div class="stagger-item flex justify-between items-center bg-black/70 p-3.5 rounded-xl border border-zinc-800 text-xs" style="animation-delay:${Math.min(idx * 25, 300)}ms">
                    <div>
                        <div class="font-bold text-white">${m.descripcion}</div>
                        <div class="text-[10px] text-zinc-500 mt-0.5">Por: <strong>${m.usuario_nombre}</strong> · ${formatearFechaConZona(m.fecha)}</div>
                    </div>
                    <div class="text-right">
                        ${m.monto !== 0 ? `<div class="font-black text-sm ${esIngreso ? 'text-emerald-400' : 'text-rose-400'}">${esIngreso ? '+' : '-'}$${Math.abs(m.monto).toLocaleString()}</div>` : '<div class="text-zinc-500 font-bold">Ajuste / Despacho</div>'}
                    </div>
                </div>
            `;
        }).join('');
    } catch {}
}

async function ejecutarIngresoCapital() {
    const monto = document.getElementById('inpIngresoCapital').value;
    const descripcion = document.getElementById('inpConceptoCapital').value.trim();
    if (!monto || parseFloat(monto) <= 0) return mostrarAviso('Monto Inválido', 'Ingresa una cantidad mayor a $0.');
    const res = await fetch('/api/almacen/ingresar-capital', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ monto, descripcion, usuario_nombre: usuarioActual.nombre })
    });
    const data = await res.json();
    if (res.ok) {
        mostrarAviso('Capital Agregado', `Se ingresaron $${parseFloat(monto).toLocaleString()} al capital.`);
        document.getElementById('inpIngresoCapital').value = '';
        document.getElementById('inpConceptoCapital').value = '';
        cargarAlmacen();
    } else mostrarAviso('Error', data.error, true);
}

async function ejecutarCompraMotor() {
    const tipo_motor = document.getElementById('selTipoMotorCompra').value;
    const cantidad = document.getElementById('inpCantMotorCompra').value;
    if (!cantidad || parseInt(cantidad) <= 0) return mostrarAviso('Cantidad Inválida', 'Ingresa al menos 1 unidad.');
    const res = await fetch('/api/almacen/comprar-motor', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo_motor, cantidad, usuario_nombre: usuarioActual.nombre })
    });
    const data = await res.json();
    if (res.ok) { mostrarAviso('Compra Exitosa', data.message); cargarAlmacen(); }
    else mostrarAviso('Error en Compra', data.error, true);
}

async function ejecutarAjusteManualAlmacen() {
    const capital = document.getElementById('inpManualCapital').value;
    const stock_v8 = document.getElementById('inpManualV8').value;
    const stock_v12 = document.getElementById('inpManualV12').value;
    if (capital === '' || stock_v8 === '' || stock_v12 === '') return mostrarAviso('Campos Vacíos', 'Llena los 3 campos.');
    const res = await fetch('/api/almacen/ajuste-manual', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ capital, stock_v8, stock_v12, usuario_nombre: usuarioActual.nombre })
    });
    const data = await res.json();
    if (res.ok) { mostrarAviso('Almacén Actualizado', data.message); cargarAlmacen(); }
    else mostrarAviso('Error de Ajuste', data.error, true);
}

// ==========================================
// HISTORIAL PERSONAL & PERFIL
// ==========================================
async function cargarHistorial() {
    if (!usuarioActual) return;
    try {
        const facturas = await (await fetch(`/api/mis-facturas/${usuarioActual.id}`)).json();
        if (!Array.isArray(facturas)) return;

        let totalVendido = 0, totalComision = 0;
        const container = document.getElementById('misFacturasLista');

        container.innerHTML = facturas.length === 0
            ? `<p class="text-xs text-zinc-500 italic">Aún no has realizado ventas en esta semana.</p>`
            : facturas.map((f, idx) => {
                totalVendido += f.total_cliente;
                if (f.estado_pago === 'pendiente') totalComision += f.comision_empleado;
                let itemsHTML = '';
                if (f.items_json) {
                    try {
                        const parsed = JSON.parse(f.items_json);
                        itemsHTML = `<div class="mt-3 pt-3 border-t border-zinc-800 space-y-1.5">
                            <p class="text-[10px] font-black text-cyan-400 uppercase tracking-wider mb-1">PRODUCTO / CANT. / PRECIO</p>
                            ${parsed.map(it => {
                                const sub = (it.precioCobrado || it.venta) * it.cantidad;
                                const desc = it.descuentoMontoLinea > 0 ? `<span class="text-rose-400 text-[11px] font-bold"> (-$${it.descuentoMontoLinea.toLocaleString()})</span>` : '';
                                return `<div class="flex justify-between text-xs"><span class="font-bold text-zinc-300">${it.nombre}</span><span class="text-zinc-400">${it.cantidad} × $${(it.precioCobrado || it.venta).toLocaleString()} = <strong class="text-white">$${(it.totalFinalLinea || sub).toLocaleString()}</strong>${desc}</span></div>`;
                            }).join('')}
                        </div>`;
                    } catch {}
                }
                return `
                    <div class="stagger-item bg-black/70 p-4 rounded-xl border border-zinc-800 space-y-3" style="animation-delay:${Math.min(idx * 25, 300)}ms">
                        <div class="flex justify-between items-center">
                            <div><span class="font-bold text-white text-sm">Trabajador: ${usuarioActual.nombre}</span><span class="text-xs text-zinc-400 ml-2 font-mono">(${formatearFechaConZona(f.fecha)})</span></div>
                            <div class="text-right"><div class="text-xl font-black text-white">$${f.total_cliente.toLocaleString()}</div><div class="text-xs text-zinc-400">Total Vendido</div></div>
                        </div>
                        <div class="grid grid-cols-2 gap-3 bg-zinc-950 p-3 rounded-xl border border-zinc-800 text-xs">
                            <div><span class="text-zinc-400">Ganancia Taller:</span><div class="text-sm font-bold text-emerald-400">$${f.ganancia_neta.toLocaleString()}</div></div>
                            <div><span class="text-zinc-400">Mi Comisión:</span><div class="text-sm font-bold text-cyan-300">+$${f.comision_empleado.toLocaleString()}</div></div>
                        </div>
                        <div class="text-xs text-zinc-400">Cliente: <strong class="text-zinc-200">${f.cliente}</strong></div>
                        ${itemsHTML}
                    </div>
                `;
            }).join('');

        const stats = calcularNivelYProgreso(totalVendido, usuarioActual.id);
        const racha = calcularRachaDiaria(usuarioActual.id);

        document.getElementById('profileAvatarContainer').innerHTML = renderLolAvatar(obtenerAvatarTrabajador(usuarioActual.id), stats.nivel, 88);
        document.getElementById('lblPerfilNombre').innerText = usuarioActual.nombre;
        document.getElementById('lblPerfilUser').innerText = `@${usuarioActual.usuario}`;
        document.getElementById('lblPerfilIngreso').innerText = formatearFechaIngreso(usuarioActual.created_at);
        document.getElementById('lblPerfilBadgeRango').innerHTML = obtenerBadgeRango(usuarioActual.rol, usuarioActual.comision_porcentaje);
        document.getElementById('lblPerfilTituloNivel').innerText = stats.titulo;
        document.getElementById('lblPerfilNivel').innerText = `Nivel ${stats.nivel}`;
        document.getElementById('lblPerfilXP').innerText = `${stats.xpActualNivel.toLocaleString()} / ${stats.xpPorNivel.toLocaleString()} XP`;
        document.getElementById('barraProgresoXPPerfil').style.width = `${stats.porcentaje}%`;
        document.getElementById('lblPerfilRacha').innerText = `${racha} ${racha === 1 ? 'día activo' : 'días activos'}`;

        const estadoDisc = document.getElementById('lblPerfilDiscordEstado');
        const btnDisc = document.getElementById('contenedorBtnDiscordPerfil');
        if (usuarioActual.discord_id) {
            estadoDisc.innerHTML = `<span class="text-indigo-400 font-bold">· 🔗 Discord conectado (${usuarioActual.discord_id})</span>`;
            btnDisc.innerHTML = `<button onclick="sincronizarMiDiscord()" class="btn-discord px-3 py-1.5 rounded-lg text-[11px] uppercase">🔄 Actualizar Nombre y Foto desde Discord</button>`;
        } else {
            estadoDisc.innerHTML = `<span class="text-zinc-500">· Discord sin vincular</span>`;
            btnDisc.innerHTML = `<a href="/auth/discord?link=1" class="btn-discord px-3 py-1.5 rounded-lg text-[11px] uppercase inline-block">🔗 Vincular mi Discord</a>`;
        }

        const medallas = generarMedallas(facturas, totalVendido, usuarioActual.id);
        document.getElementById('perfilRibbonBar').innerHTML = generarRibbonBarHTML(medallas);
        document.getElementById('contenedorMedallasPerfil').innerHTML = medallas.map((m, idx) => `
            <div class="stagger-item p-4 rounded-xl border-2 ${m.activa ? `bg-zinc-900/95 ${m.colorBorde} shadow-xl` : 'bg-zinc-950/40 border-zinc-800/60 opacity-30'} flex items-center gap-3.5 transition hover:scale-[1.02]" style="animation-delay:${idx * 35}ms">
                <span class="text-3xl">${m.icon}</span>
                <div>
                    <div class="text-xs font-black ${m.activa ? 'text-white' : 'text-zinc-500'} uppercase">${m.titulo}</div>
                    <div class="text-[11px] text-zinc-400 mt-0.5">${m.desc}</div>
                </div>
            </div>
        `).join('');

        document.getElementById('mTotalVendido').innerText = `$${totalVendido.toLocaleString()}`;
        document.getElementById('mComisionesPendientes').innerText = `$${totalComision.toLocaleString()}`;
        document.getElementById('mTotalFacturas').innerText = facturas.length;
    } catch {}
}

// ==========================================
// TOP TRABAJADORES
// ==========================================
async function cargarTop() {
    try {
        const lista = await (await fetch('/api/top-trabajadores')).json();
        if (!Array.isArray(lista)) return;
        const insignias = ['🥇 PUESTO #1', '🥈 PUESTO #2', '🥉 PUESTO #3'];

        document.getElementById('topContenedor').innerHTML = lista.map((item, idx) => {
            const estaOnline = usuariosOnlineSet.has(Number(item.id));
            const stats = calcularNivelYProgreso(item.total_vendido, item.id);
            const puntos = (usuarioActual && Number(usuarioActual.id) === Number(item.id)) ? (Number(usuarioActual.puntos) || Number(item.puntos) || 0) : (Number(item.puntos) || 0);
            const medallas = generarMedallas([], item.total_vendido, item.id);

            return `
                <div class="stagger-item flex flex-wrap justify-between items-center bg-black/70 p-4 rounded-2xl border border-zinc-800 gap-4 hover:border-cyan-500/35 hover:translate-y-[-2px] transition" style="animation-delay:${Math.min(idx * 40, 400)}ms">
                    <div class="flex items-center gap-3.5">
                        <span class="text-xs font-black bg-zinc-900 px-3 py-2 rounded-xl text-yellow-400 border border-yellow-500/30">${insignias[idx] || `PUESTO #${idx + 1}`}</span>
                        <div class="shrink-0">${renderLolAvatar(item.avatar || obtenerAvatarTrabajador(item.id), stats.nivel, 58)}</div>
                        <div>
                            <div class="flex items-center gap-2 flex-wrap">
                                <span class="w-2.5 h-2.5 rounded-full ${estaOnline ? 'bg-emerald-500 shadow-[0_0_6px_#10b981]' : 'bg-zinc-600'}"></span>
                                <h3 class="font-bold text-base ${obtenerClaseColorNombre(item.rol, item.comision_porcentaje)}">${item.nombre}</h3>
                                <span class="text-xs text-zinc-500">(@${item.usuario})</span>
                                <span class="text-[10px] bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 px-2 py-0.5 rounded font-black">NIVEL ${stats.nivel}</span>
                                ${obtenerBadgeRango(item.rol, item.comision_porcentaje)}
                                <span class="text-[11px] font-black bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-500/50 px-2.5 py-0.5 rounded-lg">🪙 ${puntos} Pts</span>
                            </div>
                            <p class="text-xs text-zinc-400 mt-0.5">XP Total: <strong class="text-cyan-400">${stats.xpTotal.toLocaleString()}</strong> · Órdenes: <strong class="text-white">${item.total_facturas}</strong></p>
                            ${generarMedallasTopHTML(medallas)}
                        </div>
                    </div>
                    <div class="text-right">
                        <div class="text-xs text-cyan-300 font-black">Comisiones: $${item.comision_ganada.toLocaleString()}</div>
                        <div class="text-xl font-black text-emerald-400">Ganancia Taller: $${item.ganancia_generada.toLocaleString()}</div>
                    </div>
                </div>
            `;
        }).join('');
    } catch {}
}

// ==========================================
// PANEL ADMIN (USUARIOS + DISCORD + PEDIDOS + HISTORIAL)
// ==========================================
async function ejecutarReinicioSemanal() {
    if (prompt("⚠️ Escribe 'REINICIAR' para confirmar el corte semanal y aplicar los ascensos:") !== 'REINICIAR') {
        return mostrarAviso('Acción Cancelada', 'No se realizaron cambios.');
    }
    const res = await fetch('/api/admin/reiniciar-semana', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario_nombre: usuarioActual.nombre })
    });
    const data = await res.json();
    if (res.ok) {
        mostrarAviso('¡Semana Reiniciada!', 'Facturas liquidadas, puntos intactos y ascensos aplicados.');
        cargarGestionAdmin();
        cargarTop();
    } else mostrarAviso('Error', data.error, true);
}

async function cargarGestionAdmin() {
    try {
        usuariosAdminGlobal = await (await fetch('/api/usuarios')).json();
        if (!Array.isArray(usuariosAdminGlobal)) usuariosAdminGlobal = [];

        const selectFiltro = document.getElementById('selectFiltroTrabajador');
        const valorPrevio = selectFiltro.value;

        const secciones = [
            { key: 'jefe', titulo: '👑 JEFES (0%)', borde: 'border-amber-500/50', texto: 'text-amber-300', bg: 'bg-amber-950/20' },
            { key: 'subjefe', titulo: '🛡️ SUBJEFES (0%)', borde: 'border-rose-500/40', texto: 'text-rose-400', bg: 'bg-rose-950/10' },
            { key: 'encargado', titulo: '👔 ENCARGADOS (45%)', borde: 'border-yellow-500/40', texto: 'text-yellow-400', bg: 'bg-yellow-950/10' },
            { key: 'maestro', titulo: '🛠️ MECÁNICOS MAESTROS (43%)', borde: 'border-orange-500/40', texto: 'text-orange-300', bg: 'bg-orange-950/10' },
            { key: 'experto', titulo: '⭐ MECÁNICOS EXPERTOS (40%)', borde: 'border-purple-500/40', texto: 'text-purple-400', bg: 'bg-purple-950/10' },
            { key: 'senior', titulo: '🔩 MECÁNICOS SENIOR (37%)', borde: 'border-sky-500/40', texto: 'text-sky-300', bg: 'bg-sky-950/10' },
            { key: 'mecanico', titulo: '🔧 MECÁNICOS (35%)', borde: 'border-zinc-700', texto: 'text-zinc-300', bg: 'bg-zinc-900/40' },
            { key: 'pruebas', titulo: '🔰 EN PRUEBAS (30%)', borde: 'border-emerald-500/40', texto: 'text-emerald-400', bg: 'bg-emerald-950/10' }
        ];

        document.getElementById('contenedorSeccionesRangos').innerHTML = secciones.map(sec => {
            const miembros = usuariosAdminGlobal.filter(u => obtenerClaveRango(u.rol, u.comision_porcentaje) === sec.key);
            const filas = miembros.map(u => {
                const estaOnline = usuariosOnlineSet.has(Number(u.id));
                const preset = obtenerClaveRango(u.rol, u.comision_porcentaje);
                const customLvl = localStorage.getItem(`ae_custom_lvl_${u.id}`) || '';
                const badges = JSON.parse(localStorage.getItem(`ae_custom_badges_${u.id}`)) || {};
                const nombreEsc = (u.nombre || '').replace(/'/g, "\\'");

                return `
                    <tr class="hover:bg-cyan-500/5 transition">
                        <td class="p-3">
                            <div class="flex items-center gap-2">
                                <span class="w-2 h-2 rounded-full shrink-0 ${estaOnline ? 'bg-emerald-500 animate-pulse' : 'bg-zinc-600'}"></span>
                                <img src="${u.avatar || obtenerAvatarTrabajador(u.id)}" onerror="this.src='/logo.png'" class="w-8 h-8 rounded-full object-cover shrink-0" />
                                <div>
                                    <div class="${obtenerClaseColorNombre(u.rol, u.comision_porcentaje)} text-xs">${u.nombre}</div>
                                    <div class="text-[10px] text-zinc-500">@${u.usuario}</div>
                                </div>
                            </div>
                        </td>
                        <td class="p-3">
                            <div class="flex items-center gap-1">
                                <input type="text" id="inputDiscordId-${u.id}" value="${u.discord_id || ''}" placeholder="Pegar Discord ID" class="w-36 input-dark px-2 py-1 rounded-lg text-[11px] font-mono text-indigo-300" />
                                <button onclick="vincularDiscordUsuario(${u.id})" title="Vincular Discord ID a esta cuenta" class="bg-indigo-600 hover:bg-indigo-500 text-white font-black px-2 py-1 rounded-lg text-[11px] transition">🔗</button>
                                ${u.discord_id ? `<button onclick="sincronizarUsuarioDiscordAdmin(${u.id})" title="Sincronizar nombre y foto desde Discord" class="bg-zinc-800 hover:bg-zinc-700 text-indigo-300 border border-indigo-500/40 font-black px-2 py-1 rounded-lg text-[11px] transition">🔄</button>` : ''}
                            </div>
                        </td>
                        <td class="p-3">
                            <div class="flex flex-col gap-1">
                                <select id="rangoPreset-${u.id}" class="input-dark px-2 py-1 rounded-lg text-xs font-bold">
                                    <option value="jefe" ${preset === 'jefe' ? 'selected' : ''}>👑 Jefe (0%)</option>
                                    <option value="subjefe" ${preset === 'subjefe' ? 'selected' : ''}>🛡️ Subjefe (0%)</option>
                                    <option value="encargado" ${preset === 'encargado' ? 'selected' : ''}>👔 Encargado (45%)</option>
                                    <option value="maestro" ${preset === 'maestro' ? 'selected' : ''}>🛠️ M. Maestro (43%)</option>
                                    <option value="experto" ${preset === 'experto' ? 'selected' : ''}>⭐ M. Experto (40%)</option>
                                    <option value="senior" ${preset === 'senior' ? 'selected' : ''}>🔩 M. Senior (37%)</option>
                                    <option value="mecanico" ${preset === 'mecanico' ? 'selected' : ''}>🔧 Mecánico (35%)</option>
                                    <option value="pruebas" ${preset === 'pruebas' ? 'selected' : ''}>🔰 En Pruebas (30%)</option>
                                </select>
                                <select id="permisoAdmin-${u.id}" class="input-dark px-2 py-1 rounded-lg text-[11px] font-bold">
                                    <option value="empleado" ${u.rol === 'empleado' ? 'selected' : ''}>Empleado</option>
                                    <option value="admin" ${u.rol === 'admin' ? 'selected' : ''}>👑 Acceso Admin</option>
                                    <option value="jefe" ${u.rol === 'jefe' ? 'selected' : ''}>👑 Acceso Jefe</option>
                                </select>
                            </div>
                        </td>
                        <td class="p-3">
                            <div class="flex flex-col gap-1.5">
                                <div class="flex items-center gap-1"><input type="number" id="inputCustomLvl-${u.id}" value="${customLvl}" placeholder="Auto" min="1" max="100" class="w-14 input-dark px-1.5 py-1 rounded text-xs text-center text-cyan-300" /><span class="text-[10px] text-zinc-500">Lvl</span></div>
                                <div class="flex items-center gap-1"><input type="number" id="inputPuntos-${u.id}" value="${u.puntos || 0}" class="w-14 input-dark px-1.5 py-1 rounded text-xs text-center text-fuchsia-400" /><span class="text-[10px] text-zinc-500">Pts</span></div>
                            </div>
                        </td>
                        <td class="p-3">
                            <div class="grid grid-cols-4 gap-1 text-[11px]">
                                ${[['m1','👑'],['m2','💨'],['m3','🏎️'],['m4','⚙️'],['m5','🧼'],['m6','⚡'],['m7','💎'],['m8','💰']].map(([k, ic]) =>
                                    `<label class="cursor-pointer"><input type="checkbox" id="badge_${k}_${u.id}" ${badges[k] ? 'checked' : ''} class="w-3 h-3"> ${ic}</label>`
                                ).join('')}
                            </div>
                        </td>
                        <td class="p-3 text-right space-x-1 whitespace-nowrap">
                            <button onclick="guardarCambiosUsuario(${u.id})" class="btn-ae-action text-xs px-3 py-1.5 rounded-xl">Guardar</button>
                            ${u.id !== usuarioActual.id ? `<button onclick="eliminarCuentaUsuario(${u.id}, '${nombreEsc}')" class="bg-rose-500/15 hover:bg-rose-500 text-rose-400 hover:text-white font-bold text-xs px-2.5 py-1.5 rounded-xl border border-rose-500/30 transition">🗑️</button>` : ''}
                        </td>
                    </tr>
                `;
            }).join('');

            return `
                <div class="card-dark rounded-xl overflow-hidden border ${sec.borde}">
                    <div class="p-3.5 ${sec.bg} border-b border-zinc-800/80 flex justify-between items-center">
                        <h3 class="text-xs font-black uppercase ${sec.texto}">${sec.titulo}</h3>
                        <span class="text-xs text-zinc-400 font-bold bg-black/60 px-2.5 py-0.5 rounded-lg border border-zinc-800">${miembros.length} miembros</span>
                    </div>
                    <div class="overflow-x-auto">
                        <table class="w-full text-left border-collapse text-sm">
                            <thead>
                                <tr class="border-b border-zinc-800 text-zinc-500 uppercase text-[11px]">
                                    <th class="p-3">Trabajador</th><th class="p-3">Vincular Discord ID</th><th class="p-3">Rango / Permiso</th><th class="p-3">Nivel / Pts</th><th class="p-3">Medallas</th><th class="p-3 text-right">Acciones</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-zinc-800/60">
                                ${filas || '<tr><td colspan="6" class="p-3 text-xs text-zinc-500 italic text-center">Sin miembros en este rango.</td></tr>'}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
        }).join('');

        selectFiltro.innerHTML = '<option value="todos">Todos los trabajadores</option>' +
            usuariosAdminGlobal.map(u => `<option value="${u.id}">${u.nombre} (@${u.usuario})</option>`).join('');
        if (valorPrevio) selectFiltro.value = valorPrevio;

        facturasAdminGlobal = await (await fetch('/api/admin/todas-facturas')).json();
        if (!Array.isArray(facturasAdminGlobal)) facturasAdminGlobal = [];
        filtrarHistorialAdmin();
        cargarPedidosAdmin();
        if (gestorFotosAbierto) renderGestorFotosPiezas();
    } catch {}
}

async function guardarCambiosUsuario(usuario_id) {
    const preset = document.getElementById(`rangoPreset-${usuario_id}`).value;
    let rol = document.getElementById(`permisoAdmin-${usuario_id}`).value;
    const comisionMap = { jefe: 0, subjefe: 0, encargado: 45, maestro: 43, experto: 40, senior: 37, mecanico: 35, pruebas: 30 };
    const comision_porcentaje = comisionMap[preset] ?? 30;
    if (preset === 'jefe' && rol === 'empleado') rol = 'jefe';

    const customLvl = document.getElementById(`inputCustomLvl-${usuario_id}`).value.trim();
    if (customLvl) localStorage.setItem(`ae_custom_lvl_${usuario_id}`, customLvl);
    else localStorage.removeItem(`ae_custom_lvl_${usuario_id}`);

    const badgesObj = {};
    ['m1','m2','m3','m4','m5','m6','m7','m8'].forEach(k => {
        badgesObj[k] = document.getElementById(`badge_${k}_${usuario_id}`).checked;
    });
    localStorage.setItem(`ae_custom_badges_${usuario_id}`, JSON.stringify(badgesObj));

    const puntos = document.getElementById(`inputPuntos-${usuario_id}`).value;
    const res = await fetch('/api/usuarios/modificar', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario_id, comision_porcentaje, rol, puntos })
    });
    if (res.ok) {
        mostrarAviso('Usuario Actualizado', 'Rango, nivel, puntos y medallas guardados.');
        actualizarBarraNivelHeader();
        cargarGestionAdmin();
    } else mostrarAviso('Error', 'No se pudo actualizar.', true);
}

async function eliminarCuentaUsuario(id, nombre) {
    if (!confirm(`¿Eliminar la cuenta de "${nombre}"?`)) return;
    const res = await fetch(`/api/usuarios/${id}`, { method: 'DELETE' });
    if (res.ok) mostrarAviso('Cuenta Eliminada', `La cuenta de ${nombre} fue eliminada.`);
    else mostrarAviso('Error', 'No se pudo eliminar.', true);
}

function abrirModalTransferir(facturaId, cliente, trabajadorActual) {
    facturaIdParaTransferir = facturaId;
    document.getElementById('txtTransferirDetalle').innerText = `Transferir Orden #${facturaId} (Cliente: ${cliente}) actualmente de ${trabajadorActual}.`;
    document.getElementById('selNuevoTrabajador').innerHTML = usuariosAdminGlobal.map(u => `<option value="${u.id}">${u.nombre} (@${u.usuario})</option>`).join('');
    document.getElementById('modalTransferir').classList.remove('hidden');
}

function cerrarModalTransferir() {
    document.getElementById('modalTransferir').classList.add('hidden');
    facturaIdParaTransferir = null;
}

async function confirmarTransferencia() {
    if (!facturaIdParaTransferir) return;
    const nuevo_usuario_id = document.getElementById('selNuevoTrabajador').value;
    const res = await fetch(`/api/facturas/${facturaIdParaTransferir}/transferir`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nuevo_usuario_id })
    });
    const data = await res.json();
    if (res.ok) { cerrarModalTransferir(); mostrarAviso('Orden Transferida', 'La orden y comisiones se reasignaron.'); }
    else mostrarAviso('Error', data.error, true);
}

async function eliminarFactura(facturaId) {
    if (!confirm(`¿Eliminar Orden #${facturaId}?`)) return;
    const res = await fetch(`/api/facturas/${facturaId}`, { method: 'DELETE' });
    if (res.ok) mostrarAviso('Orden Eliminada', `La Orden #${facturaId} fue eliminada.`);
    else mostrarAviso('Error', 'No se pudo eliminar.', true);
}

function filtrarHistorialAdmin() {
    const filtroId = document.getElementById('selectFiltroTrabajador').value;
    const container = document.getElementById('historialAdminContenedor');
    if (!Array.isArray(facturasAdminGlobal)) return;

    const filtradas = filtroId === 'todos' ? facturasAdminGlobal : facturasAdminGlobal.filter(f => f.usuario_id == filtroId);
    if (!filtradas.length) {
        container.innerHTML = `<p class="text-xs text-zinc-500 italic">No hay órdenes registradas para este filtro.</p>`;
        return;
    }

    container.innerHTML = filtradas.map((f, idx) => {
        let itemsHTML = '';
        if (f.items_json) {
            try {
                const parsed = JSON.parse(f.items_json);
                itemsHTML = `<div class="mt-3 pt-3 border-t border-zinc-800 space-y-1.5">
                    ${parsed.map(it => `<div class="flex justify-between text-xs"><span class="font-bold text-zinc-300">${it.nombre}</span><span class="text-zinc-400">${it.cantidad} × $${(it.precioCobrado || it.venta).toLocaleString()} = <strong class="text-white">$${(it.totalFinalLinea || ((it.precioCobrado || it.venta) * it.cantidad)).toLocaleString()}</strong></span></div>`).join('')}
                </div>`;
            } catch {}
        }
        const cliEsc = (f.cliente || '').replace(/'/g, "\\'");
        const trabEsc = (f.trabajador_nombre || '').replace(/'/g, "\\'");
        return `
            <div class="stagger-item bg-black/70 p-4 rounded-xl border border-zinc-800 space-y-3" style="animation-delay:${Math.min(idx * 25, 300)}ms">
                <div class="flex justify-between items-center">
                    <div class="flex items-center gap-2">
                        <img src="${f.trabajador_avatar || obtenerAvatarTrabajador(f.usuario_id)}" onerror="this.src='/logo.png'" class="w-7 h-7 rounded-full object-cover" />
                        <div><span class="font-bold text-cyan-300 text-sm">👷 ${f.trabajador_nombre}</span><span class="text-xs text-zinc-400 ml-1 font-mono">(${formatearFechaConZona(f.fecha)})</span></div>
                    </div>
                    <div class="text-right"><div class="text-xl font-black text-white">$${f.total_cliente.toLocaleString()}</div><div class="text-xs text-zinc-400">Total Cobrado</div></div>
                </div>
                <div class="grid grid-cols-2 gap-3 bg-zinc-950 p-3 rounded-xl border border-zinc-800 text-xs">
                    <div><span class="text-zinc-400">Ganancia Taller:</span><div class="text-sm font-bold text-emerald-400">$${f.ganancia_neta.toLocaleString()}</div></div>
                    <div><span class="text-zinc-400">Comisión:</span><div class="text-sm font-bold text-cyan-400">+$${f.comision_empleado.toLocaleString()}</div></div>
                </div>
                <div class="flex flex-wrap justify-between items-center text-xs gap-2">
                    <span>Cliente: <strong class="text-zinc-200">${f.cliente}</strong> ${f.descuento_porcentaje > 0 ? `<span class="ml-2 text-rose-400 font-bold">Desc: ${f.descuento_porcentaje}%</span>` : ''}</span>
                    <div class="flex gap-2">
                        <button onclick="abrirModalTransferir(${f.id}, '${cliEsc}', '${trabEsc}')" class="bg-zinc-900 hover:bg-zinc-800 text-cyan-300 font-bold px-3 py-1.5 rounded-lg border border-zinc-700 transition">🔁 Transferir</button>
                        <button onclick="eliminarFactura(${f.id})" class="bg-rose-500/15 hover:bg-rose-500 text-rose-400 hover:text-white font-bold px-3 py-1.5 rounded-lg border border-rose-500/30 transition">🗑️ Eliminar</button>
                    </div>
                </div>
                ${itemsHTML}
            </div>
        `;
    }).join('');
}

async function cargarPedidosAdmin() {
    try {
        const pedidos = await (await fetch('/api/pedidos-puntos')).json();
        const container = document.getElementById('listaPedidosTiendaAdmin');
        if (!Array.isArray(pedidos) || !pedidos.length) {
            container.innerHTML = '<p class="text-xs text-zinc-500 italic">No hay pedidos pendientes.</p>';
            return;
        }
        container.innerHTML = pedidos.map((p, idx) => {
            const pend = p.estado === 'pendiente';
            return `
                <div class="stagger-item bg-black/80 p-3 rounded-xl border ${pend ? 'border-fuchsia-500/40' : 'border-zinc-800'} flex justify-between items-center" style="animation-delay:${Math.min(idx * 25, 250)}ms">
                    <div>
                        <div class="font-black text-white text-sm">🎁 ${p.item_nombre}</div>
                        <div class="text-xs text-zinc-400 mt-1">Por: <strong class="text-cyan-300">${p.trabajador_nombre}</strong> • <strong class="text-fuchsia-400">🪙 ${p.costo_puntos} Pts</strong></div>
                    </div>
                    ${pend
                        ? `<div class="flex gap-2">
                               <button onclick="cambiarEstadoPedido(${p.id}, 'aprobado')" class="bg-emerald-500 hover:bg-emerald-400 text-black px-3 py-1 rounded text-xs font-black transition">✓ Entregar</button>
                               <button onclick="cambiarEstadoPedido(${p.id}, 'rechazado')" class="bg-rose-500 hover:bg-rose-400 text-black px-3 py-1 rounded text-xs font-black transition">✗ Rechazar</button>
                           </div>`
                        : `<div class="text-xs font-black uppercase ${p.estado === 'aprobado' ? 'text-emerald-400' : 'text-rose-400'}">${p.estado}</div>`}
                </div>
            `;
        }).join('');
    } catch {}
}

async function cambiarEstadoPedido(id, estado) {
    await fetch(`/api/pedidos-puntos/${id}/estado`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ estado })
    });
}