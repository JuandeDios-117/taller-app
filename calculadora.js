// ==========================================
// CALCULADORA OPTIMIZADA, STOCK V8/V12, CONVENIOS Y TIENDA
// ==========================================

function obtenerImagenPieza(piezaId) {
    return piezasImagenes[String(piezaId)] || '';
}

function renderThumbPieza(pieza, size = 'card') {
    const imgUrl = obtenerImagenPieza(pieza.id);
    if (size === 'mini') {
        if (imgUrl) {
            return `<img src="${imgUrl}" loading="lazy" decoding="async" alt="${pieza.nombre}" class="w-8 h-8 rounded-lg object-cover border border-[#1f2b40] shrink-0" onerror="this.style.display='none'">`;
        }
        return `<span class="w-8 h-8 rounded-lg bg-[#0d1320] border border-[#1b2436] flex items-center justify-center text-sm shrink-0">${pieza.emoji || '🔧'}</span>`;
    }

    if (size === 'tienda') {
        if (imgUrl) {
            return `<div class="tienda-thumb-box"><img src="${imgUrl}" loading="lazy" decoding="async" alt="${pieza.nombre}" class="w-full h-full object-cover" onerror="this.parentElement.innerHTML='<span class=\\'text-3xl\\'>${pieza.emoji || '🎁'}</span>'"></div>`;
        }
        return `<div class="tienda-thumb-box"><span class="text-3xl">${pieza.emoji || '🎁'}</span></div>`;
    }

    if (imgUrl) {
        return `<div class="pieza-thumb-box"><img src="${imgUrl}" loading="lazy" decoding="async" alt="${pieza.nombre}" class="pieza-thumb-img" onerror="this.parentElement.innerHTML='<span class=\\'text-xl\\'>${pieza.emoji || '🔧'}</span>'"></div>`;
    }
    return `<div class="pieza-thumb-box"><span class="text-xl">${pieza.emoji || '🔧'}</span></div>`;
}

// Cuenta cuántos motores V8 y V12 ya están apartados en el carrito actual
function contarMotoresEnCarrito() {
    let v8 = 0, v12 = 0;
    Object.values(carrito).forEach(it => {
        if (it.id === 8) v8 += it.cantidad;
        if (it.id === 7) v12 += it.cantidad;
    });
    return { v8, v12 };
}

function stockDisponiblePara(tipoMotor) {
    const enCarrito = contarMotoresEnCarrito();
    if (tipoMotor === 'v8') return (Number(stockMotores.stock_v8) || 0) - enCarrito.v8;
    if (tipoMotor === 'v12') return (Number(stockMotores.stock_v12) || 0) - enCarrito.v12;
    return 9999;
}

// ==========================================
// CONVENIOS DE FACCIONES
// ==========================================
async function cargarConvenios() {
    try {
        const res = await apiFetch('/api/convenios');
        if (!res.ok) return;
        listaConvenios = await res.json();
        renderizarConveniosCalculadora();
        renderizarConveniosAdmin();
    } catch {}
}

function renderizarConveniosCalculadora() {
    const container = document.getElementById('contenedorBotonesConvenios');
    if (!container) return;

    let html = `
        <button onclick="seleccionarConvenio(null)" class="px-3 py-2 rounded-xl text-xs font-bold border transition ${!convenioActivo ? 'bg-sky-500/20 text-sky-200 border-sky-400/60' : 'bg-[#080b11] text-slate-400 border-[#1a2436] hover:text-white'}">
            Sin Convenio
        </button>
    `;

    listaConvenios.forEach(conv => {
        const activo = convenioActivo && convenioActivo.id === conv.id;
        html += `
            <button onclick="seleccionarConvenio(${conv.id})" class="px-3 py-2 rounded-xl text-xs font-bold border transition flex items-center justify-between gap-1.5 ${activo ? 'bg-amber-500 text-black border-amber-300' : 'bg-[#080b11] text-amber-300 border-amber-500/25 hover:border-amber-400'}">
                <span class="truncate">${conv.faccion}</span>
                <span class="px-1.5 py-0.5 rounded text-[10px] ${activo ? 'bg-black/80 text-amber-300' : 'bg-amber-500/15 text-amber-300'} font-black">${conv.porcentaje}%</span>
            </button>
        `;
    });

    container.innerHTML = html;
}

function seleccionarConvenio(id) {
    if (id === null) {
        convenioActivo = null;
        document.getElementById('tagConvenioSeleccionado').textContent = 'Sin convenio';
        aplicarDescuento(0);
    } else {
        const conv = listaConvenios.find(c => c.id === id);
        if (conv) {
            convenioActivo = conv;
            document.getElementById('tagConvenioSeleccionado').innerHTML = `<strong class="text-amber-300 uppercase">${conv.faccion} (${conv.porcentaje}%)</strong>`;
            const inputCliente = document.getElementById('nombreCliente');
            if (!inputCliente.value.includes(conv.faccion)) {
                inputCliente.value = `${conv.faccion} - ${inputCliente.value}`.trim().replace(/^ - /, '');
                document.getElementById('nombreClienteText').textContent = inputCliente.value;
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
        container.innerHTML = '<p class="text-xs text-slate-500 italic col-span-full">No hay convenios registrados.</p>';
        return;
    }

    container.innerHTML = listaConvenios.map(conv => `
        <div class="flex justify-between items-center surface-subtle p-3 rounded-xl">
            <div class="min-w-0">
                <span class="font-bold text-white text-xs uppercase">${conv.faccion}</span>
                <span class="ml-1.5 text-[11px] font-bold text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded border border-amber-500/30">${conv.porcentaje}%</span>
            </div>
            <button onclick="eliminarConvenio(${conv.id})" class="text-rose-400 hover:text-rose-300 text-xs font-bold px-2 py-1 bg-rose-500/10 rounded-lg border border-rose-500/20">Retirar</button>
        </div>
    `).join('');
}

async function guardarNuevoConvenio() {
    const faccion = document.getElementById('inpNombreConvenio').value.trim();
    const porcentaje = parseInt(document.getElementById('inpPorcentajeConvenio').value);

    if (!faccion || isNaN(porcentaje) || porcentaje <= 0 || porcentaje > 50) {
        return mostrarAviso('Datos Inválidos', 'Ingresa el nombre de la facción y un porcentaje entre 1% y 50%.');
    }

    const res = await apiFetch('/api/convenios', {
        method: 'POST',
        body: JSON.stringify({ faccion, porcentaje })
    });

    if (res.ok) {
        document.getElementById('inpNombreConvenio').value = '';
        document.getElementById('inpPorcentajeConvenio').value = '';
        mostrarAviso('Convenio Guardado', `Convenio de ${porcentaje}% registrado para ${faccion}.`);
        cargarConvenios();
    } else {
        const data = await res.json().catch(() => ({}));
        mostrarAviso('Error', data.error || 'No se pudo guardar.', true);
    }
}

async function eliminarConvenio(id) {
    if (!confirm('¿Retirar este convenio?')) return;
    const res = await apiFetch(`/api/convenios/${id}`, { method: 'DELETE' });
    if (res.ok) {
        if (convenioActivo && convenioActivo.id === id) seleccionarConvenio(null);
        cargarConvenios();
    }
}

// ==========================================
// MODO FÁBRICA Y CATÁLOGO CON BLOQUEO V8/V12
// ==========================================
function togglePrecioFabrica() {
    const esAdminOJefe = usuarioActual && (usuarioActual.rol === 'admin' || usuarioActual.rol === 'jefe');
    if (!esAdminOJefe) {
        document.getElementById('checkPrecioFabrica').checked = false;
        modoPrecioFabrica = false;
        return mostrarAviso('Acceso Restringido', 'Solo Dirección puede cobrar a precio de fábrica.', true);
    }

    modoPrecioFabrica = document.getElementById('checkPrecioFabrica').checked;
    if (modoPrecioFabrica) {
        descuentoPorcentaje = 0;
        document.getElementById('inputDescuentoManual').value = '';
        document.querySelectorAll('.btn-desc').forEach(b => b.classList.remove('ring-2', 'ring-sky-400'));
    }

    document.getElementById('seccionDescuentosContenedor').classList.toggle('opacity-40', modoPrecioFabrica);
    document.getElementById('seccionDescuentosContenedor').classList.toggle('pointer-events-none', modoPrecioFabrica);
    actualizarCarrito();
}

function renderCatalogo() {
    const container = document.getElementById('listaProductos');
    if (!container) return;

    const categorias = [...new Set(catalogo.map(item => item.categoria))];
    const v8Total = Number(stockMotores.stock_v8) || 0;
    const v12Total = Number(stockMotores.stock_v12) || 0;
    let htmlTotal = '';

    categorias.forEach(cat => {
        const conf = categoriaConfig[cat] || {
            colorBadge: 'text-slate-300 border-slate-700 bg-slate-800/40',
            colorVenta: 'text-sky-300',
            colorBtn: 'bg-sky-600 hover:bg-sky-500 text-white'
        };

        const productosCat = catalogo.filter(p => p.categoria === cat);
        htmlTotal += `
            <div>
                <div class="flex items-center justify-between mb-2.5">
                    <span class="inline-flex items-center px-2.5 py-0.5 rounded-md border text-[10px] font-black uppercase tracking-wider ${conf.colorBadge}">
                        ${cat}
                    </span>
                </div>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        `;

        productosCat.forEach(p => {
            const agotadoV8 = p.requiereMotor === 'v8' && v8Total <= 0;
            const agotadoV12 = p.requiereMotor === 'v12' && v12Total <= 0;
            const sinStock = agotadoV8 || agotadoV12;

            let badgeExtra = '';
            if (sinStock) {
                badgeExtra = `<span class="text-[9px] bg-rose-500/20 text-rose-300 border border-rose-500/40 px-1.5 py-0.5 rounded font-bold uppercase">Sin Stock</span>`;
            } else if (p.id === 7) {
                badgeExtra = `<span class="text-[9px] bg-amber-500/15 text-amber-300 border border-amber-500/30 px-1.5 py-0.5 rounded font-bold uppercase">Sin Dcto</span>`;
            } else if (p.requiereMotor === 'v8') {
                badgeExtra = `<span class="text-[9px] bg-blue-500/15 text-blue-300 border border-blue-500/30 px-1.5 py-0.5 rounded font-bold">V8: ${v8Total}</span>`;
            } else if (p.requiereMotor === 'v12') {
                badgeExtra = `<span class="text-[9px] bg-purple-500/15 text-purple-300 border border-purple-500/30 px-1.5 py-0.5 rounded font-bold">V12: ${v12Total}</span>`;
            }

            htmlTotal += `
                <div class="pieza-card ${sinStock ? 'sin-stock' : ''} flex items-center justify-between gap-3 p-3">
                    <div class="flex items-center gap-3 min-w-0">
                        ${renderThumbPieza(p, 'card')}
                        <div class="min-w-0">
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <h4 class="font-bold text-slate-100 text-xs sm:text-[13px] truncate">${p.nombre}</h4>
                                ${badgeExtra}
                            </div>
                            <div class="flex items-baseline gap-2 mt-1">
                                <span class="${conf.colorVenta} font-black text-sm">$${p.venta.toLocaleString()}</span>
                                <span class="text-[11px] text-slate-500">Fábrica: $${p.costo.toLocaleString()}</span>
                            </div>
                        </div>
                    </div>
                    <div id="btn-container-${p.id}" class="shrink-0"></div>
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
    const conf = categoriaConfig[p.categoria] || { colorBtn: 'btn-primary' };

    const sinStock = (p.requiereMotor === 'v8' && (Number(stockMotores.stock_v8) || 0) <= 0)
                  || (p.requiereMotor === 'v12' && (Number(stockMotores.stock_v12) || 0) <= 0);

    if (sinStock) {
        cont.innerHTML = `<button disabled class="bg-zinc-900 border border-rose-500/30 text-rose-400/80 text-[11px] font-bold px-3 py-1.5 rounded-lg cursor-not-allowed">Agotado</button>`;
        return;
    }

    if (p.esCombo) {
        cont.innerHTML = `<button onclick="agregar(${id})" class="${conf.colorBtn} font-bold text-xs px-3 py-1.5 rounded-lg transition">+ Combo</button>`;
        return;
    }

    const cant = carrito[id] ? carrito[id].cantidad : 0;
    if (cant === 0) {
        cont.innerHTML = `<button onclick="agregar(${id})" class="${conf.colorBtn} font-bold text-xs px-3 py-1.5 rounded-lg transition">+ Añadir</button>`;
    } else {
        cont.innerHTML = `
            <div class="flex items-center gap-1.5 bg-sky-500 text-black font-black rounded-lg px-2 py-1">
                <button onclick="restar(${id})" class="px-1.5 hover:opacity-70 text-sm">−</button>
                <span class="text-xs px-1">${cant}</span>
                <button onclick="agregar(${id})" class="px-1.5 hover:opacity-70 text-sm">+</button>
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

    // Validación estricta de stock para V8 y V12 antes de añadir
    if (item.requiereMotor === 'v8' && stockDisponiblePara('v8') < 1) {
        return mostrarAviso('Sin Stock de Motor V8', `Solo hay ${stockMotores.stock_v8 || 0} Motor(es) V8 disponibles en almacén. Pide a Dirección que rellene el stock.`, true);
    }
    if (item.requiereMotor === 'v12' && stockDisponiblePara('v12') < 1) {
        return mostrarAviso('Sin Stock de Motor V12', `Solo hay ${stockMotores.stock_v12 || 0} Motor(es) V12 disponibles en almacén. Pide a Dirección que rellene el stock.`, true);
    }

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
    document.querySelectorAll('.btn-desc').forEach(b => b.classList.remove('ring-2', 'ring-sky-400'));
    if (porcentaje > 0 && document.getElementById(`btn-${porcentaje}`)) {
        document.getElementById(`btn-${porcentaje}`).classList.add('ring-2', 'ring-sky-400');
    }
    actualizarCarrito();
}

function aplicarDescuentoManual() {
    if (modoPrecioFabrica) return mostrarAviso('No Permitido', 'No se aplican descuentos en modo fábrica.');
    const val = parseFloat(document.getElementById('inputDescuentoManual').value);
    if (isNaN(val) || val < 0 || val > 100) return mostrarAviso('Inválido', 'Ingresa entre 0% y 100%.');
    descuentoPorcentaje = val;
    document.querySelectorAll('.btn-desc').forEach(b => b.classList.remove('ring-2', 'ring-sky-400'));
    actualizarCarrito();
}

function actualizarCarrito() {
    const container = document.getElementById('carritoItems');
    const items = Object.values(carrito);
    let subtotalBruto = 0, totalDescuento = 0, totalCantidad = 0;

    if (items.length === 0) {
        container.innerHTML = '<p class="text-xs text-slate-500 italic py-4 text-center">Aún no seleccionas piezas.</p>';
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
            if (item.id === 7) badgeEspecial = '<span class="text-[9px] bg-amber-500/15 text-amber-300 border border-amber-500/30 px-1.5 py-0.5 rounded font-bold uppercase">Fijo</span>';
            else if (item.noDescuento) badgeEspecial = '<span class="text-[9px] bg-blue-500/15 text-blue-300 border border-blue-500/30 px-1.5 py-0.5 rounded font-bold uppercase">Mano Obra</span>';

            const itemKey = item.internalKey || item.id;
            return `
                <div class="flex justify-between items-center gap-2 text-xs surface-subtle p-2 rounded-xl">
                    <div class="flex items-center gap-2 min-w-0">
                        ${renderThumbPieza(item, 'mini')}
                        <div class="min-w-0">
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <h4 class="font-bold text-slate-100 text-xs truncate">${item.nombre}</h4>
                                ${badgeEspecial}
                            </div>
                            <p class="text-[11px] text-slate-400">
                                ${item.cantidad} × $${precioUnitario.toLocaleString()}
                                ${pctLinea > 0 ? `<span class="text-rose-400 font-semibold ml-1">(-${pctLinea}%)</span>` : ''}
                            </p>
                        </div>
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                        <div class="text-right">
                            ${pctLinea > 0 ? `<div class="text-[10px] text-slate-500 line-through">$${subtotalLinea.toLocaleString()}</div>` : ''}
                            <span class="font-bold ${item.noDescuento ? 'text-amber-300' : 'text-sky-400'}">$${totalLinea.toLocaleString()}</span>
                        </div>
                        <button onclick="eliminar('${itemKey}')" class="text-slate-500 hover:text-rose-400 text-xs px-1">✕</button>
                    </div>
                </div>
            `;
        }).join('');
    }

    const totalFinal = subtotalBruto - totalDescuento;
    document.getElementById('cantItems').textContent = totalCantidad;
    document.getElementById('labelSubtotal').textContent = modoPrecioFabrica ? 'Subtotal (Fábrica)' : 'Subtotal';
    document.getElementById('subtotalText').textContent = `$${subtotalBruto.toLocaleString()}`;

    if (totalDescuento > 0) {
        document.getElementById('filaDescuento').classList.remove('hidden');
        document.getElementById('descPorcentajeText').textContent = descuentoPorcentaje;
        document.getElementById('descuentoMontoText').textContent = `-$${totalDescuento.toLocaleString()}`;
        document.getElementById('totalAntesTachado').classList.remove('hidden');
        document.getElementById('totalAntesTachado').textContent = `$${subtotalBruto.toLocaleString()}`;
    } else {
        document.getElementById('filaDescuento').classList.add('hidden');
        document.getElementById('totalAntesTachado').classList.add('hidden');
    }

    document.getElementById('totalVentaText').textContent = `$${totalFinal.toLocaleString()}`;
    document.getElementById('nombreClienteText').textContent = document.getElementById('nombreCliente').value || '--';
}

document.getElementById('nombreCliente').addEventListener('input', (e) => {
    document.getElementById('nombreClienteText').textContent = e.target.value || '--';
});

async function realizarOrden() {
    const items = Object.values(carrito);
    const cliente = document.getElementById('nombreCliente').value.trim();
    const btn = document.getElementById('btnRealizarOrden');

    if (!usuarioActual) return mostrarAviso('Acceso Requerido', 'Inicia sesión primero.');
    if (items.length === 0) return mostrarAviso('Orden Vacía', 'Selecciona al menos un producto o combo.');
    if (!cliente) return mostrarAviso('Falta Cliente', 'Ingresa el nombre del cliente.');

    // Verificación previa de stock en cliente
    const enCarrito = contarMotoresEnCarrito();
    if (enCarrito.v8 > (Number(stockMotores.stock_v8) || 0)) {
        return mostrarAviso('Stock V8 Insuficiente', `Necesitas ${enCarrito.v8} V8 y solo hay ${stockMotores.stock_v8 || 0} en almacén.`, true);
    }
    if (enCarrito.v12 > (Number(stockMotores.stock_v12) || 0)) {
        return mostrarAviso('Stock V12 Insuficiente', `Necesitas ${enCarrito.v12} V12 y solo hay ${stockMotores.stock_v12 || 0} en almacén.`, true);
    }

    btn.disabled = true;
    btn.textContent = 'Registrando...';

    try {
        const res = await apiFetch('/api/facturas', {
            method: 'POST',
            body: JSON.stringify({
                cliente,
                items,
                descuento_porcentaje: modoPrecioFabrica ? 0 : descuentoPorcentaje,
                es_precio_fabrica: modoPrecioFabrica
            })
        });

        const data = await res.json();
        if (res.ok) {
            lanzarConfeti({ particleCount: 75, spread: 70, origin: { y: 0.6 } });

            document.getElementById('modalTitulo').textContent = `Orden #${data.id} Registrada`;
            document.getElementById('modalSubtitulo').textContent = `Cliente: ${cliente}${data.es_precio_fabrica ? ' (Precio Fábrica)' : ''}`;
            document.getElementById('modalTotal').textContent = `$${data.total.toLocaleString()}`;
            document.getElementById('modalPorcentajeComision').textContent = data.porcentaje_aplicado;
            document.getElementById('modalComision').textContent = `$${data.comision.toLocaleString()}`;
            document.getElementById('modalExito').classList.remove('hidden');

            if (data.stock_v8 !== undefined && data.stock_v12 !== undefined) {
                stockMotores = { stock_v8: data.stock_v8, stock_v12: data.stock_v12 };
                actualizarIndicadorStockCalculadora();
            }

            usuarioActual.puntos = (usuarioActual.puntos || 0) + (data.puntos_ganados || 1);
            invalidarCacheTabs('top', 'historial', 'admin', 'almacen');
            actualizarVistaUsuario();

            limpiarCarrito();
            seleccionarConvenio(null);
            descuentoPorcentaje = 0;
            modoPrecioFabrica = false;
            const chk = document.getElementById('checkPrecioFabrica');
            if (chk) chk.checked = false;
            document.getElementById('seccionDescuentosContenedor').classList.remove('opacity-40', 'pointer-events-none');
            document.getElementById('nombreCliente').value = '';
            document.getElementById('nombreClienteText').textContent = '--';
            document.getElementById('inputDescuentoManual').value = '';
            document.querySelectorAll('.btn-desc').forEach(b => b.classList.remove('ring-2', 'ring-sky-400'));
        } else {
            mostrarAviso('Stock / Orden Rechazada', data.error || 'No se pudo completar la orden.', true);
            cargarStockMotores();
        }
    } catch {
        mostrarAviso('Error de Conexión', 'No se pudo comunicar con el servidor.', true);
    } finally {
        btn.disabled = false;
        btn.textContent = 'Completar Orden';
    }
}

// ==========================================
// TIENDA DE PUNTOS
// ==========================================
function renderTienda() {
    const container = document.getElementById('contenedorTiendaProductos');
    if (!container) return;

    container.innerHTML = catalogo
        .filter(item => item.id !== 99)
        .map(item => {
            const costoPuntos = Math.max(1, Math.floor(item.costo / 600));
            const badgeCombo = item.esCombo ? '<span class="ml-1 text-[9px] bg-amber-500/15 text-amber-300 px-1.5 py-0.5 rounded font-bold">COMBO</span>' : '';
            const nombreEsc = item.nombre.replace(/'/g, "\\'");
            return `
                <div class="surface-subtle p-4 rounded-xl flex flex-col justify-between hover:border-fuchsia-500/45 transition">
                    <div>
                        ${renderThumbPieza(item, 'tienda')}
                        <span class="text-[10px] font-bold text-fuchsia-400 uppercase tracking-wider">${item.categoria}</span>
                        <h4 class="font-bold text-white text-sm leading-snug mt-0.5">${item.nombre} ${badgeCombo}</h4>
                        <p class="text-[11px] text-slate-400 mt-1">Ref: $${item.venta.toLocaleString()}</p>
                    </div>
                    <button onclick="pedirItemTienda('${nombreEsc}', ${costoPuntos})" class="mt-3.5 w-full bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-bold py-2 rounded-lg text-xs uppercase transition">
                        Canjear · 🪙 ${costoPuntos} Pts
                    </button>
                </div>
            `;
        }).join('');
}

async function pedirItemTienda(item_nombre, costo_puntos) {
    if (!confirm(`¿Canjear 🪙 ${costo_puntos} Pts por ${item_nombre}?`)) return;
    const res = await apiFetch('/api/pedidos-puntos', {
        method: 'POST',
        body: JSON.stringify({ item_nombre, costo_puntos })
    });
    const data = await res.json();
    if (res.ok) {
        mostrarAviso('Solicitud Enviada', 'Tu canje fue registrado para entrega por Dirección.');
        usuarioActual.puntos -= costo_puntos;
        invalidarCacheTabs('top', 'admin');
        actualizarVistaUsuario();
    } else mostrarAviso('Error', data.error, true);
}