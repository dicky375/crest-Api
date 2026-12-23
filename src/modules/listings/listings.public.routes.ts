import { Router } from "express";
import * as controller from "./listings.public.controller.js";
import { optionalAuth } from "../../middleware/optionalAuth.js";

export const listingsPublicRouter: Router = Router();

listingsPublicRouter.get("/", controller.search);
listingsPublicRouter.get("/:id", optionalAuth, controller.getOne);
