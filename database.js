const { createClient } = require('@libsql/client');

let rawUrl = (process.env.TURSO_DATABASE_URL || 'file:taller.db').trim();
if (rawUrl.startsWith('libsql://')) {
    rawUrl = rawUrl.replace('libsql://', 'https://');
}

const authToken = (process.env.TURSO_AUTH_TOKEN || '').trim();

const client = createClient({
    url: rawUrl,
    authToken: authToken
});

async function initDB() {
    try {
        await client.execute(`CREATE TABLE IF NOT EXISTS usuarios (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nombre TEXT NOT NULL,
            usuario TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            comision_porcentaje REAL DEFAULT 30,
            rol TEXT DEFAULT 'empleado'
        )`);

        const columnasUsuarios = [
            "ALTER TABLE usuarios ADD COLUMN created_at TEXT",
            "ALTER TABLE usuarios ADD COLUMN puntos INTEGER DEFAULT 0",
            "ALTER TABLE usuarios ADD COLUMN avatar TEXT",
            "ALTER TABLE usuarios ADD COLUMN discord_id TEXT"
        ];
        for (const sql of columnasUsuarios) {
            try { await client.execute(sql); } catch (e) {}
        }

        await client.execute(`CREATE TABLE IF NOT EXISTS facturas (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            usuario_id INTEGER,
            cliente TEXT,
            total_cliente REAL,
            coste_fabrica_total REAL,
            ganancia_neta REAL,
            comision_empleado REAL,
            descuento_porcentaje REAL DEFAULT 0,
            estado_pago TEXT DEFAULT 'pendiente',
            items_json TEXT,
            fecha DATETIME DEFAULT CURRENT_TIMESTAMP,
            archivada INTEGER DEFAULT 0,
            FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
        )`);

        // Para bases de datos ya existentes: agrega la columna archivada sin perder nada
        try { await client.execute("ALTER TABLE facturas ADD COLUMN archivada INTEGER DEFAULT 0"); } catch (e) {}

        await client.execute(`CREATE TABLE IF NOT EXISTS taller_estado (
            id INTEGER PRIMARY KEY,
            capital REAL DEFAULT 0,
            stock_v8 INTEGER DEFAULT 0,
            stock_v12 INTEGER DEFAULT 0
        )`);

        await client.execute(`CREATE TABLE IF NOT EXISTS movimientos_capital (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            tipo TEXT,
            descripcion TEXT,
            monto REAL,
            usuario_nombre TEXT,
            fecha DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        await client.execute(`CREATE TABLE IF NOT EXISTS convenios_facciones (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            faccion TEXT UNIQUE NOT NULL,
            porcentaje INTEGER NOT NULL,
            usuario_nombre TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        await client.execute(`CREATE TABLE IF NOT EXISTS pedidos_puntos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            usuario_id INTEGER NOT NULL,
            item_nombre TEXT NOT NULL,
            costo_puntos INTEGER NOT NULL,
            estado TEXT DEFAULT 'pendiente',
            fecha DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        await client.execute(`CREATE TABLE IF NOT EXISTS discord_config (
            clave TEXT PRIMARY KEY,
            valor TEXT
        )`);

        await client.execute(`CREATE TABLE IF NOT EXISTS ascensos_datos (
            usuario_id INTEGER PRIMARY KEY,
            discord_id TEXT DEFAULT '',
            rango_postular TEXT DEFAULT '',
            estado_laboral TEXT DEFAULT 'Activo'
        )`);

        await client.execute(`CREATE TABLE IF NOT EXISTS piezas_imagenes (
            pieza_id INTEGER PRIMARY KEY,
            imagen_url TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        await client.execute(`CREATE INDEX IF NOT EXISTS idx_facturas_usuario ON facturas(usuario_id)`);
        await client.execute(`CREATE INDEX IF NOT EXISTS idx_facturas_fecha ON facturas(fecha DESC)`);
        await client.execute(`CREATE INDEX IF NOT EXISTS idx_facturas_archivada ON facturas(archivada)`);
        await client.execute(`CREATE INDEX IF NOT EXISTS idx_usuarios_discord ON usuarios(discord_id)`);

        const estado = await client.execute("SELECT COUNT(*) as total FROM taller_estado");
        if (Number(estado.rows[0].total) === 0) {
            await client.execute("INSERT INTO taller_estado (id, capital, stock_v8, stock_v12) VALUES (1, 0, 0, 0)");
        }
        console.log("Base de datos sincronizada correctamente.");
    } catch (err) {
        console.error("Error al inicializar tablas:", err);
    }
}

initDB();

module.exports = client;