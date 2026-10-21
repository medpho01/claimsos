import { Router } from 'express';
import authMiddleware from '../Middlewares/auth.middleware.js';
import { exportClaimRegister } from '../Controllers/claimRegister.controller.js';

const router = Router();
const AuthMiddleware = new authMiddleware();

/**
 * The claim register export.
 *
 * Authenticated, and scoped to one hospital by the path parameter — this
 * returns patient-identifying data for every claim in a date range, which is
 * the most concentrated export of PHI the product has.
 */
router.get(
  '/hospitals/:hospitalId/claim-register',
  AuthMiddleware.checkAuth,
  exportClaimRegister,
);

export default router;
