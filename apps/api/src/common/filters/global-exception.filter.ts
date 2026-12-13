import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { RetryBudgetExhaustedError } from '@smart-ambulance/database';
import { InvalidStateTransitionError } from '@smart-ambulance/domain';
import { ApiErrorCode, ApiErrorResponse } from '@smart-ambulance/types';
import { Response } from 'express';
import { RequestWithCorrelation } from '../interceptors/correlation-id.interceptor';

export class DomainConflictException extends HttpException {
  constructor(
    public readonly errorCode: ApiErrorCode,
    message: string,
    public readonly retryable = false,
    public readonly details?: Record<string, unknown>,
    status: HttpStatus = HttpStatus.CONFLICT,
  ) {
    super({ errorCode, message, retryable, details }, status);
  }
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  public catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<RequestWithCorrelation>();
    const res = ctx.getResponse<Response>();
    const correlationId = req?.correlationId ?? 'unknown';

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: ApiErrorResponse = {
      errorCode: ApiErrorCode.INTERNAL_ERROR,
      message: 'An unexpected internal error occurred',
      correlationId,
      retryable: false,
    };

    if (exception instanceof InvalidStateTransitionError) {
      status = HttpStatus.CONFLICT;
      body = {
        errorCode: ApiErrorCode.STATE_TRANSITION_CONFLICT,
        message: exception.message,
        correlationId,
        retryable: false,
        details: {
          entity: exception.entity,
          fromState: exception.fromState,
          toState: exception.toState,
        },
      };
    } else if (exception instanceof RetryBudgetExhaustedError) {
      status = HttpStatus.SERVICE_UNAVAILABLE;
      body = {
        errorCode: ApiErrorCode.DEADLOCK_RETRY_EXHAUSTED,
        message: 'Temporary database contention; please retry',
        correlationId,
        retryable: true,
      };
    } else if (exception instanceof DomainConflictException) {
      status = exception.getStatus();
      body = {
        errorCode: exception.errorCode,
        message: exception.message,
        correlationId,
        retryable: exception.retryable,
        details: exception.details,
      };
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const raw = exception.getResponse();
      const rawObj = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
      const message =
        typeof raw === 'string'
          ? raw
          : Array.isArray(rawObj.message)
            ? rawObj.message.join('; ')
            : String(rawObj.message ?? exception.message);

      body = {
        errorCode: this.mapStatusToCode(status, rawObj.errorCode as ApiErrorCode | undefined),
        message,
        correlationId,
        retryable: status === HttpStatus.SERVICE_UNAVAILABLE || status === HttpStatus.TOO_MANY_REQUESTS,
        details: typeof rawObj.details === 'object' ? (rawObj.details as Record<string, unknown>) : undefined,
      };
    } else {
      this.logger.error(
        { err: exception instanceof Error ? exception.message : String(exception), correlationId },
        'Unhandled exception',
      );
    }

    res.status(status).json(body);
  }

  private mapStatusToCode(status: number, explicit?: ApiErrorCode): ApiErrorCode {
    if (explicit) return explicit;
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return ApiErrorCode.VALIDATION_ERROR;
      case HttpStatus.UNAUTHORIZED:
        return ApiErrorCode.UNAUTHORIZED;
      case HttpStatus.FORBIDDEN:
        return ApiErrorCode.FORBIDDEN;
      case HttpStatus.NOT_FOUND:
        return ApiErrorCode.NOT_FOUND;
      case HttpStatus.CONFLICT:
        return ApiErrorCode.STATE_TRANSITION_CONFLICT;
      case HttpStatus.TOO_MANY_REQUESTS:
        return ApiErrorCode.RATE_LIMITED;
      case HttpStatus.SERVICE_UNAVAILABLE:
        return ApiErrorCode.SERVICE_UNAVAILABLE;
      default:
        return ApiErrorCode.INTERNAL_ERROR;
    }
  }
}

