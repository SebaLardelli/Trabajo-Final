import type { BookFormValues } from "../schemas/book.schema";
import type { Book, BookList } from "../types/book";
import { libraryApi } from "./api";

export interface ListBooksParams {
  page?: number;
  limit?: number;
  search?: string;
  available?: "true" | "false";
  faculty?: string;
  career?: string;
  sort?: "title" | "author" | "career" | "pages" | "publishedAt" | "copies" | "onLoan" | "left";
  dir?: "asc" | "desc";
}

function paramsOf(params: ListBooksParams): Record<string, string | number> {
  const query: Record<string, string | number> = { page: params.page ?? 1, limit: params.limit ?? 8 };
  if (params.search) query.search = params.search;
  if (params.available) query.available = params.available;
  if (params.faculty) query.faculty = params.faculty;
  if (params.career) query.career = params.career;
  if (params.sort) query.sort = params.sort;
  if (params.dir) query.dir = params.dir;
  return query;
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

export const booksApi = libraryApi.injectEndpoints({
  endpoints: (build) => ({
    listBooks: build.query<BookList, ListBooksParams>({
      query: (params) => ({ url: "/books", params: paramsOf(params) }),
      providesTags: (result) =>
        result
          ? [...result.data.map((book) => ({ type: "Book" as const, id: book._id })), { type: "Book" as const, id: "LIST" }]
          : [{ type: "Book" as const, id: "LIST" }],
    }),
    getBook: build.query<Book, string>({
      query: (id) => `/books/${id}`,
      providesTags: (_result, _error, id) => [{ type: "Book", id }],
    }),
    createBook: build.mutation<Book, BookFormValues>({
      query: (body) => ({ url: "/books", method: "POST", body }),
      invalidatesTags: [{ type: "Book", id: "LIST" }, { type: "Loan", id: "SUMMARY" }],
    }),
    updateBook: build.mutation<Book, { id: string; values: BookFormValues }>({
      query: ({ id, values }) => ({ url: `/books/${id}`, method: "PUT", body: values }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "Book", id },
        { type: "Book", id: "LIST" },
        { type: "Loan", id: "SUMMARY" },
      ],
    }),
    deleteBook: build.mutation<null, { id: string; hard?: boolean }>({
      query: ({ id, hard }) => ({
        url: `/books/${id}`,
        method: "DELETE",
        params: hard ? { hard: "true" } : undefined,
        responseHandler: readBody,
      }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "Book", id },
        { type: "Book", id: "LIST" },
        { type: "Loan", id: "SUMMARY" },
      ],
    }),
    uploadCover: build.mutation<Book, { id: string; file: File }>({
      query: ({ id, file }) => {
        const body = new FormData();
        body.append("cover", file);
        return { url: `/books/${id}/cover`, method: "PUT", body };
      },
      invalidatesTags: (_result, _error, { id }) => [
        { type: "Book", id },
        { type: "Book", id: "LIST" },
      ],
    }),
    removeCover: build.mutation<Book, string>({
      query: (id) => ({ url: `/books/${id}/cover`, method: "DELETE" }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Book", id },
        { type: "Book", id: "LIST" },
      ],
    }),
    loanBook: build.mutation<Book, { id: string; available: boolean }>({
      query: ({ id, available }) => ({ url: `/books/${id}/loan`, method: "PATCH", body: { available } }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "Book", id },
        { type: "Book", id: "LIST" },
        { type: "Loan", id: "LIST" },
        { type: "Loan", id: "MINE" },
      ],
    }),
  }),
});

export const {
  useListBooksQuery,
  useLazyListBooksQuery,
  useGetBookQuery,
  useCreateBookMutation,
  useUpdateBookMutation,
  useDeleteBookMutation,
  useLoanBookMutation,
  useUploadCoverMutation,
  useRemoveCoverMutation,
} = booksApi;
