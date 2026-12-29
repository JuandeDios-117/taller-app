const db = require('./database');

async function obtenerConfigLogs() {
    const cfg = {};
    try {
        const res = await db.execute("SELECT clave, valor FROM discord_config WHERE clave IN ('log_canal_ventas', 'log_canal_motores')");
        res.rows.forEach(r => { cfg[r.clave] = (r.valor || '').trim(); });
    } catch {}
    return cfg;
}

function limpiarDestino(valor) {
    return (valor || '').toString().replace(/[<#>]/g, '').trim();
}

/**
 * Envía un embed a Discord aceptando tanto:
 * - Un ID de canal numérico (usa el Bot con DISCORD_BOT_TOKEN)
 * - Una URL de Webhook (https://discord.com/api/webhooks/...)
 */
async function enviarMensajeCanalDiscord(destinoRaw, payload) {
    const destino = limpiarDestino(destinoRaw);
    if (!destino) return { enviado: false, razon: 'Canal o Webhook no configurado.' };

    try {
        // Opción A: URL de Webhook
        if (destino.startsWith('http://') || destino.startsWith('https://')) {
            const res = await fetch(destino, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    username: 'AutoExotic • Registro Oficial',
                    ...payload
                })
            });
            if (!res.ok) {
                const txt = await res.text().catch(() => '');
                return { enviado: false, razon: `Webhook HTTP ${res.status}: ${txt.slice(0, 120)}` };
            }
            return { enviado: true, modo: 'webhook' };
        }

        // Opción B: ID de Canal usando el Bot de Discord
        const botToken = (process.env.DISCORD_BOT_TOKEN || '').trim();
        if (!botToken) {
            return { enviado: false, razon: 'Falta DISCORD_BOT_TOKEN en Render para enviar por ID de canal.' };
        }

        const res = await fetch(`https://discord.com/api/v10/channels/${destino}/messages`, {
            method: 'POST',
            headers: {
                Authorization: `Bot ${botToken}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                content: payload.content || undefined,
                embeds: payload.embeds || []
            })
        });

        if (!res.ok) {
            const txt = await res.text().catch(() => '');
            return { enviado: false, razon: `Bot HTTP ${res.status} (revisa que el Bot tenga permiso de Enviar Mensajes y Enlaces en ese canal): ${txt.slice(0, 120)}` };
        }
        return { enviado: true, modo: 'bot' };
    } catch (err) {
        return { enviado: false, razon: err.message };
    }
}

function formatearTagMecanico(nombre, discordId) {
    const idLimpio = (discordId || '').toString().replace(/[<@!>]/g, '').trim();
    return idLimpio ? `<@${idLimpio}> (\`${nombre}\`)` : `**${nombre}**`;
}

/**
 * 1. LOG PARA EL CANAL #ventas-hechas
 */
async function enviarLogVentaDiscord(datos) {
    const cfg = await obtenerConfigLogs();
    if (!cfg.log_canal_ventas) return { enviado: false, razon: 'Canal de ventas no configurado.' };

    const unixAhora = Math.floor(Date.now() / 1000);
    const fechaMx = new Date().toLocaleString('es-MX', {
        timeZone: 'America/Mexico_City',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true
    });

    const lineasItems = (datos.items || []).map(it => {
        const precioU = Number(it.precioCobrado ?? it.venta ?? 0);
        const totalL = Number(it.totalFinalLinea ?? (precioU * it.cantidad));
        const descTxt = it.descuentoMontoLinea > 0 ? ` *(-$${Number(it.descuentoMontoLinea).toLocaleString()})*` : '';
        return `• **${it.cantidad}x** ${it.nombre} — \`$${precioU.toLocaleString()} c/u\` ➔ **$${totalL.toLocaleString()}**${descTxt}`;
    });

    let textoItems = lineasItems.join('\n') || 'Sin detalle de piezas.';
    if (textoItems.length > 1000) {
        textoItems = textoItems.slice(0, 960) + '\n*...y más piezas en la orden.*';
    }

    const resumenCostos = [
        `• **Subtotal Base:** \`$${Number(datos.subtotal || 0).toLocaleString()}\``,
        datos.descuento_porcentaje > 0 ? `• **Descuento Aplicado:** \`${datos.descuento_porcentaje}%\`` : null,
        datos.es_precio_fabrica ? `• **Modalidad:** \`🛡️ Precio de Fábrica (Admin)\`` : null,
        `• **Costo Fábrica:** \`$${Number(datos.coste_fabrica_total || 0).toLocaleString()}\``,
        `• **Ganancia Taller:** \`$${Number(datos.ganancia_neta || 0).toLocaleString()}\``,
        `• **Comisión Mecánico (${datos.porcentaje_comision || 0}%):** \`$${Number(datos.comision_empleado || 0).toLocaleString()}\``
    ].filter(Boolean).join('\n');

    const embed = {
        title: `🧾 VENTA REGISTRADA · ORDEN #${datos.factura_id}`,
        color: datos.es_precio_fabrica ? 0xf43f5e : (datos.total_cliente >= 500000 ? 0xf59e0b : 0x06b6d4),
        description: `Se ha completado una nueva orden en **AutoExotic**.`,
        fields: [
            { name: '👷 Mecánico', value: formatearTagMecanico(datos.trabajador_nombre, datos.trabajador_discord_id), inline: true },
            { name: '👤 Cliente', value: `**${datos.cliente}**`, inline: true },
            { name: '🕒 Hora del Registro', value: `<t:${unixAhora}:F>\n🇲🇽 \`${fechaMx}\``, inline: false },
            { name: '🛠️ Pedido / Piezas Instaladas', value: textoItems, inline: false },
            { name: '📊 Desglose de Costos', value: resumenCostos, inline: false },
            { name: '💵 TOTAL COBRADO', value: `\`\`\`fix\n$${Number(datos.total_cliente || 0).toLocaleString()}\n\`\`\``, inline: false }
        ],
        footer: { text: `AutoExotic • Registro #${datos.factura_id}` },
        timestamp: new Date().toISOString()
    };

    return enviarMensajeCanalDiscord(cfg.log_canal_ventas, { embeds: [embed] });
}

/**
 * 2A. LOG DE COMPRA DE MOTORES V8 / V12 (REABASTECIMIENTO)
 */
async function enviarLogCompraMotoresDiscord(datos) {
    const cfg = await obtenerConfigLogs();
    if (!cfg.log_canal_motores) return { enviado: false, razon: 'Canal de log de motores no configurado.' };

    const unixAhora = Math.floor(Date.now() / 1000);
    const esV12 = datos.tipo_motor === 'v12';

    const embed = {
        title: `📦 COMPRA DE MOTORES ${datos.tipo_motor.toUpperCase()} A FÁBRICA`,
        color: esV12 ? 0xa855f7 : 0x3b82f6,
        fields: [
            { name: '👤 Comprado por', value: formatearTagMecanico(datos.usuario_nombre, datos.usuario_discord_id), inline: true },
            { name: '🕒 Fecha y Hora', value: `<t:${unixAhora}:F>`, inline: true },
            { name: '🔧 Detalle de Compra', value: `• **Motor:** ${esV12 ? '🟣 Motor V12' : '🔵 Motor V8'}\n• **Cantidad:** \`+${datos.cantidad} unidad(es)\`\n• **Costo Unitario:** \`$${Number(datos.costo_unitario).toLocaleString()}\`\n• **Total Invertido:** **$${Number(datos.costo_total).toLocaleString()}**`, inline: false },
            { name: '📊 Stock Actualizado', value: `• **V8:** \`${datos.v8_antes} ➔ ${datos.v8_despues}\`\n• **V12:** \`${datos.v12_antes} ➔ ${datos.v12_despues}\`\n• **Capital Restante:** \`$${Number(datos.capital_despues).toLocaleString()}\``, inline: false }
        ],
        footer: { text: 'AutoExotic • Control de Almacén' },
        timestamp: new Date().toISOString()
    };

    return enviarMensajeCanalDiscord(cfg.log_canal_motores, { embeds: [embed] });
}

/**
 * 2B. LOG DE CONSUMO DE MOTORES V8 / V12 EN UNA VENTA
 */
async function enviarLogGastoMotoresDiscord(datos) {
    const cfg = await obtenerConfigLogs();
    if (!cfg.log_canal_motores) return { enviado: false, razon: 'Canal de log de motores no configurado.' };

    const unixAhora = Math.floor(Date.now() / 1000);
    const usados = [];
    if (datos.v8_usados > 0) usados.push(`🔵 **-${datos.v8_usados}x Motor V8**`);
    if (datos.v12_usados > 0) usados.push(`🟣 **-${datos.v12_usados}x Motor V12**`);

    const alertas = [];
    if (datos.v8_despues === 0 && datos.v8_usados > 0) alertas.push('🚨 **MOTORES V8 AGOTADOS (0 en stock)**');
    else if (datos.v8_despues <= 2 && datos.v8_usados > 0) alertas.push(`⚠️ Stock bajo de V8 (${datos.v8_despues} restantes)`);

    if (datos.v12_despues === 0 && datos.v12_usados > 0) alertas.push('🚨 **MOTORES V12 AGOTADOS (0 en stock)**');
    else if (datos.v12_despues <= 1 && datos.v12_usados > 0) alertas.push(`⚠️ Stock bajo de V12 (${datos.v12_despues} restante)`);

    const embed = {
        title: `📤 SALIDA DE MOTORES · ORDEN #${datos.factura_id}`,
        color: alertas.length > 0 ? 0xf43f5e : 0xf59e0b,
        fields: [
            { name: '👷 Vendido por', value: formatearTagMecanico(datos.trabajador_nombre, datos.trabajador_discord_id), inline: true },
            { name: '👤 Cliente', value: `**${datos.cliente}**`, inline: true },
            { name: '🕒 Hora', value: `<t:${unixAhora}:F>`, inline: false },
            { name: '⚙️ Motores Descontados', value: usados.join('  |  '), inline: false },
            { name: '📦 Existencias Restantes', value: `• **Stock V8:** \`${datos.v8_antes} ➔ ${datos.v8_despues}\`\n• **Stock V12:** \`${datos.v12_antes} ➔ ${datos.v12_despues}\`${alertas.length ? `\n\n${alertas.join('\n')}` : ''}`, inline: false }
        ],
        footer: { text: `AutoExotic • Salida de Almacén #${datos.factura_id}` },
        timestamp: new Date().toISOString()
    };

    return enviarMensajeCanalDiscord(cfg.log_canal_motores, { embeds: [embed] });
}

/**
 * 2C. LOG DE AJUSTE MANUAL DE ALMACÉN
 */
async function enviarLogAjusteAlmacenDiscord(datos) {
    const cfg = await obtenerConfigLogs();
    if (!cfg.log_canal_motores) return { enviado: false, razon: 'Canal de log de motores no configurado.' };

    const unixAhora = Math.floor(Date.now() / 1000);
    const embed = {
        title: `⚙️ AJUSTE MANUAL DE ALMACÉN`,
        color: 0x64748b,
        fields: [
            { name: '👑 Modificado por', value: formatearTagMecanico(datos.usuario_nombre, datos.usuario_discord_id), inline: true },
            { name: '🕒 Hora', value: `<t:${unixAhora}:F>`, inline: true },
            { name: '📦 Nuevos Valores', value: `• **Stock V8:** \`${datos.v8_antes} ➔ ${datos.v8_despues}\`\n• **Stock V12:** \`${datos.v12_antes} ➔ ${datos.v12_despues}\`\n• **Capital en Caja:** \`$${Number(datos.capital_despues).toLocaleString()}\``, inline: false }
        ],
        footer: { text: 'AutoExotic • Auditoría de Almacén' },
        timestamp: new Date().toISOString()
    };

    return enviarMensajeCanalDiscord(cfg.log_canal_motores, { embeds: [embed] });
}

/**
 * PRUEBA DE CANAL DESDE LA WEB
 */
async function enviarLogPruebaDiscord(tipo, responsable) {
    const cfg = await obtenerConfigLogs();
    const destino = tipo === 'ventas' ? cfg.log_canal_ventas : cfg.log_canal_motores;
    const nombreCanal = tipo === 'ventas' ? '#ventas-hechas' : 'Log de Motores V8/V12';

    return enviarMensajeCanalDiscord(destino, {
        embeds: [{
            title: `✅ PRUEBA DE CONEXIÓN EXITOSA`,
            description: `El canal **${nombreCanal}** quedó conectado correctamente con **AutoExotic**.`,
            color: 0x10b981,
            footer: { text: `Prueba iniciada por ${responsable || 'Admin'}` },
            timestamp: new Date().toISOString()
        }]
    });
}

module.exports = {
    enviarMensajeCanalDiscord,
    enviarLogVentaDiscord,
    enviarLogCompraMotoresDiscord,
    enviarLogGastoMotoresDiscord,
    enviarLogAjusteAlmacenDiscord,
    enviarLogPruebaDiscord
};