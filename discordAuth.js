const crypto = require('crypto');
const db = require('./database');
const { sincronizarUsuarioConDiscord } = require('./discordBot');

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
            list[cookie.slice(0, idx).trim()] = decodeURIComponent(cookie.slice(idx + 1).trim());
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
    const parts = [
        `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        `Max-Age=${Math.floor(SESSION_MAX_AGE_MS / 1000)}`
    ];
    if (isHttps) parts.push('Secure');
    res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res) {
    res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

function getSessionUserId(req) {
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

function registerAuthRoutes(app, notificarCambioGlobal) {
    app.get('/auth/discord', (req, res) => {
        const clientId = (process.env.DISCORD_CLIENT_ID || '').trim();
        if (!clientId) return res.redirect('/?auth_error=discord_no_configurado');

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
        const { code, state } = req.query;
        const clientId = (process.env.DISCORD_CLIENT_ID || '').trim();
        const clientSecret = (process.env.DISCORD_CLIENT_SECRET || '').trim();
        if (!code || !clientId || !clientSecret) return res.redirect('/?auth_error=discord_cancelado');

        try {
            const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({
                    client_id: clientId,
                    client_secret: clientSecret,
                    grant_type: 'authorization_code',
                    code: String(code),
                    redirect_uri: getRedirectUri(req)
                })
            });
            if (!tokenRes.ok) return res.redirect('/?auth_error=discord_token');

            const tokenData = await tokenRes.json();
            const userRes = await fetch('https://discord.com/api/users/@me', {
                headers: { Authorization: `Bearer ${tokenData.access_token}` }
            });
            if (!userRes.ok) return res.redirect('/?auth_error=discord_perfil');

            const discordUser = await userRes.json();
            const discordId = String(discordUser.id);
            const discordAvatar = construirAvatarDiscord(discordUser);
            const displayName = (discordUser.global_name || discordUser.username || 'Mecánico').trim();
            const baseUsername = (discordUser.username || `user_${discordId.slice(-4)}`).trim().toLowerCase();

            // Caso A: Usuario ya conectado vinculando su propia cuenta clásica con su Discord
            if (state === 'link') {
                const currentUid = getSessionUserId(req);
                if (currentUid) {
                    const otro = await db.execute({
                        sql: "SELECT id FROM usuarios WHERE discord_id = ? AND id != ?",
                        args: [discordId, currentUid]
                    });
                    if (otro.rows.length > 0) {
                        return res.redirect('/?auth_error=discord_ya_vinculado');
                    }

                    await db.execute({
                        sql: "UPDATE usuarios SET discord_id = ?, avatar = ? WHERE id = ?",
                        args: [discordId, discordAvatar, currentUid]
                    });
                    await db.execute({
                        sql: `INSERT INTO ascensos_datos (usuario_id, discord_id) VALUES (?, ?)
                              ON CONFLICT(usuario_id) DO UPDATE SET discord_id = excluded.discord_id`,
                        args: [currentUid, discordId]
                    });

                    await sincronizarUsuarioConDiscord(currentUid, { forzar: true, notificarCambioGlobal });
                    return res.redirect('/?discord_linked=1');
                }
            }

            // Caso B: Buscar cuenta existente por discord_id (usuarios o ascensos_datos) para conservar todo su progreso
            let usuarioId = null;
            const byDiscord = await db.execute({ sql: "SELECT id FROM usuarios WHERE discord_id = ?", args: [discordId] });

            if (byDiscord.rows.length > 0) {
                usuarioId = Number(byDiscord.rows[0].id);
            } else {
                const byAscensos = await db.execute({ sql: "SELECT usuario_id FROM ascensos_datos WHERE discord_id = ?", args: [discordId] });
                if (byAscensos.rows.length > 0) {
                    const existCheck = await db.execute({ sql: "SELECT id FROM usuarios WHERE id = ?", args: [Number(byAscensos.rows[0].usuario_id)] });
                    if (existCheck.rows.length > 0) usuarioId = Number(existCheck.rows[0].id);
                }
            }

            if (usuarioId) {
                // Conservar progreso; actualizar discord_id y foto base
                await db.execute({
                    sql: "UPDATE usuarios SET discord_id = ?, avatar = ? WHERE id = ?",
                    args: [discordId, discordAvatar, usuarioId]
                });
            } else {
                // Crear cuenta nueva
                const checkTotal = await db.execute("SELECT COUNT(*) as total FROM usuarios");
                const esPrimero = Number(checkTotal.rows[0].total) === 0;
                const rolInicial = esPrimero ? 'jefe' : 'empleado';
                const comisionInicial = esPrimero ? 0 : 30;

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

            await db.execute({
                sql: `INSERT INTO ascensos_datos (usuario_id, discord_id) VALUES (?, ?)
                      ON CONFLICT(usuario_id) DO UPDATE SET discord_id = excluded.discord_id`,
                args: [usuarioId, discordId]
            });

            // El Bot consulta tu servidor de Discord y actualiza apodo del servidor + foto + rango automáticamente
            await sincronizarUsuarioConDiscord(usuarioId, { forzar: true, notificarCambioGlobal });

            setSessionCookie(req, res, usuarioId);
            res.redirect('/');
        } catch (err) {
            console.error('Error en callback de Discord:', err);
            res.redirect('/?auth_error=discord_error');
        }
    });

    app.get('/api/auth/me', async (req, res) => {
        const uid = getSessionUserId(req);
        if (!uid) return res.json({ authenticated: false, user: null });

        try {
            // Sincronización silenciosa con el Bot (máx 1 vez cada 2 min) para detectar cambios de apodo o rango en Discord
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
            res.json({ authenticated: true, user: result.rows[0] });
        } catch (err) {
            res.status(500).json({ error: err.message });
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