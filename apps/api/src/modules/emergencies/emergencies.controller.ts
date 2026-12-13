import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiErrorCode, Role } from '@smart-ambulance/types';
import {
  createSosSchema,
  dispatcherOverrideSchema,
  versionedActionSchema,
} from '@smart-ambulance/validation';
import { RequestWithCorrelation } from '../../common/interceptors/correlation-id.interceptor';
import {
  AuthenticatedUser,
  CurrentUser,
  JwtAuthGuard,
  Roles,
  RolesGuard,
} from '../authorization/authorization.module';
import { EmergenciesService } from './emergencies.service';

@ApiTags('emergencies')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('emergencies')
export class EmergenciesController {
  constructor(private readonly emergenciesService: EmergenciesService) {}

  @Post()
  @Roles(Role.PATIENT, Role.DISPATCHER)
  @ApiOperation({ summary: 'Submit an idempotent manual or dispatcher-assisted SOS request' })
  public createSos(
    @Body() body: Record<string, unknown>,
    @Headers('idempotency-key') headerKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    const payload = {
      ...(body ?? {}),
      idempotencyKey: body?.idempotencyKey ?? headerKey,
    };
    const parsed = createSosSchema.safeParse(payload);
    if (!parsed.success) {
      throw new BadRequestException({
        errorCode: ApiErrorCode.VALIDATION_ERROR,
        message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
    }
    return this.emergenciesService.createSos(
      parsed.data,
      actor,
      req.correlationId ?? 'unknown',
    );
  }

  @Get()
  @ApiOperation({ summary: 'List emergencies scoped to the authenticated role' })
  public list(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('status') status?: string,
  ) {
    return this.emergenciesService.listEmergencies(
      actor,
      Number(page) || 1,
      Number(pageSize) || 25,
      status,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get authorized emergency snapshot' })
  public getOne(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.emergenciesService.getEmergencyForActor(id, actor);
  }

  @Get(':id/history')
  @ApiOperation({ summary: 'Get emergency state transition history' })
  public getHistory(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.emergenciesService.getHistoryForActor(id, actor);
  }

  @Post(':id/cancellation-request')
  @Roles(Role.PATIENT, Role.DISPATCHER)
  @ApiOperation({ summary: 'Cancel or request cancellation according to workflow phase' })
  public requestCancellation(
    @Param('id') id: string,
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
    return this.emergenciesService.requestCancellation(
      id,
      parsed.data.expectedVersion,
      parsed.data.reason,
      actor,
      req.correlationId ?? 'unknown',
    );
  }

  @Post(':id/override')
  @Roles(Role.DISPATCHER)
  @ApiOperation({ summary: 'Audited dispatcher override with mandatory reason and version check' })
  public override(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    const parsed = dispatcherOverrideSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        errorCode: ApiErrorCode.VALIDATION_ERROR,
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }
    return this.emergenciesService.dispatcherOverride(
      id,
      parsed.data,
      actor,
      req.correlationId ?? 'unknown',
    );
  }
}

