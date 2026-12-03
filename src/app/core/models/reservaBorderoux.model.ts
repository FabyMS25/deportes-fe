import { CampoDeportivo } from './campoDeportivo.model';
import { Categoria } from './categoria.model';
import { ComplejoDeportivo } from './complejoDeportivo.model';
import { Reserva } from './reserva.model';

export interface ReservaBorderouxTalonario {
  uuid?: string;
  estado?: boolean;
  fechaCreacion?: Date | string;
  serieTalonario?: string | null;
  precioBoleta: number;
  numeroInicial?: number | null;
  numeroFinal?: number | null;
  cantidad?: number;
  cantidadAnuladas?: number;
  cantidadVendida?: number;
  totalBoletas?: number;
  montoBorderoux?: number;
}

export interface ReservaBorderoux {
  uuid?: string;
  estado?: boolean;
  fechaCreacion?: Date | string;
  fechaActividad: string;
  porcentajeAplicado?: number;
  subtotal?: number;
  observaciones?: string | null;
  complejoDto?: Pick<ComplejoDeportivo, 'uuid'> & Partial<Pick<ComplejoDeportivo, 'nombre'>>;
  campoDeportivoDto?: Pick<CampoDeportivo, 'uuid' | 'nombre'> & {
    complejoDto?: Pick<ComplejoDeportivo, 'uuid' | 'nombre'>;
  };
  categoriaDeportivaDto?: Pick<Categoria, 'uuid'> & Partial<Pick<Categoria, 'nombre'>> | null;
  talonariosDtoList: ReservaBorderouxTalonario[];
  reservaDto?: Pick<Reserva, 'uuid'>;
}
