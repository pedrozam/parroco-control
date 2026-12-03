<template>
  <PcPageHeader titulo="Personal" descripcion="Quienes trabajan en la parroquia a contrato, eventuales o voluntarios">
    <PcBoton v-if="puede(parametros.nuevo, 'CREAR_PERSONAL')" icono="person_add" @click="abrirForm(null)">Nueva persona</PcBoton>
  </PcPageHeader>

  <PcTable :columnas="columnas" :filas="personal" clave="id" :cargando="cargando" icono-vacio="badge" texto-vacio="Todavía no hay personal registrado">
    <template #nombre="{ fila }"><span class="font-medium">{{ fila.nombre }}</span><span class="block text-suave">{{ [fila.cargo, fila.area].filter(Boolean).join(' · ') }}</span></template>
    <template #vinculo="{ fila }">{{ fila.vinculo }}<span v-if="fila.sueldo_mensual" class="block text-suave">Bs {{ bs(fila.sueldo_mensual) }} al mes</span><span v-else-if="fila.pago_diario" class="block text-suave">Bs {{ bs(fila.pago_diario) }} por día</span></template>
    <template #fechas="{ fila }">Desde {{ dmy(fila.fecha_ingreso) }}<span v-if="fila.fecha_retiro" class="block text-suave">Hasta {{ dmy(fila.fecha_retiro) }}</span></template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><div class="flex justify-end"><PcBoton variante="secundario" icono="visibility" @click="ver(fila.id)">Ver</PcBoton></div></template>
  </PcTable>

  <PcDialog v-model="dialogoVer" :titulo="detalle?.nombre ?? 'Persona'" :descripcion="detalle ? `${detalle.vinculo} · ${detalle.area_nombre}${detalle.cargo ? ` · ${detalle.cargo}` : ''}` : null" ancho="completo">
    <PcSkeleton v-if="!detalle" class="h-64" />
    <div v-else class="space-y-6">
      <div class="flex flex-wrap items-center gap-2">
        <PcEstadoBadge :texto="detalle.estado_descripcion" :tono="detalle.estado_tono" />
        <span class="flex-1" />
        <PcBoton v-if="puede(detalle.acciones, 'EDITAR_PERSONAL')" variante="secundario" icono="edit" @click="abrirForm(detalle)">Editar</PcBoton>
        <PcBoton v-if="puede(detalle.acciones, 'RETIRAR_PERSONAL')" variante="secundario" icono="logout" @click="abrirRetiro">Registrar retiro</PcBoton>
        <PcBoton v-if="puede(detalle.acciones, 'REINCORPORAR_PERSONAL')" variante="secundario" icono="login" @click="accion('REINCORPORAR_PERSONAL')">Reincorporar</PcBoton>
        <PcBoton v-if="detalle.puede_pagar" icono="payments" @click="abrirPago(null)">Registrar pago</PcBoton>
      </div>
      <dl class="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <div v-for="d in datos" :key="d[0]"><dt class="text-suave">{{ d[0] }}</dt><dd class="font-medium">{{ d[1] || '—' }}</dd></div>
      </dl>

      <section v-if="detalle.tipo_documento || detalle.documentos?.length">
        <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 class="font-semibold">Documentos de respaldo</h3>
          <div v-if="detalle.puede_documentos" class="flex flex-wrap gap-2">
            <PcBoton v-if="detalle.tipo_documento" variante="secundario" icono="description" @click="abrirGenerar">Generar {{ NOMBRE_DOCUMENTO[detalle.tipo_documento].toLowerCase() }}</PcBoton>
            <PcBoton v-if="detalle.tipo_documento" variante="secundario" icono="workspace_premium" @click="abrirCertificado">{{ NOMBRE_CERTIFICADO[detalle.tipo_documento] }}</PcBoton>
            <PcBoton variante="secundario" icono="upload_file" @click="abrirSubir">Subir firmado</PcBoton>
          </div>
        </div>
        <p v-if="detalle.tipo_documento && !detalle.documentos.some((x) => x.tipo === detalle.tipo_documento && x.estado === 'VIGENTE')" class="mb-2 text-sm text-alerta">
          Falta el {{ NOMBRE_DOCUMENTO[detalle.tipo_documento].toLowerCase() }} firmado: genérelo, imprímalo, fírmelo y súbalo aquí.
        </p>
        <ul v-if="detalle.documentos.length" class="divide-y divide-borde rounded-2xl border border-borde">
          <li v-for="x in detalle.documentos" :key="x.id" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm" :class="x.estado === 'RETIRADO' ? 'opacity-60' : ''">
            <PcIcono :nombre="x.mime === 'application/pdf' ? 'picture_as_pdf' : 'image'" :tamano="20" class="text-acento" />
            <span class="min-w-0 flex-1"><span class="font-medium">{{ NOMBRE_DOCUMENTO[x.tipo] }}</span>{{ x.descripcion ? ` · ${x.descripcion}` : '' }}
              <span class="block text-xs text-suave">Subido el {{ dmy(x.fecha) }} por {{ x.subido_por }}{{ x.estado === 'RETIRADO' ? ` · Retirado: ${x.motivo}` : '' }}</span></span>
            <PcBoton variante="secundario" icono="visibility" @click="verDocumento(x)">Ver</PcBoton>
            <PcBoton v-if="detalle.puede_documentos && x.estado === 'VIGENTE'" variante="secundario" icono="block" @click="abrirRetirarDocumento(x)">Retirar</PcBoton>
          </li>
        </ul>
      </section>

      <section v-if="detalle.beneficios">
        <h3 class="mb-2 font-semibold">Beneficios sociales</h3>
        <p class="mb-2 text-sm text-suave">Sueldo promedio Bs {{ bs(detalle.beneficios.promedio) }} · {{ detalle.beneficios.dias_trabajados }} {{ detalle.beneficios.dias_trabajados === 1 ? 'día trabajado' : 'días trabajados' }} al {{ dmy(detalle.beneficios.hasta) }}</p>
        <ul class="divide-y divide-borde rounded-2xl border border-borde">
          <li v-for="b in detalle.beneficios.items" :key="b.codigo" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
            <span class="min-w-0 flex-1"><span class="font-medium">{{ b.concepto }}</span><span class="block text-xs text-suave">{{ b.base }}</span></span>
            <span class="text-right">Bs {{ bs(b.calculado) }}<span class="block text-xs text-suave">Pagado Bs {{ bs(b.pagado) }}</span></span>
            <PcBoton v-if="detalle.puede_pagar && Number(b.pendiente) > 0 && (b.codigo !== 'INDEMNIZACION' && b.codigo !== 'DESAHUCIO' || detalle.beneficios.retirado)" variante="secundario" icono="payments" @click="abrirPago(b)">Pagar Bs {{ bs(b.pendiente) }}</PcBoton>
          </li>
        </ul>
        <p class="mt-1 text-xs text-suave">Indemnización y desahucio se pagan al retiro. Los montos son una guía según la normativa; revíselos antes de pagar.</p>
      </section>

      <section v-if="detalle.con_sueldo">
        <div class="mb-2 flex items-center justify-between gap-3">
          <h3 class="font-semibold">Vacaciones</h3>
          <PcBoton v-if="detalle.estado === 'ACTIVO' && puede(detalle.nueva_vacacion, 'REGISTRAR_VACACION')" variante="secundario" icono="beach_access" @click="abrirVacacion">Registrar vacaciones</PcBoton>
        </div>
        <p class="mb-2 text-sm">{{ detalle.vacaciones.anios }} años cumplidos · ganó {{ detalle.vacaciones.ganados }} días hábiles · tomó {{ detalle.vacaciones.tomados }} · <b>le quedan {{ detalle.vacaciones.saldo }}</b></p>
        <ul v-if="detalle.vacaciones_tomadas.length" class="divide-y divide-borde rounded-2xl border border-borde">
          <li v-for="v in detalle.vacaciones_tomadas" :key="v.id" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
            <span class="min-w-0 flex-1">Del {{ dmy(v.desde) }} al {{ dmy(v.hasta) }} · {{ v.dias }} días<span v-if="v.observacion || v.motivo" class="block text-xs text-suave">{{ v.motivo ?? v.observacion }}</span></span>
            <PcEstadoBadge :texto="v.estado_descripcion" :tono="v.estado_tono" />
            <PcAccionesWorkflow :acciones="v.acciones" @accion="(a) => pedirMotivo('vacacion', v, a)" :eliminar="{ clave: 'VACACIONES', id: v.id, nombre: 'las vacaciones' }" @eliminado="recargarDetalle" />
          </li>
        </ul>
      </section>

      <section v-if="detalle.pagos.length || detalle.planillas.length">
        <h3 class="mb-2 font-semibold">Pagos</h3>
        <ul class="divide-y divide-borde rounded-2xl border border-borde">
          <li v-for="pl in detalle.planillas" :key="`pl${pl.periodo}`" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
            <span class="min-w-0 flex-1">Planilla de {{ mesLargo(pl.periodo) }}</span><span class="font-medium">Bs {{ bs(pl.liquido) }}</span>
            <PcEstadoBadge :texto="pl.estado === 'PAGADA' ? 'Pagada' : 'Por pagar'" :tono="pl.estado === 'PAGADA' ? 'exito' : 'alerta'" />
          </li>
          <li v-for="pg in detalle.pagos" :key="pg.id" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
            <span class="min-w-0 flex-1">{{ pg.concepto }} · {{ dmy(pg.fecha) }} · {{ pg.cuenta }}<span v-if="pg.detalle || pg.motivo" class="block text-xs text-suave">{{ pg.motivo ?? pg.detalle }}</span></span>
            <span class="font-medium">Bs {{ bs(pg.monto) }}</span>
            <PcEstadoBadge :texto="pg.estado_descripcion" :tono="pg.estado_tono" />
            <PcAccionesWorkflow :acciones="pg.acciones" @accion="(a) => pedirMotivo('pago', pg, a)" :eliminar="{ clave: 'PAGOS_PERSONAL', id: pg.id, nombre: 'el pago' }" @eliminado="recargarDetalle" />
          </li>
        </ul>
      </section>
    </div>
    <template #pie>
      <PcEliminar v-if="detalle" class="sm:mr-auto" clave="PERSONAL" :id="detalle.id_personal" :nombre="detalle.nombre" @eliminado="dialogoVer = false; cargar()" />
      <PcBoton variante="secundario" @click="dialogoVer = false">Cerrar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoForm" :titulo="form.id ? 'Editar datos' : 'Nueva persona del personal'" ancho="amplio" formulario>
    <form id="form-personal" class="space-y-4" @submit.prevent="guardar">
      <!-- Si es usuario del sistema, basta elegir el usuario: la persona sale de su nombre en feligreses (o se agrega ahí). -->
      <PcSelect v-model="form.id_usuario" etiqueta="Usuario del sistema" :opciones="parametros.usuarios ?? []" mostrar-descripcion
        :ayuda="form.id ? 'Opcional: para que marque sus tareas' : 'Si la persona es usuario del sistema, elíjala aquí y no hace falta buscarla en feligreses'" />
      <PcPersonaPicker v-if="!form.id && !form.id_usuario" v-model="form.id_persona" etiqueta="Persona (de los feligreses)" requerido />
      <p v-if="!form.id && form.id_usuario" class="text-xs text-suave">La ficha de feligrés se toma del nombre del usuario; si no existe, se agrega en Feligreses.</p>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelect v-model="form.tipo_vinculo" etiqueta="Vínculo" :opciones="clas('TIPO_VINCULO')" :buscable="false" requerido />
        <PcSelect v-model="form.area" etiqueta="Área" :opciones="clas('AREA_PERSONAL')" :buscable="false" requerido />
        <PcInput v-model="form.cargo" etiqueta="Cargo" ayuda="Opcional" />
        <PcTextarea v-model="form.funciones" etiqueta="Funciones" :filas="2" :largo="600" ayuda="Opcional: las tareas que realiza. Las usan el contrato y el certificado" class="sm:col-span-2" />
        <PcFecha v-model="form.fecha_ingreso" etiqueta="Fecha de ingreso" :minimo="String(parametros.ingreso_minimo ?? '').slice(0, 10)" :maximo="hoy" requerido />
        <PcInput v-if="conSueldo" v-model="form.sueldo_mensual" etiqueta="Sueldo mensual (Bs)" modo-entrada="decimal" patron="^[0-9]{1,10}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
      </div>
      <!-- Eventual o voluntario: puede no recibir pago, o recibirlo por mes o por día. -->
      <fieldset v-if="form.tipo_vinculo && !conSueldo" class="space-y-3">
        <legend class="mb-1 text-sm font-medium">Pago</legend>
        <div class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Pago">
          <button v-for="m in MODALIDADES" :key="m.id" type="button" role="radio" :aria-checked="form.modalidad_pago === m.id"
            class="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium" :class="form.modalidad_pago === m.id ? 'bg-acento/15 text-acento' : 'text-suave'" @click="form.modalidad_pago = m.id">{{ m.nombre }}</button>
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-if="form.modalidad_pago === 'MENSUAL'" v-model="form.sueldo_mensual" etiqueta="Pago mensual (Bs)" modo-entrada="decimal" patron="^[0-9]{1,10}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
          <PcInput v-if="form.modalidad_pago === 'DIARIO'" v-model="form.pago_diario" etiqueta="Pago por día (Bs)" modo-entrada="decimal" patron="^[0-9]{1,10}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
        </div>
        <p v-if="form.modalidad_pago" class="text-xs text-suave">{{ form.modalidad_pago === 'DIARIO'
          ? 'Entra en la planilla del mes: los días de su horario que caen en el mes por el pago diario. Las faltas se descuentan en la planilla.'
          : 'Entra en la planilla del mes como un sueldo. No genera aguinaldo, vacaciones ni indemnización, que son del personal a contrato.' }}</p>
      </fieldset>
      <PcHorarioSemanal v-model="form.horario" :requerido="form.modalidad_pago === 'DIARIO' && !conSueldo"
        :ayuda="form.modalidad_pago === 'DIARIO' && !conSueldo ? 'Marque los días que viene: con ellos se calcula su pago.' : 'Opcional: qué días viene y en qué horario, con uno o dos turnos por día.'" />
      <p class="text-xs text-suave">Para darle un usuario, primero agréguelo en Usuarios y seguridad &gt; Usuarios.</p>
      <PcTextarea v-model="form.observaciones" etiqueta="Observaciones" :largo="1000" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(form, { ...VACIO, horario: [], id: form.id })" />
      <PcBoton variante="secundario" @click="dialogoForm = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-personal" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoGenerar" :titulo="`Generar ${NOMBRE_DOCUMENTO[detalle?.tipo_documento]?.toLowerCase() ?? 'documento'}`" ancho="amplio" formulario>
    <form id="form-generar" class="space-y-4" @submit.prevent="generar">
      <p class="text-sm text-suave">Se arma con los datos del personal y de su ficha de feligrés. Complete lo que falte: se guarda en su registro y el documento sale sin espacios en blanco.</p>
      <div v-for="a in avisosDocumento" :key="a" class="flex gap-2 rounded-xl border border-alerta/40 bg-alerta/10 p-3 text-sm"><PcIcono nombre="warning" :tamano="18" class="mt-0.5 shrink-0 text-alerta" />{{ a }}</div>
      <DatosDocumento v-if="dialogoGenerar && detalle" ref="datosContrato" :id-personal="detalle.id_personal" />
      <template v-if="detalle?.tipo_documento === 'CONTRATO_TRABAJO'">
        <div class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Plazo">
          <button v-for="p in [{ id: 'INDEFINIDO', n: 'Plazo indefinido' }, { id: 'FIJO', n: 'Plazo fijo' }]" :key="p.id" type="button" role="radio" :aria-checked="formDoc.plazo === p.id"
            class="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium" :class="formDoc.plazo === p.id ? 'bg-acento/15 text-acento' : 'text-suave'" @click="formDoc.plazo = p.id">{{ p.n }}</button>
        </div>
      </template>
      <div v-if="detalle?.tipo_documento === 'SERVICIOS_EVENTUALES' || formDoc.plazo === 'FIJO' && detalle?.tipo_documento === 'CONTRATO_TRABAJO'" class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="formDoc.fecha_fin" etiqueta="Hasta" :minimo="String(detalle?.fecha_ingreso ?? '').slice(0, 10)" requerido />
        <PcInput v-model="formDoc.motivo_plazo" :etiqueta="detalle?.tipo_documento === 'SERVICIOS_EVENTUALES' ? 'Tarea que se encarga' : 'Por qué es temporal'" requerido />
      </div>
      <PcInput v-if="detalle?.tipo_documento === 'VOLUNTARIADO'" v-model="formDoc.reembolso" etiqueta="Gastos que se le reembolsan" ayuda="Opcional, por ejemplo: transporte y refrigerio" />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="formDoc.ciudad_firma" etiqueta="Ciudad donde se firma" :requerido="!datosContrato?.datos?.ciudad" :ayuda="datosContrato?.datos?.ciudad ? 'Si lo deja vacío, la de la parroquia' : ''" />
        <PcFecha v-model="formDoc.fecha_firma" etiqueta="Fecha de firma" requerido />
      </div>
      <p class="text-xs text-suave">Es un modelo de referencia: revíselo con un abogado antes de firmarlo. El contrato de trabajo se presenta para su refrendo en la Jefatura Departamental de Trabajo.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="abrirGenerar" />
      <PcBoton variante="secundario" @click="dialogoGenerar = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-generar" icono="description" :cargando="guardando">Generar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoCertificado" :titulo="NOMBRE_CERTIFICADO[detalle?.tipo_documento] ?? 'Certificado'" ancho="amplio" formulario>
    <form id="form-certificado" class="space-y-4" @submit.prevent="generarCertificado">
      <p class="text-sm text-suave">{{ periodoCertificado }}</p>
      <PcFecha v-model="formCert.hasta" etiqueta="Hasta" :minimo="String(detalle?.fecha_ingreso ?? '').slice(0, 10)"
        :ayuda="detalle?.fecha_retiro ? 'La fecha de retiro registrada' : 'Vacío: hasta la fecha. Si pone una fecha futura, se indica hasta cuándo seguirá'" />
      <DatosDocumento v-if="dialogoCertificado && detalle" ref="datosCertificado" :id-personal="detalle.id_personal" certificado />
      <div class="flex flex-wrap gap-x-6">
        <label v-if="detalle?.horario?.length" class="flex min-h-11 items-center gap-3 text-sm font-medium"><input v-model="formCert.con_horario" type="checkbox" class="size-5 accent-acento" />Incluir el horario</label>
        <label v-if="detalle?.tipo_documento !== 'VOLUNTARIADO' && (detalle?.sueldo_mensual || detalle?.pago_diario)" class="flex min-h-11 items-center gap-3 text-sm font-medium">
          <input v-model="formCert.con_pago" type="checkbox" class="size-5 accent-acento" />Incluir {{ detalle?.tipo_documento === 'CONTRATO_TRABAJO' ? 'el sueldo' : 'el pago' }}</label>
      </div>
      <PcTextarea v-model="formCert.texto" etiqueta="Texto adicional" :filas="4" :largo="2000"
        ayuda="Opcional. Lo que quiera agregar: desempeño, responsabilidades, motivo. Cada línea sale como un párrafo, antes del cierre" />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="formCert.ciudad_firma" etiqueta="Ciudad" :requerido="!datosCertificado?.datos?.ciudad" :ayuda="datosCertificado?.datos?.ciudad ? 'Si lo deja vacío, la de la parroquia' : ''" />
        <PcFecha v-model="formCert.fecha_firma" etiqueta="Fecha del certificado" requerido />
      </div>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="abrirCertificado" />
      <PcBoton variante="secundario" @click="dialogoCertificado = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-certificado" icono="workspace_premium" :cargando="guardando">Generar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoSubir" titulo="Subir documento firmado">
    <form id="form-subir" class="space-y-4" @submit.prevent="subir">
      <PcSelect v-model="formSubir.tipo" etiqueta="Documento" :opciones="Object.entries(NOMBRE_DOCUMENTO).map(([id, nombre]) => ({ id, nombre }))" :buscable="false" requerido />
      <PcInput v-model="formSubir.descripcion" etiqueta="Descripción" :ayuda="formSubir.tipo === 'OTRO' ? 'Por ejemplo: refrendo del Ministerio de Trabajo' : 'Opcional'" :requerido="formSubir.tipo === 'OTRO'" />
      <PcArchivo v-model="archivoDoc" etiqueta="PDF o foto del documento firmado, de hasta 10 MB" :limite-mb="10" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="abrirSubir" />
      <PcBoton variante="secundario" @click="dialogoSubir = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-subir" icono="upload_file" :cargando="guardando" :deshabilitado="!archivoDoc">Subir</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoRetirarDoc" titulo="Retirar documento">
    <form id="form-retirar-doc" class="space-y-4" @submit.prevent="retirarDocumento">
      <p class="text-sm text-suave">El archivo se conserva, pero deja de figurar como vigente.</p>
      <PcTextarea v-model="motivoDoc" etiqueta="Motivo" :filas="2" :largo="300" requerido />
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoRetirarDoc = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-retirar-doc" variante="peligro" :cargando="guardando">Retirar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoRetiro" titulo="Registrar retiro">
    <form id="form-retiro" class="space-y-4" @submit.prevent="retirar">
      <PcFecha v-model="formRetiro.fecha_retiro" etiqueta="Fecha de retiro" :minimo="String(detalle?.fecha_ingreso ?? '').slice(0, 10)" :maximo="hoy" requerido />
      <PcSelect v-model="formRetiro.motivo_retiro" etiqueta="Motivo" :opciones="clas('MOTIVO_RETIRO')" :buscable="false" requerido />
      <label v-if="esDespido" class="flex min-h-11 items-center gap-3 text-sm font-medium"><input v-model="formRetiro.con_preaviso" type="checkbox" class="size-5 accent-acento" />Se le avisó con 90 días de anticipación</label>
      <p class="text-sm text-suave">Sus turnos se inhabilitan. Después verá los beneficios que le corresponden.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formRetiro, { fecha_retiro: hoy, motivo_retiro: null, con_preaviso: false })" />
      <PcBoton variante="secundario" @click="dialogoRetiro = false">Cancelar</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-retiro" :cargando="guardando">Registrar retiro</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoVacacion" titulo="Registrar vacaciones">
    <form id="form-vacacion" class="space-y-4" @submit.prevent="registrarVacacion">
      <div class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="formVacacion.desde" etiqueta="Desde" :minimo="String(detalle?.fecha_ingreso ?? '').slice(0, 10)" :maximo="maxVacacion" requerido />
        <PcFecha v-model="formVacacion.hasta" etiqueta="Hasta" :minimo="formVacacion.desde || String(detalle?.fecha_ingreso ?? '').slice(0, 10)" :maximo="maxVacacion" requerido />
      </div>
      <PcInput v-model="formVacacion.observacion" etiqueta="Observación" ayuda="Opcional" />
      <p class="text-sm text-suave">Se cuentan los días de lunes a viernes. Le quedan {{ detalle?.vacaciones.saldo }} días.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formVacacion, { desde: '', hasta: '', observacion: '' })" />
      <PcBoton variante="secundario" @click="dialogoVacacion = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-vacacion" :cargando="guardando">Registrar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoConcepto" titulo="Registrar pago">
    <form id="form-concepto" class="space-y-4" @submit.prevent="seguirPago">
      <PcSelect v-model="pago.concepto" etiqueta="Concepto" :opciones="conceptos" :buscable="false" requerido />
      <PcInput v-model="pago.detalle" etiqueta="Detalle" ayuda="Opcional" />
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoConcepto = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-concepto">Siguiente</PcBoton>
    </template>
  </PcDialog>
  <PcPagoGasto v-if="detalle" v-model="dialogoPago" :parametros="parametros" ruta="/personal/pagos"
               :datos="{ transaccion: 'REGISTRAR_PAGO_PERSONAL', id_personal: detalle.id_personal, concepto: pago.concepto, detalle: pago.detalle }"
               :titulo="`Pagar a ${detalle.nombre}`" :monto="pago.monto" nota="Se registra como gasto del personal en la contabilidad." @registrado="recargarDetalle" />

  <PcDialog v-model="dialogoMotivo" :titulo="motivoPara?.a.descripcion ?? ''">
    <form id="form-motivo-personal" @submit.prevent="enviarMotivo"><PcTextarea v-model="motivo" etiqueta="Motivo" requerido /></form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoMotivo = false">Volver</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-motivo-personal" :cargando="guardando">Confirmar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { abrirArchivo, abrirArchivoPost, api, subirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import DatosDocumento from './DatosDocumento.vue';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'nombre', titulo: 'Persona' },
  { campo: 'vinculo', titulo: 'Vínculo' },
  { campo: 'fechas', titulo: 'Fechas' },
  { campo: 'estado', titulo: 'Estado' },
];
const VACIO = { id: null, id_persona: null, tipo_vinculo: null, area: null, cargo: '', funciones: '', fecha_ingreso: '', sueldo_mensual: '', modalidad_pago: '', pago_diario: '', horario: [], id_usuario: null, observaciones: '' };
const MODALIDADES = [{ id: '', nombre: 'Sin pago' }, { id: 'MENSUAL', nombre: 'Pago mensual' }, { id: 'DIARIO', nombre: 'Pago por día' }];
const NOMBRES_DIA = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
// «Lun a Vie 08:00–12:00 y 15:00–19:00 · Sáb 09:00–13:00»: días seguidos con el mismo horario van juntos.
const textoHorario = (h) => {
  const grupos = [];
  for (const d of h ?? []) {
    const turnos = d.turnos.map((x) => `${x.desde}–${x.hasta}`).join(' y ');
    const ultimo = grupos.at(-1);
    if (ultimo && ultimo.turnos === turnos && ultimo.hasta === d.dia - 1) ultimo.hasta = d.dia;
    else grupos.push({ desde: d.dia, hasta: d.dia, turnos });
  }
  return grupos.map((g) => `${NOMBRES_DIA[g.desde]}${g.hasta > g.desde ? `${g.hasta - g.desde > 1 ? ' a ' : ' y '}${NOMBRES_DIA[g.hasta]}` : ''} ${g.turnos}`).join(' · ');
};

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const parametros = ref({ clasificadores: {} });
const personal = ref([]);
const detalle = ref(null);
const dialogoVer = ref(false);
const dialogoForm = ref(false);
const dialogoRetiro = ref(false);
const dialogoVacacion = ref(false);
const dialogoConcepto = ref(false);
const dialogoPago = ref(false);
const dialogoMotivo = ref(false);
const motivoPara = ref(null);
const motivo = ref('');
const form = reactive({ ...VACIO });
const formRetiro = reactive({ fecha_retiro: '', motivo_retiro: null, con_preaviso: false });
const formVacacion = reactive({ desde: '', hasta: '', observacion: '' });
const pago = reactive({ concepto: null, detalle: '', monto: '' });

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
const mesLargo = (v) => { const t = new Date(`${String(v).slice(0, 7)}-15T12:00:00`).toLocaleDateString('es-BO', { month: 'long', year: 'numeric' }); return t; };
const clas = (g) => parametros.value.clasificadores?.[g] ?? [];
const puede = (acciones, t) => (acciones ?? []).some((a) => a.transaccion === t);

// ---------------------------------------------------------------- documentos de respaldo
const NOMBRE_DOCUMENTO = { CONTRATO_TRABAJO: 'Contrato de trabajo', SERVICIOS_EVENTUALES: 'Contrato de servicios eventuales', VOLUNTARIADO: 'Acuerdo de servicio voluntario', OTRO: 'Otro documento' };
const dialogoGenerar = ref(false);
const dialogoSubir = ref(false);
const dialogoRetirarDoc = ref(false);
const formDoc = reactive({});
const formSubir = reactive({ tipo: null, descripcion: '' });
const archivoDoc = ref(null);
const retirandoDoc = ref(null);
const motivoDoc = ref('');
const minutos = (h) => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };
// Lo que puede jugar en contra de la parroquia, según cómo está registrado el vínculo.
const avisosDocumento = computed(() => {
  const d = detalle.value;
  if (!d) return [];
  const horasDia = (d.horario ?? []).map((x) => x.turnos.reduce((s, t) => s + minutos(t.hasta) - minutos(t.desde), 0) / 60);
  const semana = horasDia.reduce((s, h) => s + h, 0);
  const avisos = [];
  if (d.tipo_documento === 'CONTRATO_TRABAJO' && (semana > 48 || horasDia.some((h) => h > 8))) avisos.push(`El horario registrado suma ${semana} horas a la semana o más de 8 en un día: la ley fija como máximo 8 horas diarias y 48 semanales.`);
  if (d.tipo_documento === 'VOLUNTARIADO' && d.modalidad_pago) avisos.push('Tiene registrado un pago fijo. Un pago regular junto con un horario fijo son rasgos de una relación laboral: ante un reclamo, lo que pesa es cómo se trabaja en la realidad, no el nombre del acuerdo. Si recibe un pago, conviene registrarlo como eventual o a contrato.');
  if (d.tipo_documento === 'SERVICIOS_EVENTUALES' && d.modalidad_pago === 'MENSUAL') avisos.push('Tiene un pago mensual fijo. Si el servicio se vuelve permanente o se renueva una y otra vez, se considera una relación laboral: corresponde un contrato de trabajo.');
  if (d.tipo_documento === 'SERVICIOS_EVENTUALES' && dmy(d.fecha_ingreso) && (Date.now() - new Date(`${String(d.fecha_ingreso).slice(0, 10)}T12:00:00`)) / 864e5 > 90) avisos.push('Trabaja desde hace más de 90 días. Si el servicio es continuo, ya no es eventual: revise si corresponde un contrato de trabajo.');
  return avisos;
});
const abrirGenerar = () => {
  Object.assign(formDoc, { plazo: 'INDEFINIDO', fecha_fin: '', motivo_plazo: '', reembolso: '', ciudad_firma: '', fecha_firma: hoy.value });
  if (dialogoGenerar.value) datosContrato.value?.cargar();
  dialogoGenerar.value = true;
};
const datosContrato = ref(null);
const datosCertificado = ref(null);
// Manda el documento con lo que el formulario completó (se guarda en su registro) y vuelve a leer la ficha.
const generarConDatos = async (ruta, form, bloque) => {
  const completar = bloque?.completar();
  await abrirArchivoPost(`/personal/personas/${detalle.value.id_personal}/${ruta}`, { ...form, ...bloque?.opciones(), completar });
  if (completar) await recargarDetalle();
};
// ---------------------------------------------------------------- certificado de trabajo
const NOMBRE_CERTIFICADO = { CONTRATO_TRABAJO: 'Certificado de trabajo', SERVICIOS_EVENTUALES: 'Certificado de trabajo eventual', VOLUNTARIADO: 'Certificado de servicio voluntario' };
const dialogoCertificado = ref(false);
const formCert = reactive({});
const periodoCertificado = computed(() => {
  const d = detalle.value;
  if (!d) return '';
  const fin = formCert.hasta;
  const termino = d.estado !== 'ACTIVO' || (fin && fin <= hoy.value);
  return `Certifica el servicio desde el ${dmy(d.fecha_ingreso)} ${termino && fin ? `hasta el ${dmy(fin)}` : fin ? `y que seguirá hasta el ${dmy(fin)}` : 'hasta la fecha'}, `
    + 'con los datos de su ficha. Si ya terminó, el texto sale en pasado.';
});
const abrirCertificado = () => {
  Object.assign(formCert, { hasta: String(detalle.value.fecha_retiro ?? '').slice(0, 10), con_horario: false, con_pago: false, texto: '', ciudad_firma: '', fecha_firma: hoy.value });
  if (dialogoCertificado.value) datosCertificado.value?.cargar();
  dialogoCertificado.value = true;
};
const generarCertificado = () => ejecutarGuardado(async () => {
  await generarConDatos('certificado', formCert, datosCertificado.value);
  dialogoCertificado.value = false;
});
const generar = () => ejecutarGuardado(async () => {
  if (datosContrato.value?.fichaFalta?.length) throw new Error(`Falta en la ficha del personal: ${datosContrato.value.fichaFalta.join(', ')}`);
  await generarConDatos('documento', formDoc, datosContrato.value);
  dialogoGenerar.value = false;
});
const abrirSubir = () => {
  Object.assign(formSubir, { tipo: detalle.value.tipo_documento ?? 'OTRO', descripcion: '' });
  archivoDoc.value = null;
  dialogoSubir.value = true;
};
const subir = () => ejecutarGuardado(async () => {
  const p = new URLSearchParams({ tipo: formSubir.tipo, descripcion: formSubir.descripcion });
  const { mensaje } = await subirArchivo(`/personal/personas/${detalle.value.id_personal}/documentos?${p}`, archivoDoc.value, { tipo: 'application/octet-stream' });
  toasts.exito(mensaje);
  dialogoSubir.value = false;
  await recargarDetalle();
});
const verDocumento = (x) => ejecutar(() => abrirArchivo(`/personal/documentos/${x.id}`));
const abrirRetirarDocumento = (x) => { retirandoDoc.value = x; motivoDoc.value = ''; dialogoRetirarDoc.value = true; };
const retirarDocumento = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/personal/documentos/retirar', { id: retirandoDoc.value.id, motivo: motivoDoc.value });
  toasts.exito(mensaje);
  dialogoRetirarDoc.value = false;
  await recargarDetalle();
});
const hoy = computed(() => String(parametros.value.hoy ?? '').slice(0, 10));
const maxVacacion = computed(() => String(parametros.value.vacacion_maxima ?? '').slice(0, 10));
const conSueldo = computed(() => Boolean(clas('TIPO_VINCULO').find((t) => t.id === form.tipo_vinculo)?.atributos?.con_sueldo));
// Al elegir el usuario en un alta, la persona sale de él: no se manda la elegida antes.
watch(() => form.id_usuario, (v) => { if (v && !form.id) form.id_persona = null; });
const esDespido = computed(() => Boolean(clas('MOTIVO_RETIRO').find((t) => t.id === formRetiro.motivo_retiro)?.atributos?.desahucio));
const conceptos = computed(() => clas('CONCEPTO_PAGO_PERSONAL').filter((c) => detalle.value?.con_sueldo || !c.atributos?.beneficio));
const datos = computed(() => {
  const d = detalle.value;
  const pago = d.modalidad_pago === 'DIARIO' ? `Bs ${bs(d.pago_diario)} por día` : d.sueldo_mensual ? `Bs ${bs(d.sueldo_mensual)} al mes` : 'Sin pago';
  return [['Ingreso', dmy(d.fecha_ingreso)], [d.con_sueldo ? 'Sueldo' : 'Pago', pago], ['Horario', textoHorario(d.horario)], ['Usuario', d.usuario],
    ...(d.fecha_retiro ? [['Retiro', `${dmy(d.fecha_retiro)} · ${d.motivo_nombre}${d.con_preaviso ? ' con preaviso' : ''}`]] : []), ['Observaciones', d.observaciones]];
});

const cargar = () => ejecutar(async () => {
  [parametros.value, personal.value] = await Promise.all([api.get('/personal/parametros'), api.get('/personal/personas').then((r) => r.datos)]);
});
const recargarDetalle = () => ejecutar(async () => {
  detalle.value = await api.get(`/personal/personas/${detalle.value.id_personal}`);
  personal.value = (await api.get('/personal/personas')).datos;
});
const ver = (id) => ejecutar(async () => { detalle.value = null; dialogoVer.value = true; detalle.value = await api.get(`/personal/personas/${id}`); });

const abrirForm = (d) => {
  Object.assign(form, VACIO, d ? {
    id: d.id_personal, tipo_vinculo: d.tipo_vinculo, area: d.area, cargo: d.cargo ?? '', funciones: d.funciones ?? '', fecha_ingreso: String(d.fecha_ingreso).slice(0, 10), sueldo_mensual: d.sueldo_mensual ?? '',
    modalidad_pago: d.con_sueldo ? '' : (d.modalidad_pago ?? ''), pago_diario: d.pago_diario ?? '', horario: JSON.parse(JSON.stringify(d.horario ?? [])),
    id_usuario: d.id_usuario, observaciones: d.observaciones ?? '',
  } : { fecha_ingreso: hoy.value });
  dialogoForm.value = true;
};
const guardar = () => ejecutarGuardado(async () => {
  if (!conSueldo.value && form.modalidad_pago === 'DIARIO' && !form.horario.length) throw new Error('Marque los días que viene a trabajar: con ellos se calcula su pago');
  const { mensaje, id } = await api.post('/personal/personas', { ...form, transaccion: form.id ? 'EDITAR_PERSONAL' : 'CREAR_PERSONAL' });
  toasts.exito(mensaje);
  dialogoForm.value = false;
  await cargar();
  await ver(id);
});
const accion = (t) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/personal/personas', { id: detalle.value.id_personal, transaccion: t });
  toasts.exito(mensaje);
  await recargarDetalle();
});
const abrirRetiro = () => { Object.assign(formRetiro, { fecha_retiro: hoy.value, motivo_retiro: null, con_preaviso: false }); dialogoRetiro.value = true; };
const retirar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/personal/personas', { id: detalle.value.id_personal, transaccion: 'RETIRAR_PERSONAL', ...formRetiro });
  toasts.exito(mensaje);
  dialogoRetiro.value = false;
  await recargarDetalle();
});
const abrirVacacion = () => { Object.assign(formVacacion, { desde: '', hasta: '', observacion: '' }); dialogoVacacion.value = true; };
const registrarVacacion = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/personal/vacaciones', { transaccion: 'REGISTRAR_VACACION', id_personal: detalle.value.id_personal, ...formVacacion });
  toasts.exito(mensaje);
  dialogoVacacion.value = false;
  await recargarDetalle();
});
// Un beneficio ya trae su concepto y monto; un pago suelto pide antes el concepto.
const abrirPago = (b) => {
  if (b) {
    Object.assign(pago, { concepto: clas('CONCEPTO_PAGO_PERSONAL').find((c) => c.codigo === b.codigo)?.id, detalle: b.base, monto: b.pendiente });
    dialogoPago.value = true;
  } else {
    Object.assign(pago, { concepto: null, detalle: '', monto: '' });
    dialogoConcepto.value = true;
  }
};
const seguirPago = () => { dialogoConcepto.value = false; dialogoPago.value = true; };
const pedirMotivo = (que, fila, a) => { motivoPara.value = { que, fila, a }; motivo.value = ''; dialogoMotivo.value = true; };
const enviarMotivo = () => ejecutarGuardado(async () => {
  const { que, fila, a } = motivoPara.value;
  const { mensaje } = await api.post(que === 'pago' ? '/personal/pagos' : '/personal/vacaciones', { id: fila.id, transaccion: a.transaccion, motivo: motivo.value });
  toasts.exito(mensaje);
  dialogoMotivo.value = false;
  await recargarDetalle();
});

onMounted(cargar);
</script>
