import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@smart-ambulance/types';
import { JwtAuthGuard, Roles, RolesGuard } from '../authorization/authorization.module';
import { AuditService } from './audit.service';

@ApiTags('audit')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('audit')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @Roles(Role.DISPATCHER, Role.ADMIN)
  @ApiOperation({ summary: 'Query paginated append-only audit events' })
  public list(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('emergencyId') emergencyId?: string,
    @Query('actorId') actorId?: string,
    @Query('action') action?: string,
    @Query('outcome') outcome?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.auditService.listEvents({
      page: Math.max(1, Number(page) || 1),
      pageSize: Math.min(100, Math.max(1, Number(pageSize) || 25)),
      emergencyId: emergencyId || undefined,
      actorId: actorId || undefined,
      action: action || undefined,
      outcome: outcome || undefined,
      from: from || undefined,
      to: to || undefined,
    });
  }
}

