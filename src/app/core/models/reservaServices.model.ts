import { Reserva } from './reserva.model';

export type ReservaServicesEntryType = 'MEMBRESIA' | 'SESION';

export interface ReservaServicesBook {
  idReservaServicesBook?: number;
  uuid?: string;
  /** Internal soft-delete flag; it is never rendered as a column. */
  estado?: boolean;
  fechaCreacion?: string | Date;
  estadoDetalle?: 'REGISTRADO' | 'DECLARADO';
  reservaServicesUuid?: string;
  campoUuid?: string;
  campoNombre?: string;
  campoCodigo?: string;
  complejoUuid?: string;
  complejoNombre?: string;
  tarifaDescripcion?: string;
  tarifaTipoCobro?: string;
  tarifaPrecioBase?: number;
  tarifaFechaInicio?: string | Date;
  tarifaFechaFin?: string | Date;
  tarifaFrecuencia?: string;
  tarifaSesionesIncluidas?: number;
  clasificadorRuatNombre?: string;
  contribuyenteUuid?: string;
  contribuyenteNombre?: string;
  clienteNombre: string;
  tarifaUuid: string;
  tipoEntrada: ReservaServicesEntryType;
  fechaInicio?: string | Date;
  fechaFin?: string | Date;
  fechaSesion?: string | Date;
  cantidad?: number;
  precioUnitario?: number;
  subtotal?: number;
}

export interface ReservaServices {
  idReservaServices?: number;
  uuid?: string;
  /** Internal soft-delete flag; it is never rendered as a column. */
  estado?: boolean;
  fechaCreacion?: string | Date;
  reservaDto: Reserva;
  fechaInicio: string | Date;
  fechaFin: string | Date;
  bookEntries?: ReservaServicesBook[];
}
