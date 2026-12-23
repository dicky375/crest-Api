import { Router } from "express";
import * as controller from "./listings.controller.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/requireRole.js";

export const landlordListingsRouter: Router = Router();

// Every /landlord/listings/* route is LANDLORD-only.
landlordListingsRouter.use(authenticate, requireRole("LANDLORD"));

landlordListingsRouter.post("/", controller.create);
landlordListingsRouter.get("/", controller.listMine);
landlordListingsRouter.get("/uploads/signature", controller.uploadSignature);
landlordListingsRouter.get("/:id", controller.getOne);
landlordListingsRouter.patch("/:id", controller.update);
landlordListingsRouter.delete("/:id", controller.remove);
landlordListingsRouter.patch("/:id/images/reorder", controller.reorderImages);
landlordListingsRouter.post("/:id/images", controller.addImage);
landlordListingsRouter.delete("/:id/images/:imageId", controller.removeImage);
landlordListingsRouter.post("/:id/submit", controller.submit);
landlordListingsRouter.post("/:id/mark-rented", controller.markRented);
