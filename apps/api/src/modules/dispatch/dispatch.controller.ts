import {
  BadRequestException,
  Body,
  Controller,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiErrorCode, Role } from '@smart-ambulance/types';
import { versionedActionSchema } from '@smart-ambulance/validation';
import { RequestWithCorrelation } from '../../common/interceptors/correlation-id.interceptor';
import {
  AuthenticatedUser,
  CurrentUser,
  JwtAuthGuard,
  Roles,
  RolesGuard,
} from '../authorization/authorization.module';
import { AllocationStrategyName, DispatchService } from './dispatch.service';

@ApiTags('dispatch')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class DispatchController {
  constructor(private readonly dispatchService: DispatchService) {}

  @Post('emergencies/:id/allocate')
  @Roles(Role.DISPATCHER)
  @ApiOperation({ summary: 'Trigger two-stage ambulance allocation for a queued emergency' })
  public allocate(
    @Param('id') emergencyId: string,
    @Body() body: { strategy?: AllocationStrategyName },
    @Req() req: RequestWithCorrelation,
  ) {
    return this.dispatchService.allocateEmergency(
      emergencyId,
      body?.strategy ?? 'LOWEST_ETA',
      req.correlationId ?? 'unknown',
    );
  }

  @Post('emergencies/:id/assignments')
  @Roles(Role.DISPATCHER)
  @ApiOperation({ summary: 'Manually allocate a specific ambulance (Dispatcher only)' })
  public manualAllocate(
    @Param('id') emergencyId: string,
    @Body() body: { ambulanceId: string; expectedVersion: number; reason?: string },
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    if (!body?.ambulanceId || !body?.expectedVersion) {
      throw new BadRequestException({
        errorCode: ApiErrorCode.VALIDATION_ERROR,
        message: 'ambulanceId and expectedVersion are required',
      });
    }
    return this.dispatchService.manualAllocate(
      emergencyId,
      body.ambulanceId,
      Number(body.expectedVersion),
      actor,
      req.correlationId ?? 'unknown',
      body.reason,
    );
  }

  @Post('assignments/:id/accept')
  @Roles(Role.CREW, Role.DISPATCHER)
  @ApiOperation({ summary: 'Accept pending ambulance reservation within acceptance window' })
  public accept(
    @Param('id') assignmentId: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    const parsed = versionedActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        errorCode: ApiErrorCode.VALIDATION_ERROR,
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }
    return this.dispatchService.acceptAssignment(
      assignmentId,
      parsed.data.expectedVersion,
      actor,
      req.correlationId ?? 'unknown',
    );
  }

  @Post('assignments/:id/reject')
  @Roles(Role.CREW, Role.DISPATCHER)
  @ApiOperation({ summary: 'Reject pending ambulance reservation and requeue emergency' })
  public reject(
    @Param('id') assignmentId: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    const parsed = versionedActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        errorCode: ApiErrorCode.VALIDATION_ERROR,
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }
    return this.dispatchService.rejectAssignment(
      assignmentId,
      parsed.data.expectedVersion,
      parsed.data.reason,
      actor,
      req.correlationId ?? 'unknown',
    );
  }
}

