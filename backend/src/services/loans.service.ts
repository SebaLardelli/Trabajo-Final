import Loan, { LoanStatus } from "../models/Loan.js";
import { LoanView, presentLoan, refreshOverdue } from "../lib/loan-policy.js";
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
  const filter: { status?: LoanStatus; userId?: string } = {};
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
  const loans = await Loan.find({ userId }).sort({ status: 1, dueDate: 1 });
  return loans.map(presentLoan);
}
