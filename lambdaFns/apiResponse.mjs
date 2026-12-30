const corsHeaders = (allowMethods) => ({
  "Access-Control-Allow-Origin": process.env.CORS_ORIGIN ?? "*",
  "Access-Control-Allow-Headers": "Content-Type,Authorization",
  "Access-Control-Allow-Methods": allowMethods,
});

const respond = (statusCode, allowMethods, body) => ({
  statusCode,
  headers: corsHeaders(allowMethods),
  body: JSON.stringify(body),
});

export const successResponse = (
  statusCode,
  message,
  data,
  allowMethods
) =>
  respond(statusCode, allowMethods, {
    success: true,
    message,
    data,
    errors: [],
  });

export const errorResponse = (
  statusCode,
  message,
  code,
  allowMethods,
  errors
) =>
  respond(statusCode, allowMethods, {
    success: false,
    message,
    data: null,
    errors:
      errors ?? [
        {
          code,
          message,
        },
      ],
  });
