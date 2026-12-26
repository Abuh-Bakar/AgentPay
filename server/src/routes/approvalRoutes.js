import express from 'express';
import {
  getApprovals,
  approveApproval,
  rejectApproval
} from '../controllers/approvalController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);
router.get('/', getApprovals);
router.post('/:id/approve', approveApproval);
router.post('/:id/reject', rejectApproval);

export default router;
