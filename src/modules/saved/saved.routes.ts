import { Router } from "express";
import * as controller from "./saved.controller.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/requireRole.js";

export const savedRouter: Router = Router();

savedRouter.post(
  "/listings/:id/save",
  authenticate,
  requireRole("TENANT"),
  controller.save
);

savedRouter.delete(
  "/listings/:id/save",
  authenticate,
  requireRole("TENANT"),
  controller.unsave
);

savedRouter.get(
  "/me/saved",
  authenticate,
  requireRole("TENANT"),
  controller.list
);
