import { Router } from "express";
import * as controller from "./auth.controller.js";
import { authenticate } from "../../middleware/authenticate.js";
import { createRateLimit } from "../../middleware/rateLimit.js";

export const authRouter: Router = Router();

const authLimiter = createRateLimit({ windowMs: 15 * 60 * 1000, limit: 10 });

authRouter.post("/register", authLimiter, controller.register);
authRouter.post("/login", authLimiter, controller.login);
authRouter.post("/refresh", authLimiter, controller.refresh);
authRouter.post("/logout", authLimiter, controller.logout);
authRouter.get("/me", authenticate, controller.me);