import { Router } from "express";
import { createBook, deleteBook, deleteBookCover, getBookById, listBooks, loanBook, updateBook, uploadBookCover } from "../controllers/books.controller.js";
import { uploadCover } from "../middlewares/upload.js";
import { authMiddleware, requireRole } from "../middlewares/auth.middleware.js";
import { validateBody, validateQuery } from "../middlewares/validate.js";
import { createBookSchema, listBooksQuerySchema, loanBookSchema, updateBookSchema } from "../schemas/book.schema.js";

const router = Router();
const onlyAdmin = [authMiddleware, requireRole("admin")];

router.get("/", validateQuery(listBooksQuerySchema), listBooks);
router.get("/:id", getBookById);
router.patch("/:id/loan", authMiddleware, validateBody(loanBookSchema), loanBook);
router.put("/:id/cover", ...onlyAdmin, uploadCover, uploadBookCover);
router.delete("/:id/cover", ...onlyAdmin, deleteBookCover);
router.post("/", ...onlyAdmin, validateBody(createBookSchema), createBook);
router.put("/:id", ...onlyAdmin, validateBody(updateBookSchema), updateBook);
router.patch("/:id", ...onlyAdmin, validateBody(updateBookSchema), updateBook);
router.delete("/:id", ...onlyAdmin, deleteBook);

export default router;
