/** An error answer, in the form that Business Central gives it. */
export class Refusal extends Error {
  readonly status: number;
  readonly code: string;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/** Error() in the application code. */
export const dialog = (message: string) => new Refusal('Application_DialogException', message);
/** TestField() in the application code. */
export const testField = (message: string) => new Refusal('Application_FieldValidationException', message);
export const badRequest = (message: string, code = 'BadRequest') => new Refusal(code, message);
export const notFound = (message = 'The requested resource does not exist.') => new Refusal('BadRequest_ResourceNotFound', message, 404);
export const changed = () =>
  new Refusal('Request_EntityChanged', 'Another user has already changed the record.', 409);
export const noToken = () =>
  badRequest('Could not validate the client concurrency token required by the service. Please provide a valid token in the client request.', 'BadRequest_InvalidToken');
