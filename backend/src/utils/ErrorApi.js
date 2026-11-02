// Error de negocio con un mensaje seguro para mostrar al usuario. Con `confirmar`, la transacción se
// conserva en vez de revertirse.
export class ErrorApi extends Error {
  constructor(estado, mensaje, { confirmar = false } = {}) {
    super(mensaje);
    this.estado = estado;
    this.confirmar = confirmar;
  }
}
