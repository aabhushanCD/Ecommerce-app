import mongoose from "mongoose";
import Order from "../Models/order.model.js";
import Product from "../Models/product.model.js";
import Cart from "../Models/cart.model.js";
import { verifyKhaltiPayment } from "../Shared/khalti.service.js";

// GET /api/payment/khalti/verify?pidx=...  (this is your `return_url`)
export const verifyKhaltiCallback = async (req, res) => {
  const { pidx } = req.query;
  console.log("Khalti callback received with pidx:", pidx);
  if (!pidx) {
    return res.redirect(`${process.env.CLIENT_URL_1}/payment-failure`);
  }

  const session = await mongoose.startSession();

  try {
    // 1. Server-to-server lookup — this is the only source of truth
    const result = await verifyKhaltiPayment(pidx);
    console.log("Khalti lookup result:", JSON.stringify(result));

    if (result.status !== "Completed") {
      // Pending / Expired / User canceled / etc.
      await Order.updateMany(
        { transactionId: pidx },
        { $set: { paymentStatus: "Failed" } },
      );
      return res.redirect(
        `${process.env.CLIENT_URL_1}/payment-failure?status=${result.status}`,
      );
    }

    session.startTransaction();

    const orders = await Order.find({ transactionId: pidx }).session(session);
    if (orders.length === 0) {
      await session.abortTransaction();
      return res.redirect(`${process.env.CLIENT_URL_1}/payment-failure`);
    }

    // Guard against double-processing if the callback fires twice
    if (orders[0].paymentStatus === "Paid") {
      await session.commitTransaction();
      return res.redirect(
        `${process.env.CLIENT_URL_1}/payment-success?pidx=${pidx}`,
      );
    }

    // 2. Sanity-check the paid amount against what you expect (paisa)
    const expectedAmount = orders.reduce(
      (sum, o) => sum + Math.round(o.totalAmount * 100),
      0,
    );
    if (result.total_amount !== expectedAmount) {
      await session.abortTransaction();
      console.error("Khalti amount mismatch", {
        pidx,
        expectedAmount,
        got: result.total_amount,
      });
      return res.redirect(
        `${process.env.CLIENT_URL_1}/payment-failure?status=amount_mismatch`,
      );
    }

    // 3. Reduce stock now that payment is confirmed
    const productIds = orders.flatMap((o) => o.items.map((i) => i.productId));
    const products = await Product.find({ _id: { $in: productIds } }).session(
      session,
    );
    const productMap = new Map(products.map((p) => [p._id.toString(), p]));

    for (const order of orders) {
      for (const item of order.items) {
        const product = productMap.get(item.productId.toString());
        if (product) product.stock -= item.quantity;
      }
    }
    await Promise.all(products.map((p) => p.save({ session })));

    // 4. Mark orders paid — also bump orderStatus/itemStatus from "Placed" to "Confirmed"
    // now that payment is actually in hand
    await Order.updateMany(
      { transactionId: pidx },
      {
        $set: {
          paymentStatus: "Paid",
          orderStatus: "Confirmed",
          "items.$[].itemStatus": "Confirmed",
        },
      },
      { session },
    );

    // 5. Clear the purchased items from the user's cart
    const purchasedProductIds = new Set(productIds.map((id) => id.toString()));
    const cart = await Cart.findOne({ userId: orders[0].userId }).session(
      session,
    );
    if (cart) {
      cart.cartItems = cart.cartItems.filter(
        (item) => !purchasedProductIds.has(item.item.toString()),
      );
      await cart.save({ session });
    }

    await session.commitTransaction();

    return res.redirect(
      `${process.env.CLIENT_URL_1}/payment-success?pidx=${pidx}`,
    );
  } catch (error) {
    if (session.inTransaction()) await session.abortTransaction();
    // log detailed error info when available
    console.error(
      "Khalti verify error:",
      error.details || error.response?.data || error.message || error,
    );
    const errMsg = encodeURIComponent(
      error.details && typeof error.details === "string"
        ? error.details
        : error.response?.data?.message || error.message || "verify_failed",
    );
    return res.redirect(
      `${process.env.CLIENT_URL_1}/payment-failure?error=${errMsg}`,
    );
  } finally {
    session.endSession();
  }
};
