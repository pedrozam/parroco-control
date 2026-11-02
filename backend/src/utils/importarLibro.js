import { enContexto, filas, gestionar } from '../db/contexto.js';
import { ErrorApi } from './ErrorApi.js';
import { escribir, leer } from './excelLibros.js';

export const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const ZIP = [0x50, 0x4b, 0x03, 0x04];

// Cada fila corre en su SAVEPOINT: las válidas quedan y las rechazadas vuelven en el reporte. Las filas
// van en lotes con su propia transacción, porque PostgreSQL se vuelve lento con miles de subtransacciones
// abiertas en una sola.
const LOTE = 50;

export const esXlsx = (bytes) => Buffer.isBuffer(bytes) && ZIP.every((b, i) => bytes[i] === b);

export const sacramento = async (c, tipo) => {
  const columnas = await filas(c, 'SELECT * FROM sacramentos.f_columnas_importacion($1) ORDER BY orden', [tipo]);
  if (!columnas.length) throw new ErrorApi(404, 'Elija un sacramento');
  const [{ nombre }] = await filas(c, `SELECT nombre FROM parametricas.f_clasificador('TIPO_SACRAMENTO') WHERE id = $1`, [tipo]);
  return { columnas, nombre };
};

export const nombreArchivo = (nombre) => nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-');

export const enviarExcel = (res, bytes, nombre) => {
  res.set({ 'Content-Type': XLSX, 'Content-Disposition': `attachment; filename="${nombre}.xlsx"`, 'Cache-Control': 'no-store' });
  res.send(Buffer.from(bytes));
};

// iniciar(c, filas) abre la importación en la base y devuelve su id.
export const importarExcel = async (ctx, { bytes, tipo, confirmarPartida, iniciar }) => {
  if (!esXlsx(bytes)) throw new ErrorApi(400, 'Suba un archivo Excel (.xlsx) de hasta 5 MB');
  const { id, columnas, nombre, leidas } = await enContexto(ctx, async (c) => {
    const s = await sacramento(c, tipo);
    const leido = await leer(bytes, s.columnas);
    if (leido.error) throw new ErrorApi(422, leido.error);
    if (!leido.filas.length) throw new ErrorApi(422, 'El archivo no tiene filas para importar');
    return { ...s, id: await iniciar(c, leido.filas.length), leidas: leido.filas };
  });

  const rechazadas = [];
  for (let i = 0; i < leidas.length; i += LOTE) {
    await enContexto(ctx, async (c) => {
      for (const f of leidas.slice(i, i + LOTE)) {
        await c.query('SAVEPOINT fila');
        let motivo;
        try {
          const [r] = await filas(c, 'CALL sacramentos.p_importar_partida($1)', [JSON.stringify({ id_importacion: id, fila: f.datos, confirmar_partida: confirmarPartida })]);
          if (!r.correcto) motivo = r.notificacion;
        } catch (e) {
          motivo = e.message;
        }
        await c.query(motivo ? 'ROLLBACK TO SAVEPOINT fila' : 'RELEASE SAVEPOINT fila');
        if (motivo) rechazadas.push({ fila_excel: f.numero, motivo, ...f.datos });
      }
    });
  }
  await enContexto(ctx, (c) => gestionar(c, 'sacramentos.p_gestion_importacion', { transaccion: 'CONCLUIR_IMPORTACION', id_importacion: id }));

  const total = leidas.length;
  const reporte = rechazadas.length
    ? Buffer.from(await escribir(`Rechazadas ${nombre}`, columnas, rechazadas,
      [{ clave: 'fila_excel', titulo: 'Fila', tipo: 'TEXTO' }, { clave: 'motivo', titulo: 'Motivo', tipo: 'TEXTO' }])).toString('base64')
    : null;
  return {
    mensaje: `Se importaron ${total - rechazadas.length} de ${total} filas`,
    importadas: total - rechazadas.length,
    rechazadas: rechazadas.length,
    errores: rechazadas.slice(0, 50).map((r) => ({ fila: r.fila_excel, motivo: r.motivo })),
    reporte,
  };
};
