import { ClaveConfiguracion } from '../constants/Configurations';
import { ConfiguracionSistema } from '../models/configuracionSistema.model';

type ReservationPaymentType = 'puntual' | 'recurrente' | string | undefined;
type PaymentCollectionType = string | undefined;

export function getNumericConfigurationValue(
  configurations: { [key: string]: ConfiguracionSistema },
  key: ClaveConfiguracion
): number | undefined {
  const config = configurations[key];
  if (!config || config.activo !== true) {
    return undefined;
  }
  const value = config.valorNumerico;
  return value === null || value === undefined ? undefined : value;
}

export function getConfigurationValueWithUnit(
  configurations: { [key: string]: ConfiguracionSistema },
  key: ClaveConfiguracion
): string | undefined {
  const config = configurations[key];
  const value = getNumericConfigurationValue(configurations, key);

  if (value === undefined) {
    return undefined;
  }

  return config.unidadMedida ? `${value} ${config.unidadMedida}` : `${value}`;
}

export function getPaymentValidationKey(
  reservationType: ReservationPaymentType,
  collectionType: PaymentCollectionType
): ClaveConfiguracion {
  if (reservationType === 'recurrente') {
    return ClaveConfiguracion.HORAS_VALIDACION_PAGO_RECURRENTES;
  }
  if (collectionType === 'por_evento') {
    return ClaveConfiguracion.HORAS_VALIDACION_PAGO_EVENTOS;
  }
  return ClaveConfiguracion.HORAS_VALIDACION_PAGO;
}

export function getPaymentValidationHours(
  configurations: { [key: string]: ConfiguracionSistema },
  reservationType: ReservationPaymentType,
  collectionType: PaymentCollectionType,
  fallback = 4
): number {
  const key = getPaymentValidationKey(reservationType, collectionType);
  return getNumericConfigurationValue(configurations, key) ?? fallback;
}

export function getPaymentValidationWithUnit(
  configurations: { [key: string]: ConfiguracionSistema },
  reservationType: ReservationPaymentType,
  collectionType: PaymentCollectionType
): string | undefined {
  return getConfigurationValueWithUnit(
    configurations,
    getPaymentValidationKey(reservationType, collectionType)
  );
}
