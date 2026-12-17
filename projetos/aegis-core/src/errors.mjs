export class AppError extends Error {
  constructor(status, code, message, details = undefined) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const Errors = {
  badRequest: (msg, details) => new AppError(400, "BAD_REQUEST", msg, details),
  unauthorized: (msg = "Autenticação obrigatória.") => new AppError(401, "UNAUTHORIZED", msg),
  forbidden: (msg = "Permissão insuficiente para esta operação.") => new AppError(403, "FORBIDDEN", msg),
  notFound: (msg = "Recurso não encontrado.") => new AppError(404, "NOT_FOUND", msg),
  conflict: (msg, details) => new AppError(409, "CONFLICT", msg, details),
  unprocessable: (msg, details) => new AppError(422, "UNPROCESSABLE_ENTITY", msg, details),
  tooMany: (msg = "Limite de requisições excedido.", details) => new AppError(429, "RATE_LIMITED", msg, details),
  badGateway: (msg, details) => new AppError(502, "BAD_GATEWAY", msg, details),
  unavailable: (msg, details) => new AppError(503, "SERVICE_UNAVAILABLE", msg, details),
  payloadTooLarge: (msg = "Corpo da requisição excede o limite permitido.") => new AppError(413, "PAYLOAD_TOO_LARGE", msg),
};
