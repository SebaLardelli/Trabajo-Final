import { isValidObjectId } from "mongoose";
import Loan, { LoanStatus } from "../models/Loan.js";
import { LoanError, LoanView, presentLoan, refreshOverdue, refreshStock } from "../lib/loan-policy.js";
import { Paginated } from "../types/pagination.types.js";

export async function listLoans(query: {
  status?: LoanStatus;
  userId?: string;
  page?: number;
  limit?: number;
}): Promise<Paginated<LoanView>> {
  await refreshOverdue();
  const page = query.page ?? 1;
  const limit = query.limit ?? 10;
  const filter: { status?: LoanStatus; userId?: string; deletedAt: null } = { deletedAt: null };
  if (query.status) filter.status = query.status;
  if (query.userId) filter.userId = query.userId;
  console.info(`[⑥ service] loans.find filtro ${JSON.stringify(filter)} page=${page} limit=${limit}`);
  const [loans, total] = await Promise.all([
    Loan.find(filter)
      .select("book bookTitle userId userName userEmail userCareer startDate dueDate returnedAt status")
      .sort({ dueDate: 1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Loan.countDocuments(filter),
  ]);
  return {
    data: loans.map((loan) => presentLoan(loan as never)),
    meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function listMyLoans(userId: string): Promise<LoanView[]> {
  await refreshOverdue();
  const loans = await Loan.find({ userId, deletedAt: null }).sort({ status: 1, dueDate: 1 });
  return loans.map(presentLoan);
}

export async function getLoan(id: string): Promise<LoanView> {
  if (!isValidObjectId(id)) throw new LoanError(400, "El id no es valido");
  await refreshOverdue();
  const loan = await Loan.findOne({ _id: id, deletedAt: null });
  if (!loan) throw new LoanError(404, "Préstamo no encontrado");
  return presentLoan(loan);
}

export async function deleteLoan(id: string, hard: boolean): Promise<void> {
  if (!isValidObjectId(id)) throw new LoanError(400, "El id no es valido");
  const loan = await Loan.findById(id);
  if (!loan || (!hard && loan.deletedAt)) throw new LoanError(404, "Préstamo no encontrado");
  const bookId = String(loan.book);
  if (hard) {
    await loan.deleteOne();
  } else {
    loan.deletedAt = new Date();
    loan.status = "cancelled";
    await loan.save();
  }
  await refreshStock(bookId);
}
