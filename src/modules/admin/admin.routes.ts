import { Router } from "express";
import * as controller from "./admin.controller.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/requireRole.js";

export const adminRouter: Router = Router();

// Every /admin/* route is ADMIN-only.
adminRouter.use(authenticate, requireRole("ADMIN"));

// Listings review queue
adminRouter.get("/listings", controller.listListings);
adminRouter.post("/listings/:id/approve", controller.approveListing);
adminRouter.post("/listings/:id/reject", controller.rejectListing);

// Landlord verifications
adminRouter.get("/verifications", controller.listVerifications);
adminRouter.post("/verifications/:id/approve", controller.approveVerification);
adminRouter.post("/verifications/:id/reject", controller.rejectVerification);

// Reports
adminRouter.get("/reports", controller.listReports);
adminRouter.patch("/reports/:id", controller.updateReportStatus);

// Users
adminRouter.patch("/users/:id/active", controller.setUserActive);
