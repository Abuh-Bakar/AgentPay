import express from 'express';
import {
  getWallet,
  getWalletBalance,
  getWalletTransactionsList
} from '../controllers/walletController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);
router.get('/', getWallet);
router.get('/balance', getWalletBalance);
router.get('/transactions', getWalletTransactionsList);

export default router;
