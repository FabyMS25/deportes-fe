export enum CategoriaCampo {
  A = 'A',
  B = 'B',
  ELITE = 'ELITE'
}

export enum TipoEstructura {
  TECHADO = 'Techado',
  ABIERTO = 'Abierto',
  CERRADO = 'Cerrado'
}

export enum DiaSemana {
  LUNES = 'lunes',
  MARTES = 'martes',
  MIERCOLES = 'miercoles',
  JUEVES = 'jueves',
  VIERNES = 'viernes',
  SABADO = 'sabado',
  DOMINGO = 'domingo',
}

export enum TipoExcepcion {
  CERRADO = 'cerrado',
  HORARIO_ESPECIAL = 'horario_especial',
  MANTENIMIENTO = 'mantenimiento',
  EVENTO_MUNICIPAL = 'evento_municipal'
}
export type BookingType = 'puntual' | 'recurrente' | 'periodo'| 'borderoux' | 'puntual_resagada';
export type ReservationType = 'por_hora' | 'por_persona' | 'por_evento' | 
                              'mensualidad' |'por_sesion'| 
                              'por_club';

export enum FiltroOrganizacionReserva {
  CON_ORGANIZACION = 'CON_ORGANIZACION',
  SIN_ORGANIZACION = 'SIN_ORGANIZACION'
}

export enum TipoOrganizacion {
  ASOCIACION = 'ASOCIACION',
  CLUB = 'CLUB',
  ESCUELA_MUNICIPAL = 'ESCUELA_MUNICIPAL',
  ORGANIZACION = 'ORGANIZACION'
}

export const TipoOrganizacionLabels: Record<TipoOrganizacion, string> = {
  [TipoOrganizacion.ASOCIACION]: 'Asociación',
  [TipoOrganizacion.CLUB]: 'Club',
  [TipoOrganizacion.ESCUELA_MUNICIPAL]: 'Escuela Municipal',
  [TipoOrganizacion.ORGANIZACION]: 'Organización'
};
export const TipoOrganizacionOptions = Object.values(TipoOrganizacion).map(value => ({
  value, label: TipoOrganizacionLabels[value]
}));
export const OrganizacionReservaOptions = [
  { value: FiltroOrganizacionReserva.CON_ORGANIZACION, label: 'Con organización (cualquier tipo)' },
  { value: FiltroOrganizacionReserva.SIN_ORGANIZACION, label: 'Sin organización' },
  ...TipoOrganizacionOptions
];
