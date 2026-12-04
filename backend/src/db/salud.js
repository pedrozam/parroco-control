// Estado del servicio para /api/salud: la API responde y la base contesta una consulta mínima.
// Lo usan el monitor externo de disponibilidad, el healthcheck de Docker, actualizar.sh y la pantalla de mantenimiento.
export const revisarBase = async (pool, limiteMs = 3000) => {
  let temporizador;
  const vencido = new Promise((_, rechazar) => {
    temporizador = setTimeout(() => rechazar(new Error('La base no respondió a tiempo')), limiteMs);
  });
  try {
    await Promise.race([pool.query('SELECT 1'), vencido]);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(temporizador);
  }
};

export const salud = (pool, limiteMs) => async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  if (await revisarBase(pool, limiteMs)) return res.json({ estado: 'ok' });
  return res.status(503).json({ estado: 'sin_base' });
};
