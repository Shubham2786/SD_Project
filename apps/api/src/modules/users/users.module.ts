import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@smart-ambulance/types';
import { Prisma } from '@smart-ambulance/database';
import { updateOperationalConfigSchema } from '@smart-ambulance/validation';
import { ApiErrorCode } from '@smart-ambulance/types';
import * as argon2 from 'argon2';
import { RequestWithCorrelation } from '../../common/interceptors/correlation-id.interceptor';
import { AuditService } from '../audit/audit.module';
import {
  AuthenticatedUser,
  CurrentUser,
  JwtAuthGuard,
  Roles,
  RolesGuard,
} from '../authorization/authorization.module';
import { PrismaService } from '../database/persistence.module';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  public async listUsers(page = 1, pageSize = 20) {
    const safePage = Math.max(1, page);
    const safeSize = Math.min(100, Math.max(1, pageSize));
    const skip = (safePage - 1) * safeSize;

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        skip,
        take: safeSize,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          fullName: true,
          phone: true,
          isActive: true,
          hospitalId: true,
          createdAt: true,
          roles: { select: { role: true, scope: true } },
        },
      }),
      this.prisma.user.count(),
    ]);

    return { items, total, page: safePage, pageSize: safeSize };
  }

  public async createStaffUser(
    input: {
      email: string;
      password: string;
      fullName: string;
      phone?: string;
      role: Role;
      hospitalId?: string;
    },
    actor: AuthenticatedUser,
    correlationId: string,
  ) {
    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: input.email.toLowerCase(),
          passwordHash,
          fullName: input.fullName,
          phone: input.phone ?? null,
          hospitalId: input.hospitalId ?? null,
          roles: { create: [{ role: input.role }] },
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          isActive: true,
          hospitalId: true,
          roles: { select: { role: true } },
        },
      });

      await this.audit.recordInTx(tx, {
        actorId: actor.id,
        actorRole: actor.roles[0] ?? Role.ADMIN,
        action: 'USER_CREATED_BY_ADMIN',
        resourceType: 'USER',
        resourceId: user.id,
        correlationId,
        metadata: { role: input.role, hospitalId: input.hospitalId ?? null },
      });

      return user;
    });
    return created;
  }

  public async updateUserStatus(
    userId: string,
    isActive: boolean,
    actor: AuthenticatedUser,
    correlationId: string,
  ) {
    const existing = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!existing) throw new NotFoundException('User not found');

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: userId },
        data: { isActive },
        select: { id: true, email: true, isActive: true },
      });
      await this.audit.recordInTx(tx, {
        actorId: actor.id,
        actorRole: actor.roles[0] ?? Role.ADMIN,
        action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
        resourceType: 'USER',
        resourceId: userId,
        correlationId,
      });
      return updated;
    });
  }
}

@ApiTags('users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Roles(Role.ADMIN, Role.DISPATCHER)
  @ApiOperation({ summary: 'List users (paginated)' })
  public list(@Query('page') page?: string, @Query('pageSize') pageSize?: string) {
    return this.usersService.listUsers(Number(page) || 1, Number(pageSize) || 20);
  }

  @Post()
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Create staff/crew/dispatcher user (Admin only)' })
  public create(
    @Body()
    body: {
      email: string;
      password: string;
      fullName: string;
      phone?: string;
      role: Role;
      hospitalId?: string;
    },
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    if (!body?.email || !body?.password || !body?.fullName || !body?.role) {
      throw new BadRequestException('email, password, fullName, and role are required');
    }
    return this.usersService.createStaffUser(body, actor, req.correlationId ?? 'unknown');
  }

  @Patch(':id/status')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Activate or deactivate a user account' })
  public updateStatus(
    @Param('id') id: string,
    @Body() body: { isActive: boolean },
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    return this.usersService.updateUserStatus(
      id,
      Boolean(body?.isActive),
      actor,
      req.correlationId ?? 'unknown',
    );
  }
}

@ApiTags('configuration')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('configuration')
export class OperationalConfigurationController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @Roles(Role.ADMIN, Role.DISPATCHER)
  @ApiOperation({ summary: 'List operational configuration settings' })
  public async list() {
    const rows = await this.prisma.operationalConfiguration.findMany({
      orderBy: { key: 'asc' },
    });
    return { items: rows };
  }

  @Patch(':key')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Update an operational configuration key (Admin only)' })
  public async upsert(
    @Param('key') key: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    const parsed = updateOperationalConfigSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        errorCode: ApiErrorCode.VALIDATION_ERROR,
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.operationalConfiguration.upsert({
        where: { key },
        update: {
          value: parsed.data.value as Prisma.InputJsonValue,
          ...(parsed.data.description ? { description: parsed.data.description } : {}),
        },
        create: {
          key,
          value: parsed.data.value as Prisma.InputJsonValue,
          description: parsed.data.description ?? `Configured setting ${key}`,
        },
      });
      await this.audit.recordInTx(tx, {
        actorId: actor.id,
        actorRole: actor.roles[0] ?? Role.ADMIN,
        action: 'OPERATIONAL_CONFIG_UPDATED',
        resourceType: 'OPERATIONAL_CONFIGURATION',
        resourceId: key,
        correlationId: req.correlationId ?? 'unknown',
        metadata: { value: parsed.data.value },
      });
      return row;
    });
  }
}

@Module({
  controllers: [UsersController, OperationalConfigurationController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}

