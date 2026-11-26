import { Body, Controller, Get, Headers, HttpCode, Param, Post, Req } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import {
  createOrderSchema,
  verifyPaymentSchema,
  type CreateOrderInput,
  type VerifyPaymentInput,
} from '@snap5/shared';
import type { Request } from 'express';
import { CurrentSession, Public, type Session } from '../auth/session';
import { ZodPipe } from '../common/zod.pipe';
import { BillingService } from './billing.service';

@Controller()
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get('workspaces/:ws/billing')
  overview(@CurrentSession() s: Session, @Param('ws') ws: string) {
    return this.billing.overview(s.userId, ws);
  }
  @Post('workspaces/:ws/orders')
  createOrder(
    @CurrentSession() s: Session,
    @Param('ws') ws: string,
    @Body(new ZodPipe(createOrderSchema)) b: CreateOrderInput,
  ) {
    return this.billing.createOrder(s.userId, ws, b);
  }
  @Post('payments/verify')
  verify(
    @CurrentSession() s: Session,
    @Body(new ZodPipe(verifyPaymentSchema)) b: VerifyPaymentInput,
  ) {
    return this.billing.verify(s.userId, b);
  }
  @Post('dev/orders/:id/simulate-paid')
  simulate(@CurrentSession() s: Session, @Param('id') id: string) {
    return this.billing.simulatePaid(s.userId, id);
  }
  @Get('invoices/:id')
  invoice(@CurrentSession() s: Session, @Param('id') id: string) {
    return this.billing.invoice(s.userId, id);
  }

  /** Razorpay → us. Authenticated by HMAC over the exact raw body. */
  @Public()
  @SkipThrottle()
  @HttpCode(200)
  @Post('webhooks/razorpay')
  webhook(
    @Req() req: Request & { rawBody?: Buffer },
    @Headers('x-razorpay-signature') sig?: string,
  ) {
    return this.billing.webhook(req.rawBody, sig);
  }
}
