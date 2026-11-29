import { addCopiesTool, createBookTool, deleteBookTool, getBookTool, listBooksTool } from "./books.tools.js";
import { listLoansTool } from "./loans.tools.js";
import { updateStudentTool } from "./students.tools.js";

export const tools = [listBooksTool, getBookTool, listLoansTool, createBookTool, addCopiesTool, deleteBookTool, updateStudentTool];
