import { Router } from 'express';
import {
  startStkPush,
  mpesaCallback,
  getPayment,
} from '../controllers/payment.controller.js';

export function createPaymentRoutes({ authenticate }) {
  if (typeof authenticate !== 'function') {
    throw new Error('createPaymentRoutes requires an authenticate middleware');
  }

  const router = Router();

  // Public: called by Safaricom, no user login
  router.post('/mpesa/callback', mpesaCallback);

  // Logged-in users only
  router.post('/:paymentId/mpesa-stk-push', authenticate, startStkPush);
  router.get('/:paymentId', authenticate, getPayment);

  return router;
}