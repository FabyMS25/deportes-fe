import { Reserva } from "./reserva.model";

export interface ReservaAuditoria {
  uuid?: string;
  estado?: boolean;
  fechaAccion?: Date | string;

  accion: string;
  usuarioUuid: string;
  estadoAnterior?: string;
  estadoNuevo?: string;
  datosCambio?: string;
  observaciones?: string;
  direccionIp?: string;

  reservaDto?: Reserva;
}
