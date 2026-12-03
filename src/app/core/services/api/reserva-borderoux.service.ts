import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';
import { ClasificadorRuat } from '../../models/clasificadorRuat.model';
import { Reserva } from '../../models/reserva.model';
import { PageResponse, apiGet, apiPost } from '../apiResponses';

export interface ReservaBorderouxFilters {
  tab?: number;
  searchTerm?: string;
  estadoReserva?: string;
  organization?: string;
  sortBy?: string;
  sortDirection?: 'asc' | 'desc';
}

@Injectable({ providedIn: 'root' })
export class ReservaBorderouxService {
  private readonly apiUrl = `${environment.backendUrl}/reservas-borderoux`;

  constructor(private http: HttpClient) {}

  getAll(page = 0, size = 20, filters?: ReservaBorderouxFilters): Observable<PageResponse<Reserva>> {
    let params = new HttpParams().set('page', String(page)).set('size', String(size));
    Object.entries(filters || {}).forEach(([key, value]) => {
      if (value !== null && value !== undefined && value !== '') params = params.set(key, String(value));
    });
    return apiGet<PageResponse<Reserva>>(this.http, this.apiUrl, 'obtener liquidaciones Borderoux', { params });
  }

  getByUuid(uuid: string): Observable<Reserva> {
    return apiGet<Reserva>(this.http, `${this.apiUrl}/${uuid}`, `obtener liquidación Borderoux (${uuid})`);
  }

  create(data: Partial<Reserva>): Observable<Reserva> {
    return apiPost<Reserva>(this.http, this.apiUrl, data, 'registrar liquidación Borderoux');
  }

  createPuntualResagada(data:  Omit<Partial<Reserva>, 'tarifaDto'> & { tarifaDto: { uuid: string } }): Observable<Reserva> {
    return apiPost<Reserva>(
      this.http,
      `${this.apiUrl}/puntuales-rezagadas`,
      data,
      'registrar reservas puntuales rezagadas'
    );
  }

  getPuntualesResagadas(page = 0, size = 20, filters?: ReservaBorderouxFilters): Observable<PageResponse<Reserva>> {
    let params = new HttpParams().set('page', String(page)).set('size', String(size));
    Object.entries(filters || {}).forEach(([key, value]) => {
      if (value !== null && value !== undefined && value !== '') params = params.set(key, String(value));
    });
    return apiGet<PageResponse<Reserva>>(
      this.http,
      `${this.apiUrl}/puntuales-rezagadas`,
      'obtener reservas puntuales rezagadas',
      { params }
    );
  }

  getPuntualResagadaByUuid(uuid: string): Observable<Reserva> {
    return apiGet<Reserva>(
      this.http,
      `${this.apiUrl}/puntuales-rezagadas/${uuid}`,
      `obtener reserva puntual rezagada (${uuid})`
    );
  }

  getClasificador(): Observable<ClasificadorRuat> {
    return apiGet<ClasificadorRuat>(this.http, `${this.apiUrl}/clasificador`, 'obtener clasificador RUAT Borderoux');
  }
}
