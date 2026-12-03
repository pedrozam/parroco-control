// Números de tickets de un talonario preimpreso, escritos sueltos («1001, 1003») o en rangos («1001-1005»).
// Devuelve { numeros, error }: los números ordenados y sin repetir, o el motivo por el que no se aceptan.
export const leerNumerosTalonario = (texto, oferta) => {
  const limpio = String(texto ?? '').replace(/\s*-\s*/g, '-').trim();
  if (!oferta || !limpio) return { numeros: [], error: null };
  const numeros = new Set();
  for (const parte of limpio.split(/[\s,;]+/).filter(Boolean)) {
    const m = parte.match(/^(\d{1,6})(?:-(\d{1,6}))?$/);
    if (!m) return { numeros: [], error: `No se entiende «${parte}»: escriba números separados por coma o un rango como 1001-1005` };
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (b < a || b - a >= 100) return { numeros: [], error: `Revise el rango «${parte}»` };
    for (let x = a; x <= b; x += 1) numeros.add(x);
  }
  const lista = [...numeros].sort((a, b) => a - b);
  const desde = oferta.numero_desde ?? 1;
  const hasta = desde + oferta.cupo - 1;
  const fuera = lista.filter((x) => x < desde || x > hasta);
  if (fuera.length) return { numeros: [], error: `No son del talonario (${desde} al ${hasta}): ${fuera.join(', ')}` };
  const vendidos = lista.filter((x) => (oferta.ocupados ?? []).includes(x));
  if (vendidos.length) return { numeros: [], error: `Ya se vendieron: ${vendidos.join(', ')}` };
  if (lista.length > oferta.max_por_compra) return { numeros: [], error: `Hasta ${oferta.max_por_compra} por venta` };
  return { numeros: lista, error: null };
};

export const TIPOS_VENTA = {
  ENTRADA: { nombre: 'Entrada', icono: 'local_activity' },
  RIFA: { nombre: 'Rifa', icono: 'confirmation_number' },
  COMIDA: { nombre: 'Comida', icono: 'restaurant' },
  PRODUCTO: { nombre: 'Producto', icono: 'shopping_bag' },
};

export const MODALIDADES = {
  EN_LUGAR: 'Para servirse en el lugar',
  LLEVAR: 'Para llevar',
  DELIVERY: 'Delivery',
};

// Cómo se entrega la comida de un pedido: las modalidades que admiten todas sus comidas y el horario en común.
export const entregaComun = (ofertas, zonas = []) => {
  const comidas = ofertas.filter((o) => o?.tipo === 'COMIDA');
  if (!comidas.length) return null;
  const desde = comidas.map((o) => o.entrega_desde).sort().at(-1);
  const hasta = comidas.map((o) => o.entrega_hasta).sort()[0];
  const dias = new Set(comidas.map((o) => String(o.fecha_evento).slice(0, 10)));
  return {
    desde, hasta, mismoDia: dias.size === 1, fecha: [...dias][0],
    modalidades: Object.keys(MODALIDADES).filter((m) => m === 'EN_LUGAR'
      || (m === 'LLEVAR' && comidas.every((o) => o.para_llevar))
      || (m === 'DELIVERY' && comidas.every((o) => o.delivery) && zonas.length)),
  };
};
