import { Router } from "express";
import * as controller from "./verification.controller.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/requireRole.js";

export const verificationRouter: Router = Router();

verificationRouter.post(
  "/verification",
  authenticate,
  requireRole("LANDLORD"),
  controller.submit
);
