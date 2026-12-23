import { Router } from "express";
import * as controller from "./locations.controller.js";

export const locationsRouter: Router = Router();

locationsRouter.get("/areas", controller.areas);
locationsRouter.get("/campuses", controller.campuses);
locationsRouter.get("/amenities", controller.amenities);
