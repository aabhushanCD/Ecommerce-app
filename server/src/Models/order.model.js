import mongoose from "mongoose";

const orderItemSchema = new mongoose.Schema({
  productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
  sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  name: String,
  quantity: Number,
  price: Number,
  discount: Number,
  subtotal: Number,
  itemStatus: {
    type: String,
    enum: ["Placed", "Confirmed", "Shipped", "Delivered", "Cancelled"],
    default: "Placed",
  },
});

const orderSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    items: [orderItemSchema],
    totalAmount: Number,
    paymentMethod: {
      type: String,
      enum: ["ONLINE", "COD"],
      required: true,
    },
    paymentStatus: {
      type: String,
      enum: ["Pending", "Paid", "Failed"],
      default: "Pending",
    },
    orderStatus: {
      type: String,
      enum: ["Placed", "Confirmed", "Shipped", "Delivered", "Cancelled"],
      default: "Placed",
    },
    shipping: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Address",
    },
    transactionId: String,
    orderGroupId: { type: String, index: true },
  },
  { timestamps: true },
);

const Order = mongoose.model("Order", orderSchema);

export default Order;
