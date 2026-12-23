import { Router } from "express";
import * as controller from "./reports.controller.js";
import { authenticate } from "../../middleware/authenticate.js";

export const reportsRouter: Router = Router();

// Any authenticated user (TENANT, LANDLORD, or ADMIN) can report a listing.
reportsRouter.post(
  "/listings/:id/report",
  authenticate,
  controller.create
);
