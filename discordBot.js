const db = require('./database');
const { deducirClaveRango } = require('./ascensosService');

const ultimaSincronizacion = new Map();
const COOLDOWN_MS = 1000 * 60 * 2; // 2 minutos

function limpiarId(valor) {
    return (valor || '').toString().replace(/[<@!&>]/g, '').trim();
}

function esOwnerDiscord(discordId) {
    const idLimpio = limpiarId(discordId);
    if (!idLimpio) return false;
    const raw = (process.env.OWNER_DISCORD_ID || process.env.ADMIN_DISCORD_ID || '').trim();
    if (!raw) return false;
    const lista = raw.split(',').map(x => limpiarId(x)).filter(Boolean);
    return lista.includes(idLimpio);
}

async function obtenerConfigDiscord() {
    const config = {};
    try {
        const res = await db.execute("SELECT clave, valor FROM discord_config");
        res.rows.forEach(r => { config[r.clave] = (r.valor || '').trim(); });
    } catch {}
    return config;
}

function construirAvatarMiembro(guildId, discordId, member) {
    if (member.avatar) {
        const ext = member.avatar.startsWith('a_') ? 'gif' : 'png';
        return `https://cdn.discordapp.com/guilds/${guildId}/users/${discordId}/avatars/${member.avatar}.${ext}?size=256`;
    }
    if (member.user && member.user.avatar) {
        const ext = member.user.avatar.startsWith('a_') ? 'gif' : 'png';
        return `https://cdn.discordapp.com/avatars/${discordId}/${member.user.avatar}.${ext}?size=256`;
    }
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

        if (res.status === 404) return { ok: false, razon: 'El usuario no se encuentra en el servidor de Discord.' };
        if (!res.ok) {
            const errTxt = await res.text();
            return { ok: false, razon: `Error Discord API (${res.status}): ${errTxt.slice(0, 120)}` };
        }

        const member = await res.json();
        const apodoServidor = (member.nick || member.user?.global_name || member.user?.username || '').trim();
        const avatarUrl = construirAvatarMiembro(guildId, idLimpio, member);

        return { ok: true, discord_id: idLimpio, apodo: apodoServidor, avatar: avatarUrl };
    } catch (err) {
        return { ok: false, razon: err.message };
    }
}

/**
 * Sincroniza el NOMBRE (apodo de Discord) y la FOTO DE PERFIL.
 * Respeta siempre el rango y comisión configurados en la página web.
 */
async function sincronizarUsuarioConDiscord(usuarioId, opciones = {}) {
    const uid = Number(usuarioId);
    const { forzar = false, notificarCambioGlobal = null } = opciones;

    if (!forzar) {
        const ultima = ultimaSincronizacion.get(uid) || 0;
        if (Date.now() - ultima < COOLDOWN_MS) return { ok: true, omitido: true };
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

    if (!discordId) return { ok: false, razon: 'Este trabajador no tiene Discord ID vinculado.' };

    const esOwner = esOwnerDiscord(discordId);
    const configMap = await obtenerConfigDiscord();
    const miembro = await obtenerMiembroServidorDiscord(discordId, configMap);

    let nuevoRol = u.rol;
    let nuevaComision = Number(u.comision_porcentaje);

    if (esOwner) {
        nuevoRol = 'jefe';
        nuevaComision = 0;
    }

    if (!miembro.ok) {
        if (esOwner && (u.rol !== 'jefe' || Number(u.comision_porcentaje) !== 0)) {
            await db.execute({ sql: "UPDATE usuarios SET rol = 'jefe', comision_porcentaje = 0 WHERE id = ?", args: [uid] });
        }
        return miembro;
    }

    ultimaSincronizacion.set(uid, Date.now());

    // Actualiza nombre de Discord + foto, conservando los rangos/comisiones actuales de la página
    const nuevoNombre = miembro.apodo || u.nombre;
    const nuevoAvatar = miembro.avatar || u.avatar;

    if (esOwner) {
        await db.execute({
            sql: "UPDATE usuarios SET nombre = ?, avatar = ?, discord_id = ?, rol = 'jefe', comision_porcentaje = 0 WHERE id = ?",
            args: [nuevoNombre, nuevoAvatar, discordId, uid]
        });
    } else {
        await db.execute({
            sql: "UPDATE usuarios SET nombre = ?, avatar = ?, discord_id = ? WHERE id = ?",
            args: [nuevoNombre, nuevoAvatar, discordId, uid]
        });
    }

    const claveFinal = deducirClaveRango(nuevoRol, nuevaComision);
    try {
        const existeAsc = await db.execute({ sql: "SELECT rango_postular FROM ascensos_datos WHERE usuario_id = ?", args: [uid] });
        if (existeAsc.rows.length === 0) {
            await db.execute({
                sql: "INSERT INTO ascensos_datos (usuario_id, discord_id, rango_postular, estado_laboral) VALUES (?, ?, ?, 'Activo')",
                args: [uid, discordId, claveFinal]
            });
        } else {
            await db.execute({ sql: "UPDATE ascensos_datos SET discord_id = ? WHERE usuario_id = ?", args: [discordId, uid] });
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
        rango_detectado: claveFinal,
        rol: nuevoRol,
        comision_porcentaje: nuevaComision
    };
}

module.exports = {
    limpiarId,
    esOwnerDiscord,
    sincronizarUsuarioConDiscord,
    obtenerMiembroServidorDiscord
};