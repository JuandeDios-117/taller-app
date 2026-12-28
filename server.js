const express = require('express');
const http = require('http');
const compression = require('compression');
const { Server } = require('socket.io');
const path = require('path');

const db = require('./database');
const { registerAuthRoutes, setSessionCookie } = require('./discordAuth');
const { limpiarId, sincronizarUsuarioConDiscord } = require('./discordBot');
const { CATALOGO_RANGOS, deducirClaveRango, obtenerUsuariosBaseSegura, procesarTablaAscensosEnCorte } = require('./ascensosService');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.set('trust proxy', 1);
app.use(compression());
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ limit: '15mb', extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.static(__dirname));

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'), (err) => {
        if (err) res.sendFile(path.join(__dirname, 'index.html'));
    });
});

app.get('/ping', (req, res) => res.status(200).send('OK'));

// ==========================================
// SOCKET.IO
// ==========================================
const onlineSockets = new Map();

function emitirUsuariosOnline() {
    const mapaUnicos = new Map();
    for (const u of onlineSockets.values()) mapaUnicos.set(u.id, u);
    io.emit('online_users_update', Array.from(mapaUnicos.values()));
}

function notificarCambioGlobal(evento, data = {}) {
    io.emit('db_update', { evento, ...data });
}

io.on('connection', (socket) => {
    socket.on('user_connected', async (userData) => {
        if (!userData || !userData.id) return;
        const uid = Number(userData.id);
        let avatarFinal = userData.avatar || null;
        let nombreFinal = userData.nombre;

        try {
            const resUser = await db.execute({ sql: "SELECT nombre, avatar FROM usuarios WHERE id = ?", args: [uid] });
            if (resUser.rows[0]) {
                if (resUser.rows[0].avatar) avatarFinal = resUser.rows[0].avatar;
                else if (avatarFinal) {
                    await db.execute({ sql: "UPDATE usuarios SET avatar = ? WHERE id = ?", args: [avatarFinal, uid] });
                }
                if (resUser.rows[0].nombre) nombreFinal = resUser.rows[0].nombre;
            }
        } catch {}

        onlineSockets.set(socket.id, {
            id: uid,
            nombre: nombreFinal,
            usuario: userData.usuario,
            rol: userData.rol,
            comision_porcentaje: userData.comision_porcentaje,
            avatar: avatarFinal
        });
        emitirUsuariosOnline();
    });

    socket.on('disconnect', () => {
        if (onlineSockets.has(socket.id)) {
            onlineSockets.delete(socket.id);
            emitirUsuariosOnline();
        }
    });
});

registerAuthRoutes(app, notificarCambioGlobal);

// ==========================================
// VINCULACIÓN Y SINCRONIZACIÓN CON BOT DISCORD (ADMIN)
// ==========================================
app.put('/api/usuarios/:id/vincular-discord', async (req, res) => {
    const uid = Number(req.params.id);
    const discordId = limpiarId(req.body.discord_id);
    const forzar = Boolean(req.body.forzar);

    try {
        // Si lo dejan vacío, solo desvincula
        if (!discordId) {
            await db.execute({ sql: "UPDATE usuarios SET discord_id = NULL WHERE id = ?", args: [uid] });
            try { await db.execute({ sql: "UPDATE ascensos_datos SET discord_id = '' WHERE usuario_id = ?", args: [uid] }); } catch {}
            notificarCambioGlobal('ascensos_actualizados');
            return res.json({ message: "Discord desvinculado de esta cuenta." });
        }

        // Verificar si ese Discord ID ya está asignado a otra cuenta
        const conflicto = await db.execute({
            sql: "SELECT id, nombre, usuario FROM usuarios WHERE discord_id = ? AND id != ?",
            args: [discordId, uid]
        });

        if (conflicto.rows.length > 0) {
            if (!forzar) {
                return res.status(409).json({
                    conflicto: true,
                    otro_usuario: conflicto.rows[0],
                    error: `Ese Discord ID ya está vinculado a "${conflicto.rows[0].nombre}" (@${conflicto.rows[0].usuario}).`
                });
            }
            // Reasignar limpiamente al usuario seleccionado
            const otroId = Number(conflicto.rows[0].id);
            await db.execute({ sql: "UPDATE usuarios SET discord_id = NULL WHERE id = ?", args: [otroId] });
            try { await db.execute({ sql: "UPDATE ascensos_datos SET discord_id = '' WHERE usuario_id = ?", args: [otroId] }); } catch {}
        }

        await db.execute({ sql: "UPDATE usuarios SET discord_id = ? WHERE id = ?", args: [discordId, uid] });
        await db.execute({
            sql: `INSERT INTO ascensos_datos (usuario_id, discord_id) VALUES (?, ?)
                  ON CONFLICT(usuario_id) DO UPDATE SET discord_id = excluded.discord_id`,
            args: [uid, discordId]
        });

        // Traer apodo del servidor, foto y rango usando el Bot inmediatamente
        const syncRes = await sincronizarUsuarioConDiscord(uid, { forzar: true, notificarCambioGlobal });
        res.json({
            message: syncRes.ok
                ? `Vinculado y sincronizado: ${syncRes.nombre} (Rango: ${syncRes.rango_detectado.toUpperCase()}).`
                : `Discord ID guardado. Nota del Bot: ${syncRes.razon}`,
            sync: syncRes
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/usuarios/:id/sincronizar-discord', async (req, res) => {
    try {
        const syncRes = await sincronizarUsuarioConDiscord(Number(req.params.id), { forzar: true, notificarCambioGlobal });
        if (!syncRes.ok) return res.status(400).json({ error: syncRes.razon });
        res.json({ message: `Sincronizado: ${syncRes.nombre} (${syncRes.rango_detectado.toUpperCase()})`, sync: syncRes });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/discord/sincronizar-todos', async (req, res) => {
    try {
        const usuarios = await obtenerUsuariosBaseSegura();
        let exitosos = 0;
        let fallidos = 0;

        for (const u of usuarios) {
            if (!u.discord_id) continue;
            const r = await sincronizarUsuarioConDiscord(u.id, { forzar: true, notificarCambioGlobal });
            if (r.ok) exitosos++;
            else fallidos++;
        }

        res.json({ message: `Sincronización completada: ${exitosos} actualizados, ${fallidos} sin cambios/error.` });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ==========================================
// FOTOS DE COMPONENTES / PIEZAS DEL CATÁLOGO
// ==========================================
app.get('/api/piezas/imagenes', async (req, res) => {
    try {
        const result = await db.execute("SELECT pieza_id, imagen_url FROM piezas_imagenes");
        const mapa = {};
        result.rows.forEach(r => { mapa[String(r.pieza_id)] = r.imagen_url; });
        res.json(mapa);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/piezas/:id/imagen', async (req, res) => {
    const piezaId = Number(req.params.id);
    const imagenUrl = (req.body.imagen_url || '').trim();
    if (!piezaId || !imagenUrl) return res.status(400).json({ error: "Falta pieza o imagen." });
    try {
        await db.execute({
            sql: "INSERT OR REPLACE INTO piezas_imagenes (pieza_id, imagen_url, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)",
            args: [piezaId, imagenUrl]
        });
        notificarCambioGlobal('piezas_imagenes_actualizadas');
        res.json({ message: "Foto de pieza guardada." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/piezas/:id/imagen', async (req, res) => {
    try {
        await db.execute({ sql: "DELETE FROM piezas_imagenes WHERE pieza_id = ?", args: [Number(req.params.id)] });
        notificarCambioGlobal('piezas_imagenes_actualizadas');
        res.json({ message: "Foto de pieza eliminada." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ==========================================
// DISCORD CONFIG & ASCENSOS
// ==========================================
app.get('/api/discord/config', async (req, res) => {
    try {
        const result = await db.execute("SELECT clave, valor FROM discord_config");
        const config = {};
        result.rows.forEach(r => { config[r.clave] = r.valor || ''; });
        res.json({ config });
    } catch { res.json({ config: {} }); }
});

app.put('/api/discord/config', async (req, res) => {
    try {
        for (const [clave, valor] of Object.entries(req.body || {})) {
            await db.execute({
                sql: "INSERT OR REPLACE INTO discord_config (clave, valor) VALUES (?, ?)",
                args: [clave, (valor || '').toString().trim()]
            });
        }
        notificarCambioGlobal('discord_config_actualizada');
        res.json({ message: "Configuración de Discord guardada." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/ascensos/plantilla', async (req, res) => {
    try {
        const usuarios = await obtenerUsuariosBaseSegura();
        const mapaExtra = {};
        try {
            const extraRes = await db.execute("SELECT * FROM ascensos_datos");
            extraRes.rows.forEach(r => { mapaExtra[Number(r.usuario_id)] = r; });
        } catch {}

        const plantilla = usuarios.map(u => {
            const extra = mapaExtra[Number(u.id)] || {};
            const claveActual = deducirClaveRango(u.rol, u.comision_porcentaje);
            return {
                ...u,
                discord_id: extra.discord_id || u.discord_id || '',
                rango_actual_clave: claveActual,
                rango_postular: (extra.rango_postular && CATALOGO_RANGOS[extra.rango_postular]) ? extra.rango_postular : claveActual,
                estado_laboral: extra.estado_laboral || 'Activo'
            };
        });
        res.json(plantilla);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/ascensos/actualizar-fila', async (req, res) => {
    const { usuario_id, discord_id, rango_actual_clave, rango_postular_clave, estado_laboral } = req.body;
    if (!usuario_id) return res.status(400).json({ error: "Falta usuario_id" });

    try {
        const userRes = await db.execute({ sql: "SELECT id, rol, comision_porcentaje FROM usuarios WHERE id = ?", args: [usuario_id] });
        if (userRes.rows.length === 0) return res.status(404).json({ error: "Trabajador no encontrado." });

        const u = userRes.rows[0];
        let nuevaComision = u.comision_porcentaje;
        let nuevoRol = u.rol;

        if (rango_actual_clave && CATALOGO_RANGOS[rango_actual_clave] && rango_actual_clave !== 'ciudadano') {
            nuevaComision = CATALOGO_RANGOS[rango_actual_clave].comision;
            if (rango_actual_clave === 'jefe') nuevoRol = 'jefe';
            else if (rango_actual_clave === 'subjefe' && nuevoRol === 'empleado') nuevoRol = 'admin';
            else if (nuevoRol === 'jefe' && rango_actual_clave !== 'jefe') nuevoRol = 'admin';

            await db.execute({ sql: "UPDATE usuarios SET comision_porcentaje = ?, rol = ? WHERE id = ?", args: [nuevaComision, nuevoRol, usuario_id] });
        }

        const discordLimpio = limpiarId(discord_id);
        if (discordLimpio) {
            try { await db.execute({ sql: "UPDATE usuarios SET discord_id = ? WHERE id = ?", args: [discordLimpio, usuario_id] }); } catch {}
        }

        await db.execute({
            sql: "INSERT OR REPLACE INTO ascensos_datos (usuario_id, discord_id, rango_postular, estado_laboral) VALUES (?, ?, ?, ?)",
            args: [Number(usuario_id), discordLimpio, rango_postular_clave || deducirClaveRango(nuevoRol, nuevaComision), estado_laboral || 'Activo']
        });

        notificarCambioGlobal('usuario_modificado', { usuario_id: Number(usuario_id), comision_porcentaje: nuevaComision, rol: nuevoRol });
        notificarCambioGlobal('ascensos_actualizados');
        notificarCambioGlobal('top_actualizado');
        res.json({ message: "Fila guardada." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/ascensos/aplicar-ahora', async (req, res) => {
    try {
        const resultado = await procesarTablaAscensosEnCorte(req.body.usuario_nombre || 'Admin', notificarCambioGlobal);
        res.json({ message: `Ascensos aplicados: ${resultado.aplicados} | Bajas (Ciudadano): ${resultado.eliminados}.`, ...resultado });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ==========================================
// CONVENIOS, AUTH CLÁSICO Y ALMACÉN
// ==========================================
app.get('/api/convenios', async (req, res) => {
    try { res.json((await db.execute("SELECT * FROM convenios_facciones ORDER BY faccion ASC")).rows); }
    catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/convenios', async (req, res) => {
    const { faccion, porcentaje, usuario_nombre } = req.body;
    if (!faccion || isNaN(porcentaje) || porcentaje <= 0) return res.status(400).json({ error: "Datos del convenio inválidos." });
    try {
        await db.execute({
            sql: "INSERT OR REPLACE INTO convenios_facciones (faccion, porcentaje, usuario_nombre) VALUES (?, ?, ?)",
            args: [faccion.toUpperCase().trim(), Number(porcentaje), usuario_nombre || 'Admin']
        });
        notificarCambioGlobal('convenios_actualizados');
        res.json({ message: "Convenio registrado." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/convenios/:id', async (req, res) => {
    try {
        await db.execute({ sql: "DELETE FROM convenios_facciones WHERE id = ?", args: [req.params.id] });
        notificarCambioGlobal('convenios_actualizados');
        res.json({ message: "Convenio eliminado." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/register', async (req, res) => {
    const { nombre, usuario, password } = req.body;
    if (!nombre || !usuario || !password) return res.status(400).json({ error: "Faltan campos por llenar." });
    try {
        const checkUser = await db.execute("SELECT COUNT(*) as total FROM usuarios");
        const esPrimero = Number(checkUser.rows[0].total) === 0;
        const rolInicial = esPrimero ? 'jefe' : 'empleado';
        const comisionInicial = esPrimero ? 0 : 30;
        const result = await db.execute({
            sql: "INSERT INTO usuarios (nombre, usuario, password, comision_porcentaje, rol, puntos) VALUES (?, ?, ?, ?, ?, 0)",
            args: [nombre, usuario.trim().toLowerCase(), password, comisionInicial, rolInicial]
        });
        notificarCambioGlobal('nuevo_usuario');
        res.json({ id: Number(result.lastInsertRowid), nombre, usuario, comision_porcentaje: comisionInicial, rol: rolInicial, puntos: 0, avatar: null });
    } catch (err) {
        if (err.message?.includes('UNIQUE')) return res.status(400).json({ error: "El nombre de usuario ya está registrado." });
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/login', async (req, res) => {
    const { usuario, password } = req.body;
    const userClean = (usuario || '').trim().toLowerCase();
    try {
        const result = await db.execute({
            sql: `SELECT id, nombre, usuario, COALESCE(rol, 'empleado') as rol,
                         COALESCE(comision_porcentaje, 30) as comision_porcentaje,
                         COALESCE(puntos, 0) as puntos, avatar, discord_id,
                         COALESCE(created_at, CURRENT_TIMESTAMP) as created_at
                  FROM usuarios WHERE usuario = ? AND password = ?`,
            args: [userClean, password]
        });
        if (result.rows.length === 0) return res.status(401).json({ error: "Usuario o contraseña incorrectos." });
        const user = result.rows[0];
        if (user.discord_id) {
            await sincronizarUsuarioConDiscord(user.id, { forzar: false, notificarCambioGlobal }).catch(() => {});
        }
        const refreshed = (await db.execute({
            sql: `SELECT id, nombre, usuario, COALESCE(rol, 'empleado') as rol,
                         COALESCE(comision_porcentaje, 30) as comision_porcentaje,
                         COALESCE(puntos, 0) as puntos, avatar, discord_id,
                         COALESCE(created_at, CURRENT_TIMESTAMP) as created_at
                  FROM usuarios WHERE id = ?`,
            args: [user.id]
        })).rows[0] || user;

        setSessionCookie(req, res, refreshed.id);
        res.json(refreshed);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/almacen/estado', async (req, res) => {
    try {
        const estadoRes = await db.execute("SELECT * FROM taller_estado WHERE id = 1");
        const movsRes = await db.execute("SELECT * FROM movimientos_capital ORDER BY fecha DESC LIMIT 30");
        res.json({ estado: estadoRes.rows[0] || { capital: 0, stock_v8: 0, stock_v12: 0 }, movimientos: movsRes.rows });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/almacen/ingresar-capital', async (req, res) => {
    const { monto, descripcion, usuario_nombre } = req.body;
    const montoNum = parseFloat(monto);
    if (isNaN(montoNum) || montoNum <= 0) return res.status(400).json({ error: "Ingresa un monto válido." });
    try {
        await db.execute({ sql: "UPDATE taller_estado SET capital = capital + ? WHERE id = 1", args: [montoNum] });
        await db.execute({
            sql: "INSERT INTO movimientos_capital (tipo, descripcion, monto, usuario_nombre) VALUES ('ingreso_capital', ?, ?, ?)",
            args: [descripcion || 'Inyección de Capital', montoNum, usuario_nombre || 'Admin']
        });
        notificarCambioGlobal('almacen_actualizado');
        res.json({ message: "Capital ingresado correctamente." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/almacen/comprar-motor', async (req, res) => {
    const { tipo_motor, cantidad, usuario_nombre } = req.body;
    const cant = parseInt(cantidad);
    if (isNaN(cant) || cant <= 0) return res.status(400).json({ error: "Cantidad inválida." });
    const costoTotal = (tipo_motor === 'v12' ? 300000 : 40000) * cant;
    try {
        const estado = (await db.execute("SELECT capital FROM taller_estado WHERE id = 1")).rows[0];
        if (!estado || estado.capital < costoTotal) return res.status(400).json({ error: `Capital insuficiente. Se requieren $${costoTotal.toLocaleString()}` });
        const col = tipo_motor === 'v12' ? 'stock_v12' : 'stock_v8';
        await db.execute({ sql: `UPDATE taller_estado SET capital = capital - ?, ${col} = ${col} + ? WHERE id = 1`, args: [costoTotal, cant] });
        await db.execute({ sql: "INSERT INTO movimientos_capital (tipo, descripcion, monto, usuario_nombre) VALUES (?, ?, ?, ?)", args: [`compra_${tipo_motor}`, `Compra de ${cant}x Motor ${tipo_motor.toUpperCase()} a Fábrica`, -costoTotal, usuario_nombre || 'Admin'] });
        notificarCambioGlobal('almacen_actualizado');
        res.json({ message: `Comprados ${cant}x Motores ${tipo_motor.toUpperCase()} con éxito.` });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/almacen/ajuste-manual', async (req, res) => {
    const capNum = parseFloat(req.body.capital);
    const v8Num = parseInt(req.body.stock_v8);
    const v12Num = parseInt(req.body.stock_v12);
    if (isNaN(capNum) || isNaN(v8Num) || isNaN(v12Num) || capNum < 0 || v8Num < 0 || v12Num < 0) return res.status(400).json({ error: "Valores numéricos inválidos." });
    try {
        await db.execute({ sql: "UPDATE taller_estado SET capital = ?, stock_v8 = ?, stock_v12 = ? WHERE id = 1", args: [capNum, v8Num, v12Num] });
        await db.execute({ sql: "INSERT INTO movimientos_capital (tipo, descripcion, monto, usuario_nombre) VALUES ('ajuste_manual', ?, 0, ?)", args: [`Ajuste manual: Cap: $${capNum.toLocaleString()} | V8: ${v8Num} | V12: ${v12Num}`, req.body.usuario_nombre || 'Admin'] });
        notificarCambioGlobal('almacen_actualizado');
        res.json({ message: "Inventario y capital actualizados." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ==========================================
// USUARIOS, FACTURAS, TOP Y TIENDA
// ==========================================
app.get('/api/usuarios', async (req, res) => {
    try { res.json(await obtenerUsuariosBaseSegura()); }
    catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/usuarios/modificar', async (req, res) => {
    const { usuario_id, comision_porcentaje, rol, puntos } = req.body;
    try {
        await db.execute({ sql: "UPDATE usuarios SET comision_porcentaje = ?, rol = ?, puntos = ? WHERE id = ?", args: [comision_porcentaje, rol, Number(puntos) || 0, usuario_id] });
        try { await db.execute({ sql: "UPDATE ascensos_datos SET rango_postular = ? WHERE usuario_id = ?", args: [deducirClaveRango(rol, comision_porcentaje), usuario_id] }); } catch {}
        notificarCambioGlobal('usuario_modificado', { usuario_id: Number(usuario_id), comision_porcentaje, rol, puntos: Number(puntos) || 0 });
        notificarCambioGlobal('top_actualizado');
        notificarCambioGlobal('ascensos_actualizados');
        res.json({ message: "Usuario actualizado." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/usuarios/:id', async (req, res) => {
    const id = req.params.id;
    try {
        await db.execute({ sql: "DELETE FROM facturas WHERE usuario_id = ?", args: [id] });
        await db.execute({ sql: "DELETE FROM pedidos_puntos WHERE usuario_id = ?", args: [id] });
        try { await db.execute({ sql: "DELETE FROM ascensos_datos WHERE usuario_id = ?", args: [id] }); } catch {}
        await db.execute({ sql: "DELETE FROM usuarios WHERE id = ?", args: [id] });
        notificarCambioGlobal('usuario_eliminado', { usuario_id: Number(id) });
        notificarCambioGlobal('top_actualizado');
        notificarCambioGlobal('ascensos_actualizados');
        res.json({ message: "Cuenta eliminada correctamente." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/usuarios/:id/avatar', async (req, res) => {
    try {
        await db.execute({ sql: "UPDATE usuarios SET avatar = ? WHERE id = ?", args: [req.body.avatar, req.params.id] });
        notificarCambioGlobal('avatar_actualizado');
        notificarCambioGlobal('top_actualizado');
        res.json({ message: "Avatar guardado globalmente." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/facturas', async (req, res) => {
    const { usuario_id, cliente, items, descuento_porcentaje, es_precio_fabrica } = req.body;
    if (!usuario_id) return res.status(400).json({ error: "Debes iniciar sesión primero." });
    if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ error: "No hay productos en la orden." });

    try {
        const userRes = await db.execute({ sql: "SELECT nombre, COALESCE(rol, 'empleado') as rol, COALESCE(comision_porcentaje, 30) as comision FROM usuarios WHERE id = ?", args: [usuario_id] });
        if (userRes.rows.length === 0) return res.status(400).json({ error: "Usuario no encontrado." });
        const user = userRes.rows[0];

        const aplicarFabrica = es_precio_fabrica && (user.rol === 'admin' || user.rol === 'jefe');
        const pctDescuento = aplicarFabrica ? 0 : Math.max(0, Math.min(100, Number(descuento_porcentaje) || 0));

        let v8Necesarios = 0, v12Necesarios = 0;
        items.forEach(i => { if (i.id === 8) v8Necesarios += i.cantidad; if (i.id === 7) v12Necesarios += i.cantidad; });

        const estado = (await db.execute("SELECT stock_v8, stock_v12 FROM taller_estado WHERE id = 1")).rows[0] || { stock_v8: 0, stock_v12: 0 };
        if (v12Necesarios > 0 && estado.stock_v12 < v12Necesarios) return res.status(400).json({ error: `Almacén insuficiente: Se requieren ${v12Necesarios} Motor(es) V12.` });

        let total_cliente = 0, coste_fabrica_total = 0, subtotal_bruto = 0;
        const itemsDetallados = items.map(item => {
            const precioBase = aplicarFabrica ? item.costo : item.venta;
            const subtotalLinea = precioBase * item.cantidad;
            coste_fabrica_total += item.costo * item.cantidad;
            subtotal_bruto += subtotalLinea;

            const admiteDescuento = !aplicarFabrica && !item.noDescuento && item.id !== 7 && pctDescuento > 0;
            const pctLinea = admiteDescuento ? pctDescuento : 0;
            const descuentoMontoLinea = subtotalLinea * (pctLinea / 100);
            const totalFinalLinea = subtotalLinea - descuentoMontoLinea;
            total_cliente += totalFinalLinea;
            return { ...item, precioCobrado: precioBase, subtotalLinea, descuentoPorcentajeLinea: pctLinea, descuentoMontoLinea, totalFinalLinea };
        });

        const ganancia_neta = total_cliente - coste_fabrica_total;
        const comision_empleado = ganancia_neta > 0 ? ganancia_neta * (user.comision / 100) : 0;
        const fechaLocalMx = new Date().toLocaleString('sv', { timeZone: 'America/Mexico_City' }).replace('T', ' ');

        const insertRes = await db.execute({
            sql: `INSERT INTO facturas (usuario_id, cliente, total_cliente, coste_fabrica_total, ganancia_neta, comision_empleado, descuento_porcentaje, items_json, fecha)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [usuario_id, cliente || 'Cliente General', total_cliente, coste_fabrica_total, ganancia_neta, comision_empleado, pctDescuento, JSON.stringify(itemsDetallados), fechaLocalMx]
        });

        const facturaId = Number(insertRes.lastInsertRowid);
        const puntosGanados = Math.floor(ganancia_neta / 50000) || 1;
        await db.execute({ sql: "UPDATE usuarios SET puntos = COALESCE(puntos, 0) + ? WHERE id = ?", args: [puntosGanados, usuario_id] });

        if (v8Necesarios > 0 || v12Necesarios > 0) {
            const descV8 = Math.min(estado.stock_v8, v8Necesarios);
            await db.execute({ sql: "UPDATE taller_estado SET stock_v8 = stock_v8 - ?, stock_v12 = stock_v12 - ? WHERE id = 1", args: [descV8, v12Necesarios] });
            await db.execute({ sql: "INSERT INTO movimientos_capital (tipo, descripcion, monto, usuario_nombre) VALUES ('despacho_almacen', ?, 0, ?)", args: [`Salida Orden #${facturaId} (Cliente: ${cliente}): ${v8Necesarios > 0 ? v8Necesarios + 'x V8 ' : ''}${v12Necesarios > 0 ? v12Necesarios + 'x V12' : ''}`, user.nombre] });
        }

        notificarCambioGlobal('nueva_factura', { usuario_nombre: user.nombre, cliente: cliente || 'Cliente General', total: total_cliente, items: itemsDetallados });
        notificarCambioGlobal('top_actualizado');
        res.json({ id: facturaId, subtotal: subtotal_bruto, total: total_cliente, comision: comision_empleado, porcentaje_aplicado: user.comision, puntos_ganados: puntosGanados, es_precio_fabrica: aplicarFabrica });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/facturas/:id/transferir', async (req, res) => {
    try {
        const userRes = await db.execute({ sql: "SELECT COALESCE(comision_porcentaje, 30) as comision FROM usuarios WHERE id = ?", args: [req.body.nuevo_usuario_id] });
        if (userRes.rows.length === 0) return res.status(404).json({ error: "Trabajador destino no existe." });
        const factRes = await db.execute({ sql: "SELECT ganancia_neta FROM facturas WHERE id = ?", args: [req.params.id] });
        if (factRes.rows.length === 0) return res.status(404).json({ error: "La factura no existe." });
        const ganancia = factRes.rows[0].ganancia_neta;
        const nuevaComision = ganancia > 0 ? ganancia * (userRes.rows[0].comision / 100) : 0;
        await db.execute({ sql: "UPDATE facturas SET usuario_id = ?, comision_empleado = ? WHERE id = ?", args: [req.body.nuevo_usuario_id, nuevaComision, req.params.id] });
        notificarCambioGlobal('factura_transferida');
        notificarCambioGlobal('top_actualizado');
        res.json({ message: "Factura transferida con éxito." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/facturas/:id', async (req, res) => {
    try {
        await db.execute({ sql: "DELETE FROM facturas WHERE id = ?", args: [req.params.id] });
        notificarCambioGlobal('factura_eliminada');
        notificarCambioGlobal('top_actualizado');
        res.json({ message: "Factura eliminada correctamente." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/admin/reiniciar-semana', async (req, res) => {
    try {
        await db.execute("DELETE FROM facturas");
        const ascensos = await procesarTablaAscensosEnCorte(req.body.usuario_nombre || 'Admin', notificarCambioGlobal);
        await db.execute({
            sql: "INSERT INTO movimientos_capital (tipo, descripcion, monto, usuario_nombre) VALUES ('corte_semanal', ?, 0, ?)",
            args: [`Reinicio semanal: facturas liquidadas. Ascensos: ${ascensos.aplicados}, Bajas: ${ascensos.eliminados}.`, req.body.usuario_nombre || 'Admin']
        });
        notificarCambioGlobal('reinicio_semana');
        notificarCambioGlobal('top_actualizado');
        res.json({ message: "Semana reiniciada correctamente.", ascensos });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/mis-facturas/:usuario_id', async (req, res) => {
    try { res.json((await db.execute({ sql: "SELECT * FROM facturas WHERE usuario_id = ? ORDER BY fecha DESC LIMIT 60", args: [req.params.usuario_id] })).rows); }
    catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/admin/todas-facturas', async (req, res) => {
    try {
        res.json((await db.execute(`SELECT f.*, u.nombre as trabajador_nombre, u.usuario as trabajador_usuario, u.avatar as trabajador_avatar
                                    FROM facturas f JOIN usuarios u ON f.usuario_id = u.id ORDER BY f.fecha DESC LIMIT 80`)).rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/top-trabajadores', async (req, res) => {
    try {
        res.json((await db.execute(`
            SELECT u.id, u.nombre, u.usuario, COALESCE(u.rol, 'empleado') as rol,
                   COALESCE(u.comision_porcentaje, 30) as comision_porcentaje,
                   COALESCE(u.puntos, 0) as puntos, u.avatar, u.discord_id,
                   COALESCE(u.created_at, CURRENT_TIMESTAMP) as created_at,
                   COUNT(f.id) as total_facturas, COALESCE(SUM(f.total_cliente), 0) as total_vendido,
                   COALESCE(SUM(f.ganancia_neta), 0) as ganancia_generada, COALESCE(SUM(f.comision_empleado), 0) as comision_ganada
            FROM usuarios u LEFT JOIN facturas f ON u.id = f.usuario_id
            GROUP BY u.id ORDER BY ganancia_generada DESC
        `)).rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/pedidos-puntos', async (req, res) => {
    try { res.json((await db.execute("SELECT p.*, u.nombre as trabajador_nombre FROM pedidos_puntos p JOIN usuarios u ON p.usuario_id = u.id ORDER BY p.fecha DESC")).rows); }
    catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/pedidos-puntos', async (req, res) => {
    const { usuario_id, item_nombre, costo_puntos } = req.body;
    try {
        const userRes = await db.execute({ sql: "SELECT COALESCE(puntos, 0) as puntos FROM usuarios WHERE id = ?", args: [usuario_id] });
        if ((userRes.rows[0]?.puntos || 0) < costo_puntos) return res.status(400).json({ error: "Puntos insuficientes." });
        await db.execute({ sql: "UPDATE usuarios SET puntos = puntos - ? WHERE id = ?", args: [costo_puntos, usuario_id] });
        await db.execute({ sql: "INSERT INTO pedidos_puntos (usuario_id, item_nombre, costo_puntos) VALUES (?, ?, ?)", args: [usuario_id, item_nombre, costo_puntos] });
        notificarCambioGlobal('pedido_puntos_creado');
        notificarCambioGlobal('top_actualizado');
        res.json({ message: "Pedido realizado con éxito." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/pedidos-puntos/:id/estado', async (req, res) => {
    const { estado } = req.body;
    try {
        if (estado === 'rechazado') {
            const p = (await db.execute({ sql: "SELECT usuario_id, costo_puntos FROM pedidos_puntos WHERE id = ?", args: [req.params.id] })).rows[0];
            if (p) await db.execute({ sql: "UPDATE usuarios SET puntos = puntos + ? WHERE id = ?", args: [p.costo_puntos, p.usuario_id] });
        }
        await db.execute({ sql: "UPDATE pedidos_puntos SET estado = ? WHERE id = ?", args: [estado, req.params.id] });
        notificarCambioGlobal('pedido_puntos_actualizado');
        notificarCambioGlobal('top_actualizado');
        res.json({ message: `Pedido ${estado}.` });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Servidor ejecutándose en el puerto ${PORT}`));