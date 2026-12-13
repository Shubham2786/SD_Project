import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppEnvConfig } from '@smart-ambulance/config';
import { ApiErrorCode } from '@smart-ambulance/types';
import { loginSchema, otpRequestSchema, otpVerifySchema, registerSchema } from '@smart-ambulance/validation';
import { randomBytes } from 'crypto';
import { Request, Response } from 'express';
import { RequestWithCorrelation } from '../../common/interceptors/correlation-id.interceptor';
import { AuthenticatedUser, CurrentUser, JwtAuthGuard, Public } from '../authorization/authorization.module';
import { APP_CONFIG } from '../configuration/configuration.module';
import { AuthService } from './auth.service';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Inject(APP_CONFIG) private readonly config: AppEnvConfig,
  ) {}

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Register a patient account' })
  public async register(
    @Body() body: unknown,
    @Req() req: RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        errorCode: ApiErrorCode.VALIDATION_ERROR,
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }
    const tokens = await this.authService.registerPatient(parsed.data, req.correlationId ?? 'unknown');
    this.setWebCookies(res, tokens.accessToken, tokens.refreshToken!);
    return tokens;
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate user and issue JWT + rotating refresh token' })
  public async login(
    @Body() body: unknown,
    @Req() req: RequestWithCorrelation & Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        errorCode: ApiErrorCode.VALIDATION_ERROR,
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }
    const clientIp = req.ip ?? 'unknown';
    const tokens = await this.authService.login(
      parsed.data,
      clientIp,
      req.correlationId ?? 'unknown',
    );
    if (parsed.data.clientType === 'web') {
      this.setWebCookies(res, tokens.accessToken, tokens.refreshToken!);
    }
    return tokens;
  }

  @Public()
  @Post('otp/request')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request a 6-digit SMS OTP code for caller registration/login' })
  public async requestOtp(
    @Body() body: unknown,
    @Req() req: RequestWithCorrelation & Request,
  ) {
    const parsed = otpRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        errorCode: ApiErrorCode.VALIDATION_ERROR,
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }
    return this.authService.requestOtp(parsed.data, req.ip ?? 'unknown', req.correlationId ?? 'unknown');
  }

  @Public()
  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify OTP code and authenticate/register caller session' })
  public async verifyOtp(
    @Body() body: unknown,
    @Req() req: RequestWithCorrelation & Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = otpVerifySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        errorCode: ApiErrorCode.VALIDATION_ERROR,
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }
    const tokens = await this.authService.verifyOtp(
      parsed.data,
      req.ip ?? 'unknown',
      req.correlationId ?? 'unknown',
    );
    if (parsed.data.clientType === 'web') {
      this.setWebCookies(res, tokens.accessToken, tokens.refreshToken!);
    }
    return tokens;
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate refresh token (with reuse detection)' })
  public async refresh(
    @Body() body: { refreshToken?: string; clientType?: 'web' | 'mobile' },
    @Req() req: RequestWithCorrelation & Request & { cookies?: Record<string, string> },
    @Res({ passthrough: true }) res: Response,
  ) {
    const rawRefresh = body?.refreshToken ?? req.cookies?.sa_refresh;
    if (!rawRefresh) {
      throw new UnauthorizedException({
        errorCode: ApiErrorCode.UNAUTHORIZED,
        message: 'Refresh token missing',
      });
    }
    const tokens = await this.authService.refresh(rawRefresh, req.correlationId ?? 'unknown');
    if (body?.clientType !== 'mobile') {
      this.setWebCookies(res, tokens.accessToken, tokens.refreshToken!);
    }
    return tokens;
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke refresh session and clear web cookies' })
  public async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { refreshToken?: string },
    @Req() req: Request & { cookies?: Record<string, string> },
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logout(body?.refreshToken ?? req.cookies?.sa_refresh, user.id);
    res.clearCookie('sa_access', { path: '/api/v1' });
    res.clearCookie('sa_refresh', { path: '/api/v1/auth' });
    res.clearCookie('sa_csrf', { path: '/' });
    return { loggedOut: true };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get authenticated user profile and active role context' })
  public me(@CurrentUser() user: AuthenticatedUser) {
    return { user };
  }

  private setWebCookies(res: Response, accessToken: string, refreshToken: string): void {
    const isProd = this.config.NODE_ENV === 'production';
    res.cookie('sa_access', accessToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax',
      path: '/api/v1',
      maxAge: 15 * 60 * 1000,
    });
    res.cookie('sa_refresh', refreshToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax',
      path: '/api/v1/auth',
      maxAge: this.config.JWT_REFRESH_EXPIRES_DAYS * 24 * 60 * 60 * 1000,
    });
    res.cookie('sa_csrf', randomBytes(24).toString('hex'), {
      httpOnly: false,
      secure: isProd,
      sameSite: 'lax',
      path: '/',
      maxAge: this.config.JWT_REFRESH_EXPIRES_DAYS * 24 * 60 * 60 * 1000,
    });
  }
}

