// Exception hierarchy — services throw these; errorHandler maps them to status + JSON.
export abstract class AppError extends Error {
  abstract readonly status: number;
  constructor(readonly code: string, message: string, readonly fields?: Record<string, string>) {
    super(message);
  }
  toJSON() {
    return { code: this.code, message: this.message, fields: this.fields };
  }
}

export class ValidationError extends AppError { readonly status = 400; }
export class AuthError extends AppError { readonly status = 401; }
export class ForbiddenError extends AppError { readonly status = 403; }
export class NotFoundError extends AppError { readonly status = 404; }
export class ConflictError extends AppError { readonly status = 409; }
export class RuleViolation extends AppError { readonly status = 422; }
export class TooManyRequestsError extends AppError { readonly status = 429; }
export class ServiceUnavailableError extends AppError { readonly status = 503; }
