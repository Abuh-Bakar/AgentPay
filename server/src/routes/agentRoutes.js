import express from 'express';
import {
  createAgent,
  getAgents,
  getAgent,
  updateAgent,
  deleteAgent,
  runAgent,
  getAgentStats
} from '../controllers/agentController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);
router.get('/', getAgents);
router.get('/stats', getAgentStats);
router.post('/', createAgent);
router.get('/:id', getAgent);
router.patch('/:id', updateAgent);
router.delete('/:id', deleteAgent);
router.post('/:id/run', runAgent);

export default router;
