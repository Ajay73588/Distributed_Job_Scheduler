import { Router, type Router as RouterType } from "express";
import rateLimit from "express-rate-limit";
import { asyncHandler } from "../../lib/async-handler.js";
import { validate } from "../../middleware/validate.js";
import { PrismaAuthRepository } from "./auth.repository.prisma.js";
import { loginSchema, logoutSchema, refreshSchema, registerSchema } from "./auth.schemas.js";
import { AuthService } from "./auth.service.js";

const authService = new AuthService(new PrismaAuthRepository());

/**
 * Auth endpoints get their own, stricter rate limiter than the global one
 * (registered in app.ts) - login/register are the classic credential-
 * stuffing and brute-force targets, and deserve a tighter budget than
 * general API traffic.
 */
const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many auth requests, try again later" } },
});

export const authRouter: RouterType = Router();
authRouter.use(authRateLimiter);

authRouter.post(
  "/register",
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    const user = await authService.register(req.body);
    res.status(201).json({ user });
  }),
);

authRouter.post(
  "/login",
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const result = await authService.login(req.body);
    res.status(200).json(result);
  }),
);

authRouter.post(
  "/refresh",
  validate(refreshSchema),
  asyncHandler(async (req, res) => {
    const tokens = await authService.refresh(req.body.refreshToken);
    res.status(200).json(tokens);
  }),
);

authRouter.post(
  "/logout",
  validate(logoutSchema),
  asyncHandler(async (req, res) => {
    await authService.logout(req.body.refreshToken);
    res.status(204).send();
  }),
);
