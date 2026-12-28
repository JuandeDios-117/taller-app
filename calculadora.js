// ==========================================
// CALCULADORA, CATÁLOGO CON FOTOS, CONVENIOS Y TIENDA
// ==========================================

function obtenerImagenPieza(piezaId) {
    return piezasImagenes[String(piezaId)] || '';
}

function renderThumbPieza(pieza, size = 'card') {
    const imgUrl = obtenerImagenPieza(pieza.id);
    if (size === 'mini') {
        if (imgUrl) {
            return `<img src="${imgUrl}" alt="${pieza.nombre}" class="w-9 h-9 rounded-lg object-cover border border-white/10 shrink-0" onerror="this.style.display='none'">`;
        }
        return `<span class="w-9 h-9 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-base shrink-0">${pieza.emoji || '🔧'}</span>`;
    }

    if (size === 'tienda') {
        if (imgUrl) {
            return `<div class="tienda-thumb-box"><img src="${imgUrl}" alt="${pieza.nombre}" class="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105" onerror="this.parentElement.innerHTML='<span class=\\'text-4xl\\'>${pieza.emoji || '🎁'}</span>'"></div>`;
        }
        return `<div class="tienda-thumb-box"><span class="text-4xl drop-shadow">${pieza.emoji || '🎁'}</span></div>`;
    }

    // Tamaño tarjeta de calculadora
    if (imgUrl) {
        return `<div class="pieza-thumb-box"><img src="${imgUrl}" alt="${pieza.nombre}" class="pieza-thumb-img" onerror="this.parentElement.innerHTML='<span class=\\'text-2xl\\'>${pieza.emoji || '🔧'}</span>'"></div>`;
    }
    return `<div class="pieza-thumb-box"><span class="text-2xl drop-shadow">${pieza.emoji || '🔧'}</span></div>`;
}

// ==========================================
// CONVENIOS DE FACCIONES
// ==========================================
async function cargarConvenios() {
    try {
        const res = await fetch('/api/convenios');
        listaConvenios = await res.json();
        renderizarConveniosCalculadora();
        renderizarConveniosAdmin();
    } catch {}
}

function renderizarConveniosCalculadora() {
    const container = document.getElementById('contenedorBotonesConvenios');
    if (!container) return;

    let html = `
        <button onclick="seleccionarConvenio(null)" class="px-3 py-2 rounded-xl text-xs font-black border transition ${!convenioActivo ? 'bg-cyan-600 text-white border-cyan-400 shadow-sm' : 'bg-black/60 text-zinc-400 border-zinc-800 hover:text-white'}">
            ❌ Sin Convenio
        </button>
    `;

    listaConvenios.forEach(conv => {
        const activo = convenioActivo && convenioActivo.id === conv.id;
        html += `
            <button onclick="seleccionarConvenio(${conv.id})" class="px-3 py-2 rounded-xl text-xs font-black border transition flex items-center justify-between gap-1.5 ${activo ? 'bg-amber-500 text-black border-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.3)]' : 'bg-black/60 text-amber-300 border-amber-500/30 hover:border-amber-400'}">
                <span class="truncate">${conv.faccion}</span>
                <span class="px-1.5 py-0.5 rounded text-[10px] ${activo ? 'bg-black text-amber-400' : 'bg-amber-500/20 text-amber-300'} font-black">${conv.porcentaje}%</span>
            </button>
        `;
    });

    container.innerHTML = html;
}

function seleccionarConvenio(id) {
    if (id === null) {
        convenioActivo = null;
        document.getElementById('tagConvenioSeleccionado').innerText = 'Ningún convenio aplicado';
        aplicarDescuento(0);
    } else {
        const conv = listaConvenios.find(c => c.id === id);
        if (conv) {
            convenioActivo = conv;
            document.getElementById('tagConvenioSeleccionado').innerHTML = `Convenio: <strong class="text-amber-400 uppercase">${conv.faccion} (${conv.porcentaje}%)</strong>`;
            const inputCliente = document.getElementById('nombreCliente');
            if (!inputCliente.value.includes(conv.faccion)) {
                inputCliente.value = `${conv.faccion} - ${inputCliente.value}`.trim().replace(/^ - /, '');
                document.getElementById('nombreClienteText').innerText = inputCliente.value;
            }
            aplicarDescuento(conv.porcentaje);
        }
    }
    renderizarConveniosCalculadora();
}

function renderizarConveniosAdmin() {
    const container = document.getElementById('listaConveniosAdmin');
    if (!container) return;

    if (!listaConvenios.length) {
        container.innerHTML = '<p class="text-xs text-zinc-500 italic col-span-full">No hay convenios registrados.</p>';
        return;
    }

    container.innerHTML = listaConvenios.map(conv => `
        <div class="flex justify-between items-center bg-black/80 p-3.5 rounded-xl border border-zinc-800">
            <div>
                <span class="font-bold text-white text-xs uppercase">${conv.faccion}</span>
                <span class="ml-2 text-xs font-black text-amber-400 bg-amber-500/20 px-2 py-0.5 rounded border border-amber-500/30">${conv.porcentaje}% DCTO</span>
            </div>
            <button onclick="eliminarConvenio(${conv.id})" class="text-rose-400 hover:text-rose-300 text-xs font-bold px-2.5 py-1 bg-rose-500/10 rounded-lg border border-rose-500/20 transition">
                🗑️ Retirar
            </button>
        </div>
    `).join('');
}

async function guardarNuevoConvenio() {
    const faccion = document.getElementById('inpNombreConvenio').value.trim();
    const porcentaje = parseInt(document.getElementById('inpPorcentajeConvenio').value);

    if (!faccion || isNaN(porcentaje) || porcentaje <= 0 || porcentaje > 50) {
        return mostrarAviso('Datos Inválidos', 'Ingresa el nombre de la facción y un porcentaje entre 1% y 50%.');
    }

    const res = await fetch('/api/convenios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ faccion, porcentaje, usuario_nombre: usuarioActual.nombre })
    });

    if (res.ok) {
        document.getElementById('inpNombreConvenio').value = '';
        document.getElementById('inpPorcentajeConvenio').value = '';
        mostrarAviso('Convenio Creado', `Convenio de ${porcentaje}% guardado para ${faccion}.`);
        cargarConvenios();
    } else {
        const data = await res.json();
        mostrarAviso('Error', data.error, true);
    }
}

async function eliminarConvenio(id) {
    if (!confirm('¿Deseas retirar este convenio?')) return;
    const res = await fetch(`/api/convenios/${id}`, { method: 'DELETE' });
    if (res.ok) {
        if (convenioActivo && convenioActivo.id === id) seleccionarConvenio(null);
        cargarConvenios();
    }
}

// ==========================================
// MODO PRECIO FÁBRICA Y CATÁLOGO CON FOTOS
// ==========================================
function togglePrecioFabrica() {
    const esAdminOJefe = usuarioActual && (usuarioActual.rol === 'admin' || usuarioActual.rol === 'jefe');
    if (!esAdminOJefe) {
        document.getElementById('checkPrecioFabrica').checked = false;
        modoPrecioFabrica = false;
        return mostrarAviso('Acceso Restringido', 'Solo los administradores y jefes pueden cobrar a precio de fábrica.', true);
    }

    modoPrecioFabrica = document.getElementById('checkPrecioFabrica').checked;
    if (modoPrecioFabrica) {
        descuentoPorcentaje = 0;
        document.getElementById('inputDescuentoManual').value = '';
        document.querySelectorAll('.btn-desc').forEach(b => b.classList.remove('ring-2', 'ring-cyan-400'));
    }

    document.getElementById('seccionDescuentosContenedor').classList.toggle('opacity-40', modoPrecioFabrica);
    document.getElementById('seccionDescuentosContenedor').classList.toggle('pointer-events-none', modoPrecioFabrica);
    actualizarCarrito();
}

function renderCatalogo() {
    const container = document.getElementById('listaProductos');
    if (!container) return;

    const categorias = [...new Set(catalogo.map(item => item.categoria))];
    let htmlTotal = '';

    categorias.forEach(cat => {
        const conf = categoriaConfig[cat] || {
            colorBadge: 'bg-zinc-800 text-zinc-300 border-zinc-700',
            bordeCard: 'border-zinc-800',
            bgCard: 'bg-zinc-950/60',
            icon: '📦',
            colorVenta: 'text-zinc-200',
            colorBtn: 'bg-zinc-800 hover:bg-zinc-700 text-white'
        };

        const productosCat = catalogo.filter(p => p.categoria === cat);
        htmlTotal += `
            <div>
                <div class="flex items-center gap-2 mb-3">
                    <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-black uppercase tracking-wider ${conf.colorBadge}">
                        <span>${conf.icon}</span> ${cat}
                    </span>
                </div>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        `;

        productosCat.forEach(p => {
            const esCombo = Boolean(p.esCombo);
            const avisoV12 = p.id === 7
                ? '<span class="text-[9px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-1.5 py-0.5 rounded font-black uppercase">Sin Dcto</span>'
                : '';

            htmlTotal += `
                <div class="pieza-card flex items-center justify-between gap-3 p-3.5 rounded-2xl border ${conf.bordeCard} ${conf.bgCard}">
                    <div class="flex items-center gap-3.5 min-w-0">
                        ${renderThumbPieza(p, 'card')}
                        <div class="min-w-0">
                            <h4 class="font-black text-white text-xs sm:text-sm leading-snug flex items-center flex-wrap gap-1.5">
                                <span class="truncate">${p.nombre}</span>
                                ${avisoV12}
                            </h4>
                            <div class="flex items-baseline gap-2 mt-1 flex-wrap">
                                <span class="${conf.colorVenta} font-black text-sm">$${p.venta.toLocaleString()}</span>
                                <span class="text-[11px] text-zinc-500 font-medium">Fábrica: $${p.costo.toLocaleString()}</span>
                            </div>
                        </div>
                    </div>
                    <div id="btn-container-${p.id}" class="shrink-0">
                        <button onclick="agregar(${p.id})" class="${conf.colorBtn} text-xs px-3.5 py-2 rounded-xl transition shadow hover:scale-105 active:scale-95">
                            ${esCombo ? '⚡ Combo' : '+ Añadir'}
                        </button>
                    </div>
                </div>
            `;
        });

        htmlTotal += `</div></div>`;
    });

    container.innerHTML = htmlTotal;
    catalogo.forEach(p => sincronizarBotonItem(p.id));
}

function sincronizarBotonItem(id) {
    const cont = document.getElementById(`btn-container-${id}`);
    if (!cont) return;
    const p = catalogo.find(x => x.id === id);
    if (!p) return;
    const conf = categoriaConfig[p.categoria] || {};

    if (p.esCombo) {
        cont.innerHTML = `<button onclick="agregar(${id})" class="${conf.colorBtn} text-xs px-3.5 py-2 rounded-xl transition shadow hover:scale-105 active:scale-95">⚡ Combo</button>`;
        return;
    }

    const cant = carrito[id] ? carrito[id].cantidad : 0;
    if (cant === 0) {
        cont.innerHTML = `<button onclick="agregar(${id})" class="${conf.colorBtn || 'btn-ae-action'} text-xs px-3.5 py-2 rounded-xl transition shadow hover:scale-105 active:scale-95">+ Añadir</button>`;
    } else {
        cont.innerHTML = `
            <div class="flex items-center gap-2 bg-gradient-to-r from-cyan-500 to-blue-500 text-black font-black rounded-xl px-2.5 py-1.5 shadow-lg shadow-cyan-500/20">
                <button onclick="restar(${id})" class="px-1.5 text-black hover:opacity-75 font-black text-sm">—</button>
                <span class="text-sm font-black text-black px-1">${cant}</span>
                <button onclick="agregar(${id})" class="px-1.5 text-black hover:opacity-75 font-black text-sm">+</button>
            </div>
        `;
    }
}

// ==========================================
// CARRITO Y DESCUENTOS
// ==========================================
function agregar(id) {
    const item = catalogo.find(x => x.id === id);
    if (!item) return;

    if (item.esCombo && item.componentes) {
        item.componentes.forEach(comp => {
            if (comp.id === 99) {
                const keyMO = `mano_obra_${id}`;
                if (!carrito[keyMO]) {
                    carrito[keyMO] = {
                        id: 99, internalKey: keyMO, nombre: comp.nombrePersonalizado,
                        categoria: 'GENERAL', emoji: '🔧', venta: comp.ventaPersonalizada,
                        costo: comp.costoPersonalizado, cantidad: 1, noDescuento: true
                    };
                } else {
                    carrito[keyMO].cantidad++;
                }
            } else {
                const pieza = catalogo.find(p => p.id === comp.id);
                if (pieza) {
                    if (!carrito[pieza.id]) carrito[pieza.id] = { ...pieza, cantidad: comp.cantidad };
                    else carrito[pieza.id].cantidad += comp.cantidad;
                    sincronizarBotonItem(pieza.id);
                }
            }
        });
    } else {
        if (!carrito[id]) carrito[id] = { ...item, cantidad: 1 };
        else carrito[id].cantidad++;
        sincronizarBotonItem(id);
    }

    actualizarCarrito();
}

function restar(id) {
    const key = carrito[id] ? id : Object.keys(carrito).find(k => carrito[k].id === id);
    if (key && carrito[key]) {
        carrito[key].cantidad--;
        if (carrito[key].cantidad <= 0) delete carrito[key];
    }
    sincronizarBotonItem(id);
    actualizarCarrito();
}

function eliminar(id) {
    const key = carrito[id] ? id : Object.keys(carrito).find(k => carrito[k].id === id);
    if (key) delete carrito[key];
    sincronizarBotonItem(id);
    actualizarCarrito();
}

function limpiarCarrito() {
    carrito = {};
    catalogo.forEach(p => sincronizarBotonItem(p.id));
    actualizarCarrito();
}

function aplicarDescuento(porcentaje) {
    if (modoPrecioFabrica) return mostrarAviso('No Permitido', 'No se aplican descuentos en modo fábrica.');
    descuentoPorcentaje = porcentaje;
    document.getElementById('inputDescuentoManual').value = '';
    document.querySelectorAll('.btn-desc').forEach(b => b.classList.remove('ring-2', 'ring-cyan-400'));
    if (porcentaje > 0 && document.getElementById(`btn-${porcentaje}`)) {
        document.getElementById(`btn-${porcentaje}`).classList.add('ring-2', 'ring-cyan-400');
    }
    actualizarCarrito();
}

function aplicarDescuentoManual() {
    if (modoPrecioFabrica) return mostrarAviso('No Permitido', 'No se aplican descuentos en modo fábrica.');
    const val = parseFloat(document.getElementById('inputDescuentoManual').value);
    if (isNaN(val) || val < 0 || val > 100) return mostrarAviso('Inválido', 'Ingresa entre 0% y 100%.');
    descuentoPorcentaje = val;
    document.querySelectorAll('.btn-desc').forEach(b => b.classList.remove('ring-2', 'ring-cyan-400'));
    actualizarCarrito();
}

function actualizarCarrito() {
    const container = document.getElementById('carritoItems');
    const items = Object.values(carrito);
    let subtotalBruto = 0;
    let totalDescuento = 0;
    let totalCantidad = 0;

    if (items.length === 0) {
        container.innerHTML = '<p class="text-xs text-zinc-500 italic">No hay productos seleccionados.</p>';
    } else {
        container.innerHTML = items.map(item => {
            const precioUnitario = modoPrecioFabrica ? item.costo : item.venta;
            const subtotalLinea = precioUnitario * item.cantidad;
            subtotalBruto += subtotalLinea;
            totalCantidad += item.cantidad;

            const admiteDescuento = !modoPrecioFabrica && !item.noDescuento && item.id !== 7 && descuentoPorcentaje > 0;
            const pctLinea = admiteDescuento ? descuentoPorcentaje : 0;
            const descuentoLinea = subtotalLinea * (pctLinea / 100);
            const totalLinea = subtotalLinea - descuentoLinea;
            totalDescuento += descuentoLinea;

            let badgeEspecial = '';
            if (item.id === 7) badgeEspecial = '<span class="text-[9px] bg-amber-500/20 text-amber-300 border border-amber-500/40 px-1.5 py-0.5 rounded font-black uppercase">Fijo $500K</span>';
            else if (item.noDescuento) badgeEspecial = '<span class="text-[9px] bg-blue-500/20 text-blue-300 border border-blue-500/40 px-1.5 py-0.5 rounded font-black uppercase">Mano de Obra</span>';

            const itemKey = item.internalKey || item.id;
            return `
                <div class="flex justify-between items-center gap-2 text-xs bg-zinc-950 p-2.5 rounded-xl border border-zinc-800/80">
                    <div class="flex items-center gap-2.5 min-w-0">
                        ${renderThumbPieza(item, 'mini')}
                        <div class="min-w-0">
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <h4 class="font-black text-white text-xs truncate">${item.nombre}</h4>
                                ${badgeEspecial}
                            </div>
                            <p class="text-zinc-400 mt-0.5">
                                ${item.cantidad} × $${precioUnitario.toLocaleString()}
                                ${modoPrecioFabrica ? '<span class="text-rose-400 font-bold">(Fábrica)</span>' : ''}
                                ${pctLinea > 0 ? `<span class="text-rose-400 font-bold ml-1">(-${pctLinea}%)</span>` : ''}
                            </p>
                        </div>
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                        <div class="text-right">
                            ${pctLinea > 0 ? `<div class="text-[10px] text-zinc-500 line-through">$${subtotalLinea.toLocaleString()}</div>` : ''}
                            <span class="font-black ${item.noDescuento ? 'text-amber-300' : 'text-cyan-400'} text-xs">$${totalLinea.toLocaleString()}</span>
                        </div>
                        <button onclick="eliminar('${itemKey}')" class="text-zinc-600 hover:text-rose-400 transition text-sm">🗑️</button>
                    </div>
                </div>
            `;
        }).join('');
    }

    const totalFinal = subtotalBruto - totalDescuento;
    document.getElementById('cantItems').innerText = totalCantidad;
    document.getElementById('labelSubtotal').innerText = modoPrecioFabrica ? 'Subtotal (Fábrica):' : 'Subtotal Base:';
    document.getElementById('subtotalText').innerText = `$${subtotalBruto.toLocaleString()}`;

    if (totalDescuento > 0) {
        document.getElementById('filaDescuento').classList.remove('hidden');
        document.getElementById('descPorcentajeText').innerText = descuentoPorcentaje;
        document.getElementById('descuentoMontoText').innerText = `-$${totalDescuento.toLocaleString()}`;
        document.getElementById('totalAntesTachado').classList.remove('hidden');
        document.getElementById('totalAntesTachado').innerText = `$${subtotalBruto.toLocaleString()}`;
    } else {
        document.getElementById('filaDescuento').classList.add('hidden');
        document.getElementById('totalAntesTachado').classList.add('hidden');
    }

    document.getElementById('totalVentaText').innerText = `$${totalFinal.toLocaleString()}`;
    document.getElementById('nombreClienteText').innerText = document.getElementById('nombreCliente').value || '--';
}

document.getElementById('nombreCliente').addEventListener('input', (e) => {
    document.getElementById('nombreClienteText').innerText = e.target.value || '--';
});

async function realizarOrden() {
    const items = Object.values(carrito);
    const cliente = document.getElementById('nombreCliente').value.trim();
    const btn = document.getElementById('btnRealizarOrden');

    if (!usuarioActual) return mostrarAviso('Acceso Requerido', 'Inicia sesión primero.');
    if (items.length === 0) return mostrarAviso('Carrito Vacío', 'Selecciona al menos un producto o combo.');
    if (!cliente) return mostrarAviso('Datos Incompletos', 'Ingresa el nombre del cliente.');

    btn.disabled = true;
    btn.innerText = 'Procesando orden...';

    try {
        const res = await fetch('/api/facturas', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                usuario_id: usuarioActual.id,
                cliente,
                items,
                descuento_porcentaje: modoPrecioFabrica ? 0 : descuentoPorcentaje,
                es_precio_fabrica: modoPrecioFabrica,
                fecha_local: new Date().toISOString()
            })
        });

        const data = await res.json();
        if (res.ok) {
            if (typeof confetti === 'function') confetti({ particleCount: 90, spread: 75, origin: { y: 0.6 } });

            document.getElementById('modalTitulo').innerText = `¡Orden #${data.id} Realizada!`;
            document.getElementById('modalSubtitulo').innerText = `Cliente: ${cliente} ${data.es_precio_fabrica ? '(A Precio Fábrica)' : ''}`;
            document.getElementById('modalTotal').innerText = `$${data.total.toLocaleString()}`;
            document.getElementById('modalPorcentajeComision').innerText = data.porcentaje_aplicado;
            document.getElementById('modalComision').innerText = `$${data.comision.toLocaleString()}`;
            document.getElementById('modalExito').classList.remove('hidden');

            usuarioActual.puntos = (usuarioActual.puntos || 0) + (data.puntos_ganados || 1);
            actualizarVistaUsuario();

            limpiarCarrito();
            seleccionarConvenio(null);
            descuentoPorcentaje = 0;
            modoPrecioFabrica = false;
            document.getElementById('checkPrecioFabrica').checked = false;
            document.getElementById('seccionDescuentosContenedor').classList.remove('opacity-40', 'pointer-events-none');
            document.getElementById('nombreCliente').value = '';
            document.getElementById('nombreClienteText').innerText = '--';
            document.getElementById('inputDescuentoManual').value = '';
            document.querySelectorAll('.btn-desc').forEach(b => b.classList.remove('ring-2', 'ring-cyan-400'));

            actualizarBarraNivelHeader();
            if (typeof cargarTop === 'function') cargarTop();
        } else {
            mostrarAviso('Almacén Insuficiente', data.error, true);
        }
    } catch {
        mostrarAviso('Error de Conexión', 'Hubo un error comunicándose con el servidor.', true);
    } finally {
        btn.disabled = false;
        btn.innerText = 'Completar Orden';
    }
}

// ==========================================
// TIENDA DE PUNTOS CON IMÁGENES
// ==========================================
function renderTienda() {
    const container = document.getElementById('contenedorTiendaProductos');
    if (!container) return;

    container.innerHTML = catalogo
        .filter(item => item.id !== 99)
        .map(item => {
            const costoPuntos = Math.max(1, Math.floor(item.costo / 600));
            const badgeCombo = item.esCombo ? '<span class="ml-1 text-[9px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded font-black">COMBO</span>' : '';
            const nombreEscapado = item.nombre.replace(/'/g, "\\'");
            return `
                <div class="group bg-zinc-950 border border-zinc-800 p-4 rounded-2xl flex flex-col justify-between hover:border-fuchsia-500/50 transition shadow-md">
                    <div>
                        ${renderThumbPieza(item, 'tienda')}
                        <span class="text-[10px] font-black text-fuchsia-400 uppercase tracking-wider">${item.categoria}</span>
                        <h4 class="font-black text-white text-sm leading-tight mt-0.5">${item.nombre} ${badgeCombo}</h4>
                        <p class="text-[11px] text-zinc-400 mt-1">Precio ref: $${item.venta.toLocaleString()}</p>
                    </div>
                    <button onclick="pedirItemTienda('${nombreEscapado}', ${costoPuntos})" class="mt-4 w-full bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-black py-2 rounded-xl text-xs uppercase tracking-wider transition shadow-lg shadow-fuchsia-600/20 flex items-center justify-center gap-1.5">
                        <span>🛒 Pedir</span> • <span>🪙 ${costoPuntos} Pts</span>
                    </button>
                </div>
            `;
        }).join('');
}

async function pedirItemTienda(item_nombre, costo_puntos) {
    if (!confirm(`¿Deseas canjear 🪙 ${costo_puntos} Pts por: ${item_nombre}?`)) return;
    const res = await fetch('/api/pedidos-puntos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario_id: usuarioActual.id, item_nombre, costo_puntos })
    });
    const data = await res.json();
    if (res.ok) {
        mostrarAviso('Pedido Exitoso', 'Tu petición fue enviada a los administradores.');
        usuarioActual.puntos -= costo_puntos;
        actualizarVistaUsuario();
        if (typeof cargarTop === 'function') cargarTop();
    } else mostrarAviso('Error', data.error, true);
}