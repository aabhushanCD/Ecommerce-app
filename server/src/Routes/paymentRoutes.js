import express from "express";

import { verifyKhaltiCallback } from "../Controllers/paymentController.js";
import { verifyPayment } from "../Middleware/verifyPayment.js";

const router = express.Router();

router.get("/khalti/verify", verifyKhaltiCallback);

export default router;
