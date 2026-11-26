import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';

const pgCode = (e: unknown): string | undefined => {
  const err = e as { code?: unknown; cause?: { code?: unknown } };
  const c = err?.code ?? err?.cause?.code;
  return typeof c === 'string' ? c : undefined;
};

/**
 * Maps database errors to safe HTTP responses. Never returns SQL, constraint
 * names or stack traces to the client.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly log = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (exception instanceof HttpException) {
      res.status(exception.getStatus()).json(exception.getResponse());
      return;
    }
    switch (pgCode(exception)) {
      case '42501': // RLS / privilege / our security triggers
        res.status(403).json({ statusCode: 403, message: 'Forbidden' });
        return;
      case '23505':
        res.status(409).json({ statusCode: 409, message: 'Already exists' });
        return;
      case '23514':
      case '22P02':
        res.status(400).json({ statusCode: 400, message: 'Invalid input' });
        return;
    }
    this.log.error(exception instanceof Error ? exception.stack : String(exception));
    res.status(500).json({ statusCode: 500, message: 'Something went wrong' });
  }
}
