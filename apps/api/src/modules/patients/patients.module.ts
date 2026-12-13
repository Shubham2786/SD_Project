import { Body, Controller, Get, Injectable, Module, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@smart-ambulance/types';
import {
  AuthenticatedUser,
  CurrentUser,
  JwtAuthGuard,
  Roles,
  RolesGuard,
} from '../authorization/authorization.module';
import { PrismaService } from '../database/persistence.module';

@Injectable()
export class PatientsService {
  constructor(private readonly prisma: PrismaService) {}

  public async getMyProfile(userId: string) {
    return this.prisma.patientProfile.upsert({
      where: { userId },
      update: {},
      create: { userId },
      include: { emergencyContacts: true },
    });
  }

  public async updateMyProfile(
    userId: string,
    data: { bloodGroup?: string; allergies?: string; medicalNotes?: string },
  ) {
    return this.prisma.patientProfile.upsert({
      where: { userId },
      update: {
        bloodGroup: data.bloodGroup,
        allergies: data.allergies,
        medicalNotes: data.medicalNotes,
      },
      create: {
        userId,
        bloodGroup: data.bloodGroup,
        allergies: data.allergies,
        medicalNotes: data.medicalNotes,
      },
      include: { emergencyContacts: true },
    });
  }

  public async addEmergencyContact(
    userId: string,
    contact: { name: string; relationship: string; phone: string },
  ) {
    const profile = await this.getMyProfile(userId);
    return this.prisma.emergencyContact.create({
      data: {
        patientProfileId: profile.id,
        name: contact.name,
        relationship: contact.relationship,
        phone: contact.phone,
      },
    });
  }
}

@ApiTags('patients')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('patients')
export class PatientsController {
  constructor(private readonly patientsService: PatientsService) {}

  @Get('me')
  @Roles(Role.PATIENT)
  @ApiOperation({ summary: 'Get authenticated patient profile and emergency contacts' })
  public getMe(@CurrentUser() user: AuthenticatedUser) {
    return this.patientsService.getMyProfile(user.id);
  }

  @Put('me')
  @Roles(Role.PATIENT)
  @ApiOperation({ summary: 'Update authenticated patient profile' })
  public updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { bloodGroup?: string; allergies?: string; medicalNotes?: string },
  ) {
    return this.patientsService.updateMyProfile(user.id, body);
  }

  @Post('me/contacts')
  @Roles(Role.PATIENT)
  @ApiOperation({ summary: 'Add emergency contact for patient' })
  public addContact(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { name: string; relationship: string; phone: string },
  ) {
    return this.patientsService.addEmergencyContact(user.id, body);
  }
}

@Module({
  controllers: [PatientsController],
  providers: [PatientsService],
  exports: [PatientsService],
})
export class PatientsModule {}

