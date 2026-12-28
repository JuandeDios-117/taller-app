const https = require('https');
const db = require('./database');

const CATALOGO_RANGOS = {
    jefe:      { clave: 'jefe',      nombre: 'Jefe',              emoji: '👑', comision: 0,   rol_sistema: 'jefe',     orden: 8 },
    subjefe:   { clave: 'subjefe',   nombre: 'Subjefe',           emoji: '🛡️', comision: 0,   rol_sistema: 'admin',    orden: 7 },
    encargado: { clave: 'encargado', nombre: 'Encargado',         emoji: '👔', comision: 45,  rol_sistema: 'empleado', orden: 6 },
    maestro:   { clave: 'maestro',   nombre: 'Mecánico Maestro',  emoji: '🛠️', comision: 43,  rol_sistema: 'empleado', orden: 5 },
    experto:   { clave: 'experto',   nombre: 'Mecánico Experto',  emoji: '⭐', comision: 40,  rol_sistema: 'empleado', orden: 4 },
    senior:    { clave: 'senior',    nombre: 'Mecánico Senior',   emoji: '🔩', comision: 37,  rol_sistema: 'empleado', orden: 3 },
    mecanico:  { clave: 'mecanico',  nombre: 'Mecánico',          emoji: '🔧', comision: 35,  rol_sistema: 'empleado', orden: 2 },
    pruebas:   { clave: 'pruebas',   nombre: 'En Pruebas',        emoji: '🔰', comision: 30,  rol_sistema: 'empleado', orden: 1 },
    ciudadano: { clave: 'ciudadano', nombre: 'Ciudadano',         emoji: '👤', comision: -99, rol_sistema: 'baja',     orden: 0 }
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

function enviarWebhookDiscord(webhookUrl, payload) {
    return new Promise((resolve) => {
        if (!webhookUrl || !webhookUrl.startsWith('http')) {
            return resolve({ enviado: false, razon: 'URL de Webhook no configurada.' });
        }
        try {
            const urlObj = new URL(webhookUrl);
            const dataString = JSON.stringify(payload);
            const req = https.request({
                hostname: urlObj.hostname,
                path: urlObj.pathname + urlObj.search,
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Content-Length': Buffer.byteLength(dataString)
                }
            }, (res) => {
                let body = '';
                res.on('data', chunk => body += chunk);
                res.on('end', () => {
                    if (res.statusCode >= 200 && res.statusCode < 300) resolve({ enviado: true });
                    else resolve({ enviado: false, razon: `Discord HTTP ${res.statusCode}` });
                });
            });
            req.on('error', (e) => resolve({ enviado: false, razon: e.message }));
            req.write(dataString);
            req.end();
        } catch (err) {
            resolve({ enviado: false, razon: err.message });
        }
    });
}

function formatearMencionRol(idRol, infoRango) {
    const limpio = (idRol || '').toString().replace(/[<@&>]/g, '').trim();
    return limpio ? `<@&${limpio}>` : `**${infoRango.emoji} ${infoRango.nombre}**`;
}

function construirPayloadAscensosDiscord(listaMovimientos, configMap, responsable) {
    const ascensosTexto = [];
    const degradacionesTexto = [];
    const bajasCiudadanoTexto = [];

    listaMovimientos.forEach(m => {
        const infoAnt = CATALOGO_RANGOS[m.rango_anterior_clave] || CATALOGO_RANGOS.pruebas;
        const infoNuevo = CATALOGO_RANGOS[m.nuevo_rango_clave] || CATALOGO_RANGOS.pruebas;
        const mencionAnt = formatearMencionRol(configMap[`rol_${m.rango_anterior_clave}`], infoAnt);
        const mencionNuevo = formatearMencionRol(configMap[`rol_${m.nuevo_rango_clave}`], infoNuevo);
        const discordLimpio = (m.discord_id || '').toString().replace(/[<@!>]/g, '').trim();
        const tagUsuario = discordLimpio ? `<@${discordLimpio}> (\`${m.nombre}\`)` : `**${m.nombre}**`;

        if (m.nuevo_rango_clave === 'ciudadano') {
            bajasCiudadanoTexto.push(`🔴 ${tagUsuario}\n   └ **Rango Anterior:** ${mencionAnt} ➔ **Nuevo Rango:** ${mencionNuevo} *(Dado de baja del taller)*`);
        } else if (infoNuevo.orden > infoAnt.orden) {
            ascensosTexto.push(`🟢 ${tagUsuario}\n   └ **Ascenso:** ${mencionAnt} ➔ ${mencionNuevo} (**${infoNuevo.comision}% Comisión**)`);
        } else {
            degradacionesTexto.push(`🟠 ${tagUsuario}\n   └ **Ajuste de Rango:** ${mencionAnt} ➔ ${mencionNuevo} (**${infoNuevo.comision}% Comisión**)`);
        }
    });

    const fields = [];
    if (ascensosTexto.length) fields.push({ name: '🚀 ASCENSOS Y PROMOCIONES OFICIALES', value: ascensosTexto.join('\n\n').slice(0, 1024), inline: false });
    if (degradacionesTexto.length) fields.push({ name: '📉 AJUSTES DE RANGO / DEGRADACIONES', value: degradacionesTexto.join('\n\n').slice(0, 1024), inline: false });
    if (bajasCiudadanoTexto.length) fields.push({ name: '🚪 BAJAS DEL TALLER (CIUDADANO)', value: bajasCiudadanoTexto.join('\n\n').slice(0, 1024), inline: false });

    const fechaMx = new Date().toLocaleDateString('es-MX', {
        timeZone: 'America/Mexico_City', year: 'numeric', month: 'long', day: 'numeric'
    });

    return {
        username: "AutoExotic • Dirección General",
        content: "📢 **¡ACTUALIZACIÓN OFICIAL DE RANGOS Y CORTE SEMANAL AUTOEXOTIC!**",
        embeds: [{
            title: "🏆 RESULTADOS DE POSTULACIONES Y ASCENSOS",
            description: "Se han aplicado los nuevos rangos, porcentajes de comisión y bajas correspondientes al cierre semanal.\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
            color: 0x8b5cf6,
            fields,
            footer: { text: `Autorizado por: ${responsable || 'Dirección AutoExotic'} • ${fechaMx}` },
            timestamp: new Date().toISOString()
        }]
    };
}

async function procesarTablaAscensosEnCorte(responsable, notificarCambioGlobal) {
    const usuarios = await obtenerUsuariosBaseSegura();
    const mapaExtra = {};
    try {
        const extraRes = await db.execute("SELECT * FROM ascensos_datos");
        extraRes.rows.forEach(r => { mapaExtra[Number(r.usuario_id)] = r; });
    } catch {}

    const movimientos = [];
    let aplicados = 0;
    let eliminados = 0;

    for (const u of usuarios) {
        const extra = mapaExtra[Number(u.id)] || {};
        const claveActual = deducirClaveRango(u.rol, u.comision_porcentaje);
        const clavePostular = (extra.rango_postular || '').trim();

        if (!clavePostular || !CATALOGO_RANGOS[clavePostular] || clavePostular === claveActual) continue;

        movimientos.push({
            usuario_id: u.id,
            nombre: u.nombre,
            usuario: u.usuario,
            discord_id: extra.discord_id || u.discord_id || '',
            rango_anterior_clave: claveActual,
            nuevo_rango_clave: clavePostular
        });

        if (clavePostular === 'ciudadano') {
            await db.execute({ sql: "DELETE FROM facturas WHERE usuario_id = ?", args: [u.id] });
            await db.execute({ sql: "DELETE FROM pedidos_puntos WHERE usuario_id = ?", args: [u.id] });
            await db.execute({ sql: "DELETE FROM ascensos_datos WHERE usuario_id = ?", args: [u.id] });
            await db.execute({ sql: "DELETE FROM usuarios WHERE id = ?", args: [u.id] });
            notificarCambioGlobal('usuario_eliminado', { usuario_id: Number(u.id) });
            eliminados++;
        } else {
            const infoNuevo = CATALOGO_RANGOS[clavePostular];
            let nuevoRol = u.rol;
            if (clavePostular === 'jefe') nuevoRol = 'jefe';
            else if (clavePostular === 'subjefe' && nuevoRol === 'empleado') nuevoRol = 'admin';
            else if (nuevoRol === 'jefe' && clavePostular !== 'jefe') nuevoRol = 'admin';

            await db.execute({ sql: "UPDATE usuarios SET comision_porcentaje = ?, rol = ? WHERE id = ?", args: [infoNuevo.comision, nuevoRol, u.id] });
            await db.execute({ sql: "UPDATE ascensos_datos SET rango_postular = ? WHERE usuario_id = ?", args: [clavePostular, u.id] });
            notificarCambioGlobal('usuario_modificado', { usuario_id: Number(u.id), comision_porcentaje: infoNuevo.comision, rol: nuevoRol });
            aplicados++;
        }
    }

    if (movimientos.length === 0) {
        return { aplicados: 0, eliminados: 0, webhook: { enviado: false, razon: 'No había cambios pendientes en Rango a Postular.' } };
    }

    movimientos.sort((a, b) => (CATALOGO_RANGOS[b.nuevo_rango_clave]?.orden ?? 0) - (CATALOGO_RANGOS[a.nuevo_rango_clave]?.orden ?? 0));

    const cfgRes = await db.execute("SELECT clave, valor FROM discord_config");
    const configMap = {};
    cfgRes.rows.forEach(r => { configMap[r.clave] = r.valor || ''; });

    const payloadDiscord = construirPayloadAscensosDiscord(movimientos, configMap, responsable);
    const resultadoWebhook = await enviarWebhookDiscord(configMap.webhook_url, payloadDiscord);

    notificarCambioGlobal('ascensos_actualizados');
    notificarCambioGlobal('top_actualizado');

    return { aplicados, eliminados, webhook: resultadoWebhook };
}

module.exports = {
    CATALOGO_RANGOS,
    deducirClaveRango,
    obtenerUsuariosBaseSegura,
    procesarTablaAscensosEnCorte
};