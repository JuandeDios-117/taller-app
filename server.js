const express = require('express');
const http = require('http');
const compression = require('compression');
const { Server } = require('socket.io');
const path = require('path');

const db = require('./database');
const { registerAuthRoutes, getSessionUserId } = require('./discordAuth');
const { limpiarId, esOwnerDiscord, sincronizarUsuarioConDiscord } = require('./discordBot');
const { iniciarBotBuscador, publicarPanelBuscadorEnCanal } = require('./discordBuscador');
const {
    CATALOGO_RANGOS,
    deducirClaveRango,
    obtenerUsuariosBaseSegura,
    sincronizarPlantillaDesdeDiscord,
    procesarTablaAscensosEnCorte
} = require('./ascensosService');
const {
    enviarLogVentaDiscord,
    enviarLogCompraMotoresDiscord,
    enviarLogGastoMotoresDiscord,
    enviarLogAjusteAlmacenDiscord,
    enviarLogPruebaDiscord
} = require('./discordLogs');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.set('trust proxy', 1);
app.use(compression({ level: 6, threshold: 1024 }));
app.use(express.json({ limit: '12mb' }));
app.use(express.urlencoded({ limit: '12mb', extended: true }));

// Bloquear acceso público a archivos privados del servidor
const archivosPrivados = new Set([
    '/server.js', '/database.js', '/discordauth.js', '/discordbot.js',
    '/discordlogs.js', '/discordbuscador.js', '/ascensosservice.js',
    '/package.json', '/package-lock.json', '/taller.db', '/.env'
]);

app.use((req, res, next) => {
    if (archivosPrivados.has(req.path.toLowerCase())) {
        return res.status(403).send('Acceso denegado');
    }
    next();
});

const staticOptions = {
    maxAge: '1d',
    setHeaders: (res, filePath) => {
        if (/\.(html|js|css)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        }
    }
};

app.use(express.static(__dirname, staticOptions));
app.use(express.static(path.join(__dirname, 'public'), staticOptions));

app.get('/', (req, res) => {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/ping', (req, res) => res.status(200).send('OK'));

// ==========================================
// MIDDLEWARES DE SEGURIDAD
// ==========================================
async function requireAuth(req, res, next) {
    const uid = getSessionUserId(req);
    if (!uid) return res.status(401).json({ error: 'Sesión no iniciada o expirada.' });
    try {
        const uRes = await db.execute({ sql: "SELECT * FROM usuarios WHERE id = ?", args: [uid] });
        if (uRes.rows.length === 0) return res.status(401).json({ error: 'Cuenta no válida.' });
        const row = uRes.rows[0];
        const esOwner = row.discord_id && esOwnerDiscord(row.discord_id);

        req.user = {
            id: Number(row.id),
            nombre: row.nombre,
            usuario: row.usuario,
            rol: esOwner ? 'jefe' : (row.rol || 'empleado').toString().trim().toLowerCase(),
            comision_porcentaje: esOwner ? 0 : (row.comision_porcentaje !== null && row.comision_porcentaje !== undefined ? Number(row.comision_porcentaje) : 30),
            puntos: Number(row.puntos) || 0,
            avatar: row.avatar || null,
            discord_id: row.discord_id || null
        };
        next();
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
}

function requireAdmin(req, res, next) {
    requireAuth(req, res, () => {
        if (req.user.rol !== 'admin' && req.user.rol !== 'jefe') {
            return res.status(403).json({ error: 'Permisos insuficientes (solo Admin/Jefe).' });
        }
        next();
    });
}

// ==========================================
// SOCKET.IO OPTIMIZADO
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
        try {
            const resUser = await db.execute({ sql: "SELECT * FROM usuarios WHERE id = ?", args: [uid] });
            if (resUser.rows[0]) {
                const row = resUser.rows[0];
                const esOwner = row.discord_id && esOwnerDiscord(row.discord_id);
                onlineSockets.set(socket.id, {
                    id: uid,
                    nombre: row.nombre || userData.nombre,
                    usuario: row.usuario || userData.usuario,
                    rol: esOwner ? 'jefe' : (row.rol || userData.rol || 'empleado'),
                    comision_porcentaje: esOwner ? 0 : (row.comision_porcentaje ?? userData.comision_porcentaje ?? 30),
                    avatar: row.avatar || userData.avatar || null
                });
                emitirUsuariosOnline();
            }
        } catch {}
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
// VINCULACIÓN Y SINCRONIZACIÓN DISCORD
// ==========================================
app.put('/api/usuarios/:id/vincular-discord', requireAdmin, async (req, res) => {
    const uid = Number(req.params.id);
    const discordId = limpiarId(req.body.discord_id);
    const forzar = Boolean(req.body.forzar);

    try {
        if (!discordId) {
            await db.execute({ sql: "UPDATE usuarios SET discord_id = NULL WHERE id = ?", args: [uid] });
            try { await db.execute({ sql: "UPDATE ascensos_datos SET discord_id = '' WHERE usuario_id = ?", args: [uid] }); } catch {}
            notificarCambioGlobal('ascensos_actualizados');
            return res.json({ message: "Discord desvinculado de esta cuenta." });
        }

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

        const syncRes = await sincronizarUsuarioConDiscord(uid, { forzar: true, notificarCambioGlobal });
        res.json({
            message: syncRes.ok
                ? `Vinculado y sincronizado: ${syncRes.nombre}.`
                : `Discord ID guardado. Nota del Bot: ${syncRes.razon}`,
            sync: syncRes
        });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/usuarios/:id/sincronizar-discord', requireAuth, async (req, res) => {
    const targetId = Number(req.params.id);
    const esAdmin = req.user.rol === 'admin' || req.user.rol === 'jefe';
    if (!esAdmin && Number(req.user.id) !== targetId) {
        return res.status(403).json({ error: "Solo puedes sincronizar tu propio perfil." });
    }
    try {
        const syncRes = await sincronizarUsuarioConDiscord(targetId, { forzar: true, notificarCambioGlobal });
        if (!syncRes.ok) return res.status(400).json({ error: syncRes.razon });
        res.json({ message: `Sincronizado: ${syncRes.nombre}`, sync: syncRes });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/discord/sincronizar-todos', requireAdmin, async (req, res) => {
    try {
        const resSync = await sincronizarPlantillaDesdeDiscord(notificarCambioGlobal);
        if (!resSync.ok) return res.status(400).json({ error: resSync.razon });
        res.json({ message: `Sincronización completada: ${resSync.actualizados} trabajador(es) actualizados desde Discord.` });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ==========================================
// FOTOS DE PIEZAS (CON CACHÉ)
// ==========================================
let cacheImagenesPiezas = null;

app.get('/api/piezas/imagenes', async (req, res) => {
    try {
        if (!cacheImagenesPiezas) {
            const result = await db.execute("SELECT pieza_id, imagen_url FROM piezas_imagenes");
            const mapa = {};
            result.rows.forEach(r => { mapa[String(r.pieza_id)] = r.imagen_url; });
            cacheImagenesPiezas = mapa;
        }
        res.setHeader('Cache-Control', 'public, max-age=120');
        res.json(cacheImagenesPiezas);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/piezas/:id/imagen', requireAdmin, async (req, res) => {
    const piezaId = Number(req.params.id);
    const imagenUrl = (req.body.imagen_url || '').trim();
    if (!piezaId || !imagenUrl) return res.status(400).json({ error: "Falta pieza o imagen." });
    try {
        await db.execute({
            sql: "INSERT OR REPLACE INTO piezas_imagenes (pieza_id, imagen_url, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)",
            args: [piezaId, imagenUrl]
        });
        cacheImagenesPiezas = null;
        notificarCambioGlobal('piezas_imagenes_actualizadas');
        res.json({ message: "Foto de pieza guardada." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/piezas/:id/imagen', requireAdmin, async (req, res) => {
    try {
        await db.execute({ sql: "DELETE FROM piezas_imagenes WHERE pieza_id = ?", args: [Number(req.params.id)] });
        cacheImagenesPiezas = null;
        notificarCambioGlobal('piezas_imagenes_actualizadas');
        res.json({ message: "Foto de pieza eliminada." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ==========================================
// DISCORD CONFIG, CANALES, BUSCADOR & ASCENSOS
// ==========================================
app.get('/api/discord/config', requireAdmin, async (req, res) => {
    try {
        const result = await db.execute("SELECT clave, valor FROM discord_config");
        const config = {};
        result.rows.forEach(r => { config[r.clave] = r.valor || ''; });
        res.json({ config });
    } catch { res.json({ config: {} }); }
});

app.put('/api/discord/config', requireAdmin, async (req, res) => {
    try {
        for (const [clave, valor] of Object.entries(req.body || {})) {
            await db.execute({
                sql: "INSERT OR REPLACE INTO discord_config (clave, valor) VALUES (?, ?)",
                args: [clave, (valor || '').toString().trim()]
            });
        }
        notificarCambioGlobal('discord_config_actualizada');
        res.json({ message: "Configuración del Bot guardada correctamente." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/discord/probar-log', requireAdmin, async (req, res) => {
    const tipo = ['ventas', 'motores', 'ascensos'].includes(req.body.tipo) ? req.body.tipo : 'ventas';
    try {
        const resultado = await enviarLogPruebaDiscord(tipo, req.user.nombre);
        if (!resultado.enviado) return res.status(400).json({ error: resultado.razon });
        res.json({ message: `Mensaje de prueba enviado correctamente por el Bot.` });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Publicar el panel interactivo del Buscador de Ventas directamente en un canal de Discord
app.post('/api/discord/publicar-buscador', requireAdmin, async (req, res) => {
    try {
        let canalId = (req.body.canal_id || '').trim();
        if (canalId) {
            await db.execute({
                sql: "INSERT OR REPLACE INTO discord_config (clave, valor) VALUES ('canal_buscador_id', ?)",
                args: [canalId]
            });
        } else {
            const r = await db.execute("SELECT valor FROM discord_config WHERE clave = 'canal_buscador_id'");
            canalId = r.rows[0]?.valor || '';
        }

        const resultado = await publicarPanelBuscadorEnCanal(canalId);
        if (!resultado.ok) return res.status(400).json({ error: resultado.razon });
        res.json({ message: 'Panel del Buscador de Ventas publicado en Discord correctamente.' });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/ascensos/plantilla', requireAdmin, async (req, res) => {
    try {
        if (req.query.sync === '1') {
            await sincronizarPlantillaDesdeDiscord(null).catch(() => {});
        }

        const usuarios = await obtenerUsuariosBaseSegura();
        const mapaExtra = {};
        try {
            const extraRes = await db.execute("SELECT * FROM ascensos_datos");
            extraRes.rows.forEach(r => { mapaExtra[Number(r.usuario_id)] = r; });
        } catch {}

        res.json(usuarios.map(u => {
            const extra = mapaExtra[Number(u.id)] || {};
            const claveActual = deducirClaveRango(u.rol, u.comision_porcentaje);
            return {
                ...u,
                discord_id: extra.discord_id || u.discord_id || '',
                rango_actual_clave: claveActual,
                rango_postular: (extra.rango_postular && CATALOGO_RANGOS[extra.rango_postular]) ? extra.rango_postular : claveActual,
                estado_laboral: extra.estado_laboral || 'Activo'
            };
        }));
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/ascensos/actualizar-fila', requireAdmin, async (req, res) => {
    const { usuario_id, discord_id, rango_actual_clave, rango_postular_clave, estado_laboral } = req.body;
    if (!usuario_id) return res.status(400).json({ error: "Falta usuario_id" });

    try {
        const userRes = await db.execute({ sql: "SELECT id, rol, comision_porcentaje FROM usuarios WHERE id = ?", args: [usuario_id] });
        if (userRes.rows.length === 0) return res.status(404).json({ error: "Trabajador no encontrado." });

        const u = userRes.rows[0];
        let nuevaComision = u.comision_porcentaje;
        let nuevoRol = u.rol;

        if (rango_actual_clave && CATALOGO_RANGOS[rango_actual_clave] && !['ciudadano', 'inactividad'].includes(rango_actual_clave)) {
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

app.post('/api/ascensos/aplicar-ahora', requireAdmin, async (req, res) => {
    try {
        const resultado = await procesarTablaAscensosEnCorte(req.user.nombre || 'Admin', notificarCambioGlobal);
        res.json({
            message: `Ascensos/Ajustes: ${resultado.aplicados} | Bajas: ${resultado.eliminados} | Roles cambiados en Discord: ${resultado.roles_cambiados}.`,
            ...resultado
        });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ==========================================
// CONVENIOS Y ALMACÉN
// ==========================================
let cacheConvenios = null;

app.get('/api/convenios', requireAuth, async (req, res) => {
    try {
        if (!cacheConvenios) {
            cacheConvenios = (await db.execute("SELECT * FROM convenios_facciones ORDER BY faccion ASC")).rows;
        }
        res.json(cacheConvenios);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/convenios', requireAdmin, async (req, res) => {
    const { faccion, porcentaje } = req.body;
    if (!faccion || isNaN(porcentaje) || porcentaje <= 0) return res.status(400).json({ error: "Datos del convenio inválidos." });
    try {
        await db.execute({
            sql: "INSERT OR REPLACE INTO convenios_facciones (faccion, porcentaje, usuario_nombre) VALUES (?, ?, ?)",
            args: [faccion.toUpperCase().trim(), Number(porcentaje), req.user.nombre || 'Admin']
        });
        cacheConvenios = null;
        notificarCambioGlobal('convenios_actualizados');
        res.json({ message: "Convenio registrado." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/convenios/:id', requireAdmin, async (req, res) => {
    try {
        await db.execute({ sql: "DELETE FROM convenios_facciones WHERE id = ?", args: [req.params.id] });
        cacheConvenios = null;
        notificarCambioGlobal('convenios_actualizados');
        res.json({ message: "Convenio eliminado." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/almacen/stock-motores', requireAuth, async (req, res) => {
    try {
        const estado = (await db.execute("SELECT stock_v8, stock_v12 FROM taller_estado WHERE id = 1")).rows[0] || { stock_v8: 0, stock_v12: 0 };
        res.json({ stock_v8: Number(estado.stock_v8) || 0, stock_v12: Number(estado.stock_v12) || 0 });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/almacen/estado', requireAdmin, async (req, res) => {
    try {
        const estadoRes = await db.execute("SELECT * FROM taller_estado WHERE id = 1");
        const movsRes = await db.execute("SELECT * FROM movimientos_capital ORDER BY fecha DESC LIMIT 30");
        res.json({ estado: estadoRes.rows[0] || { capital: 0, stock_v8: 0, stock_v12: 0 }, movimientos: movsRes.rows });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/almacen/ingresar-capital', requireAdmin, async (req, res) => {
    const montoNum = parseFloat(req.body.monto);
    if (isNaN(montoNum) || montoNum <= 0) return res.status(400).json({ error: "Ingresa un monto válido." });
    try {
        await db.execute({ sql: "UPDATE taller_estado SET capital = capital + ? WHERE id = 1", args: [montoNum] });
        await db.execute({
            sql: "INSERT INTO movimientos_capital (tipo, descripcion, monto, usuario_nombre) VALUES ('ingreso_capital', ?, ?, ?)",
            args: [req.body.descripcion || 'Inyección de Capital', montoNum, req.user.nombre || 'Admin']
        });
        notificarCambioGlobal('almacen_actualizado');
        res.json({ message: "Capital ingresado correctamente." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/almacen/comprar-motor', requireAdmin, async (req, res) => {
    const tipo_motor = req.body.tipo_motor === 'v12' ? 'v12' : 'v8';
    const cant = parseInt(req.body.cantidad);
    if (isNaN(cant) || cant <= 0) return res.status(400).json({ error: "Cantidad inválida." });

    const costoUnitario = tipo_motor === 'v12' ? 300000 : 40000;
    const costoTotal = costoUnitario * cant;

    try {
        const estado = (await db.execute("SELECT capital, stock_v8, stock_v12 FROM taller_estado WHERE id = 1")).rows[0];
        if (!estado || Number(estado.capital) < costoTotal) {
            return res.status(400).json({ error: `Capital insuficiente. Se requieren $${costoTotal.toLocaleString()}` });
        }

        const v8Antes = Number(estado.stock_v8) || 0;
        const v12Antes = Number(estado.stock_v12) || 0;
        const col = tipo_motor === 'v12' ? 'stock_v12' : 'stock_v8';

        await db.execute({ sql: `UPDATE taller_estado SET capital = capital - ?, ${col} = ${col} + ? WHERE id = 1`, args: [costoTotal, cant] });
        await db.execute({
            sql: "INSERT INTO movimientos_capital (tipo, descripcion, monto, usuario_nombre) VALUES (?, ?, ?, ?)",
            args: [`compra_${tipo_motor}`, `Compra de ${cant}x Motor ${tipo_motor.toUpperCase()} a Fábrica`, -costoTotal, req.user.nombre || 'Admin']
        });

        const v8Despues = tipo_motor === 'v8' ? v8Antes + cant : v8Antes;
        const v12Despues = tipo_motor === 'v12' ? v12Antes + cant : v12Antes;
        const capitalDespues = Number(estado.capital) - costoTotal;

        enviarLogCompraMotoresDiscord({
            tipo_motor, cantidad: cant, costo_unitario: costoUnitario, costo_total: costoTotal,
            usuario_nombre: req.user.nombre, usuario_discord_id: req.user.discord_id,
            v8_antes: v8Antes, v8_despues: v8Despues, v12_antes: v12Antes, v12_despues: v12Despues,
            capital_despues: capitalDespues
        }).catch(() => {});

        notificarCambioGlobal('almacen_actualizado');
        notificarCambioGlobal('stock_actualizado', { stock_v8: v8Despues, stock_v12: v12Despues });
        res.json({ message: `Comprados ${cant}x Motores ${tipo_motor.toUpperCase()} con éxito.` });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/almacen/ajuste-manual', requireAdmin, async (req, res) => {
    const capNum = parseFloat(req.body.capital);
    const v8Num = parseInt(req.body.stock_v8);
    const v12Num = parseInt(req.body.stock_v12);
    if (isNaN(capNum) || isNaN(v8Num) || isNaN(v12Num) || capNum < 0 || v8Num < 0 || v12Num < 0) {
        return res.status(400).json({ error: "Valores numéricos inválidos." });
    }
    try {
        const antes = (await db.execute("SELECT stock_v8, stock_v12 FROM taller_estado WHERE id = 1")).rows[0] || { stock_v8: 0, stock_v12: 0 };
        await db.execute({ sql: "UPDATE taller_estado SET capital = ?, stock_v8 = ?, stock_v12 = ? WHERE id = 1", args: [capNum, v8Num, v12Num] });
        await db.execute({
            sql: "INSERT INTO movimientos_capital (tipo, descripcion, monto, usuario_nombre) VALUES ('ajuste_manual', ?, 0, ?)",
            args: [`Ajuste manual: Cap: $${capNum.toLocaleString()} | V8: ${v8Num} | V12: ${v12Num}`, req.user.nombre || 'Admin']
        });

        enviarLogAjusteAlmacenDiscord({
            usuario_nombre: req.user.nombre, usuario_discord_id: req.user.discord_id,
            v8_antes: Number(antes.stock_v8) || 0, v8_despues: v8Num,
            v12_antes: Number(antes.stock_v12) || 0, v12_despues: v12Num,
            capital_despues: capNum
        }).catch(() => {});

        notificarCambioGlobal('almacen_actualizado');
        notificarCambioGlobal('stock_actualizado', { stock_v8: v8Num, stock_v12: v12Num });
        res.json({ message: "Inventario y capital actualizados." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ==========================================
// USUARIOS, FACTURAS, CORTE DOMINICAL, TOP Y TIENDA
// ==========================================
app.get('/api/usuarios', requireAdmin, async (req, res) => {
    try { res.json(await obtenerUsuariosBaseSegura()); }
    catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/usuarios/modificar', requireAdmin, async (req, res) => {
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

app.delete('/api/usuarios/:id', requireAdmin, async (req, res) => {
    const id = Number(req.params.id);
    if (id === Number(req.user.id)) return res.status(400).json({ error: "No puedes eliminar tu propia cuenta." });
    try {
        await db.execute({ sql: "DELETE FROM facturas WHERE usuario_id = ?", args: [id] });
        await db.execute({ sql: "DELETE FROM pedidos_puntos WHERE usuario_id = ?", args: [id] });
        try { await db.execute({ sql: "DELETE FROM ascensos_datos WHERE usuario_id = ?", args: [id] }); } catch {}
        await db.execute({ sql: "DELETE FROM usuarios WHERE id = ?", args: [id] });
        notificarCambioGlobal('usuario_eliminado', { usuario_id: id });
        notificarCambioGlobal('top_actualizado');
        notificarCambioGlobal('ascensos_actualizados');
        res.json({ message: "Cuenta eliminada correctamente." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/usuarios/:id/avatar', requireAuth, async (req, res) => {
    const targetId = Number(req.params.id);
    const esAdmin = req.user.rol === 'admin' || req.user.rol === 'jefe';
    if (!esAdmin && Number(req.user.id) !== targetId) return res.status(403).json({ error: "Sin permiso." });
    try {
        await db.execute({ sql: "UPDATE usuarios SET avatar = ? WHERE id = ?", args: [req.body.avatar, targetId] });
        notificarCambioGlobal('avatar_actualizado');
        notificarCambioGlobal('top_actualizado');
        res.json({ message: "Avatar guardado globalmente." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/facturas', requireAuth, async (req, res) => {
    const { cliente, items, descuento_porcentaje, es_precio_fabrica } = req.body;
    const usuario_id = Number(req.user.id);
    const user = req.user;

    if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ error: "No hay productos en la orden." });

    try {
        const aplicarFabrica = Boolean(es_precio_fabrica) && (user.rol === 'admin' || user.rol === 'jefe');
        const pctDescuento = aplicarFabrica ? 0 : Math.max(0, Math.min(100, Number(descuento_porcentaje) || 0));

        let v8Necesarios = 0, v12Necesarios = 0;
        items.forEach(i => {
            const cant = Math.max(0, parseInt(i.cantidad) || 0);
            if (i.id === 8 || i.id === 18 || i.id === 19) v8Necesarios += cant;
            if (i.id === 7 || i.id === 20 || i.id === 21) v12Necesarios += cant;
        });

        const estado = (await db.execute("SELECT stock_v8, stock_v12 FROM taller_estado WHERE id = 1")).rows[0] || { stock_v8: 0, stock_v12: 0 };
        const stockV8Actual = Number(estado.stock_v8) || 0;
        const stockV12Actual = Number(estado.stock_v12) || 0;

        if (v8Necesarios > 0 && stockV8Actual < v8Necesarios) {
            return res.status(400).json({ error: `Stock de V8 insuficiente: se requieren ${v8Necesarios} y solo hay ${stockV8Actual} en almacén.` });
        }
        if (v12Necesarios > 0 && stockV12Actual < v12Necesarios) {
            return res.status(400).json({ error: `Stock de V12 insuficiente: se requieren ${v12Necesarios} y solo hay ${stockV12Actual} en almacén.` });
        }

        if (v8Necesarios > 0 || v12Necesarios > 0) {
            const updStock = await db.execute({
                sql: "UPDATE taller_estado SET stock_v8 = stock_v8 - ?, stock_v12 = stock_v12 - ? WHERE id = 1 AND stock_v8 >= ? AND stock_v12 >= ?",
                args: [v8Necesarios, v12Necesarios, v8Necesarios, v12Necesarios]
            });
            if (!updStock.rowsAffected) {
                return res.status(400).json({ error: "El stock de motores acaba de cambiar y ya no alcanza." });
            }
        }

        let total_cliente = 0, coste_fabrica_total = 0, subtotal_bruto = 0;
        const itemsDetallados = items.map(item => {
            const precioBase = aplicarFabrica ? Number(item.costo) : Number(item.venta);
            const cantidad = Math.max(1, parseInt(item.cantidad) || 1);
            const subtotalLinea = precioBase * cantidad;
            coste_fabrica_total += Number(item.costo) * cantidad;
            subtotal_bruto += subtotalLinea;

            const admiteDescuento = !aplicarFabrica && !item.noDescuento && item.id !== 7 && pctDescuento > 0;
            const pctLinea = admiteDescuento ? pctDescuento : 0;
            const descuentoMontoLinea = subtotalLinea * (pctLinea / 100);
            const totalFinalLinea = subtotalLinea - descuentoMontoLinea;
            total_cliente += totalFinalLinea;
            return { ...item, cantidad, precioCobrado: precioBase, subtotalLinea, descuentoPorcentajeLinea: pctLinea, descuentoMontoLinea, totalFinalLinea };
        });

        const ganancia_neta = total_cliente - coste_fabrica_total;
        const comisionPct = Number(user.comision_porcentaje) || 0;
        const comision_empleado = ganancia_neta > 0 ? ganancia_neta * (comisionPct / 100) : 0;
        const fechaLocalMx = new Date().toLocaleString('sv', { timeZone: 'America/Mexico_City' }).replace('T', ' ');
        const clienteFinal = (cliente || 'Cliente General').trim();

        const insertRes = await db.execute({
            sql: `INSERT INTO facturas (usuario_id, cliente, total_cliente, coste_fabrica_total, ganancia_neta, comision_empleado, descuento_porcentaje, items_json, fecha, archivada)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
            args: [usuario_id, clienteFinal, total_cliente, coste_fabrica_total, ganancia_neta, comision_empleado, pctDescuento, JSON.stringify(itemsDetallados), fechaLocalMx]
        });

        const facturaId = Number(insertRes.lastInsertRowid);
        const puntosGanados = Math.floor(ganancia_neta / 50000) || 1;
        await db.execute({ sql: "UPDATE usuarios SET puntos = COALESCE(puntos, 0) + ? WHERE id = ?", args: [puntosGanados, usuario_id] });

        const v8Despues = stockV8Actual - v8Necesarios;
        const v12Despues = stockV12Actual - v12Necesarios;

        if (v8Necesarios > 0 || v12Necesarios > 0) {
            await db.execute({
                sql: "INSERT INTO movimientos_capital (tipo, descripcion, monto, usuario_nombre) VALUES ('despacho_almacen', ?, 0, ?)",
                args: [`Salida Orden #${facturaId} (Cliente: ${clienteFinal}): ${v8Necesarios > 0 ? v8Necesarios + 'x V8 ' : ''}${v12Necesarios > 0 ? v12Necesarios + 'x V12' : ''}`, user.nombre]
            });

            enviarLogGastoMotoresDiscord({
                factura_id: facturaId, trabajador_nombre: user.nombre, trabajador_discord_id: user.discord_id,
                cliente: clienteFinal, v8_usados: v8Necesarios, v12_usados: v12Necesarios,
                v8_antes: stockV8Actual, v8_despues: v8Despues, v12_antes: stockV12Actual, v12_despues: v12Despues
            }).catch(() => {});

            notificarCambioGlobal('stock_actualizado', { stock_v8: v8Despues, stock_v12: v12Despues });
        }

        enviarLogVentaDiscord({
            factura_id: facturaId, trabajador_nombre: user.nombre, trabajador_discord_id: user.discord_id,
            cliente: clienteFinal, items: itemsDetallados, subtotal: subtotal_bruto, descuento_porcentaje: pctDescuento,
            coste_fabrica_total, ganancia_neta, comision_empleado, porcentaje_comision: comisionPct,
            total_cliente, es_precio_fabrica: aplicarFabrica
        }).catch(() => {});

        notificarCambioGlobal('nueva_factura', { usuario_id, usuario_nombre: user.nombre, cliente: clienteFinal, total: total_cliente, items: itemsDetallados });
        notificarCambioGlobal('top_actualizado');

        res.json({
            id: facturaId, subtotal: subtotal_bruto, total: total_cliente,
            comision: comision_empleado, porcentaje_aplicado: comisionPct,
            puntos_ganados: puntosGanados, es_precio_fabrica: aplicarFabrica,
            stock_v8: v8Despues, stock_v12: v12Despues
        });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/facturas/:id/transferir', requireAdmin, async (req, res) => {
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

app.delete('/api/facturas/:id', requireAdmin, async (req, res) => {
    try {
        await db.execute({ sql: "DELETE FROM facturas WHERE id = ?", args: [req.params.id] });
        notificarCambioGlobal('factura_eliminada');
        notificarCambioGlobal('top_actualizado');
        res.json({ message: "Factura eliminada correctamente." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// CORTE SEMANAL: archiva las facturas (reinicia la web a $0, pero guarda el historial semanal para el Buscador de Discord)
app.post('/api/admin/reiniciar-semana', requireAdmin, async (req, res) => {
    try {
        await db.execute("UPDATE facturas SET archivada = 1, estado_pago = 'pagado' WHERE COALESCE(archivada, 0) = 0");
        const ascensos = await procesarTablaAscensosEnCorte(req.user.nombre || 'Admin', notificarCambioGlobal);
        await db.execute({
            sql: "INSERT INTO movimientos_capital (tipo, descripcion, monto, usuario_nombre) VALUES ('corte_semanal', ?, 0, ?)",
            args: [`Corte semanal: facturas archivadas para historial Discord. Ascensos: ${ascensos.aplicados}, Bajas: ${ascensos.eliminados}.`, req.user.nombre || 'Admin']
        });
        notificarCambioGlobal('reinicio_semana');
        notificarCambioGlobal('top_actualizado');
        res.json({ message: "Corte semanal aplicado. Facturas archivadas para consulta en Discord.", ascensos });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/mis-facturas/:usuario_id', requireAuth, async (req, res) => {
    const targetId = Number(req.params.usuario_id);
    const esAdmin = req.user.rol === 'admin' || req.user.rol === 'jefe';
    if (!esAdmin && Number(req.user.id) !== targetId) return res.status(403).json({ error: "No puedes ver facturas de otro trabajador." });
    try {
        res.json((await db.execute({
            sql: "SELECT * FROM facturas WHERE usuario_id = ? AND COALESCE(archivada, 0) = 0 ORDER BY fecha DESC LIMIT 60",
            args: [targetId]
        })).rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/admin/todas-facturas', requireAdmin, async (req, res) => {
    try {
        res.json((await db.execute(`
            SELECT f.*, u.nombre as trabajador_nombre, u.usuario as trabajador_usuario, u.avatar as trabajador_avatar
            FROM facturas f JOIN usuarios u ON f.usuario_id = u.id
            WHERE COALESCE(f.archivada, 0) = 0
            ORDER BY f.fecha DESC LIMIT 80
        `)).rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/top-trabajadores', requireAuth, async (req, res) => {
    try {
        res.json((await db.execute(`
            SELECT u.id, u.nombre, u.usuario, COALESCE(u.rol, 'empleado') as rol,
                   COALESCE(u.comision_porcentaje, 30) as comision_porcentaje,
                   COALESCE(u.puntos, 0) as puntos, u.avatar,
                   COUNT(f.id) as total_facturas, COALESCE(SUM(f.total_cliente), 0) as total_vendido,
                   COALESCE(SUM(f.ganancia_neta), 0) as ganancia_generada, COALESCE(SUM(f.comision_empleado), 0) as comision_ganada
            FROM usuarios u
            LEFT JOIN facturas f ON u.id = f.usuario_id AND COALESCE(f.archivada, 0) = 0
            GROUP BY u.id ORDER BY ganancia_generada DESC
        `)).rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/pedidos-puntos', requireAdmin, async (req, res) => {
    try { res.json((await db.execute("SELECT p.*, u.nombre as trabajador_nombre FROM pedidos_puntos p JOIN usuarios u ON p.usuario_id = u.id ORDER BY p.fecha DESC LIMIT 60")).rows); }
    catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/pedidos-puntos', requireAuth, async (req, res) => {
    const usuario_id = Number(req.user.id);
    const { item_nombre, costo_puntos } = req.body;
    const costoNum = Math.max(1, parseInt(costo_puntos) || 1);
    try {
        const userRes = await db.execute({ sql: "SELECT COALESCE(puntos, 0) as puntos FROM usuarios WHERE id = ?", args: [usuario_id] });
        if ((userRes.rows[0]?.puntos || 0) < costoNum) return res.status(400).json({ error: "Puntos insuficientes." });
        await db.execute({ sql: "UPDATE usuarios SET puntos = puntos - ? WHERE id = ?", args: [costoNum, usuario_id] });
        await db.execute({ sql: "INSERT INTO pedidos_puntos (usuario_id, item_nombre, costo_puntos) VALUES (?, ?, ?)", args: [usuario_id, item_nombre, costoNum] });
        notificarCambioGlobal('pedido_puntos_creado');
        notificarCambioGlobal('top_actualizado');
        res.json({ message: "Pedido realizado con éxito." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/pedidos-puntos/:id/estado', requireAdmin, async (req, res) => {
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
server.listen(PORT, () => {
    console.log(`Servidor ejecutándose en el puerto ${PORT}`);
    iniciarBotBuscador();
});