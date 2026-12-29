const db = require('./database');

const ultimaSincronizacion = new Map();
const COOLDOWN_MS = 1000 * 60 * 2; // 2 minutos

// Rangos detectados automáticamente por el Bot (de Encargado hasta En Pruebas)
const RANGOS_AUTO_DETECT = [
    { clave: 'encargado', comision: 45 },
    { clave: 'maestro',   comision: 43 },
    { clave: 'experto',   comision: 40 },
    { clave: 'senior',    comision: 37 },
    { clave: 'mecanico',  comision: 35 },
    { clave: 'pruebas',   comision: 30 }
];

const TODAS_CLAVES_TALLER = ['jefe', 'subjefe', 'encargado', 'maestro', 'experto', 'senior', 'mecanico', 'pruebas'];

function limpiarId(valor) {
    return (valor || '').toString().replace(/[<@!&#>]/g, '').trim();
}

function esOwnerDiscord(discordId) {
    const idLimpio = limpiarId(discordId);
    if (!idLimpio) return false;
    const raw = (process.env.OWNER_DISCORD_ID || process.env.ADMIN_DISCORD_ID || '').trim();
    if (!raw) return false;
    return raw.split(',').map(x => limpiarId(x)).filter(Boolean).includes(idLimpio);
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

/**
 * Envía cualquier mensaje/embed directamente con el Bot a un ID de canal (cero webhooks).
 */
async function enviarMensajeBotCanal(canalIdRaw, payload) {
    const botToken = (process.env.DISCORD_BOT_TOKEN || '').trim();
    const canalId = limpiarId(canalIdRaw);

    if (!botToken) return { enviado: false, razon: 'Falta DISCORD_BOT_TOKEN en Render.' };
    if (!canalId || !/^\d{15,22}$/.test(canalId)) {
        return { enviado: false, razon: 'ID de canal de Discord no configurado o inválido.' };
    }

    try {
        const res = await fetch(`https://discord.com/api/v10/channels/${canalId}/messages`, {
            method: 'POST',
            headers: {
                Authorization: `Bot ${botToken}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                content: payload.content || undefined,
                embeds: payload.embeds || [],
                allowed_mentions: { parse: ['users', 'roles'] }
            })
        });

        if (!res.ok) {
            const errTxt = await res.text().catch(() => '');
            return { enviado: false, razon: `Discord HTTP ${res.status} (revisa permisos del Bot en el canal): ${errTxt.slice(0, 140)}` };
        }
        return { enviado: true };
    } catch (err) {
        return { enviado: false, razon: err.message };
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
            headers: { Authorization: `Bot ${botToken}` }
        });
        if (res.status === 404) return { ok: false, razon: 'El usuario no está en el servidor de Discord.' };
        if (!res.ok) {
            const txt = await res.text().catch(() => '');
            return { ok: false, razon: `Discord API (${res.status}): ${txt.slice(0, 120)}` };
        }

        const member = await res.json();
        return {
            ok: true,
            discord_id: idLimpio,
            apodo: (member.nick || member.user?.global_name || member.user?.username || '').trim(),
            avatar: construirAvatarMiembro(guildId, idLimpio, member),
            roles: Array.isArray(member.roles) ? member.roles.map(String) : []
        };
    } catch (err) {
        return { ok: false, razon: err.message };
    }
}

/**
 * Obtiene en 1 sola petición todos los miembros del servidor (súper rápido para el panel de Ascensos).
 */
async function obtenerTodosMiembrosServidor(configMap) {
    const botToken = (process.env.DISCORD_BOT_TOKEN || '').trim();
    const guildId = limpiarId(process.env.DISCORD_GUILD_ID || configMap.guild_id || '');

    if (!botToken || !guildId) {
        return { ok: false, razon: 'Falta DISCORD_BOT_TOKEN o DISCORD_GUILD_ID.', mapa: new Map() };
    }

    try {
        const res = await fetch(`https://discord.com/api/v10/guilds/${guildId}/members?limit=1000`, {
            headers: { Authorization: `Bot ${botToken}` }
        });
        if (!res.ok) {
            const txt = await res.text().catch(() => '');
            return { ok: false, razon: `Discord API (${res.status}): ${txt.slice(0, 120)}`, mapa: new Map() };
        }

        const lista = await res.json();
        const mapa = new Map();
        if (Array.isArray(lista)) {
            lista.forEach(m => {
                const id = m.user?.id ? String(m.user.id) : null;
                if (!id) return;
                mapa.set(id, {
                    discord_id: id,
                    apodo: (m.nick || m.user?.global_name || m.user?.username || '').trim(),
                    avatar: construirAvatarMiembro(guildId, id, m),
                    roles: Array.isArray(m.roles) ? m.roles.map(String) : []
                });
            });
        }
        return { ok: true, mapa };
    } catch (err) {
        return { ok: false, razon: err.message, mapa: new Map() };
    }
}

/**
 * Detecta el rango de En Pruebas hasta Encargado según los IDs de roles configurados.
 */
function detectarRangoOperativoDesdeRoles(rolesMiembro, configMap) {
    if (!Array.isArray(rolesMiembro) || rolesMiembro.length === 0) return null;
    const setRoles = new Set(rolesMiembro.map(String));
    for (const item of RANGOS_AUTO_DETECT) {
        const roleId = limpiarId(configMap[`rol_${item.clave}`]);
        if (roleId && setRoles.has(roleId)) return item;
    }
    return null;
}

/**
 * Quita los roles viejos del taller y coloca el rol nuevo en Discord en 1 sola llamada PATCH.
 */
async function cambiarRolesMiembroDiscord(discordId, nuevoRangoClave, configMap) {
    const botToken = (process.env.DISCORD_BOT_TOKEN || '').trim();
    const guildId = limpiarId(process.env.DISCORD_GUILD_ID || configMap.guild_id || '');
    const idLimpio = limpiarId(discordId);

    if (!botToken || !guildId || !idLimpio) {
        return { ok: false, razon: 'Sin Discord ID o falta configuración del Bot/Servidor.' };
    }

    const miembro = await obtenerMiembroServidorDiscord(idLimpio, configMap);
    if (!miembro.ok) return { ok: false, razon: miembro.razon };

    // Roles del taller administrados por el sistema
    const esBaja = nuevoRangoClave === 'ciudadano' || nuevoRangoClave === 'inactividad';
    const clavesAQuitar = esBaja
        ? ['encargado', 'maestro', 'experto', 'senior', 'mecanico', 'pruebas', 'subjefe']
        : ['encargado', 'maestro', 'experto', 'senior', 'mecanico', 'pruebas'];

    if (nuevoRangoClave === 'subjefe' || nuevoRangoClave === 'jefe') {
        clavesAQuitar.push('subjefe');
    }

    const idsAQuitar = new Set(
        clavesAQuitar.map(k => limpiarId(configMap[`rol_${k}`])).filter(Boolean)
    );

    const rolNuevoId = esBaja
        ? limpiarId(configMap.rol_ciudadano)
        : limpiarId(configMap[`rol_${nuevoRangoClave}`]);

    // Conservar todos los demás roles del servidor (VIP, Verificado, etc.)
    const rolesFinales = new Set(miembro.roles.filter(rId => !idsAQuitar.has(String(rId))));

    // Si es ascenso/ajuste a un rango del taller, quitar rol ciudadano si lo tenía y poner el nuevo
    if (!esBaja) {
        const idCiudadano = limpiarId(configMap.rol_ciudadano);
        if (idCiudadano) rolesFinales.delete(idCiudadano);
    }
    if (rolNuevoId) rolesFinales.add(rolNuevoId);

    try {
        const res = await fetch(`https://discord.com/api/v10/guilds/${guildId}/members/${idLimpio}`, {
            method: 'PATCH',
            headers: {
                Authorization: `Bot ${botToken}`,
                'Content-Type': 'application/json',
                'X-Audit-Log-Reason': encodeURIComponent(`AutoExotic: Cambio de rango a ${nuevoRangoClave}`)
            },
            body: JSON.stringify({ roles: Array.from(rolesFinales) })
        });

        if (!res.ok) {
            const txt = await res.text().catch(() => '');
            return { ok: false, razon: `HTTP ${res.status} (verifica jerarquía y Gestionar Roles del Bot): ${txt.slice(0, 120)}` };
        }
        return { ok: true };
    } catch (err) {
        return { ok: false, razon: err.message };
    }
}

/**
 * Sincroniza nombre (apodo), foto y rango operativo (En Pruebas → Encargado) de un usuario.
 * Protege siempre a Jefe / Subjefe y OWNER_DISCORD_ID.
 */
async function sincronizarUsuarioConDiscord(usuarioId, opciones = {}) {
    const uid = Number(usuarioId);
    const { forzar = false, notificarCambioGlobal = null, miembroPreCargado = null, configPreCargada = null } = opciones;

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
    if (!discordId) return { ok: false, razon: 'Sin Discord ID vinculado.' };

    const esOwner = esOwnerDiscord(discordId);
    const configMap = configPreCargada || await obtenerConfigDiscord();
    const miembro = miembroPreCargado ? { ok: true, ...miembroPreCargado } : await obtenerMiembroServidorDiscord(discordId, configMap);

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

    const nuevoNombre = miembro.apodo || u.nombre;
    const nuevoAvatar = miembro.avatar || u.avatar;

    // Detectar automáticamente rangos de En Pruebas hasta Encargado (sin bajar a Jefes/Subjefes)
    const esDireccion = esOwner || u.rol === 'jefe' || Number(u.comision_porcentaje) === 0;
    if (!esDireccion) {
        const detectado = detectarRangoOperativoDesdeRoles(miembro.roles, configMap);
        if (detectado) {
            nuevaComision = detectado.comision;
        }
    }

    await db.execute({
        sql: "UPDATE usuarios SET nombre = ?, avatar = ?, discord_id = ?, rol = ?, comision_porcentaje = ? WHERE id = ?",
        args: [nuevoNombre, nuevoAvatar, discordId, nuevoRol, nuevaComision, uid]
    });

    try {
        await db.execute({
            sql: `INSERT INTO ascensos_datos (usuario_id, discord_id, estado_laboral) VALUES (?, ?, 'Activo')
                  ON CONFLICT(usuario_id) DO UPDATE SET discord_id = excluded.discord_id`,
            args: [uid, discordId]
        });
    } catch {}

    if (typeof notificarCambioGlobal === 'function') {
        notificarCambioGlobal('usuario_modificado', {
            usuario_id: uid, nombre: nuevoNombre, avatar: nuevoAvatar,
            comision_porcentaje: nuevaComision, rol: nuevoRol, puntos: u.puntos
        });
        notificarCambioGlobal('avatar_actualizado');
        notificarCambioGlobal('top_actualizado');
    }

    return {
        ok: true, usuario_id: uid, nombre: nuevoNombre, avatar: nuevoAvatar,
        rol: nuevoRol, comision_porcentaje: nuevaComision
    };
}

module.exports = {
    TODAS_CLAVES_TALLER,
    limpiarId,
    esOwnerDiscord,
    obtenerConfigDiscord,
    enviarMensajeBotCanal,
    obtenerMiembroServidorDiscord,
    obtenerTodosMiembrosServidor,
    detectarRangoOperativoDesdeRoles,
    cambiarRolesMiembroDiscord,
    sincronizarUsuarioConDiscord
};