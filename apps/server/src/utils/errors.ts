/** Errores de aplicación con mensaje seguro para el usuario (sin detalles internos). */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly publicMessage: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(publicMessage);
  }
}

export const badRequest = (msg: string, fields?: Record<string, string>) => new HttpError(400, msg, fields);
export const unauthorized = (msg = 'Debe iniciar sesión.') => new HttpError(401, msg);
export const forbidden = (msg = 'No tiene permisos para realizar esta acción.') => new HttpError(403, msg);
export const notFound = (msg = 'Recurso no encontrado.') => new HttpError(404, msg);
export const conflict = (msg: string) => new HttpError(409, msg);
