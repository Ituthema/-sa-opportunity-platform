import { handle } from "@astrojs/cloudflare/handler";
import { createOuterAdminWorker } from "./lib/auth/admin-worker-boundary.js";

export default createOuterAdminWorker({ adapterHandler: handle });
