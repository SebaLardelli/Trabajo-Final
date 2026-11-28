import { Router } from "express";
import { chat } from "../controllers/agent.controller.js";
import { authMiddleware } from "../middlewares/auth.middleware.js";
import { validateBody } from "../middlewares/validate.js";
import { chatSchema } from "../schemas/agent.schema.js";

const router = Router();

router.post("/chat", authMiddleware, validateBody(chatSchema), chat);

export default router;
