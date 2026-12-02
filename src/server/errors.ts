export class AppError extends Error {
  constructor(
    public code: string,
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function errorResponse(error: unknown) {
  const requestId = crypto.randomUUID();
  if (error instanceof AppError) {
    return Response.json(
      { error: { code: error.code, message: error.message, requestId } },
      { status: error.status },
    );
  }
  if (error instanceof SyntaxError || error instanceof ZodError) {
    return Response.json(
      {
        error: {
          code: "INVALID_REQUEST",
          message: "请求参数格式不正确",
          requestId,
        },
      },
      { status: 400 },
    );
  }
  console.error(
    JSON.stringify({ level: "error", requestId, code: "INTERNAL_ERROR" }),
  );
  return Response.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "系统暂时繁忙，请稍后重试",
        requestId,
      },
    },
    { status: 500 },
  );
}
import { ZodError } from "zod";
