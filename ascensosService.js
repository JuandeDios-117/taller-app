const db = require('./database');
const {
    limpiarId,
    esOwnerDiscord,
    obtenerConfigDiscord,
    obtenerTodosMiembrosServidor,
    detectarRangoOperativoDesdeRoles,
    cambiarRolesMiembroDiscord,
    enviarMensajeBotCanal
} = require('./discordBot');

const CATALOGO_RANGOS = {
    jefe:        { clave: 'jefe',        nombre: 'Jefe',                  emoji: '👑', comision: 0,   rol_sistema: 'jefe',     orden: 8 },
    subjefe:     { clave: 'subjefe',     nombre: 'Subjefe',               emoji: '🛡️', comision: 0,   rol_sistema: 'admin',    orden: 7 },
    encargado:   { clave: 'encargado',   nombre: 'Encargado',             emoji: '👔', comision: 45,  rol_sistema: 'empleado', orden: 6 },
    maestro:     { clave: 'maestro',     nombre: 'Mecánico Maestro',      emoji: '🛠️', comision: 43,  rol_sistema: 'empleado', orden: 5 },
    experto:     { clave: 'experto',     nombre: 'Mecánico Experto',      emoji: '⭐', comision: 40,  rol_sistema: 'empleado', orden: 4 },
    senior:      { clave: 'senior',      nombre: 'Mecánico Senior',       emoji: '🔩', comision: 37,  rol_sistema: 'empleado', orden: 3 },
    mecanico:    { clave: 'mecanico',    nombre: 'Mecánico',              emoji: '🔧', comision: 35,  rol_sistema: 'empleado', orden: 2 },
    pruebas:     { clave: 'pruebas',     nombre: 'En Pruebas',            emoji: '🔰', comision: 30,  rol_sistema: 'empleado', orden: 1 },
    ciudadano:   { clave: 'ciudadano',   nombre: 'Expulsado (Ciudadano)', emoji: '🚫', comision: -99, rol_sistema: 'baja',     orden: 0 },
    inactividad: { clave: 'inactividad', nombre: 'Baja por Inactividad',  emoji: '💤', comision: -98, rol_sistema: 'baja',     orden: -1 }
};

function deducirClaveRango(rol, comision) {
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

async function obtenerUsuariosBaseSegura() {
    try {
        const result = await db.execute(
            `SELECT id, nombre, usuario, COALESCE(rol, 'empleado') as rol,
                    COALESCE(comision_porcentaje, 30) as comision_porcentaje,
                    COALESCE(puntos, 0) as puntos, avatar, discord_id,
                    COALESCE(created_at, CURRENT_TIMESTAMP) as created_at
             FROM usuarios ORDER BY id ASC`
        );
        return result.rows;
    } catch {
        const fallback = await db.execute(
            `SELECT id, nombre, usuario, COALESCE(rol, 'empleado') as rol,
                    COALESCE(comision_porcentaje, 30) as comision_porcentaje
             FROM usuarios ORDER BY id ASC`
        );
        return fallback.rows.map(r => ({ ...r, puntos: 0, avatar: null, discord_id: null, created_at: new Date().toISOString() }));
    }
}

/**
 * Detecta en 1 sola consulta al Bot los nombres, fotos y rangos actuales (En Pruebas → Encargado)
 * de toda la plantilla vinculada con Discord.
 */
async function sincronizarPlantillaDesdeDiscord(notificarCambioGlobal) {
    const configMap = await obtenerConfigDiscord();
    const resMiembros = await obtenerTodosMiembrosServidor(configMap);
    if (!resMiembros.ok) {
        return { ok: false, razon: resMiembros.razon, actualizados: 0 };
    }

    const usuarios = await obtenerUsuariosBaseSegura();
    const mapaExtra = {};
    try {
        const extraRes = await db.execute("SELECT * FROM ascensos_datos");
        extraRes.rows.forEach(r => { mapaExtra[Number(r.usuario_id)] = r; });
    } catch {}

    let actualizados = 0;

    for (const u of usuarios) {
        const extra = mapaExtra[Number(u.id)] || {};
        const discordId = limpiarId(u.discord_id || extra.discord_id);
        if (!discordId) continue;

        const miembro = resMiembros.mapa.get(discordId);
        if (!miembro) continue;

        const esOwner = esOwnerDiscord(discordId);
        const esDireccion = esOwner || u.rol === 'jefe' || Number(u.comision_porcentaje) === 0;

        let nuevaComision = Number(u.comision_porcentaje);
        let nuevoRol = u.rol;

        if (esOwner) {
            nuevoRol = 'jefe';
            nuevaComision = 0;
        } else if (!esDireccion) {
            // Detección automática desde En Pruebas hasta Encargado
            const detectado = detectarRangoOperativoDesdeRoles(miembro.roles, configMap);
            if (detectado) {
                nuevaComision = detectado.comision;
            }
        }

        const nuevoNombre = miembro.apodo || u.nombre;
        const nuevoAvatar = miembro.avatar || u.avatar;

        const huboCambio = nuevoNombre !== u.nombre
            || nuevoAvatar !== u.avatar
            || nuevaComision !== Number(u.comision_porcentaje)
            || nuevoRol !== u.rol
            || discordId !== limpiarId(u.discord_id);

        if (huboCambio) {
            await db.execute({
                sql: "UPDATE usuarios SET nombre = ?, avatar = ?, discord_id = ?, rol = ?, comision_porcentaje = ? WHERE id = ?",
                args: [nuevoNombre, nuevoAvatar, discordId, nuevoRol, nuevaComision, u.id]
            });
            actualizados++;
        }

        const claveActualNueva = deducirClaveRango(nuevoRol, nuevaComision);
        if (!extra.rango_postular) {
            await db.execute({
                sql: `INSERT INTO ascensos_datos (usuario_id, discord_id, rango_postular, estado_laboral) VALUES (?, ?, ?, 'Activo')
                      ON CONFLICT(usuario_id) DO UPDATE SET discord_id = excluded.discord_id, rango_postular = excluded.rango_postular`,
                args: [u.id, discordId, claveActualNueva]
            });
        } else if (limpiarId(extra.discord_id) !== discordId) {
            await db.execute({
                sql: "UPDATE ascensos_datos SET discord_id = ? WHERE usuario_id = ?",
                args: [discordId, u.id]
            });
        }
    }

    if (actualizados > 0 && typeof notificarCambioGlobal === 'function') {
        notificarCambioGlobal('ascensos_actualizados');
        notificarCambioGlobal('top_actualizado');
    }

    return { ok: true, actualizados };
}

function formatearMencionRol(idRol, infoRango) {
    const limpio = limpiarId(idRol);
    return limpio ? `<@&${limpio}>` : `**${infoRango.emoji} ${infoRango.nombre}**`;
}

function construirAnuncioAscensosBot(listaMovimientos, configMap, responsable) {
    const ascensos = [];
    const descensos = [];
    const expulsados = [];
    const inactividad = [];
    const mencionesContenido = [];

    listaMovimientos.forEach(m => {
        const infoAnt = CATALOGO_RANGOS[m.rango_anterior_clave] || CATALOGO_RANGOS.pruebas;
        const infoNuevo = CATALOGO_RANGOS[m.nuevo_rango_clave] || CATALOGO_RANGOS.pruebas;

        const rolAntTxt = formatearMencionRol(configMap[`rol_${m.rango_anterior_clave}`], infoAnt);
        const rolNuevoTxt = formatearMencionRol(
            (m.nuevo_rango_clave === 'ciudadano' || m.nuevo_rango_clave === 'inactividad')
                ? configMap.rol_ciudadano
                : configMap[`rol_${m.nuevo_rango_clave}`],
            infoNuevo
        );

        const discordLimpio = limpiarId(m.discord_id);
        const tagUsuario = discordLimpio ? `<@${discordLimpio}> (\`${m.nombre}\`)` : `**${m.nombre}**`;
        if (discordLimpio) mencionesContenido.push(`<@${discordLimpio}>`);

        if (m.nuevo_rango_clave === 'ciudadano') {
            expulsados.push(`• ${tagUsuario}\n  └ Era ${rolAntTxt} ➔ **Expulsado del taller** (${rolNuevoTxt})`);
        } else if (m.nuevo_rango_clave === 'inactividad') {
            inactividad.push(`• ${tagUsuario}\n  └ Era ${rolAntTxt} ➔ **Baja por inactividad** (${rolNuevoTxt})`);
        } else if (infoNuevo.orden > infoAnt.orden) {
            ascensos.push(`• ${tagUsuario}\n  └ Ascendió de ${rolAntTxt} ➔ ${rolNuevoTxt} (**${infoNuevo.comision}%**)`);
        } else {
            descensos.push(`• ${tagUsuario}\n  └ Descendió de ${rolAntTxt} ➔ ${rolNuevoTxt} (**${infoNuevo.comision}%**)`);
        }
    });

    const fields = [];
    if (ascensos.length) {
        fields.push({ name: '🚀 ASCENSOS OFICIALES', value: ascensos.join('\n\n').slice(0, 1024), inline: false });
    }
    if (descensos.length) {
        fields.push({ name: '📉 DESCENSOS / AJUSTES DE RANGO', value: descensos.join('\n\n').slice(0, 1024), inline: false });
    }
    if (expulsados.length) {
        fields.push({ name: '🚫 EXPULSADOS DEL TALLER', value: expulsados.join('\n\n').slice(0, 1024), inline: false });
    }
    if (inactividad.length) {
        fields.push({ name: '💤 BAJAS POR INACTIVIDAD', value: inactividad.join('\n\n').slice(0, 1024), inline: false });
    }

    const fechaMx = new Date().toLocaleDateString('es-MX', {
        timeZone: 'America/Mexico_City', year: 'numeric', month: 'long', day: 'numeric'
    });

    const mencionesUnicas = [...new Set(mencionesContenido)].join(' ');

    return {
        content: `📢 **ACTUALIZACIÓN OFICIAL DE RANGOS — AUTOEXOTIC**\n${mencionesUnicas}`.trim(),
        embeds: [{
            title: '🏆 RESULTADOS DE ASCENSOS Y MOVIMIENTOS',
            description: 'Los roles en Discord y los rangos dentro del sistema han sido actualizados automáticamente.',
            color: 0x0ea5e9,
            fields,
            footer: { text: `Autorizado por: ${responsable || 'Dirección AutoExotic'} • ${fechaMx}` },
            timestamp: new Date().toISOString()
        }]
    };
}

/**
 * Aplica los cambios pendientes:
 * 1. Cambia automáticamente los roles en Discord (quita el anterior y pone el nuevo).
 * 2. Actualiza la base de datos (o elimina en caso de Expulsado / Inactividad).
 * 3. El Bot publica el mensaje oficial arrobando a cada persona en el Canal de Ascensos.
 */
async function procesarTablaAscensosEnCorte(responsable, notificarCambioGlobal) {
    const configMap = await obtenerConfigDiscord();
    const usuarios = await obtenerUsuariosBaseSegura();
    const mapaExtra = {};
    try {
        const extraRes = await db.execute("SELECT * FROM ascensos_datos");
        extraRes.rows.forEach(r => { mapaExtra[Number(r.usuario_id)] = r; });
    } catch {}

    const movimientos = [];
    let aplicados = 0;
    let eliminados = 0;
    let rolesCambiados = 0;
    const erroresRoles = [];

    for (const u of usuarios) {
        const extra = mapaExtra[Number(u.id)] || {};
        const claveActual = deducirClaveRango(u.rol, u.comision_porcentaje);
        const clavePostular = (extra.rango_postular || '').trim();

        if (!clavePostular || !CATALOGO_RANGOS[clavePostular] || clavePostular === claveActual) continue;

        const discordId = limpiarId(extra.discord_id || u.discord_id);

        // 1. Cambiar rol automáticamente en Discord vía Bot
        if (discordId) {
            const resRol = await cambiarRolesMiembroDiscord(discordId, clavePostular, configMap);
            if (resRol.ok) rolesCambiados++;
            else erroresRoles.push(`${u.nombre}: ${resRol.razon}`);
        }

        movimientos.push({
            usuario_id: u.id,
            nombre: u.nombre,
            usuario: u.usuario,
            discord_id: discordId,
            rango_anterior_clave: claveActual,
            nuevo_rango_clave: clavePostular
        });

        // 2. Actualizar base de datos
        if (clavePostular === 'ciudadano' || clavePostular === 'inactividad') {
            await db.execute({ sql: "DELETE FROM facturas WHERE usuario_id = ?", args: [u.id] });
            await db.execute({ sql: "DELETE FROM pedidos_puntos WHERE usuario_id = ?", args: [u.id] });
            await db.execute({ sql: "DELETE FROM ascensos_datos WHERE usuario_id = ?", args: [u.id] });
            await db.execute({ sql: "DELETE FROM usuarios WHERE id = ?", args: [u.id] });
            if (typeof notificarCambioGlobal === 'function') notificarCambioGlobal('usuario_eliminado', { usuario_id: Number(u.id) });
            eliminados++;
        } else {
            const infoNuevo = CATALOGO_RANGOS[clavePostular];
            let nuevoRol = u.rol;
            if (clavePostular === 'jefe') nuevoRol = 'jefe';
            else if (clavePostular === 'subjefe' && nuevoRol === 'empleado') nuevoRol = 'admin';
            else if (nuevoRol === 'jefe' && clavePostular !== 'jefe') nuevoRol = 'admin';

            await db.execute({ sql: "UPDATE usuarios SET comision_porcentaje = ?, rol = ? WHERE id = ?", args: [infoNuevo.comision, nuevoRol, u.id] });
            await db.execute({ sql: "UPDATE ascensos_datos SET rango_postular = ? WHERE usuario_id = ?", args: [clavePostular, u.id] });

            if (typeof notificarCambioGlobal === 'function') {
                notificarCambioGlobal('usuario_modificado', {
                    usuario_id: Number(u.id),
                    comision_porcentaje: infoNuevo.comision,
                    rol: nuevoRol
                });
            }
            aplicados++;
        }
    }

    if (movimientos.length === 0) {
        return {
            aplicados: 0, eliminados: 0, roles_cambiados: 0, errores_roles: [],
            mensaje_bot: { enviado: false, razon: 'No había cambios pendientes en Rango a Postular.' }
        };
    }

    movimientos.sort((a, b) => (CATALOGO_RANGOS[b.nuevo_rango_clave]?.orden ?? -99) - (CATALOGO_RANGOS[a.nuevo_rango_clave]?.orden ?? -99));

    // 3. El Bot envía el anuncio bonito arrobando a cada persona en el Canal de Ascensos
    const payloadBot = construirAnuncioAscensosBot(movimientos, configMap, responsable);
    const resultadoBot = await enviarMensajeBotCanal(configMap.canal_ascensos_id, payloadBot);

    if (typeof notificarCambioGlobal === 'function') {
        notificarCambioGlobal('ascensos_actualizados');
        notificarCambioGlobal('top_actualizado');
    }

    return {
        aplicados,
        eliminados,
        roles_cambiados: rolesCambiados,
        errores_roles: erroresRoles,
        mensaje_bot: resultadoBot
    };
}

module.exports = {
    CATALOGO_RANGOS,
    deducirClaveRango,
    obtenerUsuariosBaseSegura,
    sincronizarPlantillaDesdeDiscord,
    procesarTablaAscensosEnCorte
};