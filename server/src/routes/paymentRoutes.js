import express from 'express';
import {
  quotePayment,
  executePaymentRequest,
  getPaymentHistory,
  getPayment,
  verifyPayment,
  getAnalytics
} from '../controllers/paymentController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);
router.post('/quote', quotePayment);
router.post('/execute', executePaymentRequest);
router.get('/history', getPaymentHistory);
router.get('/analytics', getAnalytics);
router.get('/:id', getPayment);
router.get('/:id/verify', verifyPayment);

export default router;
