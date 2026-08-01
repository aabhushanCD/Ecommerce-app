import Address from "../Models/address.model.js";
import Cart from "../Models/cart.model.js";
import Product from "../Models/product.model.js";
import Order from "../Models/order.model.js";
import User from "../Models/user.model.js";
import mongoose from "mongoose";
import { initiateKhaltiPayment } from "../Shared/khalti.service.js";

/*
  Uses your existing `transactionId` field to store Khalti's pidx.
  IMPORTANT: add this one field to your Order schema so multi-seller
  orders from a single checkout/payment can be reconciled together:
    orderGroupId: { type: String, index: true },
*/

export const placedOrder = async (req, res) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const userId = req.userId;
    const { selectItems, paymentMethod, addressId } = req.body;

    if (!["ONLINE", "COD"].includes(paymentMethod)) {
      throw new Error("Invalid payment method");
    }

    if (!Array.isArray(selectItems) || selectItems.length === 0) {
      throw new Error("Please select at least one product");
    }

    const selectedAddress = await Address.findById(addressId).session(session);
    if (!selectedAddress) throw new Error("Address not found");

    const cart = await Cart.findOne({ userId }).session(session);
    if (!cart) throw new Error("Cart not found");

    const products = await Product.find({
      _id: { $in: selectItems },
    }).session(session);

    const productMap = new Map();
    products.forEach((p) => productMap.set(p._id.toString(), p));

    const sellerMap = new Map();

    //  Build seller-wise items
    for (const item of cart.cartItems) {
      const productId = item.item.toString();
      if (!selectItems.includes(productId)) continue;

      const product = productMap.get(productId);
      if (!product) continue;

      if (product.stock < item.quantity) {
        throw new Error(`${product.name} is out of stock`);
      }

      const price = product.price;
      const discount = product.discount || 0;
      const discountedPrice = price - (price * discount) / 100;
      const subtotal = discountedPrice * item.quantity;

      const orderItem = {
        productId: product._id,
        sellerId: product.sellerId,
        name: product.name,
        quantity: item.quantity,
        price,
        discount,
        subtotal,
      };

      const sellerId = product.sellerId.toString();

      if (!sellerMap.has(sellerId)) {
        sellerMap.set(sellerId, []);
      }

      sellerMap.get(sellerId).push(orderItem);

      // Only reduce stock immediately for COD.
      // For ONLINE, stock is reduced only after Khalti verification succeeds.
      if (paymentMethod === "COD") {
        product.stock -= item.quantity;
      }
    }

    if (sellerMap.size === 0) {
      throw new Error("No valid products found");
    }

    //  Save stock updates (COD only actually changes anything here)
    await Promise.all(products.map((p) => p.save({ session })));

    const paymentStatus = "Pending";

    // A shared id so Khalti's single payment can be matched back to
    // every seller-order created from this checkout.
    const orderGroupId = new mongoose.Types.ObjectId().toString();

    const orders = [];

    //  Create multiple orders (one per seller)
    for (const [sellerId, items] of sellerMap.entries()) {
      const totalAmount = items.reduce((sum, i) => sum + i.subtotal, 0);

      const order = await Order.create(
        [
          {
            userId,
            items,
            totalAmount,
            paymentMethod,
            paymentStatus,
            shipping: selectedAddress._id,
            orderGroupId,
          },
        ],
        { session },
      );

      orders.push(order[0]);
    }

    if (paymentMethod === "COD") {
      // Remove items from cart immediately for COD
      cart.cartItems = cart.cartItems.filter(
        (item) => !selectItems.includes(item.item.toString()),
      );
      await cart.save({ session });
    }

    await session.commitTransaction();
    session.endSession();

    // ---- Orders are now safely in the DB. ONLINE payment initiation happens
    // OUTSIDE the transaction/try-catch above, since the transaction is already
    // committed at this point — if Khalti's API fails here, we must NOT try to
    // abort a session that's already been committed. ----
    if (paymentMethod === "ONLINE") {
      try {
        const grandTotal = orders.reduce((sum, o) => sum + o.totalAmount, 0);

        const user = await User.findById(userId);
        if (!user) throw new Error("User not found");
        // if (!user.phoneNumber) {
        //   throw new Error(
        //     "Please add a phone number to your profile before paying ONLINE",
        //   );
        // }

        const khaltiData = await initiateKhaltiPayment({
          amount: Math.round(grandTotal * 100), // paisa
          purchaseOrderId: orderGroupId,
          purchaseOrderName: `Order-${orderGroupId}`,
          customerInfo: {
            name: selectedAddress.fullName || user.name,
            email: user.email,
            phone: user.phoneNumber || "9800000001",
          },
        });

        // Save pidx (in transactionId) on every order in the group so verify can find them
        await Order.updateMany(
          { orderGroupId },
          { $set: { transactionId: khaltiData.pidx } },
        );

        return res.status(201).json({
          message: "Redirect to Khalti to complete payment",
          success: true,
          paymentUrl: khaltiData.payment_url,
          pidx: khaltiData.pidx,
          orders,
        });
      } catch (khaltiError) {
        // Orders already exist as "Pending" — don't roll them back, just tell
        // the client payment couldn't be started so they can retry (e.g. add a
        // "Pay now" button on the order page that re-calls initiate for these orders).
        console.error("Khalti initiate error:", khaltiError);
        return res.status(502).json({
          message: `Orders were created but payment could not be started: ${khaltiError.message}`,
          success: false,
          orders,
        });
      }
    }

    return res.status(201).json({
      message: "Orders placed successfully",
      success: true,
      orders,
    });
  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
    session.endSession();

    return res.status(400).json({
      message: error.message,
      success: false,
    });
  }
};

export const buyNow = async (req, res) => {
  const session = await mongoose.startSession();
  try {
    const userId = req.userId;
    const { selectItems, quantity = 1, paymentMethod, addressId } = req.body;

    if (!selectItems[0]) {
      return res.status(400).json({
        message: "Selected item is required",
        success: false,
      });
    }

    if (!["ONLINE", "COD"].includes(paymentMethod)) {
      return res.status(400).json({
        message: "Invalid payment method",
        success: false,
      });
    }

    session.startTransaction();

    const product = await Product.findById(selectItems[0]).session(session);
    if (!product) {
      await session.abortTransaction();
      return res.status(404).json({
        message: "Product not found",
        success: false,
      });
    }

    const selectedAddress = await Address.findById(addressId).session(session);
    if (!selectedAddress) {
      await session.abortTransaction();
      return res.status(404).json({
        message: "Address not found",
        success: false,
      });
    }

    if (product.stock < quantity) {
      await session.abortTransaction();
      return res.status(400).json({
        message: `${product.name} is out of stock`,
        success: false,
      });
    }

    const price = product.price;
    const discount = product.discount || 0;
    const discountedPrice = price - (price * discount) / 100;
    const subtotal = discountedPrice * quantity;

    const orderItem = {
      productId: product._id,
      sellerId: product.sellerId,
      name: product.name,
      quantity,
      price,
      discount,
      subtotal,
    };

    const paymentStatus = "Pending";

    if (paymentMethod === "COD") {
      product.stock -= quantity;
      await product.save({ session });
    }

    const newOrder = await Order.create(
      [
        {
          userId,
          items: [orderItem],
          totalAmount: subtotal,
          paymentMethod,
          paymentStatus,
          shipping: selectedAddress._id,
        },
      ],
      { session },
    );

    await session.commitTransaction();
    session.endSession();

    const order = newOrder[0];

    // Order is committed. Khalti initiation happens outside the transaction —
    // if it fails, we must NOT try to abort an already-committed session.
    if (paymentMethod === "ONLINE") {
      try {
        const user = await User.findById(userId);
        if (!user) throw new Error("User not found");
        // if (!user.phoneNumber) {
        //   throw new Error(
        //     "Please add a phone number to your profile before paying ONLINE",
        //   );
        // }

        const khaltiData = await initiateKhaltiPayment({
          amount: Math.round(order.totalAmount * 100),
          purchaseOrderId: order._id.toString(),
          purchaseOrderName: product.name,
          customerInfo: {
            name: selectedAddress.fullName || user.name,
            email: user.email,
            phone: user.phoneNumber || "9800000000",
          },
        });

        order.transactionId = khaltiData.pidx;
        await order.save();

        return res.status(201).json({
          message: "Redirect to Khalti to complete payment",
          success: true,
          paymentUrl: khaltiData.payment_url,
          pidx: khaltiData.pidx,
          order,
        });
      } catch (khaltiError) {
        console.error("Khalti initiate error:", khaltiError);
        return res.status(502).json({
          message: `Order was created but payment could not be started: ${khaltiError.message}`,
          success: false,
          order,
        });
      }
    }

    return res.status(201).json({
      message: "Order placed successfully",
      success: true,
      order,
    });
  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
    session.endSession();
    console.error("Buy now error:", error);
    return res.status(500).json({
      message: "Server error while placing order",
      success: false,
    });
  }
};
