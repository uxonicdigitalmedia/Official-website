// Website routing adapter; all Books behavior lives under apps/book/.
import { handleOptions, json } from '../_lib/cors.js';
import { requireAuth } from '../_lib/auth.js';
import { sendEmail } from '../_lib/email.js';
import { createBooksHandler } from '../../../book/integrations/website/api/books.js';

export default createBooksHandler({ handleOptions, json, requireAuth, sendEmail });
