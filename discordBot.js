const db = require('./database');
const { CATALOGO_RANGOS, deducirClaveRango } = require('./ascensosService');

// Cooldown en memoria para no saturar la API de Discord en recargas seguidas
const ultimaSincronizacion = new Map();
const COOLDOWN_MS = 1000 * 60 * 2; // 2 minutos

const ORDEN_PRIORIDAD_ROLES = [
    'jefe',
    'subjefe',
    'encargado',
    'maestro',
    'experto',
    'senior',
    'mecanico',
    'pruebas'
];

async function obtenerConfigDiscord() {
    const config = {};
    try {
        const res = await db.execute("SELECT clave, valor FROM discord_config");
        res.rows.forEach(r => { config[r.clave] = (r.valor || '').trim(); });
    } catch {}
    return config;
}

function limpiarId(valor) {
    return (valor || '').toString().replace(/[<@!&>]/g, '').trim();
}

function construirAvatarMiembro(guildId, discordId, member) {
    // 1. Avatar específico del servidor si tiene
    if (member.avatar) {
        const ext = member.avatar.startsWith('a_') ? 'gif' : 'png';
        return `https://cdn.discordapp.com/guilds/${guildId}/users/${discordId}/avatars/${member.avatar}.${ext}?size=256`;
    }
    // 2. Avatar global del usuario
    if (member.user && member.user.avatar) {
        const ext = member.user.avatar.startsWith('a_') ? 'gif' : 'png';
        return `https://cdn.discordapp.com/avatars/${discordId}/${member.user.avatar}.${ext}?size=256`;
    }
    // 3. Avatar por defecto de Discord
    try {
        const idx = Number((BigInt(discordId) >> 22n) % 6n);
        return `https://cdn.discordapp.com/embed/avatars/${idx}.png`;
    } catch {
        return 'https://cdn.discordapp.com/embed/avatars/0.png';
    }
}

async function obtenerMiembroServidorDiscord(discordId, configMap) {
    const botToken = (process.env.DISCORD_BOT_TOKEN || '').trim();
    const guildId = limpiarId(process.env.DISCORD_GUILD_ID || configMap.guild_id || '');
    const idLimpio = limpiarId(discordId);

    if (!botToken || !guildId || !idLimpio) {
        return { ok: false, razon: 'Falta DISCORD_BOT_TOKEN, DISCORD_GUILD_ID o el Discord ID del usuario.' };
    }

    try {
        const res = await fetch(`https://discord.com/api/v10/guilds/${guildId}/members/${idLimpio}`, {
            headers: {
                Authorization: `Bot ${botToken}`,
                'Content-Type': 'application/json'
            }
        });

        if (res.status === 404) {
            return { ok: false, razon: 'El usuario no se encuentra en el servidor de Discord.' };
        }
        if (!res.ok) {
            const errTxt = await res.text();
            return { ok: false, razon: `Error Discord API (${res.status}): ${errTxt.slice(0, 120)}` };
        }

        const member = await res.json();
        const apodoServidor = (member.nick || member.user?.global_name || member.user?.username || '').trim();
        const avatarUrl = construirAvatarMiembro(guildId, idLimpio, member);
        const rolesUsuario = Array.isArray(member.roles) ? member.roles.map(String) : [];

        return {
            ok: true,
            discord_id: idLimpio,
            apodo: apodoServidor,
            avatar: avatarUrl,
            roles: rolesUsuario
        };
    } catch (err) {
        return { ok: false, razon: err.message };
    }
}

function detectarRangoDesdeRoles(rolesMiembro, configMap) {
    if (!Array.isArray(rolesMiembro) || rolesMiembro.length === 0) return null;
    const setRoles = new Set(rolesMiembro.map(String));

    for (const clave of ORDEN_PRIORIDAD_ROLES) {
        const roleIdConfig = limpiarId(configMap[`rol_${clave}`]);
        if (roleIdConfig && setRoles.has(roleIdConfig)) {
            return clave;
        }
    }
    return null;
}

/**
 * Sincroniza un usuario de la BD con su apodo del servidor, foto de perfil y rango en Discord.
 * Respeta todo su progreso (id, facturas, puntos, comisiones previas).
 */
async function sincronizarUsuarioConDiscord(usuarioId, opciones = {}) {
    const uid = Number(usuarioId);
    const { forzar = false, notificarCambioGlobal = null } = opciones;

    if (!forzar) {
        const ultima = ultimaSincronizacion.get(uid) || 0;
        if (Date.now() - ultima < COOLDOWN_MS) {
            return { ok: true, omitido: true };
        }
    }

    const userRes = await db.execute({
        sql: `SELECT id, nombre, usuario, COALESCE(rol, 'empleado') as rol,
                     COALESCE(comision_porcentaje, 30) as comision_porcentaje,
                     COALESCE(puntos, 0) as puntos, avatar, discord_id
              FROM usuarios WHERE id = ?`,
        args: [uid]
    });

    if (userRes.rows.length === 0) return { ok: false, razon: 'Usuario no encontrado.' };
    const u = userRes.rows[0];

    let discordId = limpiarId(u.discord_id);
    if (!discordId) {
        try {
            const asc = await db.execute({ sql: "SELECT discord_id FROM ascensos_datos WHERE usuario_id = ?", args: [uid] });
            discordId = limpiarId(asc.rows[0]?.discord_id);
        } catch {}
    }

    if (!discordId) {
        return { ok: false, razon: 'Este trabajador no tiene Discord ID vinculado.' };
    }

    const configMap = await obtenerConfigDiscord();
    const miembro = await obtenerMiembroServidorDiscord(discordId, configMap);
    if (!miembro.ok) {
        return miembro;
    }

    ultimaSincronizacion.set(uid, Date.now());

    // 1. Nombre: usa el apodo del servidor si existe
    const nuevoNombre = miembro.apodo || u.nombre;
    // 2. Foto de perfil: usa la de Discord
    const nuevoAvatar = miembro.avatar || u.avatar;

    // 3. Rango y comisión según roles configurados en discord_config
    const claveDetectada = detectarRangoDesdeRoles(miembro.roles, configMap);
    let nuevoRol = u.rol;
    let nuevaComision = Number(u.comision_porcentaje);

    if (claveDetectada && CATALOGO_RANGOS[claveDetectada]) {
        const infoRango = CATALOGO_RANGOS[claveDetectada];
        nuevaComision = infoRango.comision;

        if (claveDetectada === 'jefe') {
            nuevoRol = 'jefe';
        } else if (claveDetectada === 'subjefe') {
            nuevoRol = 'admin';
        } else {
            // Si tenía acceso admin manual se conserva; si era jefe y bajó en Discord pasa a empleado
            nuevoRol = u.rol === 'admin' ? 'admin' : 'empleado';
        }
    }

    await db.execute({
        sql: `UPDATE usuarios
              SET nombre = ?, avatar = ?, discord_id = ?, rol = ?, comision_porcentaje = ?
              WHERE id = ?`,
        args: [nuevoNombre, nuevoAvatar, discordId, nuevoRol, nuevaComision, uid]
    });

    // Asegurar sincronía en ascensos_datos sin borrar un rango_postular ya elegido
    const claveFinal = deducirClaveRango(nuevoRol, nuevaComision);
    try {
        const existeAsc = await db.execute({ sql: "SELECT rango_postular FROM ascensos_datos WHERE usuario_id = ?", args: [uid] });
        if (existeAsc.rows.length === 0) {
            await db.execute({
                sql: "INSERT INTO ascensos_datos (usuario_id, discord_id, rango_postular, estado_laboral) VALUES (?, ?, ?, 'Activo')",
                args: [uid, discordId, claveFinal]
            });
        } else {
            await db.execute({
                sql: "UPDATE ascensos_datos SET discord_id = ? WHERE usuario_id = ?",
                args: [discordId, uid]
            });
        }
    } catch {}

    if (typeof notificarCambioGlobal === 'function') {
        notificarCambioGlobal('usuario_modificado', {
            usuario_id: uid,
            nombre: nuevoNombre,
            avatar: nuevoAvatar,
            comision_porcentaje: nuevaComision,
            rol: nuevoRol,
            puntos: u.puntos
        });
        notificarCambioGlobal('avatar_actualizado');
        notificarCambioGlobal('top_actualizado');
        notificarCambioGlobal('ascensos_actualizados');
    }

    return {
        ok: true,
        usuario_id: uid,
        nombre: nuevoNombre,
        avatar: nuevoAvatar,
        rango_detectado: claveDetectada || deducirClaveRango(nuevoRol, nuevaComision),
        rol: nuevoRol,
        comision_porcentaje: nuevaComision
    };
}

module.exports = {
    limpiarId,
    sincronizarUsuarioConDiscord,
    obtenerMiembroServidorDiscord
};