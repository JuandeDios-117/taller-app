const { obtenerConfigDiscord, enviarMensajeBotCanal } = require('./discordBot');

function formatearTagMecanico(nombre, discordId) {
    const idLimpio = (discordId || '').toString().replace(/[<@!>]/g, '').trim();
    return idLimpio ? `<@${idLimpio}> (\`${nombre}\`)` : `**${nombre}**`;
}

/**
 * 1. LOG PARA EL CANAL #ventas-hechas (VÍA BOT)
 */
async function enviarLogVentaDiscord(datos) {
    const cfg = await obtenerConfigDiscord();
    if (!cfg.log_canal_ventas) return { enviado: false, razon: 'Canal #ventas-hechas no configurado.' };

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
    if (textoItems.length > 1000) textoItems = textoItems.slice(0, 960) + '\n*...y más piezas.*';

    const resumenCostos = [
        `• **Subtotal Base:** \`$${Number(datos.subtotal || 0).toLocaleString()}\``,
        datos.descuento_porcentaje > 0 ? `• **Descuento Aplicado:** \`${datos.descuento_porcentaje}%\`` : null,
        datos.es_precio_fabrica ? `• **Modalidad:** \`Precio de Fábrica (Admin)\`` : null,
        `• **Costo Fábrica:** \`$${Number(datos.coste_fabrica_total || 0).toLocaleString()}\``,
        `• **Ganancia Taller:** \`$${Number(datos.ganancia_neta || 0).toLocaleString()}\``,
        `• **Comisión Mecánico (${datos.porcentaje_comision || 0}%):** \`$${Number(datos.comision_empleado || 0).toLocaleString()}\``
    ].filter(Boolean).join('\n');

    const embed = {
        title: `🧾 VENTA REGISTRADA · ORDEN #${datos.factura_id}`,
        color: datos.es_precio_fabrica ? 0xf43f5e : (datos.total_cliente >= 500000 ? 0xf59e0b : 0x0ea5e9),
        fields: [
            { name: '👷 Mecánico', value: formatearTagMecanico(datos.trabajador_nombre, datos.trabajador_discord_id), inline: true },
            { name: '👤 Cliente', value: `**${datos.cliente}**`, inline: true },
            { name: '🕒 Hora del Registro', value: `<t:${unixAhora}:F>\n🇲🇽 \`${fechaMx}\``, inline: false },
            { name: '🛠️ Pedido / Componentes', value: textoItems, inline: false },
            { name: '📊 Desglose de Costos', value: resumenCostos, inline: false },
            { name: '💵 TOTAL COBRADO', value: `\`\`\`fix\n$${Number(datos.total_cliente || 0).toLocaleString()}\n\`\`\``, inline: false }
        ],
        footer: { text: `AutoExotic • Orden #${datos.factura_id}` },
        timestamp: new Date().toISOString()
    };

    return enviarMensajeBotCanal(cfg.log_canal_ventas, { embeds: [embed] });
}

/**
 * 2A. LOG DE COMPRA DE MOTORES V8 / V12 (VÍA BOT)
 */
async function enviarLogCompraMotoresDiscord(datos) {
    const cfg = await obtenerConfigDiscord();
    if (!cfg.log_canal_motores) return { enviado: false, razon: 'Canal de log de motores no configurado.' };

    const unixAhora = Math.floor(Date.now() / 1000);
    const esV12 = datos.tipo_motor === 'v12';

    const embed = {
        title: `📦 COMPRA DE MOTORES ${datos.tipo_motor.toUpperCase()}`,
        color: esV12 ? 0xa855f7 : 0x3b82f6,
        fields: [
            { name: '👤 Comprado por', value: formatearTagMecanico(datos.usuario_nombre, datos.usuario_discord_id), inline: true },
            { name: '🕒 Fecha y Hora', value: `<t:${unixAhora}:F>`, inline: true },
            { name: '🔧 Detalle', value: `• **Motor:** ${esV12 ? '🟣 Motor V12' : '🔵 Motor V8'}\n• **Cantidad:** \`+${datos.cantidad} unidad(es)\`\n• **Costo Unitario:** \`$${Number(datos.costo_unitario).toLocaleString()}\`\n• **Total Invertido:** **$${Number(datos.costo_total).toLocaleString()}**`, inline: false },
            { name: '📊 Stock Actualizado', value: `• **V8:** \`${datos.v8_antes} ➔ ${datos.v8_despues}\`\n• **V12:** \`${datos.v12_antes} ➔ ${datos.v12_despues}\`\n• **Capital Restante:** \`$${Number(datos.capital_despues).toLocaleString()}\``, inline: false }
        ],
        footer: { text: 'AutoExotic • Control de Almacén' },
        timestamp: new Date().toISOString()
    };

    return enviarMensajeBotCanal(cfg.log_canal_motores, { embeds: [embed] });
}

/**
 * 2B. LOG DE GASTO DE MOTORES V8 / V12 EN VENTAS (VÍA BOT)
 */
async function enviarLogGastoMotoresDiscord(datos) {
    const cfg = await obtenerConfigDiscord();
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
        footer: { text: `AutoExotic • Almacén #${datos.factura_id}` },
        timestamp: new Date().toISOString()
    };

    return enviarMensajeBotCanal(cfg.log_canal_motores, { embeds: [embed] });
}

/**
 * 2C. LOG DE AJUSTE MANUAL DE ALMACÉN (VÍA BOT)
 */
async function enviarLogAjusteAlmacenDiscord(datos) {
    const cfg = await obtenerConfigDiscord();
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

    return enviarMensajeBotCanal(cfg.log_canal_motores, { embeds: [embed] });
}

/**
 * PRUEBA DE CANAL DEL BOT (ventas, motores o ascensos)
 */
async function enviarLogPruebaDiscord(tipo, responsable) {
    const cfg = await obtenerConfigDiscord();
    const mapa = {
        ventas:   { id: cfg.log_canal_ventas,  nombre: '#ventas-hechas' },
        motores:  { id: cfg.log_canal_motores, nombre: 'Log de Motores V8/V12' },
        ascensos: { id: cfg.canal_ascensos_id, nombre: 'Canal de Ascensos' }
    };
    const destino = mapa[tipo] || mapa.ventas;

    return enviarMensajeBotCanal(destino.id, {
        embeds: [{
            title: `✅ CONEXIÓN DEL BOT VERIFICADA`,
            description: `El bot de **AutoExotic** tiene permisos correctos para publicar en **${destino.nombre}**.`,
            color: 0x10b981,
            footer: { text: `Verificado por ${responsable || 'Dirección'}` },
            timestamp: new Date().toISOString()
        }]
    });
}

module.exports = {
    enviarLogVentaDiscord,
    enviarLogCompraMotoresDiscord,
    enviarLogGastoMotoresDiscord,
    enviarLogAjusteAlmacenDiscord,
    enviarLogPruebaDiscord
};