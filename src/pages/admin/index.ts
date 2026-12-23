import type { APIRoute } from "astro";
import {
  createAdminGetHandler,
  createAdminHeadHandler,
} from "../../lib/auth/admin-route.js";

export const prerender = false;

export const GET: APIRoute = createAdminGetHandler();
export const HEAD: APIRoute = createAdminHeadHandler();
