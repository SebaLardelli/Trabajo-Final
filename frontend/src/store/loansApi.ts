import type { LoanRecord, LoanSummary, NoticeItem } from "../types/loan";
import { libraryApi } from "./api";

export interface LoanList {
  data: LoanRecord[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

export interface ListLoansParams {
  status?: LoanRecord["status"];
  page?: number;
  limit?: number;
}

export interface BorrowBody {
  bookId: string;
  userId?: string;
  startDate?: string;
  dueDate?: string;
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

const bookTags = [{ type: "Book" as const, id: "LIST" }];

export const loansApi = libraryApi.injectEndpoints({
  endpoints: (build) => ({
    loanSummary: build.query<LoanSummary, void>({
      query: () => "/loans/summary",
      providesTags: [{ type: "Loan", id: "SUMMARY" }],
    }),
    listLoans: build.query<LoanList, ListLoansParams>({
      query: (params) => {
        const query: Record<string, string | number> = { page: params.page ?? 1, limit: params.limit ?? 10 };
        if (params.status) query.status = params.status;
        return { url: "/loans", params: query };
      },
      providesTags: (result) =>
        result
          ? [...result.data.map((loan) => ({ type: "Loan" as const, id: loan._id })), { type: "Loan" as const, id: "LIST" }]
          : [{ type: "Loan" as const, id: "LIST" }],
    }),
    getLoan: build.query<LoanRecord, string>({
      query: (id) => `/loans/${id}`,
      providesTags: (_result, _error, id) => [{ type: "Loan", id }],
    }),
    listMyLoans: build.query<LoanRecord[], void>({
      query: () => "/loans/mine",
      transformResponse: (response: { data: LoanRecord[] }) => response.data,
      providesTags: (result) =>
        result
          ? [...result.map((loan) => ({ type: "Loan" as const, id: loan._id })), { type: "Loan" as const, id: "MINE" }]
          : [{ type: "Loan" as const, id: "MINE" }],
    }),
    borrowBook: build.mutation<LoanRecord, BorrowBody>({
      query: (body) => ({ url: "/loans", method: "POST", body }),
      invalidatesTags: [
        { type: "Loan", id: "LIST" },
        { type: "Loan", id: "MINE" },
        { type: "Loan", id: "SUMMARY" },
        { type: "Notice", id: "LIST" },
        ...bookTags,
      ],
    }),
    updateLoan: build.mutation<LoanRecord, { id: string; startDate: string; dueDate: string }>({
      query: ({ id, startDate, dueDate }) => ({ url: `/loans/${id}`, method: "PUT", body: { startDate, dueDate } }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "Loan", id },
        { type: "Loan", id: "LIST" },
        { type: "Loan", id: "MINE" },
        { type: "Notice", id: "LIST" },
      ],
    }),
    returnLoan: build.mutation<LoanRecord, string>({
      query: (id) => ({ url: `/loans/${id}/return`, method: "POST" }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Loan", id },
        { type: "Loan", id: "LIST" },
        { type: "Loan", id: "MINE" },
        { type: "Loan", id: "SUMMARY" },
        { type: "Notice", id: "LIST" },
        ...bookTags,
      ],
    }),
    deleteLoan: build.mutation<null, { id: string; hard?: boolean }>({
      query: ({ id, hard }) => ({
        url: `/loans/${id}`,
        method: "DELETE",
        params: hard ? { hard: "true" } : undefined,
        responseHandler: readBody,
      }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "Loan", id },
        { type: "Loan", id: "LIST" },
        { type: "Loan", id: "MINE" },
        { type: "Loan", id: "SUMMARY" },
        ...bookTags,
      ],
    }),
    listNotices: build.query<NoticeItem[], void>({
      query: () => "/notices",
      transformResponse: (response: { data: NoticeItem[] }) => response.data,
      providesTags: [{ type: "Notice", id: "LIST" }],
    }),
    unreadNotices: build.query<number, void>({
      query: () => "/notices/unread",
      transformResponse: (response: { count: number }) => response.count,
      providesTags: [{ type: "Notice", id: "LIST" }],
    }),
    markNoticesRead: build.mutation<null, string[] | void>({
      query: (ids) => ({ url: "/notices/read", method: "POST", body: ids ? { ids } : {} }),
      invalidatesTags: [{ type: "Notice", id: "LIST" }],
    }),
  }),
});

export const {
  useLoanSummaryQuery,
  useListLoansQuery,
  useGetLoanQuery,
  useListMyLoansQuery,
  useBorrowBookMutation,
  useUpdateLoanMutation,
  useReturnLoanMutation,
  useDeleteLoanMutation,
  useListNoticesQuery,
  useUnreadNoticesQuery,
  useMarkNoticesReadMutation,
} = loansApi;
