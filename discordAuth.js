const crypto = require('crypto');
const db = require('./database');
const { esOwnerDiscord, sincronizarUsuarioConDiscord } = require('./discordBot');

const SESSION_COOKIE = 'ae_session';
const SESSION_SECRET = (process.env.SESSION_SECRET || 'autoexotic_secret_key_change_me').trim();
const SESSION_MAX_AGE_MS = 1000 * 60 * 60 * 24 * 7; // 7 días

function parseCookies(req) {
    const list = {};
    const header = req.headers.cookie;
    if (!header) return list;
    header.split(';').forEach(cookie => {
        const idx = cookie.indexOf('=');
        if (idx > -1) {
            const k = cookie.slice(0, idx).trim();
            const v = cookie.slice(idx + 1).trim();
            try { list[k] = decodeURIComponent(v); } catch { list[k] = v; }
        }
    });
    return list;
}

function firmarToken(uid) {
    const payload = Buffer.from(JSON.stringify({
        uid: Number(uid),
        exp: Date.now() + SESSION_MAX_AGE_MS
    })).toString('base64url');
    const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
    return `${payload}.${sig}`;
}

function verificarToken(token) {
    if (!token || !token.includes('.')) return null;
    const [payload, sig] = token.split('.');
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
    try {
        const a = Buffer.from(sig);
        const b = Buffer.from(expected);
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
        const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        if (!data.uid || Date.now() > data.exp) return null;
        return Number(data.uid);
    } catch {
        return null;
    }
}

function setSessionCookie(req, res, uid) {
    const token = firmarToken(uid);
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.cookie(SESSION_COOKIE, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: isHttps,
        maxAge: SESSION_MAX_AGE_MS,
        path: '/'
    });
    return token;
}

function clearSessionCookie(res) {
    res.clearCookie(SESSION_COOKIE, { path: '/' });
}

function getSessionUserId(req) {
    // 1. Revisar encabezado Authorization (respaldo si el navegador bloquea cookies)
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
        const uidFromHeader = verificarToken(authHeader.slice(7).trim());
        if (uidFromHeader) return uidFromHeader;
    }
    // 2. Revisar cookie HttpOnly
    return verificarToken(parseCookies(req)[SESSION_COOKIE]);
}

function construirAvatarDiscord(discordUser) {
    if (discordUser.avatar) {
        const ext = discordUser.avatar.startsWith('a_') ? 'gif' : 'png';
        return `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.${ext}?size=256`;
    }
    try {
        const index = Number((BigInt(discordUser.id) >> 22n) % 6n);
        return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
    } catch {
        return 'https://cdn.discordapp.com/embed/avatars/0.png';
    }
}

function getRedirectUri(req) {
    if (process.env.DISCORD_REDIRECT_URI && process.env.DISCORD_REDIRECT_URI.trim()) {
        return process.env.DISCORD_REDIRECT_URI.trim();
    }
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    return `${proto}://${req.get('host')}/auth/discord/callback`;
}

function redirigirConError(res, codigo, detalle = '') {
    const params = new URLSearchParams({ auth_error: codigo });
    if (detalle) params.set('auth_detail', String(detalle).slice(0, 180));
    return res.redirect(`/?${params.toString()}`);
}

function registerAuthRoutes(app, notificarCambioGlobal) {
    // Ruta de diagnóstico rápido (no expone secretos)
    app.get('/api/auth/debug', (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.json({
            has_client_id: Boolean((process.env.DISCORD_CLIENT_ID || '').trim()),
            has_client_secret: Boolean((process.env.DISCORD_CLIENT_SECRET || '').trim()),
            has_redirect_uri_env: Boolean((process.env.DISCORD_REDIRECT_URI || '').trim()),
            redirect_uri_activa: getRedirectUri(req),
            has_owner_id: Boolean((process.env.OWNER_DISCORD_ID || process.env.ADMIN_DISCORD_ID || '').trim()),
            has_bot_token: Boolean((process.env.DISCORD_BOT_TOKEN || '').trim()),
            has_guild_id: Boolean((process.env.DISCORD_GUILD_ID || '').trim()),
            sesion_activa: Boolean(getSessionUserId(req))
        });
    });

    app.get('/auth/discord', (req, res) => {
        const clientId = (process.env.DISCORD_CLIENT_ID || '').trim();
        if (!clientId) return redirigirConError(res, 'discord_no_configurado', 'Falta DISCORD_CLIENT_ID en Render');

        const params = new URLSearchParams({
            client_id: clientId,
            redirect_uri: getRedirectUri(req),
            response_type: 'code',
            scope: 'identify',
            state: req.query.link === '1' ? 'link' : 'login'
        });
        res.redirect(`https://discord.com/api/oauth2/authorize?${params.toString()}`);
    });

    app.get('/auth/discord/callback', async (req, res) => {
        const { code, state, error, error_description } = req.query;
        const clientId = (process.env.DISCORD_CLIENT_ID || '').trim();
        const clientSecret = (process.env.DISCORD_CLIENT_SECRET || '').trim();

        if (error) return redirigirConError(res, 'discord_cancelado', error_description || error);
        if (!clientId || !clientSecret) return redirigirConError(res, 'discord_no_configurado', 'Falta DISCORD_CLIENT_ID o DISCORD_CLIENT_SECRET en Render');
        if (!code) return redirigirConError(res, 'discord_cancelado', 'Discord no devolvió código de autorización');

        try {
            const redirectUri = getRedirectUri(req);
            const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({
                    client_id: clientId,
                    client_secret: clientSecret,
                    grant_type: 'authorization_code',
                    code: String(code),
                    redirect_uri: redirectUri
                })
            });

            if (!tokenRes.ok) {
                const errTxt = await tokenRes.text();
                console.error('Discord token exchange falló:', tokenRes.status, errTxt);
                return redirigirConError(res, 'discord_token', `HTTP ${tokenRes.status}: ${errTxt}`);
            }

            const tokenData = await tokenRes.json();
            const userRes = await fetch('https://discord.com/api/users/@me', {
                headers: { Authorization: `Bearer ${tokenData.access_token}` }
            });

            if (!userRes.ok) {
                const errTxt = await userRes.text();
                console.error('Discord /users/@me falló:', userRes.status, errTxt);
                return redirigirConError(res, 'discord_perfil', `HTTP ${userRes.status}: ${errTxt}`);
            }

            const discordUser = await userRes.json();
            const discordId = String(discordUser.id);
            const esOwner = esOwnerDiscord(discordId);
            const discordAvatar = construirAvatarDiscord(discordUser);
            const displayName = (discordUser.global_name || discordUser.username || 'Mecánico').trim();
            const baseUsername = (discordUser.username || `user_${discordId.slice(-4)}`).trim().toLowerCase();

            // Asegurar columna discord_id por si la tabla era vieja
            try { await db.execute("ALTER TABLE usuarios ADD COLUMN discord_id TEXT"); } catch {}

            // Vincular cuenta estando ya logueado
            if (state === 'link') {
                const currentUid = getSessionUserId(req);
                if (currentUid) {
                    const otro = await db.execute({
                        sql: "SELECT id FROM usuarios WHERE discord_id = ? AND id != ?",
                        args: [discordId, currentUid]
                    });
                    if (otro.rows.length > 0) return redirigirConError(res, 'discord_ya_vinculado');

                    if (esOwner) {
                        await db.execute({
                            sql: "UPDATE usuarios SET discord_id = ?, avatar = ?, rol = 'jefe', comision_porcentaje = 0 WHERE id = ?",
                            args: [discordId, discordAvatar, currentUid]
                        });
                    } else {
                        await db.execute({
                            sql: "UPDATE usuarios SET discord_id = ?, avatar = ? WHERE id = ?",
                            args: [discordId, discordAvatar, currentUid]
                        });
                    }

                    try {
                        await db.execute({
                            sql: `INSERT INTO ascensos_datos (usuario_id, discord_id) VALUES (?, ?)
                                  ON CONFLICT(usuario_id) DO UPDATE SET discord_id = excluded.discord_id`,
                            args: [currentUid, discordId]
                        });
                    } catch {}

                    await sincronizarUsuarioConDiscord(currentUid, { forzar: true, notificarCambioGlobal }).catch(() => {});
                    const token = setSessionCookie(req, res, currentUid);
                    return res.redirect(`/?discord_linked=1#ae_token=${encodeURIComponent(token)}`);
                }
            }

            // 1. Buscar cuenta existente por discord_id en usuarios
            let usuarioId = null;
            const byDiscord = await db.execute({ sql: "SELECT id FROM usuarios WHERE discord_id = ?", args: [discordId] });

            if (byDiscord.rows.length > 0) {
                usuarioId = Number(byDiscord.rows[0].id);
            } else {
                // 2. Buscar en ascensos_datos si ya tenía su Discord ID guardado
                try {
                    const byAscensos = await db.execute({ sql: "SELECT usuario_id FROM ascensos_datos WHERE discord_id = ?", args: [discordId] });
                    if (byAscensos.rows.length > 0) {
                        const existCheck = await db.execute({ sql: "SELECT id FROM usuarios WHERE id = ?", args: [Number(byAscensos.rows[0].usuario_id)] });
                        if (existCheck.rows.length > 0) usuarioId = Number(existCheck.rows[0].id);
                    }
                } catch {}
            }

            // 3. Si es el OWNER_DISCORD_ID y aún no estaba vinculado, ligar a la cuenta Jefe existente sin Discord
            if (!usuarioId && esOwner) {
                const jefeExistente = await db.execute(
                    "SELECT id FROM usuarios WHERE rol = 'jefe' AND (discord_id IS NULL OR discord_id = '') ORDER BY id ASC LIMIT 1"
                );
                if (jefeExistente.rows.length > 0) {
                    usuarioId = Number(jefeExistente.rows[0].id);
                }
            }

            if (usuarioId) {
                if (esOwner) {
                    await db.execute({
                        sql: "UPDATE usuarios SET discord_id = ?, avatar = ?, rol = 'jefe', comision_porcentaje = 0 WHERE id = ?",
                        args: [discordId, discordAvatar, usuarioId]
                    });
                } else {
                    await db.execute({
                        sql: "UPDATE usuarios SET discord_id = ?, avatar = ? WHERE id = ?",
                        args: [discordId, discordAvatar, usuarioId]
                    });
                }
            } else {
                const checkTotal = await db.execute("SELECT COUNT(*) as total FROM usuarios");
                const esPrimero = Number(checkTotal.rows[0].total) === 0;
                const rolInicial = (esOwner || esPrimero) ? 'jefe' : 'empleado';
                const comisionInicial = (esOwner || esPrimero) ? 0 : 30;

                let usernameFinal = baseUsername;
                const checkName = await db.execute({ sql: "SELECT id FROM usuarios WHERE usuario = ?", args: [usernameFinal] });
                if (checkName.rows.length > 0) usernameFinal = `${baseUsername}_${discordId.slice(-4)}`;

                const insertRes = await db.execute({
                    sql: `INSERT INTO usuarios (nombre, usuario, password, comision_porcentaje, rol, puntos, avatar, discord_id)
                          VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
                    args: [displayName, usernameFinal, 'DISCORD_OAUTH', comisionInicial, rolInicial, discordAvatar, discordId]
                });
                usuarioId = Number(insertRes.lastInsertRowid);
                notificarCambioGlobal('nuevo_usuario');
            }

            try {
                await db.execute({
                    sql: `INSERT INTO ascensos_datos (usuario_id, discord_id) VALUES (?, ?)
                          ON CONFLICT(usuario_id) DO UPDATE SET discord_id = excluded.discord_id`,
                    args: [usuarioId, discordId]
                });
            } catch {}

            await sincronizarUsuarioConDiscord(usuarioId, { forzar: true, notificarCambioGlobal })
                .catch(e => console.error('Aviso sync bot en login:', e.message));

            // Guardar en cookie Y pasar respaldo en el hash (#ae_token=...) para que nunca falle por bloqueo de cookies
            const token = setSessionCookie(req, res, usuarioId);
            res.redirect(`/#ae_token=${encodeURIComponent(token)}`);
        } catch (err) {
            console.error('Error crítico en callback de Discord:', err);
            return redirigirConError(res, 'discord_error', err.message);
        }
    });

    app.get('/api/auth/me', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        const uid = getSessionUserId(req);
        if (!uid) return res.json({ authenticated: false, user: null });

        try {
            await sincronizarUsuarioConDiscord(uid, { forzar: false, notificarCambioGlobal }).catch(() => {});

            const result = await db.execute({
                sql: `SELECT id, nombre, usuario, COALESCE(rol, 'empleado') as rol,
                             COALESCE(comision_porcentaje, 30) as comision_porcentaje,
                             COALESCE(puntos, 0) as puntos, avatar, discord_id,
                             COALESCE(created_at, CURRENT_TIMESTAMP) as created_at
                      FROM usuarios WHERE id = ?`,
                args: [uid]
            });

            if (result.rows.length === 0) {
                clearSessionCookie(res);
                return res.json({ authenticated: false, user: null });
            }

            const row = result.rows[0];
            const user = {
                id: Number(row.id),
                nombre: row.nombre,
                usuario: row.usuario,
                rol: row.rol,
                comision_porcentaje: Number(row.comision_porcentaje),
                puntos: Number(row.puntos) || 0,
                avatar: row.avatar || null,
                discord_id: row.discord_id || null,
                created_at: row.created_at
            };

            if (user.discord_id && esOwnerDiscord(user.discord_id) && (user.rol !== 'jefe' || user.comision_porcentaje !== 0)) {
                await db.execute({ sql: "UPDATE usuarios SET rol = 'jefe', comision_porcentaje = 0 WHERE id = ?", args: [uid] });
                user.rol = 'jefe';
                user.comision_porcentaje = 0;
            }

            res.json({ authenticated: true, user });
        } catch (err) {
            console.error('Error en /api/auth/me:', err);
            res.status(500).json({ authenticated: false, error: err.message });
        }
    });

    app.post('/api/auth/logout', (req, res) => {
        clearSessionCookie(res);
        res.json({ ok: true });
    });
}

module.exports = {
    registerAuthRoutes,
    setSessionCookie,
    clearSessionCookie,
    getSessionUserId
};