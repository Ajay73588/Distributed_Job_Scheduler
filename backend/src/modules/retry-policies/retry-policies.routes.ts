import { Router, type Router as RouterType } from "express";
import { asyncHandler } from "../../lib/async-handler.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { PrismaRetryPolicyRepository } from "./retry-policies.repository.prisma.js";
import {
  createRetryPolicySchema,
  projectScopedParamsSchema,
  retryPolicyParamsSchema,
  updateRetryPolicySchema,
} from "./retry-policies.schemas.js";
import { RetryPolicyService } from "./retry-policies.service.js";

const retryPolicyService = new RetryPolicyService(new PrismaRetryPolicyRepository());

export const retryPoliciesRouter: RouterType = Router({ mergeParams: true });
retryPoliciesRouter.use(authenticate);

retryPoliciesRouter.post(
  "/",
  validate(createRetryPolicySchema),
  requireRole("OPERATOR"),
  asyncHandler(async (req, res) => {
    const policy = await retryPolicyService.create(
      req.user!.id,
      req.params.organizationId as string,
      req.params.projectId as string,
      req.body,
    );
    res.status(201).json({ retryPolicy: policy });
  }),
);

retryPoliciesRouter.get(
  "/",
  validate(projectScopedParamsSchema),
  requireRole("VIEWER"),
  asyncHandler(async (req, res) => {
    const policies = await retryPolicyService.list(req.params.projectId as string);
    res.status(200).json({ retryPolicies: policies });
  }),
);

retryPoliciesRouter.get(
  "/:policyId",
  validate(retryPolicyParamsSchema),
  requireRole("VIEWER"),
  asyncHandler(async (req, res) => {
    const policy = await retryPolicyService.getById(
      req.params.projectId as string,
      req.params.policyId as string,
    );
    res.status(200).json({ retryPolicy: policy });
  }),
);

retryPoliciesRouter.patch(
  "/:policyId",
  validate(updateRetryPolicySchema),
  requireRole("OPERATOR"),
  asyncHandler(async (req, res) => {
    const policy = await retryPolicyService.update(
      req.user!.id,
      req.params.organizationId as string,
      req.params.projectId as string,
      req.params.policyId as string,
      req.body,
    );
    res.status(200).json({ retryPolicy: policy });
  }),
);

retryPoliciesRouter.delete(
  "/:policyId",
  validate(retryPolicyParamsSchema),
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    await retryPolicyService.delete(
      req.user!.id,
      req.params.organizationId as string,
      req.params.projectId as string,
      req.params.policyId as string,
    );
    res.status(204).send();
  }),
);
