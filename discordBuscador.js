const {
    Client,
    GatewayIntentBits,
    EmbedBuilder,
    ActionRowBuilder,
    UserSelectMenuBuilder,
    StringSelectMenuBuilder,
    ButtonBuilder,
    ButtonStyle,
    REST,
    Routes,
    SlashCommandBuilder
} = require('discord.js');
const db = require('./database');
const { limpiarId, obtenerConfigDiscord } = require('./discordBot');

let botClient = null;
let botListo = false;

const MESES_CORTO = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const VENTAS_POR_PAGINA = 6;

function addDaysUTC(dateObj, days) {
    const d = new Date(dateObj.getTime());
    d.setUTCDate(d.getUTCDate() + days);
    return d;
}

function formatKeyUTC(d) {
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function formatCortoUTC(d) {
    return `${String(d.getUTCDate()).padStart(2, '0')} ${MESES_CORTO[d.getUTCMonth()]}`;
}

/**
 * Calcula la semana de corte dominical (Lunes a Domingo) en hora de México.
 * La clave es la fecha del domingo de corte (YYYY-MM-DD).
 */
function calcularSemanaCorteDomingo(fechaStr) {
    let y, m, day;
    const match = (fechaStr || '').toString().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
        y = Number(match[1]);
        m = Number(match[2]);
        day = Number(match[3]);
    } else {
        const mxHoy = new Date().toLocaleDateString('sv', { timeZone: 'America/Mexico_City' });
        const parts = mxHoy.split('-');
        y = Number(parts[0]);
        m = Number(parts[1]);
        day = Number(parts[2]);
    }

    const base = new Date(Date.UTC(y, m - 1, day, 12, 0, 0));
    const dow = base.getUTCDay(); // 0 = Domingo, 1 = Lunes ... 6 = Sábado
    const diasAlDomingo = dow === 0 ? 0 : (7 - dow);
    const domingo = addDaysUTC(base, diasAlDomingo);
    const lunes = addDaysUTC(domingo, -6);

    const key = formatKeyUTC(domingo);
    const rango = `${formatCortoUTC(lunes)} - ${formatCortoUTC(domingo)}`;
    const titulo = `Corte Dom ${formatCortoUTC(domingo)} ${domingo.getUTCFullYear()}`;
    return { key, rango, titulo };
}

function obtenerSemanaActualKey() {
    const mxHoy = new Date().toLocaleDateString('sv', { timeZone: 'America/Mexico_City' });
    return calcularSemanaCorteDomingo(mxHoy).key;
}

function formatearHoraFactura(fechaStr) {
    if (!fechaStr) return '--';
    const match = String(fechaStr).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    if (match) {
        const [, , mes, dia, hh, mm] = match;
        const hNum = Number(hh);
        const ampm = hNum >= 12 ? 'PM' : 'AM';
        const h12 = hNum % 12 || 12;
        return `${dia} ${MESES_CORTO[Number(mes) - 1]} · ${h12}:${mm} ${ampm}`;
    }
    return String(fechaStr).slice(0, 16);
}

function resumirItems(itemsJson) {
    if (!itemsJson) return 'Sin detalle';
    try {
        const arr = JSON.parse(itemsJson);
        if (!Array.isArray(arr) || arr.length === 0) return 'Sin detalle';
        const texto = arr.map(it => `${it.cantidad}x ${it.nombre}`).join(', ');
        return texto.length > 95 ? texto.slice(0, 92) + '...' : texto;
    } catch {
        return 'Sin detalle';
    }
}

async function buscarTrabajadorPorDiscordId(discordId) {
    const idLimpio = limpiarId(discordId);
    if (!idLimpio) return null;

    let res = await db.execute({ sql: "SELECT * FROM usuarios WHERE discord_id = ? LIMIT 1", args: [idLimpio] });
    if (res.rows.length > 0) return res.rows[0];

    try {
        const asc = await db.execute({ sql: "SELECT usuario_id FROM ascensos_datos WHERE discord_id = ? LIMIT 1", args: [idLimpio] });
        if (asc.rows.length > 0) {
            res = await db.execute({ sql: "SELECT * FROM usuarios WHERE id = ? LIMIT 1", args: [Number(asc.rows[0].usuario_id)] });
            if (res.rows.length > 0) return res.rows[0];
        }
    } catch {}

    return null;
}

async function obtenerDatosVentasTrabajador(usuarioId) {
    const userRes = await db.execute({ sql: "SELECT * FROM usuarios WHERE id = ? LIMIT 1", args: [Number(usuarioId)] });
    if (userRes.rows.length === 0) return null;
    const trabajador = userRes.rows[0];

    const factRes = await db.execute({
        sql: "SELECT * FROM facturas WHERE usuario_id = ? ORDER BY fecha DESC, id DESC LIMIT 400",
        args: [Number(usuarioId)]
    });

    const semanasMap = new Map();
    const semanaActualKey = obtenerSemanaActualKey();

    factRes.rows.forEach(f => {
        const sem = calcularSemanaCorteDomingo(f.fecha);
        if (!semanasMap.has(sem.key)) {
            semanasMap.set(sem.key, {
                key: sem.key,
                titulo: sem.titulo,
                rango: sem.rango,
                esActual: sem.key === semanaActualKey,
                facturas: [],
                totalVendido: 0,
                gananciaTaller: 0,
                comision: 0
            });
        }
        const bucket = semanasMap.get(sem.key);
        bucket.facturas.push(f);
        bucket.totalVendido += Number(f.total_cliente) || 0;
        bucket.gananciaTaller += Number(f.ganancia_neta) || 0;
        bucket.comision += Number(f.comision_empleado) || 0;
    });

    const semanas = Array.from(semanasMap.values()).sort((a, b) => b.key.localeCompare(a.key));
    return { trabajador, semanas, totalFacturasGlobal: factRes.rows.length };
}

function construirRespuestaVentas(datos, semanaKeySeleccionada = null, pagina = 0) {
    const { trabajador, semanas, totalFacturasGlobal } = datos;
    const discordTag = trabajador.discord_id ? `<@${limpiarId(trabajador.discord_id)}>` : `**${trabajador.nombre}**`;

    if (semanas.length === 0) {
        const embedVacio = new EmbedBuilder()
            .setColor(0x64748b)
            .setTitle(`📋 Historial de Ventas · ${trabajador.nombre}`)
            .setDescription(`${discordTag} todavía no tiene ventas registradas en el sistema.`)
            .setTimestamp();
        return { embeds: [embedVacio], components: [] };
    }

    const totalGlobalVendido = semanas.reduce((a, s) => a + s.totalVendido, 0);
    const totalGlobalComision = semanas.reduce((a, s) => a + s.comision, 0);

    // Selector de semanas (máximo 24 semanas + 1 opción de resumen general)
    const opcionesMenu = [
        {
            label: '📊 Resumen de Todas las Semanas',
            description: `${semanas.length} semana(s) · ${totalFacturasGlobal} órdenes · $${totalGlobalVendido.toLocaleString()}`,
            value: 'ALL',
            default: semanaKeySeleccionada === 'ALL'
        }
    ];

    const semanaElegida = semanaKeySeleccionada === 'ALL'
        ? null
        : (semanas.find(s => s.key === semanaKeySeleccionada) || semanas[0]);

    semanas.slice(0, 24).forEach(s => {
        opcionesMenu.push({
            label: `${s.esActual ? '🟢 ' : '📅 '}${s.titulo}`.slice(0, 100),
            description: `${s.rango} · ${s.facturas.length} ventas · $${s.totalVendido.toLocaleString()}`.slice(0, 100),
            value: s.key,
            default: Boolean(semanaElegida && semanaElegida.key === s.key)
        });
    });

    const rowSelector = new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
            .setCustomId(`ae_sem:${trabajador.id}`)
            .setPlaceholder('Selecciona una semana de corte (Domingo)...')
            .addOptions(opcionesMenu)
    );

    // MODO 1: RESUMEN COMPARATIVO DE TODAS LAS SEMANAS
    if (semanaKeySeleccionada === 'ALL') {
        const lineas = semanas.slice(0, 12).map(s => {
            const pref = s.esActual ? '🟢' : '📅';
            return `${pref} **${s.titulo}** *(${s.rango})*\n└ \`${s.facturas.length} ventas\` · Vendido: **$${s.totalVendido.toLocaleString()}** · Taller: **$${s.gananciaTaller.toLocaleString()}** · Comisión: **$${s.comision.toLocaleString()}**`;
        }).join('\n\n');

        const embedResumen = new EmbedBuilder()
            .setColor(0x0ea5e9)
            .setTitle(`📊 Resumen Semanal · ${trabajador.nombre}`)
            .setDescription(`Mecánico: ${discordTag} · Comisión actual: **${trabajador.comision_porcentaje ?? 30}%**\nCortes agrupados cada domingo (Lunes a Domingo).\n\n${lineas}`)
            .addFields(
                { name: '🧾 Total Órdenes', value: `\`${totalFacturasGlobal}\``, inline: true },
                { name: '💵 Vendido Histórico', value: `\`$${totalGlobalVendido.toLocaleString()}\``, inline: true },
                { name: '💰 Comisiones Totales', value: `\`$${totalGlobalComision.toLocaleString()}\``, inline: true }
            )
            .setFooter({ text: 'AutoExotic • Selecciona una semana abajo para ver cada factura' })
            .setTimestamp();

        if (trabajador.avatar && trabajador.avatar.startsWith('http')) embedResumen.setThumbnail(trabajador.avatar);
        return { embeds: [embedResumen], components: [rowSelector] };
    }

    // MODO 2: DETALLE DE UNA SEMANA ESPECÍFICA (CON PAGINACIÓN)
    const totalPaginas = Math.max(1, Math.ceil(semanaElegida.facturas.length / VENTAS_POR_PAGINA));
    const pagSegura = Math.max(0, Math.min(pagina, totalPaginas - 1));
    const inicio = pagSegura * VENTAS_POR_PAGINA;
    const bloque = semanaElegida.facturas.slice(inicio, inicio + VENTAS_POR_PAGINA);

    const detalleVentas = bloque.map(f => {
        const estadoTag = Number(f.archivada) === 1 ? ' *(Cerrada)*' : '';
        return [
            `**#${f.id}** · ${formatearHoraFactura(f.fecha)}${estadoTag}`,
            `👤 Cliente: **${f.cliente || 'General'}**`,
            `🛠️ ${resumirItems(f.items_json)}`,
            `💵 Total: **$${Number(f.total_cliente).toLocaleString()}** · Taller: \`$${Number(f.ganancia_neta).toLocaleString()}\` · Com.: \`$${Number(f.comision_empleado).toLocaleString()}\``
        ].join('\n');
    }).join('\n\n');

    const embedSemana = new EmbedBuilder()
        .setColor(semanaElegida.esActual ? 0x06b6d4 : 0x6366f1)
        .setTitle(`${semanaElegida.esActual ? '🟢' : '📅'} ${semanaElegida.titulo} · ${trabajador.nombre}`)
        .setDescription(
            `Mecánico: ${discordTag} · Periodo: **${semanaElegida.rango}**\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n${detalleVentas}`
        )
        .addFields(
            { name: '🧾 Ventas Semana', value: `\`${semanaElegida.facturas.length}\``, inline: true },
            { name: '💵 Total Vendido', value: `\`$${semanaElegida.totalVendido.toLocaleString()}\``, inline: true },
            { name: '💰 Comisión / Taller', value: `\`$${semanaElegida.comision.toLocaleString()}\` / \`$${semanaElegida.gananciaTaller.toLocaleString()}\``, inline: true }
        )
        .setFooter({ text: `Página ${pagSegura + 1} de ${totalPaginas} • AutoExotic (Corte cada Domingo)` })
        .setTimestamp();

    if (trabajador.avatar && trabajador.avatar.startsWith('http')) embedSemana.setThumbnail(trabajador.avatar);

    const components = [rowSelector];
    if (totalPaginas > 1) {
        const rowPag = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`ae_pag:${trabajador.id}:${semanaElegida.key}:${pagSegura - 1}`)
                .setLabel('◀ Anterior')
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(pagSegura <= 0),
            new ButtonBuilder()
                .setCustomId(`ae_pag:${trabajador.id}:${semanaElegida.key}:${pagSegura + 1}`)
                .setLabel('Siguiente ▶')
                .setStyle(ButtonStyle.Primary)
                .setDisabled(pagSegura >= totalPaginas - 1)
        );
        components.push(rowPag);
    }

    return { embeds: [embedSemana], components };
}

function construirPanelBuscador() {
    const embed = new EmbedBuilder()
        .setColor(0x0ea5e9)
        .setTitle('🔎 BUSCADOR DE VENTAS — AUTOEXOTIC')
        .setDescription(
            'Selecciona a cualquier trabajador en el menú de abajo para consultar **todas sus ventas separadas por semana (corte cada domingo)**.\n\n' +
            '• Muestra el desglose de cada orden, cliente, piezas y totales.\n' +
            '• Permite cambiar entre la semana actual y cortes de domingos pasados.\n' +
            '• La respuesta solo te aparece a ti para mantener el canal limpio.'
        )
        .setFooter({ text: 'AutoExotic • Control Semanal de Ventas' });

    const row = new ActionRowBuilder().addComponents(
        new UserSelectMenuBuilder()
            .setCustomId('ae_buscar_user')
            .setPlaceholder('👤 Selecciona un mecánico para ver sus ventas...')
            .setMinValues(1)
            .setMaxValues(1)
    );

    return { embeds: [embed], components: [row] };
}

async function registrarComandosSlash(botToken, guildId) {
    const clientId = (process.env.DISCORD_CLIENT_ID || '').trim();
    if (!clientId || !guildId) return;

    const comandos = [
        new SlashCommandBuilder()
            .setName('buscador')
            .setDescription('Publica el panel fijo con el buscador de ventas por semana (corte domingo)'),
        new SlashCommandBuilder()
            .setName('ventas')
            .setDescription('Consulta las ventas de un mecánico separadas por semana (corte cada domingo)')
            .addUserOption(opt => opt.setName('trabajador').setDescription('Selecciona al mecánico').setRequired(true))
    ].map(c => c.toJSON());

    const rest = new REST({ version: '10' }).setToken(botToken);
    try {
        await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: comandos });
        console.log('Comandos slash (/buscador, /ventas) registrados en Discord.');
    } catch (err) {
        console.error('Aviso registrando comandos slash:', err.message);
    }
}

async function publicarPanelBuscadorEnCanal(canalIdRaw) {
    if (!botClient || !botListo) {
        return { ok: false, razon: 'El Bot de Discord aún no está conectado. Verifica DISCORD_BOT_TOKEN en Render.' };
    }
    const canalId = limpiarId(canalIdRaw);
    if (!canalId || !/^\d{15,22}$/.test(canalId)) {
        return { ok: false, razon: 'Ingresa un ID de canal válido.' };
    }

    try {
        const canal = await botClient.channels.fetch(canalId);
        if (!canal || typeof canal.send !== 'function') {
            return { ok: false, razon: 'No se encontró ese canal de texto o el Bot no tiene acceso.' };
        }
        await canal.send(construirPanelBuscador());
        return { ok: true };
    } catch (err) {
        return { ok: false, razon: `Error publicando panel: ${err.message}` };
    }
}

async function iniciarBotBuscador() {
    const botToken = (process.env.DISCORD_BOT_TOKEN || '').trim();
    if (!botToken) {
        console.log('DISCORD_BOT_TOKEN no definido; buscador interactivo de Discord en pausa.');
        return;
    }

    botClient = new Client({ intents: [GatewayIntentBits.Guilds] });

    botClient.once('ready', async () => {
        botListo = true;
        console.log(`Bot Buscador conectado como ${botClient.user.tag}`);
        const cfg = await obtenerConfigDiscord();
        const guildId = limpiarId(process.env.DISCORD_GUILD_ID || cfg.guild_id || '');
        if (guildId) await registrarComandosSlash(botToken, guildId);
    });

    botClient.on('interactionCreate', async (interaction) => {
        try {
            // 1. Comando /buscador -> publica panel permanente en el canal
            if (interaction.isChatInputCommand() && interaction.commandName === 'buscador') {
                await interaction.reply({ content: '✅ Panel del buscador publicado en este canal.', ephemeral: true });
                await interaction.channel.send(construirPanelBuscador());
                return;
            }

            // 2. Comando /ventas @trabajador
            if (interaction.isChatInputCommand() && interaction.commandName === 'ventas') {
                await interaction.deferReply({ ephemeral: true });
                const targetDiscord = interaction.options.getUser('trabajador');
                const trabajador = await buscarTrabajadorPorDiscordId(targetDiscord.id);
                if (!trabajador) {
                    return interaction.editReply({ content: `❌ No encontré a <@${targetDiscord.id}> vinculado en la página web de AutoExotic.` });
                }
                const datos = await obtenerDatosVentasTrabajador(trabajador.id);
                return interaction.editReply(construirRespuestaVentas(datos, null, 0));
            }

            // 3. Menú selector de usuario del Panel Buscador
            if (interaction.isUserSelectMenu() && interaction.customId === 'ae_buscar_user') {
                await interaction.deferReply({ ephemeral: true });
                const selectedDiscordId = interaction.values[0];
                const trabajador = await buscarTrabajadorPorDiscordId(selectedDiscordId);
                if (!trabajador) {
                    return interaction.editReply({ content: `❌ <@${selectedDiscordId}> no está registrado o vinculado en la página de AutoExotic.` });
                }
                const datos = await obtenerDatosVentasTrabajador(trabajador.id);
                return interaction.editReply(construirRespuestaVentas(datos, null, 0));
            }

            // 4. Selector de semana (Corte cada domingo)
            if (interaction.isStringSelectMenu() && interaction.customId.startsWith('ae_sem:')) {
                const usuarioId = Number(interaction.customId.split(':')[1]);
                const weekKey = interaction.values[0];
                const datos = await obtenerDatosVentasTrabajador(usuarioId);
                if (!datos) return interaction.update({ content: '❌ Trabajador no encontrado.', embeds: [], components: [] });
                return interaction.update(construirRespuestaVentas(datos, weekKey, 0));
            }

            // 5. Botones de paginación
            if (interaction.isButton() && interaction.customId.startsWith('ae_pag:')) {
                const [, uidStr, weekKey, pageStr] = interaction.customId.split(':');
                const datos = await obtenerDatosVentasTrabajador(Number(uidStr));
                if (!datos) return interaction.update({ content: '❌ Trabajador no encontrado.', embeds: [], components: [] });
                return interaction.update(construirRespuestaVentas(datos, weekKey, Number(pageStr) || 0));
            }
        } catch (err) {
            console.error('Error en interacción de Discord:', err.message);
            try {
                if (interaction.deferred || interaction.replied) {
                    await interaction.editReply({ content: '⚠️ Ocurrió un error consultando las ventas. Intenta de nuevo.' });
                } else {
                    await interaction.reply({ content: '⚠️ Ocurrió un error consultando las ventas.', ephemeral: true });
                }
            } catch {}
        }
    });

    botClient.login(botToken).catch(err => {
        console.error('No se pudo conectar el Bot Buscador:', err.message);
    });
}

module.exports = {
    iniciarBotBuscador,
    publicarPanelBuscadorEnCanal
};