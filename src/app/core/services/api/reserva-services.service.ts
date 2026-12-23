import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';
import { Reserva } from '../../models/reserva.model';
import { ReservaServices, ReservaServicesBook } from '../../models/reservaServices.model';
import { PageResponse, apiDelete, apiGet, apiPost, apiPut } from '../apiResponses';

export interface ReservaServicesFilters {
  tab?: number;
  searchTerm?: string;
  estadoReserva?: string;
  estadoValidacion?: string;
  campoUuid?: string;
  complejoUuid?: string;
  contribuyenteUuid?: string;
  organizacionUuid?: string;
  clasificadorUuid?: string;
  tipoEntrada?: 'MEMBRESIA' | 'SESION';
  fromDate?: string | Date;
  toDate?: string | Date;
  organization?: string;
  sortBy?: string;
  sortDirection?: 'asc' | 'desc';
}

/** Backwards-compatible alias for existing callers. */
export type ReservaServiceFilters = ReservaServicesFilters;

@Injectable({ providedIn: 'root' })
export class ReservaServicesService {
  private readonly apiUrl = `${environment.backendUrl}/reservas-services`;
  constructor(private http: HttpClient) {}

  getAll(page = 0, size = 20, filters?: ReservaServicesFilters): Observable<PageResponse<ReservaServices>> {
    let params = new HttpParams().set('page', String(page)).set('size', String(size));
    Object.entries(filters || {}).forEach(([key, value]) => {
      if (value !== null && value !== undefined && value !== '') {
        const requestKey = key === 'organization' ? 'organizacionUuid' : key;
        const requestValue = value instanceof Date ? value.toISOString().slice(0, 10) : String(value);
        params = params.set(requestKey, requestValue);
      }
    });
    return apiGet<PageResponse<ReservaServices>>(this.http, this.apiUrl, 'obtener liquidaciones de servicios', { params });
  }

  getAllUnpaged(filters?: ReservaServicesFilters): Observable<ReservaServices[]> {
    let params = new HttpParams();
    Object.entries(filters || {}).forEach(([key, value]) => {
      if (value !== null && value !== undefined && value !== '') {
        const requestKey = key === 'organization' ? 'organizacionUuid' : key;
        params = params.set(requestKey, value instanceof Date ? value.toISOString().slice(0, 10) : String(value));
      }
    });
    return apiGet<ReservaServices[]>(this.http, `${this.apiUrl}/all`, 'obtener todas las liquidaciones de servicios', { params });
  }

  getByUuid(uuid: string): Observable<ReservaServices> {
    return apiGet<ReservaServices>(this.http, `${this.apiUrl}/${uuid}`, `obtener liquidación de servicios (${uuid})`);
  }

  getByReservaUuid(reservaUuid: string): Observable<ReservaServices> {
    return apiGet<ReservaServices>(this.http, `${this.apiUrl}/reserva/${reservaUuid}`, `obtener liquidación de servicios de la reserva (${reservaUuid})`);
  }

  create(data: ReservaServices): Observable<ReservaServices> {
    return apiPost<ReservaServices>(this.http, this.apiUrl, data, 'registrar liquidación de servicios');
  }

  update(uuid: string, data: Partial<ReservaServices>): Observable<ReservaServices> {
    return apiPut<ReservaServices>(this.http, `${this.apiUrl}/${uuid}`, data, 'actualizar liquidación de servicios');
  }

  delete(uuid: string): Observable<string> {
    return apiDelete<string>(this.http, `${this.apiUrl}/${uuid}`, 'anular liquidación de servicios');
  }

  getAvailableBookEntries(campoUuid: string): Observable<ReservaServicesBook[]> {
    const params = new HttpParams().set('campoUuid', campoUuid);
    return apiGet<ReservaServicesBook[]>(this.http, `${this.apiUrl}/book`, 'obtener detalles disponibles del libro', { params });
  }

  getAllAvailableBookEntries(): Observable<ReservaServicesBook[]> {
    return apiGet<ReservaServicesBook[]>(this.http, `${this.apiUrl}/book/all`, 'obtener libro de servicios', {});
  }

  createBookEntry(data: ReservaServicesBook): Observable<ReservaServicesBook> {
    return apiPost<ReservaServicesBook>(this.http, `${this.apiUrl}/book`, data, 'registrar detalle del libro');
  }

  deleteBookEntry(uuid: string): Observable<string> {
    return apiDelete<string>(this.http, `${this.apiUrl}/book/${uuid}`, 'anular detalle del libro');
  }
}
