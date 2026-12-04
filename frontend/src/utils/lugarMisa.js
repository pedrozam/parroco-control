// Lugar de una misa u horario: templo o capilla, o un salón (ambiente de Inmuebles y activos, o su nombre escrito si la
// parroquia no tiene el módulo). Se usa con PcLugarMisa.

// Campos del formulario a partir de lo guardado. Sin el módulo, un ambiente guardado pasa a su nombre escrito.
export const lugarDesde = (r, parametros) => {
  if (r?.id_ambiente) {
    return parametros?.inmuebles
      ? { donde: 'SALON', id_ambiente: r.id_ambiente, salon: '' }
      : { donde: 'SALON', id_ambiente: null, salon: r.templo ?? '' };
  }
  if (r?.salon) return { donde: 'SALON', id_ambiente: null, salon: r.salon };
  return { donde: 'TEMPLO', id_ambiente: null, salon: '' };
};

// Lo que se envía: sólo el lugar elegido, para que la base sepa cuál es.
export const lugarParaEnviar = (form, parametros) => {
  if (form.donde !== 'SALON') return { id_templo: form.id_templo, id_ambiente: null, salon: '' };
  return parametros?.inmuebles ? { id_templo: null, id_ambiente: form.id_ambiente, salon: '' } : { id_templo: null, id_ambiente: null, salon: form.salon };
};
