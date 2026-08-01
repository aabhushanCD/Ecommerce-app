export const paymentVerify = async (req, res, next) => {
  const { transactionId, paymentMethod } = req.body;

  if (!transactionId || !paymentMethod) {
    return res.status(400).json({
      message: "Transaction ID and payment method are required",
      success: false,
    });
  }

  if (!["Online", "COD"].includes(paymentMethod)) {
    return res.status(400).json({
      message: "Invalid payment method",
      success: false,
    });
  }
  req.paymentVerify = { transactionId, paymentMethod };
  next();
};
