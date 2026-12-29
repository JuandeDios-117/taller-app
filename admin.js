// ==========================================
// PERFIL, TOP, ALMACÉN, ASCENSOS (BOT), CANALES & ADMIN
// ==========================================

let plantillaAscensosCache = [];
let filtroAscensosActivo = 'todos';
let ascensosSincronizadoEnSesion = false;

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

function subirFotoPerfilTrabajador(event) {
    if (!usuarioActual) return;
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return mostrarAviso('Archivo muy pesado', 'Selecciona una foto menor a 10MB.', true);

    comprimirImagenFile(file, 256, 0.84, async (base64) => {
        localStorage.setItem(`ae_avatar_${usuarioActual.id}`, base64);
        const res = await apiFetch(`/api/usuarios/${usuarioActual.id}/avatar`, {
            method: 'PUT',
            body: JSON.stringify({ avatar: base64 })
        });
        if (res.ok) {
            usuarioActual.avatar = base64;
            actualizarVistaUsuario();
            if (pestanaActiva === 'historial') cargarHistorial();
            mostrarAviso('Foto Guardada', 'Tu foto de perfil se actualizó correctamente.');
        }
    });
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
    btn.textContent = gestorFotosAbierto ? 'Ocultar Gestor de Fotos' : 'Abrir Gestor de Fotos';
    if (gestorFotosAbierto) renderGestorFotosPiezas();
}

function renderGestorFotosPiezas() {
    const cont = document.getElementById('listaFotosPiezasAdmin');
    if (!cont) return;

    cont.innerHTML = catalogo.filter(p => p.id !== 99).map(p => {
        const imgUrl = piezasImagenes[String(p.id)] || '';
        const esBase64 = imgUrl.startsWith('data:');
        return `
            <div class="surface-subtle rounded-xl p-3.5 space-y-2.5">
                <div class="flex items-center gap-3">
                    <div class="pieza-thumb-box">
                        ${imgUrl
                            ? `<img src="${imgUrl}" loading="lazy" class="pieza-thumb-img" alt="${p.nombre}">`
                            : `<span class="text-xl">${p.emoji || '🔧'}</span>`}
                    </div>
                    <div class="min-w-0 flex-1">
                        <span class="text-[10px] font-bold text-cyan-400 uppercase">${p.categoria}</span>
                        <h4 class="text-xs font-bold text-white truncate">${p.nombre}</h4>
                        <span class="text-[10px] ${imgUrl ? 'text-emerald-400' : 'text-slate-500'}">${imgUrl ? 'Con imagen' : 'Sin imagen'}</span>
                    </div>
                </div>
                <div class="flex gap-1.5">
                    <input type="text" id="inpFotoUrl_${p.id}" value="${esBase64 ? '' : imgUrl}" placeholder="Pegar URL https://..." class="flex-1 ae-input px-2.5 py-1.5 rounded-lg text-[11px] font-mono">
                    <button onclick="guardarFotoPiezaUrl(${p.id})" class="btn-primary px-2.5 py-1.5 rounded-lg text-[11px]">URL</button>
                </div>
                <div class="flex items-center gap-2">
                    <label class="flex-1 text-center btn-ghost py-1.5 rounded-lg text-[11px] cursor-pointer">
                        Subir desde PC
                        <input type="file" accept="image/*" class="hidden" onchange="subirFotoPiezaArchivo(event, ${p.id})">
                    </label>
                    ${imgUrl ? `<button onclick="eliminarFotoPieza(${p.id})" class="bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/35 font-bold px-2.5 py-1.5 rounded-lg text-[11px]">Quitar</button>` : ''}
                </div>
            </div>
        `;
    }).join('');
}

function subirFotoPiezaArchivo(event, piezaId) {
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return mostrarAviso('Imagen muy pesada', 'Usa una imagen menor a 10MB.', true);

    comprimirImagenFile(file, 320, 0.85, async (base64) => {
        const res = await apiFetch(`/api/piezas/${piezaId}/imagen`, {
            method: 'PUT',
            body: JSON.stringify({ imagen_url: base64 })
        });
        if (res.ok) {
            piezasImagenes[String(piezaId)] = base64;
            renderGestorFotosPiezas();
            renderCatalogo();
            renderTienda();
        } else {
            mostrarAviso('Error', 'No se pudo guardar la foto.', true);
        }
    });
}

async function guardarFotoPiezaUrl(piezaId) {
    const url = document.getElementById(`inpFotoUrl_${piezaId}`).value.trim();
    if (!url.startsWith('http')) return mostrarAviso('Enlace inválido', 'Pega una URL que comience con https://', true);
    const res = await apiFetch(`/api/piezas/${piezaId}/imagen`, {
        method: 'PUT',
        body: JSON.stringify({ imagen_url: url })
    });
    if (res.ok) {
        piezasImagenes[String(piezaId)] = url;
        renderGestorFotosPiezas();
        renderCatalogo();
        renderTienda();
        mostrarAviso('Foto Guardada', 'La pieza ya muestra su nueva imagen.');
    }
}

async function eliminarFotoPieza(piezaId) {
    const res = await apiFetch(`/api/piezas/${piezaId}/imagen`, { method: 'DELETE' });
    if (res.ok) {
        delete piezasImagenes[String(piezaId)];
        renderGestorFotosPiezas();
        renderCatalogo();
        renderTienda();
    }
}

// ==========================================
// BOT, CANALES & BUSCADOR DE VENTAS EN DISCORD
// ==========================================
async function cargarSeccionLogsDiscord() {
    try {
        const res = await apiFetch('/api/discord/config');
        if (!res.ok) return;
        const { config = {} } = await res.json();
        const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
        setVal('inpLogCanalBuscador', config.canal_buscador_id);
        setVal('inpLogCanalVentas', config.log_canal_ventas);
        setVal('inpLogCanalMotores', config.log_canal_motores);
        setVal('inpLogCanalAscensos', config.canal_ascensos_id);
    } catch {}
}

async function guardarConfigLogsDiscord() {
    const payload = {
        canal_buscador_id: (document.getElementById('inpLogCanalBuscador')?.value || '').trim(),
        log_canal_ventas: (document.getElementById('inpLogCanalVentas')?.value || '').trim(),
        log_canal_motores: (document.getElementById('inpLogCanalMotores')?.value || '').trim(),
        canal_ascensos_id: (document.getElementById('inpLogCanalAscensos')?.value || '').trim()
    };
    const res = await apiFetch('/api/discord/config', {
        method: 'PUT',
        body: JSON.stringify(payload)
    });
    if (res.ok) {
        mostrarAviso('Canales Guardados', 'Todos los canales del Bot quedaron configurados correctamente.');
    } else {
        const d = await res.json().catch(() => ({}));
        mostrarAviso('Error', d.error || 'No se pudieron guardar los canales.', true);
    }
}

async function guardarConfigLogsDiscordSilent() {
    const payload = {
        canal_buscador_id: (document.getElementById('inpLogCanalBuscador')?.value || '').trim(),
        log_canal_ventas: (document.getElementById('inpLogCanalVentas')?.value || '').trim(),
        log_canal_motores: (document.getElementById('inpLogCanalMotores')?.value || '').trim(),
        canal_ascensos_id: (document.getElementById('inpLogCanalAscensos')?.value || '').trim()
    };
    await apiFetch('/api/discord/config', { method: 'PUT', body: JSON.stringify(payload) }).catch(() => {});
}

async function probarLogDiscord(tipo) {
    await guardarConfigLogsDiscordSilent();
    const res = await apiFetch('/api/discord/probar-log', {
        method: 'POST',
        body: JSON.stringify({ tipo })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
        mostrarAviso('Prueba Enviada', data.message || 'Revisa tu canal en Discord.');
    } else {
        mostrarAviso('Error al enviar por Bot', data.error || 'Verifica el ID del canal y los permisos del Bot.', true);
    }
}

async function publicarBuscadorDiscord() {
    const canalId = (document.getElementById('inpLogCanalBuscador')?.value || '').trim();
    if (!canalId) return mostrarAviso('Falta Canal', 'Pega el ID del canal donde quieres poner el Buscador de Ventas.');

    const btn = document.getElementById('btnPublicarBuscador');
    if (btn) { btn.disabled = true; btn.textContent = 'Publicando...'; }

    try {
        const res = await apiFetch('/api/discord/publicar-buscador', {
            method: 'POST',
            body: JSON.stringify({ canal_id: canalId })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
            mostrarAviso('Buscador Publicado', 'El panel interactivo del Buscador de Ventas ya apareció en tu canal de Discord.');
        } else {
            mostrarAviso('No se pudo publicar', data.error || 'Revisa que el Bot esté en el canal con permiso de Enviar Mensajes y Enlaces.', true);
        }
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Publicar Panel Buscador en Discord'; }
    }
}

// ==========================================
// VINCULACIÓN Y SINCRONIZACIÓN CON EL BOT
// ==========================================
async function vincularDiscordUsuario(usuarioId) {
    const inp = document.getElementById(`inputDiscordId-${usuarioId}`);
    const discord_id = inp ? inp.value.trim() : '';

    let res = await apiFetch(`/api/usuarios/${usuarioId}/vincular-discord`, {
        method: 'PUT',
        body: JSON.stringify({ discord_id, forzar: false })
    });
    let data = await res.json();

    if (res.status === 409 && data.conflicto) {
        if (!confirm(`${data.error}\n\n¿Reasignar ese Discord ID a esta cuenta para conservar su progreso?`)) return;
        res = await apiFetch(`/api/usuarios/${usuarioId}/vincular-discord`, {
            method: 'PUT',
            body: JSON.stringify({ discord_id, forzar: true })
        });
        data = await res.json();
    }

    if (res.ok) {
        mostrarAviso('Discord Actualizado', data.message);
        invalidarCacheTabs('admin', 'top', 'ascensos');
        cargarGestionAdmin();
    } else {
        mostrarAviso('Error', data.error || 'No se pudo vincular Discord.', true);
    }
}

async function sincronizarUsuarioDiscordAdmin(usuarioId) {
    const res = await apiFetch(`/api/usuarios/${usuarioId}/sincronizar-discord`, { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
        mostrarAviso('Sincronizado', data.message);
        invalidarCacheTabs('admin', 'top', 'ascensos');
        cargarGestionAdmin();
    } else {
        mostrarAviso('No se pudo sincronizar', data.error || 'Revisa el Discord ID y permisos del Bot.', true);
    }
}

async function sincronizarMiDiscord() {
    if (!usuarioActual) return;
    const res = await apiFetch(`/api/usuarios/${usuarioActual.id}/sincronizar-discord`, { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
        const me = await (await apiFetch('/api/auth/me', { cache: 'no-store' })).json();
        if (me.user) usuarioActual = me.user;
        invalidarCacheTabs('historial', 'top');
        actualizarVistaUsuario();
        cargarHistorial();
        mostrarAviso('Perfil Actualizado', 'Se actualizó tu nombre, foto y rango desde Discord.');
    } else {
        mostrarAviso('Error de Sincronización', data.error, true);
    }
}

async function sincronizarTodosDiscord() {
    const res = await apiFetch('/api/discord/sincronizar-todos', { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
        invalidarCacheTabs('admin', 'top', 'ascensos');
        mostrarAviso('Sincronización Completa', data.message);
        if (pestanaActiva === 'admin') cargarGestionAdmin();
        if (pestanaActiva === 'ascensos') cargarSeccionAscensos(false);
    } else {
        mostrarAviso('Error', data.error, true);
    }
}

// ==========================================
// PANEL DE ASCENSOS (DETECCIÓN AUTOMÁTICA + CAMBIO DE ROLES POR BOT)
// ==========================================
function togglePanelConfigDiscord() {
    document.getElementById('panelConfigDiscord').classList.toggle('hidden');
}

async function detectarRolesBotAscensos() {
    const btn = document.getElementById('btnDetectarRolesBot');
    if (btn) { btn.disabled = true; btn.textContent = 'Detectando...'; }
    try {
        await cargarSeccionAscensos(true);
        mostrarAviso('Roles Detectados', 'El Bot actualizó nombres, fotos y rangos (En Pruebas → Encargado) desde Discord.');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Detectar Roles del Bot'; }
    }
}

function cambiarFiltroAscensos(filtro) {
    filtroAscensosActivo = filtro;
    ['todos', 'pendientes', 'activos', 'ausencias'].forEach(f => {
        document.getElementById(`filtroAsc_${f}`)?.classList.toggle('active', f === filtro);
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
            const match = (u.nombre || '').toLowerCase().includes(query)
                || (u.usuario || '').toLowerCase().includes(query)
                || (u.discord_id || '').toLowerCase().includes(query);
            if (!match) return false;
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
            if (['ciudadano', 'inactividad'].includes(clavePostular) || pesoPost < pesoAct) ajustesBajas++;
            else if (pesoPost > pesoAct) promos++;
        }
        if (u.estado_laboral === 'Ausencia') ausencias++;
        else activos++;
    });

    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setTxt('kpiAscTotal', lista.length);
    setTxt('kpiAscPromos', promos);
    setTxt('kpiAscAjustesBajas', ajustesBajas);
    setTxt('kpiAscActivos', activos);
    setTxt('kpiAscAusencias', `${ausencias} ${ausencias === 1 ? 'ausencia' : 'ausencias'}`);
}

async function cargarSeccionAscensos(forzarSync = false) {
    try {
        const debeSincronizar = forzarSync || !ascensosSincronizadoEnSesion;
        ascensosSincronizadoEnSesion = true;

        const [resCfg, resPlantilla] = await Promise.all([
            apiFetch('/api/discord/config'),
            apiFetch(`/api/ascensos/plantilla${debeSincronizar ? '?sync=1' : ''}`)
        ]);

        if (resCfg.ok) {
            const { config: c = {} } = await resCfg.json();
            ['guild_id', 'canal_ascensos_id', 'rol_jefe', 'rol_subjefe', 'rol_encargado', 'rol_maestro', 'rol_experto', 'rol_senior', 'rol_mecanico', 'rol_pruebas', 'rol_ciudadano'].forEach(k => {
                const el = document.getElementById(`cfg_${k}`);
                if (el) el.value = c[k] || '';
            });
        }

        let lista = resPlantilla.ok ? await resPlantilla.json() : [];
        if (!Array.isArray(lista)) lista = [];

        plantillaAscensosCache = [...lista].sort((a, b) => {
            const pesoA = RANGOS_JERARQUIA[obtenerClaveRango(a.rol, a.comision_porcentaje)]?.orden ?? 1;
            const pesoB = RANGOS_JERARQUIA[obtenerClaveRango(b.rol, b.comision_porcentaje)]?.orden ?? 1;
            return pesoB !== pesoA ? pesoB - pesoA : a.id - b.id;
        });

        actualizarKPIsAscensos(plantillaAscensosCache);
        filtrarTablaAscensos();
        marcarCargada('ascensos');
    } catch {}
}

function generarOpcionesSelectRango(claveSeleccionada, incluirBajas = false) {
    const claves = ['jefe', 'subjefe', 'encargado', 'maestro', 'experto', 'senior', 'mecanico', 'pruebas'];
    if (incluirBajas) claves.push('ciudadano', 'inactividad');
    return claves.map(k => `<option value="${k}" ${k === claveSeleccionada ? 'selected' : ''}>${RANGOS_JERARQUIA[k].label}</option>`).join('');
}

function renderizarTablaModeloAscensos(usuariosOrdenados) {
    const tbody = document.getElementById('tbodyModeloAscensos');
    if (!tbody) return;
    if (!usuariosOrdenados.length) {
        tbody.innerHTML = `<tr><td colspan="6" class="p-8 text-center text-xs text-slate-400 italic">No hay trabajadores que coincidan con este filtro.</td></tr>`;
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
        let badgeMov = '<span class="text-[10px] text-slate-500">Sin cambio</span>';
        let postSelectColor = RANGOS_JERARQUIA[clavePostular]?.colorTexto || 'text-cyan-300';

        if (clavePostular === 'ciudadano') {
            rowClass = 'row-expulsado';
            postSelectColor = 'text-rose-400';
            badgeMov = '<span class="text-[10px] font-bold uppercase bg-rose-500/20 text-rose-300 border border-rose-500/40 px-2 py-0.5 rounded-md">Expulsado</span>';
        } else if (clavePostular === 'inactividad') {
            rowClass = 'row-inactividad';
            postSelectColor = 'text-slate-300';
            badgeMov = '<span class="text-[10px] font-bold uppercase bg-slate-500/20 text-slate-200 border border-slate-500/40 px-2 py-0.5 rounded-md">Inactividad</span>';
        } else if (pesoPost > pesoAct) {
            rowClass = 'row-ascenso';
            postSelectColor = 'text-emerald-300';
            badgeMov = '<span class="text-[10px] font-bold uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 rounded-md">Ascenso</span>';
        } else if (pesoPost < pesoAct) {
            rowClass = 'row-descenso';
            postSelectColor = 'text-amber-300';
            badgeMov = '<span class="text-[10px] font-bold uppercase bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-md">Descenso</span>';
        }

        return `
            <tr class="asc-row ${rowClass}">
                <td class="py-3.5 px-4 text-center text-xs font-mono font-bold text-sky-400/70">${idx + 1}</td>
                <td class="py-3.5 px-4">
                    <div class="flex items-center gap-2.5">
                        <div class="relative shrink-0">
                            ${renderAvatar(u.avatar, 36)}
                            <span class="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#090f1d] ${estaOnline ? 'bg-emerald-400' : 'bg-slate-600'}"></span>
                        </div>
                        <div class="min-w-0">
                            <div class="font-bold text-white text-xs sm:text-sm truncate">${u.nombre}</div>
                            <div class="text-[11px] text-slate-400">@${u.usuario}</div>
                        </div>
                    </div>
                </td>
                <td class="py-3.5 px-4">
                    <input type="text" id="asc_discord_${u.id}" value="${u.discord_id || ''}" placeholder="Discord ID..." onchange="guardarFilaAscenso(${u.id})"
                        class="ae-input rounded-lg px-2.5 py-1.5 text-xs font-mono text-indigo-300 w-40" />
                </td>
                <td class="py-3.5 px-4">
                    <select id="asc_actual_${u.id}" onchange="guardarFilaAscenso(${u.id}, true)" class="select-rango ${RANGOS_JERARQUIA[claveActual]?.colorTexto || 'text-sky-300'}">
                        ${generarOpcionesSelectRango(claveActual, false)}
                    </select>
                </td>
                <td class="py-3.5 px-4">
                    <div class="flex items-center gap-2 flex-wrap">
                        <span class="text-cyan-400 text-xs ${clavePostular !== claveActual ? 'arrow-anim' : ''}">→</span>
                        <select id="asc_postular_${u.id}" onchange="guardarFilaAscenso(${u.id})" class="select-rango ${postSelectColor}">
                            ${generarOpcionesSelectRango(clavePostular, true)}
                        </select>
                        ${badgeMov}
                    </div>
                </td>
                <td class="py-3.5 px-4 text-center">
                    <select id="asc_estado_${u.id}" onchange="guardarFilaAscenso(${u.id})" class="px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer outline-none ${estado === 'Activo' ? 'pill-activo' : 'pill-ausencia'}">
                        <option value="Activo" class="bg-[#0b1120] text-emerald-400" ${estado === 'Activo' ? 'selected' : ''}>Activo</option>
                        <option value="Ausencia" class="bg-[#0b1120] text-amber-400" ${estado === 'Ausencia' ? 'selected' : ''}>Ausencia</option>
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

    await apiFetch('/api/ascensos/actualizar-fila', {
        method: 'PUT',
        body: JSON.stringify({ usuario_id, discord_id, rango_actual_clave, rango_postular_clave, estado_laboral })
    });
    cargarSeccionAscensos(false);
}

async function guardarConfiguracionDiscord() {
    const payload = {};
    ['guild_id', 'canal_ascensos_id', 'rol_jefe', 'rol_subjefe', 'rol_encargado', 'rol_maestro', 'rol_experto', 'rol_senior', 'rol_mecanico', 'rol_pruebas', 'rol_ciudadano'].forEach(k => {
        const el = document.getElementById(`cfg_${k}`);
        if (el) payload[k] = el.value.trim();
    });
    const res = await apiFetch('/api/discord/config', {
        method: 'PUT',
        body: JSON.stringify(payload)
    });
    if (res.ok) mostrarAviso('Configuración Guardada', 'El Servidor, el Canal de Ascensos y los IDs de Roles del Bot se guardaron.');
    else mostrarAviso('Error', 'No se pudo guardar la configuración.', true);
}

async function aplicarAscensosManualmenteAhora() {
    if (!confirm('¿Aplicar todos los cambios pendientes? El Bot quitará los roles viejos, pondrá los nuevos en Discord y publicará el anuncio arrobando a cada persona.')) return;

    const res = await apiFetch('/api/ascensos/aplicar-ahora', {
        method: 'POST',
        body: JSON.stringify({})
    });
    const data = await res.json();
    if (res.ok) {
        lanzarConfeti({ particleCount: 75, spread: 70, origin: { y: 0.55 } });
        const msgBot = data.mensaje_bot?.enviado
            ? '✅ Anuncio publicado por el Bot en Discord.'
            : `⚠️ Anuncio Bot: ${data.mensaje_bot?.razon || 'Configura el ID del Canal de Ascensos.'}`;
        const msgErrRoles = (data.errores_roles && data.errores_roles.length)
            ? `\n\nAvisos de roles:\n${data.errores_roles.join('\n')}`
            : '';

        mostrarAviso('Ascensos Aplicados', `${data.message}\n\n${msgBot}${msgErrRoles}`);
        invalidarCacheTabs('top', 'admin');
        cargarSeccionAscensos(false);
    } else {
        mostrarAviso('Error', data.error || 'No se pudieron aplicar los ascensos.', true);
    }
}

// ==========================================
// ALMACÉN Y CAPITAL
// ==========================================
async function cargarAlmacen() {
    try {
        const res = await apiFetch('/api/almacen/estado');
        if (!res.ok) return;
        const data = await res.json();

        const cap = data.estado.capital || 0, v8 = data.estado.stock_v8 || 0, v12 = data.estado.stock_v12 || 0;
        document.getElementById('almCapital').textContent = `$${cap.toLocaleString()}`;
        document.getElementById('almStockV8').innerHTML = `${v8} <span class="text-xs text-slate-400 font-normal">unidades</span>`;
        document.getElementById('almStockV12').innerHTML = `${v12} <span class="text-xs text-slate-400 font-normal">unidades</span>`;
        document.getElementById('inpManualCapital').value = cap;
        document.getElementById('inpManualV8').value = v8;
        document.getElementById('inpManualV12').value = v12;

        const container = document.getElementById('listaMovimientosAlmacen');
        if (!data.movimientos?.length) {
            container.innerHTML = `<p class="text-xs text-slate-400 italic">No hay movimientos registrados.</p>`;
        } else {
            container.innerHTML = data.movimientos.map(m => {
                const esIngreso = m.tipo === 'ingreso_capital';
                return `
                    <div class="flex justify-between items-center surface-subtle p-3 rounded-xl text-xs">
                        <div>
                            <div class="font-semibold text-white">${m.descripcion}</div>
                            <div class="text-[11px] text-slate-400 mt-0.5">${m.usuario_nombre} · ${formatearFechaConZona(m.fecha)}</div>
                        </div>
                        <div class="text-right shrink-0 ml-3">
                            ${m.monto !== 0 ? `<div class="font-black text-sm ${esIngreso ? 'text-emerald-400' : 'text-rose-400'}">${esIngreso ? '+' : '-'}$${Math.abs(m.monto).toLocaleString()}</div>` : '<span class="text-slate-400 font-semibold">Movimiento</span>'}
                        </div>
                    </div>
                `;
            }).join('');
        }
        marcarCargada('almacen');
    } catch {}
}

async function ejecutarIngresoCapital() {
    const monto = document.getElementById('inpIngresoCapital').value;
    const descripcion = document.getElementById('inpConceptoCapital').value.trim();
    if (!monto || parseFloat(monto) <= 0) return mostrarAviso('Monto Inválido', 'Ingresa una cantidad mayor a $0.');
    const res = await apiFetch('/api/almacen/ingresar-capital', {
        method: 'POST',
        body: JSON.stringify({ monto, descripcion })
    });
    const data = await res.json();
    if (res.ok) {
        mostrarAviso('Capital Agregado', `Se ingresaron $${parseFloat(monto).toLocaleString()} a caja.`);
        document.getElementById('inpIngresoCapital').value = '';
        document.getElementById('inpConceptoCapital').value = '';
        cargarAlmacen();
    } else mostrarAviso('Error', data.error, true);
}

async function ejecutarCompraMotor() {
    const tipo_motor = document.getElementById('selTipoMotorCompra').value;
    const cantidad = document.getElementById('inpCantMotorCompra').value;
    if (!cantidad || parseInt(cantidad) <= 0) return mostrarAviso('Cantidad Inválida', 'Ingresa al menos 1 unidad.');
    const res = await apiFetch('/api/almacen/comprar-motor', {
        method: 'POST',
        body: JSON.stringify({ tipo_motor, cantidad })
    });
    const data = await res.json();
    if (res.ok) { mostrarAviso('Compra Registrada', data.message); cargarAlmacen(); cargarStockMotores(); }
    else mostrarAviso('Error en Compra', data.error, true);
}

async function ejecutarAjusteManualAlmacen() {
    const capital = document.getElementById('inpManualCapital').value;
    const stock_v8 = document.getElementById('inpManualV8').value;
    const stock_v12 = document.getElementById('inpManualV12').value;
    if (capital === '' || stock_v8 === '' || stock_v12 === '') return mostrarAviso('Campos Vacíos', 'Llena los 3 campos.');
    const res = await apiFetch('/api/almacen/ajuste-manual', {
        method: 'PUT',
        body: JSON.stringify({ capital, stock_v8, stock_v12 })
    });
    const data = await res.json();
    if (res.ok) { mostrarAviso('Almacén Actualizado', data.message); cargarAlmacen(); cargarStockMotores(); }
    else mostrarAviso('Error', data.error, true);
}

// ==========================================
// MI PERFIL & HISTORIAL
// ==========================================
async function cargarHistorial() {
    if (!usuarioActual) return;
    try {
        const res = await apiFetch(`/api/mis-facturas/${usuarioActual.id}`);
        if (!res.ok) return;
        const facturas = await res.json();
        if (!Array.isArray(facturas)) return;

        let totalVendido = 0, totalComision = 0;
        const container = document.getElementById('misFacturasLista');

        container.innerHTML = facturas.length === 0
            ? `<p class="text-xs text-slate-400 italic py-4 text-center">Aún no registras órdenes esta semana.</p>`
            : facturas.map(f => {
                totalVendido += f.total_cliente;
                if (f.estado_pago === 'pendiente') totalComision += f.comision_empleado;
                let itemsHTML = '';
                if (f.items_json) {
                    try {
                        const parsed = JSON.parse(f.items_json);
                        itemsHTML = `<div class="mt-2.5 pt-2.5 border-t border-sky-500/15 space-y-1">
                            ${parsed.map(it => {
                                const sub = (it.precioCobrado || it.venta) * it.cantidad;
                                const desc = it.descuentoMontoLinea > 0 ? `<span class="text-rose-400"> (-$${it.descuentoMontoLinea.toLocaleString()})</span>` : '';
                                return `<div class="flex justify-between text-xs"><span class="text-slate-200 font-medium">${it.nombre}</span><span class="text-slate-400">${it.cantidad} × $${(it.precioCobrado || it.venta).toLocaleString()} = <strong class="text-white">$${(it.totalFinalLinea || sub).toLocaleString()}</strong>${desc}</span></div>`;
                            }).join('')}
                        </div>`;
                    } catch {}
                }
                return `
                    <div class="surface-subtle p-4 rounded-xl space-y-2.5">
                        <div class="flex justify-between items-center gap-2">
                            <div>
                                <span class="font-bold text-white text-sm">${f.cliente}</span>
                                <span class="text-[11px] text-slate-400 ml-2 font-mono">${formatearFechaConZona(f.fecha)}</span>
                            </div>
                            <div class="text-lg font-black text-cyan-300">$${f.total_cliente.toLocaleString()}</div>
                        </div>
                        <div class="flex flex-wrap gap-4 text-xs text-slate-300">
                            <span>Ganancia Taller: <strong class="text-emerald-400">$${f.ganancia_neta.toLocaleString()}</strong></span>
                            <span>Tu Comisión: <strong class="text-sky-400">+$${f.comision_empleado.toLocaleString()}</strong></span>
                        </div>
                        ${itemsHTML}
                    </div>
                `;
            }).join('');

        document.getElementById('profileAvatarContainer').innerHTML = renderAvatar(obtenerAvatarTrabajador(usuarioActual.id), 76);
        document.getElementById('lblPerfilNombre').textContent = usuarioActual.nombre;
        document.getElementById('lblPerfilUser').textContent = `@${usuarioActual.usuario}`;
        document.getElementById('lblPerfilIngreso').textContent = formatearFechaIngreso(usuarioActual.created_at);
        document.getElementById('lblPerfilBadgeRango').innerHTML = obtenerBadgeRango(usuarioActual.rol, usuarioActual.comision_porcentaje);

        const estadoDisc = document.getElementById('lblPerfilDiscordEstado');
        const btnDisc = document.getElementById('contenedorBtnDiscordPerfil');
        if (usuarioActual.discord_id) {
            estadoDisc.innerHTML = `<span class="text-indigo-300 font-semibold">· Discord vinculado</span>`;
            btnDisc.innerHTML = `<button onclick="sincronizarMiDiscord()" class="btn-discord px-3.5 py-2 rounded-xl text-xs">Sincronizar desde Discord</button>`;
        } else {
            estadoDisc.innerHTML = `<span class="text-slate-400">· Sin vincular</span>`;
            btnDisc.innerHTML = `<a href="/auth/discord?link=1" class="btn-discord px-3.5 py-2 rounded-xl text-xs inline-block">Vincular Discord</a>`;
        }

        const medallas = generarMedallas(facturas, totalVendido, usuarioActual.id);
        document.getElementById('perfilRibbonBar').innerHTML = generarRibbonBarHTML(medallas);
        document.getElementById('contenedorMedallasPerfil').innerHTML = medallas.map(m => `
            <div class="p-3.5 rounded-xl border ${m.activa ? `bg-[#0f1930] ${m.colorBorde}` : 'surface-subtle opacity-35'} flex items-center gap-3">
                <span class="text-2xl">${m.icon}</span>
                <div class="min-w-0">
                    <div class="text-xs font-bold ${m.activa ? 'text-white' : 'text-slate-500'} truncate">${m.titulo}</div>
                    <div class="text-[11px] text-slate-400 truncate">${m.desc}</div>
                </div>
            </div>
        `).join('');

        document.getElementById('mTotalVendido').textContent = `$${totalVendido.toLocaleString()}`;
        document.getElementById('mComisionesPendientes').textContent = `$${totalComision.toLocaleString()}`;
        document.getElementById('mTotalFacturas').textContent = facturas.length;
        marcarCargada('historial');
    } catch {}
}

// ==========================================
// TOP TRABAJADORES
// ==========================================
async function cargarTop() {
    try {
        const res = await apiFetch('/api/top-trabajadores');
        if (!res.ok) return;
        const lista = await res.json();
        if (!Array.isArray(lista)) return;

        const medallasPuesto = ['#1', '#2', '#3'];
        document.getElementById('topContenedor').innerHTML = lista.map((item, idx) => {
            const estaOnline = usuariosOnlineSet.has(Number(item.id));
            const puntos = (usuarioActual && Number(usuarioActual.id) === Number(item.id))
                ? (Number(usuarioActual.puntos) || Number(item.puntos) || 0)
                : (Number(item.puntos) || 0);
            const medallas = generarMedallas([], item.total_vendido, item.id);
            const puestoStyle = idx === 0 ? 'bg-amber-500/20 text-amber-300 border-amber-400/50'
                : idx === 1 ? 'bg-slate-400/20 text-slate-200 border-slate-300/40'
                : idx === 2 ? 'bg-orange-500/20 text-orange-300 border-orange-400/40'
                : 'bg-[#090f1d] text-sky-300 border-sky-500/25';

            return `
                <div class="flex flex-wrap justify-between items-center surface-subtle p-4 rounded-xl gap-4">
                    <div class="flex items-center gap-3.5">
                        <span class="w-9 h-9 rounded-lg border flex items-center justify-center text-xs font-black font-mono shrink-0 ${puestoStyle}">${medallasPuesto[idx] || `#${idx + 1}`}</span>
                        <div class="relative shrink-0">
                            ${renderAvatar(item.avatar || obtenerAvatarTrabajador(item.id), 48)}
                            <span class="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#080c16] ${estaOnline ? 'bg-emerald-400' : 'bg-slate-600'}"></span>
                        </div>
                        <div>
                            <div class="flex items-center gap-2 flex-wrap">
                                <h3 class="text-sm ${obtenerClaseColorNombre(item.rol, item.comision_porcentaje)}">${item.nombre}</h3>
                                ${obtenerBadgeRango(item.rol, item.comision_porcentaje)}
                                <span class="text-[11px] font-bold bg-fuchsia-500/15 text-fuchsia-300 border border-fuchsia-400/35 px-2 py-0.5 rounded-md">🪙 ${puntos} Pts</span>
                            </div>
                            <p class="text-[11px] text-slate-300 mt-0.5">Órdenes: <strong class="text-white">${item.total_facturas}</strong> · Vendido: <strong class="text-cyan-300">$${Number(item.total_vendido).toLocaleString()}</strong></p>
                            ${generarMedallasTopHTML(medallas)}
                        </div>
                    </div>
                    <div class="text-right">
                        <div class="text-xs text-sky-300 font-semibold">Comisiones: $${Number(item.comision_ganada).toLocaleString()}</div>
                        <div class="text-lg font-black text-emerald-400">$${Number(item.ganancia_generada).toLocaleString()}</div>
                        <div class="text-[10px] text-slate-400 uppercase">Ganancia Taller</div>
                    </div>
                </div>
            `;
        }).join('');
        marcarCargada('top');
    } catch {}
}

// ==========================================
// PANEL ADMIN
// ==========================================
async function ejecutarReinicioSemanal() {
    if (prompt("⚠️ Escribe 'REINICIAR' para hacer el corte semanal (archiva las facturas para el Buscador de Discord y aplica ascensos):") !== 'REINICIAR') {
        return mostrarAviso('Cancelado', 'No se realizaron cambios.');
    }
    const res = await apiFetch('/api/admin/reiniciar-semana', {
        method: 'POST',
        body: JSON.stringify({})
    });
    const data = await res.json();
    if (res.ok) {
        mostrarAviso('Corte Semanal Listo', 'La web volvió a $0, el historial quedó archivado para el Buscador de Discord y los ascensos se aplicaron.');
        invalidarCacheTabs();
        cargarGestionAdmin();
    } else mostrarAviso('Error', data.error, true);
}

async function cargarGestionAdmin() {
    try {
        const [resUsers, resFacturas] = await Promise.all([
            apiFetch('/api/usuarios'),
            apiFetch('/api/admin/todas-facturas')
        ]);
        if (!resUsers.ok) return;

        usuariosAdminGlobal = await resUsers.json();
        if (!Array.isArray(usuariosAdminGlobal)) usuariosAdminGlobal = [];

        const selectFiltro = document.getElementById('selectFiltroTrabajador');
        const valorPrevio = selectFiltro.value;

        const secciones = [
            { key: 'jefe',      titulo: 'Jefes (0%)',               borde: 'border-amber-500/40',   texto: 'text-amber-300' },
            { key: 'subjefe',   titulo: 'Subjefes (0%)',            borde: 'border-rose-500/35',    texto: 'text-rose-400' },
            { key: 'encargado', titulo: 'Encargados (45%)',         borde: 'border-yellow-500/35',  texto: 'text-yellow-300' },
            { key: 'maestro',   titulo: 'Mecánicos Maestros (43%)', borde: 'border-orange-500/35',  texto: 'text-orange-300' },
            { key: 'experto',   titulo: 'Mecánicos Expertos (40%)', borde: 'border-purple-500/35',  texto: 'text-purple-300' },
            { key: 'senior',    titulo: 'Mecánicos Senior (37%)',   borde: 'border-sky-500/35',     texto: 'text-sky-300' },
            { key: 'mecanico',  titulo: 'Mecánicos (35%)',          borde: 'border-cyan-500/30',    texto: 'text-cyan-300' },
            { key: 'pruebas',   titulo: 'En Pruebas (30%)',         borde: 'border-emerald-500/30', texto: 'text-emerald-300' }
        ];

        document.getElementById('contenedorSeccionesRangos').innerHTML = secciones.map(sec => {
            const miembros = usuariosAdminGlobal.filter(u => obtenerClaveRango(u.rol, u.comision_porcentaje) === sec.key);
            const filas = miembros.map(u => {
                const estaOnline = usuariosOnlineSet.has(Number(u.id));
                const preset = obtenerClaveRango(u.rol, u.comision_porcentaje);
                const badges = JSON.parse(localStorage.getItem(`ae_custom_badges_${u.id}`)) || {};
                const nombreEsc = (u.nombre || '').replace(/'/g, "\\'");

                return `
                    <tr class="border-t border-[#162238] hover:bg-sky-500/5">
                        <td class="p-3">
                            <div class="flex items-center gap-2.5">
                                <span class="w-2 h-2 rounded-full shrink-0 ${estaOnline ? 'bg-emerald-400' : 'bg-slate-600'}"></span>
                                ${renderAvatar(u.avatar || obtenerAvatarTrabajador(u.id), 32)}
                                <div class="min-w-0">
                                    <div class="${obtenerClaseColorNombre(u.rol, u.comision_porcentaje)} text-xs truncate">${u.nombre}</div>
                                    <div class="text-[10px] text-slate-400">@${u.usuario}</div>
                                </div>
                            </div>
                        </td>
                        <td class="p-3">
                            <div class="flex items-center gap-1">
                                <input type="text" id="inputDiscordId-${u.id}" value="${u.discord_id || ''}" placeholder="Discord ID" class="w-36 ae-input px-2 py-1 rounded-lg text-[11px] font-mono text-indigo-300" />
                                <button onclick="vincularDiscordUsuario(${u.id})" title="Vincular cuenta con este Discord ID" class="btn-discord px-2 py-1 rounded-lg text-[11px]">Vincular</button>
                                ${u.discord_id ? `<button onclick="sincronizarUsuarioDiscordAdmin(${u.id})" title="Sincronizar desde Discord" class="btn-ghost px-2 py-1 rounded-lg text-[11px]">Sync</button>` : ''}
                            </div>
                        </td>
                        <td class="p-3">
                            <div class="flex flex-col gap-1">
                                <select id="rangoPreset-${u.id}" class="ae-input px-2 py-1 rounded-lg text-xs font-semibold">
                                    <option value="jefe" ${preset === 'jefe' ? 'selected' : ''}>Jefe (0%)</option>
                                    <option value="subjefe" ${preset === 'subjefe' ? 'selected' : ''}>Subjefe (0%)</option>
                                    <option value="encargado" ${preset === 'encargado' ? 'selected' : ''}>Encargado (45%)</option>
                                    <option value="maestro" ${preset === 'maestro' ? 'selected' : ''}>M. Maestro (43%)</option>
                                    <option value="experto" ${preset === 'experto' ? 'selected' : ''}>M. Experto (40%)</option>
                                    <option value="senior" ${preset === 'senior' ? 'selected' : ''}>M. Senior (37%)</option>
                                    <option value="mecanico" ${preset === 'mecanico' ? 'selected' : ''}>Mecánico (35%)</option>
                                    <option value="pruebas" ${preset === 'pruebas' ? 'selected' : ''}>En Pruebas (30%)</option>
                                </select>
                                <select id="permisoAdmin-${u.id}" class="ae-input px-2 py-1 rounded-lg text-[11px]">
                                    <option value="empleado" ${u.rol === 'empleado' ? 'selected' : ''}>Empleado</option>
                                    <option value="admin" ${u.rol === 'admin' ? 'selected' : ''}>Acceso Admin</option>
                                    <option value="jefe" ${u.rol === 'jefe' ? 'selected' : ''}>Acceso Jefe</option>
                                </select>
                            </div>
                        </td>
                        <td class="p-3">
                            <input type="number" id="inputPuntos-${u.id}" value="${u.puntos || 0}" class="w-16 ae-input px-2 py-1 rounded-lg text-xs text-center font-bold text-fuchsia-300" />
                        </td>
                        <td class="p-3">
                            <div class="grid grid-cols-4 gap-1 text-[11px]">
                                ${[['m1','👑'],['m2','💨'],['m3','🏎️'],['m4','⚙️'],['m5','🧼'],['m6','⚡'],['m7','💎'],['m8','💰']].map(([k, ic]) =>
                                    `<label class="cursor-pointer"><input type="checkbox" id="badge_${k}_${u.id}" ${badges[k] ? 'checked' : ''} class="w-3 h-3"> ${ic}</label>`
                                ).join('')}
                            </div>
                        </td>
                        <td class="p-3 text-right space-x-1 whitespace-nowrap">
                            <button onclick="guardarCambiosUsuario(${u.id})" class="btn-primary text-xs px-3 py-1.5 rounded-lg">Guardar</button>
                            ${u.id !== usuarioActual.id ? `<button onclick="eliminarCuentaUsuario(${u.id}, '${nombreEsc}')" class="bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white font-bold text-xs px-2.5 py-1.5 rounded-lg border border-rose-500/35">Eliminar</button>` : ''}
                        </td>
                    </tr>
                `;
            }).join('');

            return `
                <div class="surface-subtle rounded-xl overflow-hidden border ${sec.borde}">
                    <div class="px-4 py-2.5 bg-[#0f182d] flex justify-between items-center">
                        <h3 class="text-xs font-black uppercase tracking-wider ${sec.texto}">${sec.titulo}</h3>
                        <span class="text-[11px] text-slate-300 font-semibold">${miembros.length} miembros</span>
                    </div>
                    <div class="overflow-x-auto">
                        <table class="w-full text-left border-collapse text-xs">
                            <thead class="text-slate-400 uppercase text-[10px]">
                                <tr>
                                    <th class="p-3">Trabajador</th><th class="p-3">Discord ID</th><th class="p-3">Rango / Permiso</th><th class="p-3">Puntos</th><th class="p-3">Medallas</th><th class="p-3 text-right">Acciones</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${filas || '<tr><td colspan="6" class="p-3 text-xs text-slate-400 italic text-center">Sin miembros en este rango.</td></tr>'}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
        }).join('');

        selectFiltro.innerHTML = '<option value="todos">Todos los trabajadores</option>' +
            usuariosAdminGlobal.map(u => `<option value="${u.id}">${u.nombre} (@${u.usuario})</option>`).join('');
        if (valorPrevio) selectFiltro.value = valorPrevio;

        facturasAdminGlobal = resFacturas.ok ? await resFacturas.json() : [];
        if (!Array.isArray(facturasAdminGlobal)) facturasAdminGlobal = [];
        filtrarHistorialAdmin();
        cargarPedidosAdmin();
        if (gestorFotosAbierto) renderGestorFotosPiezas();
        marcarCargada('admin');
    } catch {}
}

async function guardarCambiosUsuario(usuario_id) {
    const preset = document.getElementById(`rangoPreset-${usuario_id}`).value;
    let rol = document.getElementById(`permisoAdmin-${usuario_id}`).value;
    const comisionMap = { jefe: 0, subjefe: 0, encargado: 45, maestro: 43, experto: 40, senior: 37, mecanico: 35, pruebas: 30 };
    const comision_porcentaje = comisionMap[preset] ?? 30;
    if (preset === 'jefe' && rol === 'empleado') rol = 'jefe';

    const badgesObj = {};
    ['m1','m2','m3','m4','m5','m6','m7','m8'].forEach(k => {
        badgesObj[k] = document.getElementById(`badge_${k}_${usuario_id}`).checked;
    });
    localStorage.setItem(`ae_custom_badges_${usuario_id}`, JSON.stringify(badgesObj));

    const puntos = document.getElementById(`inputPuntos-${usuario_id}`).value;
    const res = await apiFetch('/api/usuarios/modificar', {
        method: 'PUT',
        body: JSON.stringify({ usuario_id, comision_porcentaje, rol, puntos })
    });
    if (res.ok) {
        mostrarAviso('Guardado', 'Rango, puntos y medallas actualizados.');
        invalidarCacheTabs('top', 'ascensos');
        cargarGestionAdmin();
    } else mostrarAviso('Error', 'No se pudo actualizar.', true);
}

async function eliminarCuentaUsuario(id, nombre) {
    if (!confirm(`¿Eliminar la cuenta de "${nombre}"?`)) return;
    const res = await apiFetch(`/api/usuarios/${id}`, { method: 'DELETE' });
    if (res.ok) {
        mostrarAviso('Cuenta Eliminada', `La cuenta de ${nombre} fue eliminada.`);
        invalidarCacheTabs('top', 'ascensos');
        cargarGestionAdmin();
    } else mostrarAviso('Error', 'No se pudo eliminar.', true);
}

function abrirModalTransferir(facturaId, cliente, trabajadorActual) {
    facturaIdParaTransferir = facturaId;
    document.getElementById('txtTransferirDetalle').textContent = `Transferir Orden #${facturaId} (Cliente: ${cliente}) actualmente de ${trabajadorActual}.`;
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
    const res = await apiFetch(`/api/facturas/${facturaIdParaTransferir}/transferir`, {
        method: 'PUT',
        body: JSON.stringify({ nuevo_usuario_id })
    });
    const data = await res.json();
    if (res.ok) {
        cerrarModalTransferir();
        mostrarAviso('Orden Transferida', 'La orden y comisiones fueron reasignadas.');
        invalidarCacheTabs('top', 'historial');
        cargarGestionAdmin();
    } else mostrarAviso('Error', data.error, true);
}

async function eliminarFactura(facturaId) {
    if (!confirm(`¿Eliminar Orden #${facturaId}?`)) return;
    const res = await apiFetch(`/api/facturas/${facturaId}`, { method: 'DELETE' });
    if (res.ok) {
        mostrarAviso('Orden Eliminada', `La Orden #${facturaId} fue eliminada.`);
        invalidarCacheTabs('top', 'historial');
        cargarGestionAdmin();
    } else mostrarAviso('Error', 'No se pudo eliminar.', true);
}

function filtrarHistorialAdmin() {
    const filtroId = document.getElementById('selectFiltroTrabajador').value;
    const container = document.getElementById('historialAdminContenedor');
    if (!Array.isArray(facturasAdminGlobal)) return;

    const filtradas = filtroId === 'todos' ? facturasAdminGlobal : facturasAdminGlobal.filter(f => f.usuario_id == filtroId);
    if (!filtradas.length) {
        container.innerHTML = `<p class="text-xs text-slate-400 italic py-3 text-center">No hay órdenes para este filtro.</p>`;
        return;
    }

    container.innerHTML = filtradas.map(f => {
        let itemsHTML = '';
        if (f.items_json) {
            try {
                const parsed = JSON.parse(f.items_json);
                itemsHTML = `<div class="mt-2.5 pt-2.5 border-t border-sky-500/15 space-y-1">
                    ${parsed.map(it => `<div class="flex justify-between text-xs"><span class="text-slate-200 font-medium">${it.nombre}</span><span class="text-slate-400">${it.cantidad} × $${(it.precioCobrado || it.venta).toLocaleString()} = <strong class="text-white">$${(it.totalFinalLinea || ((it.precioCobrado || it.venta) * it.cantidad)).toLocaleString()}</strong></span></div>`).join('')}
                </div>`;
            } catch {}
        }
        const cliEsc = (f.cliente || '').replace(/'/g, "\\'");
        const trabEsc = (f.trabajador_nombre || '').replace(/'/g, "\\'");
        return `
            <div class="surface-subtle p-4 rounded-xl space-y-2.5">
                <div class="flex justify-between items-center gap-2">
                    <div class="flex items-center gap-2.5">
                        ${renderAvatar(f.trabajador_avatar || obtenerAvatarTrabajador(f.usuario_id), 28)}
                        <div>
                            <span class="font-bold text-cyan-300 text-xs">${f.trabajador_nombre}</span>
                            <span class="text-[11px] text-slate-400 ml-1.5 font-mono">${formatearFechaConZona(f.fecha)}</span>
                        </div>
                    </div>
                    <div class="text-lg font-black text-white">$${f.total_cliente.toLocaleString()}</div>
                </div>
                <div class="flex flex-wrap justify-between items-center text-xs gap-2 text-slate-300">
                    <div class="flex flex-wrap gap-3">
                        <span>Cliente: <strong class="text-white">${f.cliente}</strong></span>
                        <span>Taller: <strong class="text-emerald-400">$${f.ganancia_neta.toLocaleString()}</strong></span>
                        <span>Comisión: <strong class="text-sky-400">+$${f.comision_empleado.toLocaleString()}</strong></span>
                    </div>
                    <div class="flex gap-1.5">
                        <button onclick="abrirModalTransferir(${f.id}, '${cliEsc}', '${trabEsc}')" class="btn-ghost text-[11px] px-2.5 py-1 rounded-lg">Transferir</button>
                        <button onclick="eliminarFactura(${f.id})" class="bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white font-bold text-[11px] px-2.5 py-1 rounded-lg border border-rose-500/35">Eliminar</button>
                    </div>
                </div>
                ${itemsHTML}
            </div>
        `;
    }).join('');
}

async function cargarPedidosAdmin() {
    try {
        const res = await apiFetch('/api/pedidos-puntos');
        if (!res.ok) return;
        const pedidos = await res.json();
        const container = document.getElementById('listaPedidosTiendaAdmin');
        if (!Array.isArray(pedidos) || !pedidos.length) {
            container.innerHTML = '<p class="text-xs text-slate-400 italic">No hay pedidos pendientes.</p>';
            return;
        }
        container.innerHTML = pedidos.map(p => {
            const pend = p.estado === 'pendiente';
            return `
                <div class="surface-subtle p-3 rounded-xl border ${pend ? 'border-fuchsia-400/40' : 'border-[#1a2740]'} flex justify-between items-center gap-2">
                    <div class="min-w-0">
                        <div class="font-bold text-white text-xs truncate">${p.item_nombre}</div>
                        <div class="text-[11px] text-slate-300 mt-0.5">${p.trabajador_nombre} · <strong class="text-fuchsia-300">🪙 ${p.costo_puntos} Pts</strong></div>
                    </div>
                    ${pend
                        ? `<div class="flex gap-1.5 shrink-0">
                               <button onclick="cambiarEstadoPedido(${p.id}, 'aprobado')" class="bg-emerald-500 hover:bg-emerald-400 text-black px-2.5 py-1 rounded-lg text-[11px] font-bold">Entregar</button>
                               <button onclick="cambiarEstadoPedido(${p.id}, 'rechazado')" class="bg-rose-600 hover:bg-rose-500 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold">Rechazar</button>
                           </div>`
                        : `<span class="text-[11px] font-bold uppercase ${p.estado === 'aprobado' ? 'text-emerald-400' : 'text-rose-400'}">${p.estado}</span>`}
                </div>
            `;
        }).join('');
    } catch {}
}

async function cambiarEstadoPedido(id, estado) {
    await apiFetch(`/api/pedidos-puntos/${id}/estado`, {
        method: 'PUT',
        body: JSON.stringify({ estado })
    });
    cargarPedidosAdmin();
}